import { trackBeginCheckout, trackCompletedPurchase } from "./analytics.mjs";
import { mountCartView } from './cart-view.mjs';

const STORAGE_KEY = "nutoria_cart";
const CHECKOUT_KEY = "nutoria_checkout_key";
const PAYMENT_STATUS_ATTEMPTS = 15;
const PAYMENT_STATUS_DELAY_MS = 2000;
export const FREE_SHIPPING_SUBTOTAL = 300000;
export const SHIPPING_TIERS = Object.freeze([
  Object.freeze({ minimum: 0, shipping: 16000 }),
  Object.freeze({ minimum: 100000, shipping: 12000 }),
  Object.freeze({ minimum: 200000, shipping: 8000 }),
  Object.freeze({ minimum: FREE_SHIPPING_SUBTOTAL, shipping: 0 }),
]);

export function calculateShipping(subtotal) {
  if (subtotal <= 0) return 0;
  let currentTier = SHIPPING_TIERS[0];
  for (const tier of SHIPPING_TIERS) {
    if (subtotal < tier.minimum) break;
    currentTier = tier;
  }
  return currentTier.shipping;
}

export function shippingProgress(subtotal) {
  const normalizedSubtotal = Math.max(0, subtotal);
  let currentTierIndex = 0;
  for (let index = 0; index < SHIPPING_TIERS.length; index += 1) {
    if (normalizedSubtotal < SHIPPING_TIERS[index].minimum) break;
    currentTierIndex = index;
  }

  const nextTier = SHIPPING_TIERS[currentTierIndex + 1];
  if (!nextTier) {
    return { primary: "¡Tu pedido tiene envío gratis!", secondary: "" };
  }

  const remaining = nextTier.minimum - normalizedSubtotal;
  const primary = nextTier.shipping === 0
    ? `Te faltan ${formatMoney(remaining)} para obtener envío gratis.`
    : `Te faltan ${formatMoney(remaining)} para que tu envío baje a ${formatMoney(nextTier.shipping)}.`;
  const futureBenefits = SHIPPING_TIERS.slice(currentTierIndex + 1).map((tier) => (
    tier.shipping === 0
      ? `Gratis desde ${formatMoney(tier.minimum)}`
      : `${formatMoney(tier.shipping)} desde ${formatMoney(tier.minimum)}`
  ));

  return { primary, secondary: `Envío: ${futureBenefits.join(" · ")}` };
}

export function shippingProgressMessage(subtotal) {
  return shippingProgress(subtotal).primary;
}

export class Cart {
  #items = new Map();

  constructor(items = []) {
    items.forEach((item) => {
      this.#validateProduct(item);
      const quantity = Number(item.quantity);
      if (Number.isInteger(quantity) && quantity > 0) {
        this.#items.set(item.id, { ...item, quantity });
      }
    });
  }

  add(product) {
    this.#validateProduct(product);
    const current = this.#items.get(product.id);
    const quantity = current ? current.quantity + 1 : 1;
    this.#items.set(product.id, { ...product, quantity });
    return this.snapshot();
  }

  remove(productId) {
    this.#items.delete(productId);
    return this.snapshot();
  }

  clear() {
    this.#items.clear();
    return this.snapshot();
  }

  replace(items) {
    const replacement = new Map();
    items.forEach((item) => {
      this.#validateProduct(item);
      const quantity = Number(item.quantity);
      if (!Number.isInteger(quantity) || quantity < 1) {
        throw new TypeError("La cantidad debe ser un número entero positivo.");
      }
      replacement.set(item.id, { ...item, quantity });
    });
    this.#items = replacement;
    return this.snapshot();
  }

  setQuantity(productId, quantity) {
    const item = this.#items.get(productId);
    if (!item) return this.snapshot();

    const nextQuantity = Number(quantity);
    if (!Number.isInteger(nextQuantity)) {
      throw new TypeError("La cantidad debe ser un número entero.");
    }

    if (nextQuantity < 1) return this.remove(productId);
    this.#items.set(productId, { ...item, quantity: nextQuantity });
    return this.snapshot();
  }

  snapshot() {
    const items = Array.from(this.#items.values(), (item) => ({ ...item }));
    const quantity = items.reduce((sum, item) => sum + item.quantity, 0);
    const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
    const shipping = calculateShipping(subtotal);
    return { items, quantity, subtotal, shipping, total: subtotal + shipping };
  }

  #validateProduct(product) {
    if (!product || typeof product.id !== "string" || !product.id.trim()) {
      throw new TypeError("El producto necesita un identificador.");
    }
    if (typeof product.name !== "string" || !product.name.trim()) {
      throw new TypeError("El producto necesita un nombre.");
    }
    if (!Number.isInteger(product.price) || product.price < 0) {
      throw new TypeError("El precio debe expresarse como un número entero.");
    }
  }
}

