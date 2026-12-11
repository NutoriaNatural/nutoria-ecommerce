const groupThousands = value => String(value).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
export function parsePrice(value) {
  const raw = String(value).replace(/^\s*\$\s*/, '').trim();
  if (!raw) return '';
  if (!/^\d+(?:\.\d{3})*$/.test(raw)) return raw;
  return Number(raw.replaceAll('.', ''));
}
export function formatPrice(value) {
  const price = parsePrice(value);
  return typeof price === 'number' && Number.isSafeInteger(price) ? groupThousands(price) : String(value ?? '');
}
export function formatPresentation(value) {
  return String(value ?? '').replace(/^(\d+(?:\.\d{3})*)\s*g$/i, (_, digits) => `${groupThousands(digits.replaceAll('.', ''))} g`);
}
// Never rewrite during input: deletion, insertion and caret stay native.
export function bindFormattedField(control, { format, update, validate = () => '' }) {
  control.dataset.editorFormatted = 'true';
  control.addEventListener('input', () => { update(control.value); control.setCustomValidity(validate(control.value)); });
  control.addEventListener('blur', () => { control.value = format(control.value); });
}
