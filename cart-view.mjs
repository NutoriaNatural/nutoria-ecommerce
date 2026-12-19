import { departments } from './data/colombia-locations.mjs';

export const truckIcon = '<svg viewBox="0 0 32 24" aria-hidden="true" focusable="false"><path d="M2 3h17v14H2zM19 8h6l5 6v3H19M8 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm16 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z"/></svg>';
const deliveryNote = `<div class="cart-delivery-note">${truckIcon}<div><strong>Entrega estimada: de 1 a 4 días hábiles.</strong><span>Desde la confirmación del pago.</span></div></div>`;

export function cityNames(region) {
  return departments.find(department => department.name === region)?.cities.map(city => city.name) || [];
}

export function mountCartView(dialog) {
  if (!document.querySelector('[data-cart-redesign-style]')) {
    const stylesheet = document.createElement('link'); stylesheet.rel = 'stylesheet'; stylesheet.href = '/cart-redesign.css'; stylesheet.dataset.cartRedesignStyle = '';
    document.head.append(stylesheet);
  }
  const form = dialog.querySelector('[data-checkout-form]');
  if (!form) return null;
  const labels = new Map([...form.querySelectorAll('label')].map(label => [label.querySelector('input,select')?.name, label]));
  const pay = form.querySelector('[data-checkout-button]'), message = form.querySelector('[data-checkout-message]');
  const root = document.createElement('div');
  root.className = 'cart-flow';
  // Constant UI markup only. Product names and customer data are never inserted as HTML.
  root.innerHTML = `
    <div class="cart-dialog__header"><h2 id="cart-title" tabindex="-1">Tu carrito</h2><button class="cart-dialog__close" type="button" aria-label="Cerrar carrito">×</button></div>
    <button class="cart-back" data-cart-back type="button" hidden>← Volver al carrito</button>
    <ol class="cart-stepper" aria-label="Pasos de compra" hidden>
      <li data-step="cart"><span class="cart-stepper__number">1</span><span>Carrito</span></li>
      <li class="cart-stepper__line" aria-hidden="true"></li>
      <li data-step="delivery"><span class="cart-stepper__number">2</span><span>Entrega y pago</span></li>
    </ol>
    <section class="cart-empty-state" data-cart-empty>
      <svg class="cart-empty-icon" viewBox="0 0 180 170" aria-hidden="true" focusable="false"><ellipse cx="90" cy="150" rx="60" ry="8" fill="#dfe3c9" stroke="none"/><path d="M56 53v-9a34 34 0 0 1 68 0v9M46 53h88l9 85a12 12 0 0 1-12 13H49a12 12 0 0 1-12-13zM72 125c-3-30 14-42 41-44-1 26-12 42-36 41M70 132l35-42"/><path class="cart-empty-icon__gold" d="m134 24 4-13m8 23 11-10m-7 24 14-4"/></svg>
      <h3>Tu carrito está vacío</h3><p>Encuentra tus favoritos y empieza tu compra.</p>
      <a class="cart-gold-button" href="/todos-los-productos/">Explorar productos</a>
    </section>
    <div class="cart-layout" data-cart-content hidden>
      <section class="cart-products" data-cart-products aria-label="Productos del carrito">
        <div class="cart-table-heading" aria-hidden="true"><span>Producto</span><span>Presentación</span><span>Cantidad</span><span>Subtotal</span><span></span></div>
        <div class="cart-items" aria-live="polite"></div>
        <a class="cart-shopping-link cart-shopping-link--desktop" href="/todos-los-productos/">← Seguir comprando</a>
      </section>
      <div data-cart-form-slot hidden></div>
      <aside class="cart-aside" aria-label="Resumen de tu compra">
        <h3 class="cart-aside__title">Resumen de tu compra</h3>
        <div class="cart-checkout-lines" data-cart-checkout-lines hidden></div>
        <dl class="cart-summary"><div><dt>Subtotal</dt><dd data-cart-subtotal></dd></div><div><dt>Envío</dt><dd data-cart-shipping></dd></div><div><dt>Total<span class="cart-total-label"> a pagar</span></dt><dd data-cart-total></dd></div></dl>
        <div class="shipping-note"><p class="shipping-note__primary" data-shipping-message aria-live="polite"></p><div class="shipping-progress" role="progressbar" aria-label="Progreso hacia el próximo beneficio de envío" aria-valuemin="0" aria-valuemax="100"><span data-shipping-fill></span></div></div>
        ${deliveryNote}
        <button class="cart-gold-button" data-cart-next type="button">Continuar con la entrega</button>
        <div class="cart-payment-actions" data-cart-payment-actions hidden><p class="cart-payment-safe"><svg viewBox="0 0 20 22" aria-hidden="true"><path d="M5 9V6a5 5 0 0 1 10 0v3M2 9h16v12H2zM10 14v3"/></svg>Pago seguro con Wompi</p></div>
        <a class="cart-shopping-link cart-shopping-link--mobile" href="/todos-los-productos/">Seguir comprando</a>
      </aside>
    </div>`;
  form.id = 'nutoria-checkout-form';
  form.replaceChildren();
  const makeCard = (title, names) => {
    const card = document.createElement('fieldset'); card.className = 'checkout-card';
    const heading = document.createElement('legend'); heading.textContent = title; card.append(heading);
    const fields = document.createElement('div'); fields.className = 'checkout-fields';
    for (const name of names) {
      const label = labels.get(name);
      if (label) { label.dataset.checkoutField = name; fields.append(label); }
    }
    card.append(fields); form.append(card);
  };
  makeCard('Datos de contacto', ['name', 'email', 'phone', 'documentNumber']);
  makeCard('Dirección de entrega', ['region', 'city', 'address', 'addressDetail']);
  const regionInput = form.querySelector('[name=region]'), cityInput = form.querySelector('[name=city]');
  const selectFrom = (input, placeholder) => {
    const select = document.createElement('select');
    select.name = input.name; select.autocomplete = input.autocomplete; select.required = input.required;
    const first = document.createElement('option'); first.value = ''; first.textContent = placeholder; select.append(first);
    input.replaceWith(select); return select;
  };
  const region = selectFrom(regionInput, 'Selecciona un departamento');
  const city = selectFrom(cityInput, 'Selecciona una ciudad o municipio');
  for (const department of departments) region.add(new Option(department.name, department.name));
  const fillCities = (selected = '') => {
    city.replaceChildren(new Option('Selecciona una ciudad o municipio', ''));
    for (const name of cityNames(region.value)) city.add(new Option(name, name));
    city.value = cityNames(region.value).includes(selected) ? selected : '';
    city.disabled = !region.value;
  };
  region.value = departments.some(d => d.name === regionInput.value) ? regionInput.value : '';
  fillCities(cityInput.value);
  region.addEventListener('change', () => fillCities());
  const documentInput = form.querySelector('[name=documentNumber]'); documentInput.inputMode = 'numeric';
  const addressLabel = labels.get('address')?.querySelector('span');
  if (addressLabel) { addressLabel.firstChild.textContent = 'Dirección '; }
  form.classList.add('checkout-form--steps');
  root.querySelector('[data-cart-form-slot]').append(form);
  pay.setAttribute('form', form.id);
  const paymentActions = root.querySelector('[data-cart-payment-actions]'); paymentActions.prepend(pay);
  if (message) { message.tabIndex = -1; root.querySelector('.cart-stepper').after(message); }
  dialog.replaceChildren(root); dialog.classList.add('cart-dialog--steps');
  return {
    form,
    showStep(step, empty) {
      dialog.dataset.cartStep = step; dialog.classList.toggle('is-empty', empty);
      root.querySelector('[data-cart-empty]').hidden = !empty;
      root.querySelector('[data-cart-content]').hidden = empty;
      root.querySelector('.cart-stepper').hidden = empty;
      root.querySelector('[data-cart-products]').hidden = step !== 'cart';
      root.querySelector('[data-cart-form-slot]').hidden = step !== 'delivery';
      root.querySelector('[data-cart-back]').hidden = empty || step !== 'delivery';
      root.querySelector('[data-cart-next]').hidden = step !== 'cart';
      paymentActions.hidden = step !== 'delivery';
      root.querySelector('[data-cart-checkout-lines]').hidden = step !== 'delivery';
      root.querySelector('.shipping-note').hidden = step !== 'cart';
      root.querySelector('.cart-shopping-link--mobile').hidden = step !== 'cart';
      root.querySelector('#cart-title').textContent = step === 'delivery' && !empty ? 'Entrega y pago' : 'Tu carrito';
      for (const li of root.querySelectorAll('[data-step]')) {
        li.classList.toggle('is-active', li.dataset.step === step);
        if (li.dataset.step === step) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
      }
    },
    focusHeading() { root.querySelector('#cart-title').focus({ preventScroll: true }); dialog.scrollTop = 0; },
  };
}
