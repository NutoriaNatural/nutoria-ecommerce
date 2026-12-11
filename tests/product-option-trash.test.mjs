import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
test('papelera accesible a la derecha, compacta y con área táctil 44px', () => {
  const js=readFileSync(new URL('../admin/products.mjs',import.meta.url),'utf8');
  const css=readFileSync(new URL('../admin/products.css',import.meta.url),'utf8');
  assert.match(js,/remove\.setAttribute\('aria-label', 'Quitar presentación'\)/);
  assert.match(js,/row\.append\(a, b, c, actions\)/);
  assert.match(js,/remove\.disabled = draft\.options\.length <= 1/);
  assert.match(js,/removeProductOption\(draft, original, index/);
  assert.match(js,/icon\.setAttribute\('aria-hidden', 'true'\)/);
  assert.match(css,/width:44px; height:44px; min-width:44px; min-height:44px/);
  assert.match(css,/\.product-option-remove svg \{ width:20px; height:20px/);
  assert.doesNotMatch(js,/button\('Quitar presentación'/);
});
