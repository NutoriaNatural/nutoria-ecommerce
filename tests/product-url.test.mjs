import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { slugFromProductName, updateProductName } from '../admin/product-url.mjs';
import { validateProduct, editOptions } from '../lib/catalog-store.mjs';
import { products } from '../data/products.mjs';

test('URL automática sin tildes, espacios ni guiones duplicados', () => {
  assert.equal(slugFromProductName('  Piñón & Ajonjolí NEGRO  '),'pinon-ajonjoli-negro');
  assert.equal(slugFromProductName('Maca Negra, Roja, Shihua y Amarilla'),'maca-negra-roja-shihua-y-amarilla');
  assert.equal(slugFromProductName('ÁÉÍÓÚ ü ñ 250 g'),'aeiou-u-n-250-g');
  assert.equal(slugFromProductName('---'),'');
  assert.ok(slugFromProductName('nombre '.repeat(100)).length<=100);
});
test('una URL personalizada no se sobrescribe al continuar editando el nombre', () => {
  const draft={name:'',slug:''};updateProductName(draft,'Ajonjolí Negro');assert.equal(draft.slug,'ajonjoli-negro');
  draft.slug='semilla-especial';updateProductName(draft,'Ajonjolí negro natural',{urlEdited:true});assert.equal(draft.slug,'semilla-especial');
  updateProductName(draft,'Nombre modificado',{existing:true});assert.equal(draft.slug,'semilla-especial');
});
test('el servidor mantiene ID y URL existentes incluso al recibir otra URL al renombrar', () => {
  const original=products.find(p=>p.id==='almendras');
  const draft={...structuredClone(original),name:'Almendras nombre editado',slug:'otra-url',status:'available',imageMeta:original.images.map(src=>({src,alt:original.name})),options:editOptions(original)};
  const saved=validateProduct(draft,original);assert.equal(saved.slug,original.slug);assert.equal(saved.id,original.id);assert.equal(saved.detailPath,original.detailPath);
});
test('Sin imagen es un recuadro de texto, no un favicon ampliado', () => {
  const script=readFileSync(new URL('../admin/products.mjs',import.meta.url),'utf8'),css=readFileSync(new URL('../admin/products.css',import.meta.url),'utf8');
  assert.ok(script.includes("node('div', 'Sin imagen', 'product-editor-placeholder')"));assert.ok(!script.includes('/assets/icons/favicon-32x32.png'));
  assert.match(css,/\.product-editor-placeholder\s*\{[^}]*align-items:center;[^}]*justify-content:center/);
});
