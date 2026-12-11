import test from 'node:test';
import assert from 'node:assert/strict';
import { removeProductOption } from '../admin/product-option-removal.mjs';
import { validateProduct, editOptions } from '../lib/catalog-store.mjs';
import { products } from '../data/products.mjs';
import { buildProductIndex, priceOrder } from '../lib/order-pricing.mjs';
const original = products.find(p => p.id === 'almendras');
const draft = () => ({ ...structuredClone(original), status:'available', imageMeta:original.images.map(src=>({src,alt:original.name})), options:editOptions(original) });

test('fila nueva incompleta se quita sin validación ni confirmación', () => {
  const d = draft(); d.options.push({id:'new',presentation:'',price:''});
  assert.equal(removeProductOption(d,original,4,()=>{throw Error('No debe confirmar');}),true);
  assert.equal(d.options.length,4);
});
test('fila guardada requiere confirmación; solo cambia borrador y permite cancelar', () => {
  const d=draft(), before=structuredClone(original);
  assert.equal(removeProductOption(d,original,1,()=>false),false); assert.equal(d.options.length,4);
  assert.equal(removeProductOption(d,original,1,()=>true),true); assert.equal(d.options.length,3);
  assert.deepEqual(original,before);
});
test('última fila permanece y servidor rechaza cero filas o precio inválido', () => {
  const d=draft(); d.options=d.options.slice(0,1);
  assert.equal(removeProductOption(d,original,0,()=>true),false);
  d.options=[]; assert.throws(()=>validateProduct(d,original),/al menos una/);
  d.options=[{id:'new',presentation:'Nueva',price:'',status:'available'}]; assert.throws(()=>validateProduct(d,original));
});
test('retirada bloquea carrito antiguo, conserva otras variantes y no permite reutilizar ID', () => {
  const d=draft(); d.options=d.options.filter(o=>o.id!=='250g');
  const saved=validateProduct(d,original), index=buildProductIndex([saved]);
  assert.ok(saved.retiredVariantIds.includes('250g'));
  assert.throws(()=>priceOrder([{id:'almendras-250g',price:20000,quantity:1}],index,true),e=>e.status===409);
  assert.ok(priceOrder([{id:'almendras-125g',price:10000,quantity:1}],index,true).total>0);
  const next={...saved,options:editOptions(saved)};next.options.push({id:'250g',presentation:'Nueva',price:10,status:'available'});
  assert.throws(()=>validateProduct(next,saved),/retirada/);
});
test('retirar presentación única anterior al añadir otra no reasigna el ID de carritos antiguos', () => {
  const p=products.find(p=>!p.variants.length), d={...structuredClone(p),status:'available',imageMeta:p.images.map(src=>({src,alt:p.name})),options:[{id:'new-250g',presentation:'250 g',price:12345,status:'available'}]};
  const saved=validateProduct(d,p);assert.equal(saved.variants[0].id,'new-250g');
  assert.equal(buildProductIndex([saved]).has(p.id),false);
});
