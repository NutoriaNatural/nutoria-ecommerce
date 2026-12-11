import test from 'node:test';
import assert from 'node:assert/strict';
import { formatPrice, parsePrice, formatPresentation, bindFormattedField } from '../admin/product-field-format.mjs';
import { validateProduct, editOptions, saveProduct, readCatalog } from '../lib/catalog-store.mjs';
import { products } from '../data/products.mjs';

test('precios COP con puntos y borrado completo sin convertir vacío en cero', () => {
  for (const n of [1,10100,99900,100000000]) { assert.equal(parsePrice(formatPrice(n)),n); }
  assert.equal(formatPrice(10100),'10.100'); assert.equal(parsePrice('$ 10.100'),10100);
  assert.equal(parsePrice(''),''); assert.equal(formatPrice(''),''); assert.equal(parsePrice('1,5'),'1,5');
});
test('gramajes se formatean sin tocar nombres de otras presentaciones', () => {
  assert.equal(formatPresentation('1000 g'),'1.000 g'); assert.equal(formatPresentation('1000g'),'1.000 g');
  assert.equal(formatPresentation('1.000 g'),'1.000 g'); assert.equal(formatPresentation('250 g'),'250 g');
  assert.equal(formatPresentation('Caja x 30 unidades'),'Caja x 30 unidades');
});
test('escribir y borrar no reescribe valor ni cursor; solo blur aplica separadores', () => {
  const handlers={}, c={value:'10100',selectionStart:3,selectionEnd:3,dataset:{},addEventListener(k,v){handlers[k]=v;},setCustomValidity(v){this.error=v;}};
  let stored;
  bindFormattedField(c,{format:formatPrice,update:v=>stored=parsePrice(v)});
  handlers.input(); assert.equal(c.value,'10100');assert.equal(c.selectionStart,3);assert.equal(stored,10100);
  handlers.blur();assert.equal(c.value,'10.100');
  c.value='';handlers.input();assert.equal(stored,'');assert.equal(c.value,'');handlers.blur();assert.equal(c.value,'');
});
test('formato visual no altera IDs, nombres internos ni precios existentes', () => {
  const original=products.find(p=>p.id==='almendras');
  const d={...structuredClone(original),status:'available',imageMeta:original.images.map(src=>({src,alt:original.name})),options:editOptions(original)};
  d.options.forEach(o=>{formatPresentation(o.presentation);o.price=parsePrice(formatPrice(o.price));});
  const saved=validateProduct(d,original);
  assert.deepEqual(saved.variants.map(({status,...v})=>v),original.variants);
});
test('guardar y recargar PostgreSQL aislado conserva precio numérico y formato de visualización', async () => {
  const {PGlite}=await import('file:///C:/Users/Karina/.codex/visualizations/2026/09/13/01a09c74-7d50-74d3-9bec-eeaf6ca19bd4/nutoria-local-pg-tools/node_modules/@electric-sql/pglite/dist/index.js');
  const engine=new PGlite();
  const database={async query(sql,params){if(sql.includes('pg_advisory_xact_lock'))return {rows:[]};return engine.query(sql,params);},async connect(){return {query:this.query.bind(this),release(){}};}};
  try {
    await engine.exec('CREATE TABLE catalog_products(id text PRIMARY KEY,slug text UNIQUE,payload jsonb,position integer,version integer DEFAULT 1,updated_at timestamptz DEFAULT now());');
    const original=products.find(p=>p.id==='almendras');
    const d={slug:'formato-ficticio',name:'Producto ficticio',category:original.category,status:'hidden',shortDescription:'',description:'',productInfo:[],highlights:[],imageMeta:original.images.map(src=>({src,alt:'Prueba'})),options:[{id:'single',presentation:'1000 g',price:parsePrice('10.100'),status:'available'}]};
    let saved=await saveProduct(d,database);
    saved=await saveProduct({...saved,options:editOptions(saved).map(o=>({...o,price:parsePrice('20.200')}))},database);
    const p=(await readCatalog(database))[0];assert.equal(p.price,20200);assert.equal(typeof p.price,'number');
    assert.equal(formatPrice(p.price),'20.200');assert.equal(formatPresentation(p.presentation),'1.000 g');
    assert.equal(p.presentation,'1000 g');assert.equal(p.id,'formato-ficticio');
  } finally {await engine.close();}
});
