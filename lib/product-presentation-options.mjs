export const productOptions = (product) => product.variants.length
  ? product.variants.map((variant) => ({
      id: variant.id === 'single' ? product.id : `${product.id}-${variant.id}`,
      presentation: variant.presentation,
      price: variant.price,
      status: product.status && product.status !== 'available' ? product.status : (variant.status || 'available'),
    }))
  : [{ id: product.id, presentation: product.presentation, price: product.price, status: product.status && product.status !== 'available' ? product.status : (product.singleStatus || 'available') }];

export function selectedOptionIndex(product, search = "") {
  const options = productOptions(product);
  const requestedId = new URLSearchParams(search).get("presentacion");
  const requested = options.findIndex((option) => option.id === requestedId);
  if (requested >= 0 && options[requested].status === 'available') return requested;
  const preferred = options.findIndex(({ presentation, status }) => status === 'available' && presentation.replace(/\s/g, "") === "250g");
  if (preferred >= 0) return preferred;
  const current = options.findIndex(({ presentation }) => presentation === product.presentation);
  if (current >= 0 && options[current].status === 'available') return current;
  const available = options.findIndex(option => option.status === 'available');
  if (available >= 0) return available;
  return current >= 0 ? current : 0;
}