const formatMoney = (value) =>
  new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0,
  }).format(value);

const formatPresentation = (value) => String(value || "").replace(/(\d)g$/u, "$1 g");

const readStoredItems = () => {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
};

const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

export async function waitForPaymentStatus(
  transactionId,
  {
    attempts = PAYMENT_STATUS_ATTEMPTS,
    delayMs = PAYMENT_STATUS_DELAY_MS,
    request = fetch,
    pause = wait,
  } = {},
) {
  let result;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const response = await request(`/api/wompi/transaction?id=${encodeURIComponent(transactionId)}`);
    result = await response.json();
    if (!response.ok) throw new Error(result.error || "No fue posible consultar el pago.");
    if (result.status !== "PENDING" || attempt === attempts - 1) return result;
    await pause(delayMs);
  }
  return result;
}

function initializeCart() {
  const dialog = document.querySelector("#cart-dialog");
  if (!dialog) return;
  const view = mountCartView(dialog);
  if (!view) return;
  const openButtons = document.querySelectorAll("[data-cart-open]");
  const closeButton = document.querySelector(".cart-dialog__close");
  const itemsContainer = document.querySelector(".cart-items");
  const counts = document.querySelectorAll("[data-cart-count]");
  const subtotal = document.querySelector("[data-cart-subtotal]");
  const shipping = document.querySelector("[data-cart-shipping]");
  const total = document.querySelector("[data-cart-total]");
  const checkoutForm = document.querySelector("[data-checkout-form]");
  const checkoutButton = document.querySelector("[data-checkout-button]");
  const message = document.querySelector("[data-checkout-message]");
  const paymentStatus = document.querySelector("[data-payment-status]");
  const shippingMessage = document.querySelector("[data-shipping-message]");
  const shippingDetails = document.querySelector("[data-shipping-details]");
  const nextButton = dialog.querySelector('[data-cart-next]');
  const backButton = dialog.querySelector('[data-cart-back]');
  const progressBar = dialog.querySelector('.shipping-progress');
  const progressFill = dialog.querySelector('[data-shipping-fill]');
  const checkoutLines = dialog.querySelector('[data-cart-checkout-lines]');

  if (!dialog || !openButtons.length || !closeButton || !itemsContainer || !checkoutForm) return;

  const cart = new Cart(readStoredItems());
  const persist = () => localStorage.setItem(STORAGE_KEY, JSON.stringify(cart.snapshot().items));
  let checkoutBlocked = false;
  let checkoutInFlight = false;
  let step = 'cart';
  let reviewRequired = false;
  let reconcileInFlight = false;
  let lastRenderedSignature = '';
  const cartSignature = (items) => JSON.stringify(items.map(({ id, quantity, price }) => ({ id, quantity, price })));

  const showStep = (next, focus = false) => {
    step = next;
    view.showStep(step, cart.snapshot().items.length === 0);
    if (focus) view.focusHeading();
  };

  const render = () => {
    const active = document.activeElement;
    const focusAction = itemsContainer.contains(active) ? active?.dataset.cartAction : null;
    const focusProduct = focusAction ? active.closest('.cart-item')?.dataset.productId : null;
    const scrollTop = dialog.scrollTop;
    const state = cart.snapshot();
    const signature = cartSignature(state.items);
    if (!state.items.length || (step === 'delivery' && signature !== lastRenderedSignature)) step = 'cart';
    lastRenderedSignature = signature;
    view.showStep(step, !state.items.length);
    counts.forEach((count) => { count.textContent = String(state.quantity); });
    subtotal.textContent = formatMoney(state.subtotal);
    shipping.textContent = state.shipping ? formatMoney(state.shipping) : "Gratis";
    total.textContent = formatMoney(state.total);
    if (shippingMessage) {
      const progress = shippingProgress(state.subtotal);
      shippingMessage.textContent = progress.primary;
      shippingMessage.classList.toggle("is-free", state.subtotal >= FREE_SHIPPING_SUBTOTAL);
      if (shippingDetails) {
        shippingDetails.textContent = progress.secondary;
        shippingDetails.hidden = !progress.secondary;
      }
      const nextTier = SHIPPING_TIERS.find(tier => tier.minimum > state.subtotal);
      const progressValue = nextTier ? Math.min(100, state.subtotal / nextTier.minimum * 100) : 100;
      progressFill.style.width = `${progressValue}%`;
      progressBar.setAttribute('aria-valuenow', String(Math.round(progressValue)));
      progressBar.setAttribute('aria-valuetext', progress.primary);
    }
    checkoutButton.disabled = state.items.length === 0 || checkoutBlocked || checkoutInFlight;
    nextButton.disabled = state.items.length === 0 || reconcileInFlight || checkoutInFlight;
    backButton.disabled = checkoutInFlight;
    checkoutLines.replaceChildren(...state.items.map(item => {
      const row = document.createElement('div'), description = document.createElement('span'), amount = document.createElement('strong');
      description.textContent = `${item.displayName || item.name} · ${formatPresentation(item.presentation)} × ${item.quantity}`;
      amount.textContent = formatMoney(item.price * item.quantity); row.append(description, amount); return row;
    }));

    if (!state.items.length) {
      const empty = document.createElement("p");
      empty.className = "cart-empty";
      empty.textContent = "Tu carrito está vacío.";
      itemsContainer.replaceChildren(empty);
      return;
    }

    itemsContainer.replaceChildren(
      ...state.items.map((item) => {
        const row = document.createElement("article");
        row.className = "cart-item";
        row.dataset.productId = item.id;
        row.dataset.productName = item.name;
        row.dataset.productPrice = String(item.price);
        row.dataset.productQuantity = String(item.quantity);

        const media = document.createElement("div");
        media.className = "cart-item__media";
        if (typeof item.image === "string" && item.image.trim()) {
          const image = document.createElement("img");
          image.src = item.image;
          image.alt = "";
          image.loading = "lazy";
          image.addEventListener("error", () => {
            image.remove();
            media.classList.add("is-placeholder");
            media.textContent = "Sin imagen";
          }, { once: true });
          media.append(image);
        } else {
          media.classList.add("is-placeholder");
          media.textContent = "Sin imagen";
        }

        const name = document.createElement("p");
        name.className = "cart-item__name";
        name.textContent = item.displayName || item.name;

        const presentation = document.createElement("p");
        presentation.className = "cart-item__presentation";
        presentation.textContent = item.presentation || "";

        const price = document.createElement("p");
        price.className = "cart-item__price";
        price.textContent = formatMoney(item.price * item.quantity);
        price.setAttribute('aria-label', `Subtotal de ${item.displayName || item.name}: ${price.textContent}`);
        const unitPrice = document.createElement('p'); unitPrice.className = 'cart-item__unit-price';
        unitPrice.textContent = `Unidad: ${formatMoney(item.price)}`;

        const controls = document.createElement("div");
        controls.className = "cart-item__controls";
        const quantity = document.createElement("div");
        quantity.className = "cart-item__quantity";
        quantity.setAttribute("role", "group");
        quantity.setAttribute("aria-label", `Cantidad de ${item.displayName || item.name}`);

        const decrease = document.createElement("button");
        decrease.type = "button";
        decrease.textContent = "−";
        decrease.setAttribute("aria-label", `Disminuir cantidad de ${item.displayName || item.name}`);
        decrease.disabled = item.quantity <= 1;
        decrease.dataset.cartAction = 'decrease';
        decrease.disabled ||= checkoutInFlight;
        decrease.addEventListener("click", () => {
          cart.setQuantity(item.id, Math.max(1, item.quantity - 1));
          persist();
          render();
        });

        const quantityValue = document.createElement("output");
        quantityValue.value = String(item.quantity);
        quantityValue.textContent = String(item.quantity);
        quantityValue.setAttribute("aria-label", `Cantidad actual: ${item.quantity}`);

        const increase = document.createElement("button");
        increase.type = "button";
        increase.textContent = "+";
        increase.setAttribute("aria-label", `Aumentar cantidad de ${item.displayName || item.name}`);
        increase.dataset.cartAction = 'increase';
        increase.disabled = checkoutInFlight || item.quantity >= 100;
        increase.addEventListener("click", () => {
          cart.setQuantity(item.id, item.quantity + 1);
          persist();
          render();
        });
        quantity.append(decrease, quantityValue, increase);

        const remove = document.createElement("button");
        remove.className = "cart-item__remove";
        remove.type = "button";
        remove.setAttribute("aria-label", "Eliminar producto");
        remove.dataset.cartAction = 'remove';
        remove.disabled = checkoutInFlight;
        const removeIcon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        removeIcon.setAttribute("viewBox", "0 0 24 24");
        removeIcon.setAttribute("aria-hidden", "true");
        removeIcon.setAttribute("focusable", "false");
        const removePath = document.createElementNS("http://www.w3.org/2000/svg", "path");
        removePath.setAttribute("d", "M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5");
        removeIcon.append(removePath);
        remove.append(removeIcon);
        remove.addEventListener("click", () => {
          cart.remove(item.id);
          persist();
          render();
        });

        controls.append(quantity, remove);
        const product = document.createElement('div'); product.className = 'cart-item__product';
        const description = document.createElement('div'); description.className = 'cart-item__description';
        description.append(name, unitPrice); product.append(media, description);
        row.append(product, presentation, price, controls);
        return row;
      }),
    );
    if (focusAction) {
      const row = [...itemsContainer.children].find(row => row.dataset.productId === focusProduct);
      const target = row?.querySelector(`[data-cart-action="${focusAction}"]:not(:disabled)`) || row?.querySelector('button:not(:disabled)') || itemsContainer.querySelector('button:not(:disabled)') || nextButton;
      target.focus({ preventScroll: true });
      dialog.scrollTop = scrollTop;
    }
  };

  const syncFromStorage = () => {
    cart.replace(readStoredItems());
    render();
  };

  window.addEventListener("pageshow", syncFromStorage);
  window.addEventListener("storage", (event) => {
    if (event.key === STORAGE_KEY || event.key === null) syncFromStorage();
  });

  const reconcileCart = async ({ announce = false } = {}) => {
    if (reconcileInFlight) return { ready: false, changed: false };
    const currentItems = cart.snapshot().items;
    if (!currentItems.length) return { ready: false, changed: false };

    const requestedSignature = cartSignature(currentItems);
    reconcileInFlight = true;
    checkoutBlocked = true;
    render();
    try {
      const response = await fetch("/api/cart/reconcile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: currentItems.map(({ id, quantity }) => ({ id, quantity })),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "No fue posible verificar el carrito.");

      if (cartSignature(cart.snapshot().items) !== requestedSignature) {
        checkoutBlocked = false;
        render();
        return { ready: false, changed: false };
      }

      const storedById = new Map(currentItems.map((item) => [item.id, item]));
      const reconciledItems = result.items.map((item) => ({
        ...storedById.get(item.id),
        ...item,
        presentation: formatPresentation(item.presentation),
        displayName: item.name,
      }));
      const changed = result.invalidItemIds.length > 0 || reconciledItems.some((item) => {
        const stored = storedById.get(item.id);
        const storedPresentation = String(stored?.presentation || "").replace(/\s+/gu, "");
        const currentPresentation = String(item.presentation || "").replace(/\s+/gu, "");
        return !stored || stored.price !== item.price || storedPresentation !== currentPresentation ||
          (stored.displayName || stored.name) !== item.name;
      });

      cart.replace(reconciledItems);
      persist();
      checkoutBlocked = false;
      render();

      if (announce && result.invalidItemIds.length) {
        reviewRequired = true; showStep('cart');
        message.textContent = "Retiramos del carrito productos o presentaciones que ya no están disponibles. Revisa el resumen antes de pagar.";
      } else if (announce && changed) {
        reviewRequired = true; showStep('cart');
        message.textContent = "Actualizamos el carrito con los precios y presentaciones vigentes. Revisa el total antes de pagar.";
      }
      return { ready: reconciledItems.length > 0, changed };
    } catch (error) {
      checkoutBlocked = true;
      render();
      if (announce) message.textContent = error.message;
      return { ready: false, changed: false };
    } finally {
      reconcileInFlight = false;
      render();
    }
  };

  const openCart = () => {
    showStep('cart');
    dialog.showModal();
    document.body.classList.add("cart-open");
    reconcileCart({ announce: true });
  };
  nextButton.addEventListener('click', async () => {
    if (reconcileInFlight || checkoutInFlight) return;
    const reconciliation = await reconcileCart({ announce: true });
    if (!reconciliation.ready || reconciliation.changed) return;
    reviewRequired = false;
    message.textContent = '';
    showStep('delivery', true);
  });
  backButton.addEventListener('click', () => { if (!checkoutInFlight) showStep('cart', true); });
  for (const link of dialog.querySelectorAll('.cart-shopping-link')) link.addEventListener('click', () => dialog.close());
  openButtons.forEach((button) => button.addEventListener("click", openCart));
  closeButton.addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => document.body.classList.remove("cart-open"));
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });

  const feedbackTimers = new WeakMap();
  document.addEventListener("click", (event) => {
    const button = event.target.closest?.(".product-card__button[data-product-id]");
    if (!button) return;
    const feedbackTimer = feedbackTimers.get(button);
    cart.add({
      id: button.dataset.productId,
      name: button.dataset.productName,
      displayName: button.dataset.productDisplayName,
      presentation: button.dataset.productPresentation,
      price: Number(button.dataset.productPrice),
      image: button.dataset.productImage,
    });
    persist();
    render();
    window.clearTimeout(feedbackTimer);
    button.classList.add("is-added");
    button.textContent = "Agregado ✓";
    const nextFeedbackTimer = window.setTimeout(() => {
      button.classList.remove("is-added");
      button.textContent = button.dataset.addLabel || "Agregar";
    }, 1400);
    feedbackTimers.set(button, nextFeedbackTimer);
  });

  checkoutForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (checkoutInFlight || checkoutBlocked || reviewRequired || step !== 'delivery') return;
    if (!checkoutForm.reportValidity()) return;

    if (!cart.snapshot().items.length) return;
    checkoutInFlight = true;
    render();
    message.textContent = "Preparando el pago seguro…";

    const reconciliation = await reconcileCart({ announce: true });
    if (!reconciliation.ready || reconciliation.changed) {
      checkoutInFlight = false;
      render();
      return;
    }
    const state = cart.snapshot();

    const formData = new FormData(checkoutForm);
    let idempotencyKey = sessionStorage.getItem(CHECKOUT_KEY);
    if (!idempotencyKey) {
      idempotencyKey = crypto.randomUUID();
      sessionStorage.setItem(CHECKOUT_KEY, idempotencyKey);
    }
    try {
      const response = await fetch("/api/wompi/checkout", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({
          items: state.items.map(({ id, quantity, price }) => ({ id, quantity, price })),
          customer: Object.fromEntries(formData),
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 409) {
          reviewRequired = true;
          showStep('cart', true);
          await reconcileCart({ announce: true });
        }
        throw new Error(result.error || "No fue posible iniciar el pago.");
      }

      trackBeginCheckout({
        value: result.total,
        items: result.items.map(({ id, name, price, quantity }) => ({
          item_id: id,
          item_name: name,
          price,
          quantity,
        })),
      });
      const wompiForm = document.createElement("form");
      wompiForm.method = "GET";
      wompiForm.action = result.checkoutUrl;
      Object.entries(result.parameters).forEach(([name, value]) => {
        const input = document.createElement("input");
        input.type = "hidden";
        input.name = name;
        input.value = value;
        wompiForm.append(input);
      });
      document.body.append(wompiForm);
      sessionStorage.removeItem(CHECKOUT_KEY);
      wompiForm.submit();
    } catch (error) {
      message.textContent = error.message;
      checkoutInFlight = false;
      render();
    }
  });

  const transactionId = new URLSearchParams(location.search).get("id");
  if (transactionId && paymentStatus) {
    paymentStatus.hidden = false;
    paymentStatus.textContent = "Verificando el resultado del pago…";
    waitForPaymentStatus(transactionId)
      .then((result) => {
        if (result.status === "APPROVED") {
          paymentStatus.textContent = "Pago aprobado. Tu pedido quedó confirmado.";
          const marker = `nutoria_purchase_${result.id}`;
          if (!localStorage.getItem(marker)) {
            const state = cart.snapshot();
            trackCompletedPurchase({
              transactionId: result.id,
              value: result.amountInCents / 100,
              items: state.items.map(({ id, name, price, quantity }) => ({
                item_id: id,
                item_name: name,
                price,
                quantity,
              })),
            });
            localStorage.setItem(marker, "1");
          }
          cart.clear();
          persist();
          render();
        } else if (result.status === "PENDING") {
          paymentStatus.textContent = "El pago está pendiente de confirmación.";
        } else {
          paymentStatus.textContent = "El pago no fue aprobado. Puedes intentarlo nuevamente desde el carrito.";
        }
      })
      .catch(() => {
        paymentStatus.textContent = "No fue posible verificar el pago en este momento.";
      });
  }

  render();
  reconcileCart({ announce: true });
}

if (typeof document !== "undefined") initializeCart();
