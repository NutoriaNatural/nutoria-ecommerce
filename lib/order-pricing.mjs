import { products } from "../data/products.mjs";

const MAX_ITEMS = 50;
const MAX_QUANTITY = 100;

const indexedProduct = (productId, product, presentation, price, status) => [
  productId,
  { productId, name: product.name, presentation, price, status: product.status && product.status !== 'available' ? product.status : (status || 'available') },
];

export const buildProductIndex = catalog => new Map(catalog.flatMap((product) => {
  if (product.variants.length) {
    return product.variants.flatMap((variant) => [
      indexedProduct(variant.id === 'single' ? product.id : `${product.id}-${variant.id}`, product, variant.presentation, variant.price, variant.status),
      indexedProduct(variant.id === 'single' ? product.legacyId : `${product.legacyId}-${variant.id}`, product, variant.presentation, variant.price, variant.status),
    ]);
  }

  if (!Number.isInteger(product.price) || product.price <= 0) return [];
  return [
    indexedProduct(product.id, product, product.presentation, product.price, product.singleStatus),
    indexedProduct(product.legacyId, product, product.presentation, product.price, product.singleStatus),
  ];
}));
export const productIndex = buildProductIndex(products);

export function shippingFor(subtotal) {
  if (subtotal <= 0) return 0;
  if (subtotal < 100000) return 16000;
  if (subtotal < 200000) return 12000;
  if (subtotal < 300000) return 8000;
  return 0;
}

export function priceOrder(requestedItems, index = productIndex, requirePrices = false) {
  if (!Array.isArray(requestedItems) || !requestedItems.length || requestedItems.length > MAX_ITEMS) {
    throw new TypeError("El carrito está vacío o contiene demasiados productos.");
  }

  let subtotal = 0;
  const items = requestedItems.map((requestedItem) => {
    const product = index.get(requestedItem?.id);
    const quantity = Number(requestedItem?.quantity);
    if (!product && requirePrices) throw Object.assign(new Error('La presentación ya no está disponible. Abre el carrito y revisa los datos actualizados antes de pagar.'), { code: 'CATALOG_CHANGED', status: 409 });
    if (!product || !Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
      throw new TypeError("El carrito contiene un producto o una cantidad inválida.");
    }
    if (product.status !== 'available' || (requirePrices && requestedItem.price !== product.price)) {
      throw Object.assign(new Error('El precio o la disponibilidad cambió. Abre el carrito y revisa los datos actualizados antes de pagar.'), { code: 'CATALOG_CHANGED', status: 409 });
    }

    const lineTotal = product.price * quantity;
    subtotal += lineTotal;
    const { status, ...pricedProduct } = product;
    return { ...pricedProduct, quantity, lineTotal };
  });

  if (!Number.isSafeInteger(subtotal) || subtotal <= 0) {
    throw new TypeError("No fue posible calcular el subtotal del pedido.");
  }

  const shipping = shippingFor(subtotal);
  return { items, subtotal, shipping, total: subtotal + shipping };
}

export function reconcileOrderItems(requestedItems, index = productIndex) {
  if (!Array.isArray(requestedItems) || requestedItems.length > MAX_ITEMS) {
    throw new TypeError("El carrito contiene demasiados productos.");
  }

  const validItems = [];
  const invalidItemIds = [];
  for (const requestedItem of requestedItems) {
    const id = typeof requestedItem?.id === "string" ? requestedItem.id : "";
    const quantity = Number(requestedItem?.quantity);
    if (!index.has(id) || index.get(id).status !== 'available' || !Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
      invalidItemIds.push(id);
      continue;
    }
    validItems.push({ id, quantity });
  }

  if (!validItems.length) {
    return { items: [], invalidItemIds, subtotal: 0, shipping: 0, total: 0 };
  }

  const priced = priceOrder(validItems, index);
  return {
    ...priced,
    items: priced.items.map((item, index) => ({
      id: validItems[index].id,
      name: item.name,
      presentation: item.presentation,
      price: item.price,
      quantity: item.quantity,
    })),
    invalidItemIds,
  };
}
