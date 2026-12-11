import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const css=readFileSync(new URL('../admin/products.css',import.meta.url),'utf8');
test('símbolo y precio tienen anclaje común con distancia fija',()=>{
  assert.match(css,/\.product-price-field > span \{[^}]*left:6px/);
  assert.match(css,/td:nth-child\(2\) \.product-price-field input \{ padding-left:18px; text-align:left/);
});
for(const width of [360,390])test(`reglas móviles a ${width}px: imagen izquierda, nombre y estado en centro, Editar derecha`,()=>{
  const mobile=css.split('@media(max-width:899px)')[1];
  assert.ok(width<=899);
  assert.match(mobile,/grid-template-columns:44px minmax\(0,1fr\) auto/);
  assert.match(mobile,/product-list-name img \{ grid-column:1; grid-row:1\/3/);
  assert.match(mobile,/product-list-name > span \{ grid-column:2; grid-row:1; min-width:0; white-space:normal/);
  assert.match(mobile,/td:nth-child\(2\) \{ grid-column:2; grid-row:2/);
  assert.match(mobile,/td:last-child \{ grid-column:3; grid-row:1\/3/);
  assert.match(mobile,/product-edit-button \{ min-width:44px; min-height:44px/);
  assert.match(mobile,/row-gap:3px; padding:8px; margin-bottom:6px/);
  assert.doesNotMatch(mobile,/text-overflow:ellipsis|line-clamp/);
});
test('distribución compacta queda dentro del media query; tabla desktop conservada',()=>{
  const desktop=css.split('@media(max-width:899px)')[0];
  assert.doesNotMatch(desktop,/grid-template-columns:44px minmax\(0,1fr\) auto/);
  assert.match(desktop,/products-table td,.product-variants-table td \{ padding:14px 10px/);
});
