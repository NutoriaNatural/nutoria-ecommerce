// The static module is a seed/build fixture only. Browsers never fall back to it.
export { PRODUCT_CATEGORIES } from './data/products.mjs';
let current;
if (typeof document === 'undefined') {
  current = (await import('./data/products.mjs')).products;
} else {
  const response = await fetch('/api/catalog', { cache: 'no-store' });
  if (!response.ok) throw new Error('No se pudo consultar el catálogo vigente.');
  current = (await response.json()).products;
}
export const products = current;
