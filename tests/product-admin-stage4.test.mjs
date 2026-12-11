import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { products } from '../data/products.mjs';
import { validateProduct, editOptions, readCatalog, saveProduct, storeImage, initializeCatalog } from '../lib/catalog-store.mjs';
import { buildProductIndex, priceOrder, reconcileOrderItems } from '../lib/order-pricing.mjs';
import { productOptions, selectedOptionIndex } from '../lib/product-presentation-options.mjs';
import { structuredDataForProduct } from '../lib/product-page-template.mjs';
import { createAdminSession, ADMIN_COOKIE } from '../lib/admin-auth.mjs';
import { catalogHandler } from '../lib/catalog-http.mjs';
import { realNotificationsAllowed } from '../lib/runtime-environment.mjs';
const fixture = p => ({ ...structuredClone(p), status: 'available', singleStatus: 'available', imageMeta: p.images.map(src => ({ src, alt: p.name })), options: editOptions(p) });

test('los 74 productos conservan íntegros contenidos, imágenes e identificadores al adaptar el editor', () => {
  for (const original of products) {
    const saved = validateProduct(fixture(original), original);
    for (const key of ['id','slug','legacyId','detailPath','name','category','shortDescription','description','productInfo','highlights','composition','images']) assert.deepEqual(saved[key], original[key], original.id + ':' + key);
    assert.deepEqual(saved.variants.map(({status,...v})=>v), original.variants);
  }
});
test('contenido separado, sin convertir texto en HTML ni generar propiedades', () => {
  const p = products.find(p => p.id === 'almendras'), d = fixture(p);
  d.shortDescription = 'Resumen\n\nSegundo párrafo.'; d.description = 'Descripción ampliada'; d.productInfo = [{ label:'Conservación',value:'Recipiente cerrado' }]; d.highlights = ['Propiedad original editada'];
  const saved = validateProduct(d,p); assert.equal(saved.shortDescription,d.shortDescription); assert.equal(saved.description,d.description); assert.deepEqual(saved.productInfo,d.productInfo); assert.deepEqual(saved.highlights,d.highlights);
  assert.equal(structuredDataForProduct(saved)['@graph'][0].description,d.shortDescription);
});
test('validación de precios, IDs, formatos y estados; sin eliminación de variantes históricas', () => {
  const p = products.find(p => p.id === 'almendras');
  for (const mutate of [d=>{d.options[0].price=-1;},d=>{d.options.shift();},d=>{d.options[0].id='otro';},d=>{d.status='invalid';},d=>{d.imageMeta[0].src='https://evil.invalid/x.svg';},d=>{d.imageMeta=[];}]) {
    const d=fixture(p);mutate(d);assert.throws(()=>validateProduct(d,p));
  }
});
test('250 g disponible se preselecciona; una variante agotada no bloquea las demás; prevalece producto', () => {
  const p=validateProduct(fixture(products.find(p=>p.id==='almendras')),products.find(p=>p.id==='almendras'));
  p.variants[1].status='sold_out'; assert.equal(selectedOptionIndex(p),0);
  let index=buildProductIndex([p]);assert.equal(priceOrder([{id:'almendras-125g',quantity:1,price:10000}],index,true).subtotal,10000);
  assert.throws(()=>priceOrder([{id:'almendras-250g',quantity:1,price:20000}],index,true),e=>e.code==='CATALOG_CHANGED');
  p.status='sold_out';assert.ok(productOptions(p).every(v=>v.status==='sold_out'));index=buildProductIndex([p]);assert.equal(reconcileOrderItems([{id:'almendras-125g',quantity:1}],index).items.length,0);
});
test('carritos antiguos: precio cambiado, agotado y oculto bloquean pago antes de crear pedido', () => {
  const p=fixture(products.find(p=>p.id==='almendras'));p.variants=p.options.map(o=>({...o}));p.variants[1].price=21000;
  let index=buildProductIndex([p]);assert.throws(()=>priceOrder([{id:'almendras-250g',quantity:1,price:20000}],index,true),e=>e.status===409);
  assert.equal(reconcileOrderItems([{id:'almendras-250g',quantity:2}],index).subtotal,42000);
  for(const state of ['sold_out','hidden']) {p.status=state;index=buildProductIndex([p]);assert.equal(reconcileOrderItems([{id:'almendras-250g',quantity:1}],index).items.length,0);assert.throws(()=>priceOrder([{id:'almendras-250g',quantity:1,price:21000}],index,true));}
});

test('agregar presentación a un producto de presentación única conserva el ID comprado históricamente', () => {
  const original=products.find(p=>p.id==='7-colagenos'),draft=fixture(original);
  draft.options.push({id:'test-250g',presentation:'250 g',price:23000,status:'available'});
  const edited=validateProduct(draft,original),index=buildProductIndex([edited]);
  assert.equal(productOptions(edited)[0].id,original.id);
  assert.equal(priceOrder([{id:original.id,price:original.price,quantity:1}],index,true).items[0].presentation,original.presentation);
  assert.equal(priceOrder([{id:original.legacyId,price:original.price,quantity:1}],index,true).subtotal,original.price);
  assert.equal(productOptions(edited)[selectedOptionIndex(edited)].presentation,'250 g');
});
test('persistencia local PostgreSQL, API autenticada, HTML inicial, imágenes y bloqueo de comunicaciones', async () => {
  const {PGlite}=await import('file:///C:/Users/Karina/.codex/visualizations/2026/09/13/01a09c74-7d50-74d3-9bec-eeaf6ca19bd4/nutoria-local-pg-tools/node_modules/@electric-sql/pglite/dist/index.js');
  const engine = new PGlite();
  const queries=[];
  // Only identity and advisory locking are simulated; persistence uses local PostgreSQL.
  // This is NOT a Neon identity or concurrency validation.
  const database={async query(sql,values){queries.push(sql);if(sql.includes('pg_advisory_xact_lock'))return{rows:[]};if(sql.startsWith('SELECT current_database() AS database'))return{rows:[{database:'neondb',branch:'br-withered-mud-aw0qbr2i'}]};const r=await engine.query(sql,values);return{...r,rowCount:r.affectedRows??r.rows.length};},async connect(){return{query:this.query.bind(this),release(){}};}};
  const env={...process.env};
  try {
    await engine.exec("CREATE TABLE schema_migrations(name text PRIMARY KEY); SET neon.branch_id='br-withered-mud-aw0qbr2i';");
    process.env.NUTORIA_RUNTIME_ENV='preview'; process.env.VERCEL_ENV='preview';
    const sql=readFileSync(new URL('../docs/008_product_administration_preview.sql',import.meta.url),'utf8').replace("current_database() IS DISTINCT FROM 'neondb'", "current_database() IS DISTINCT FROM 'postgres'");await engine.exec(sql);
    // Real CHECK enforcement, not just validation in JavaScript.
    const validPayload={id:'check-fixture',slug:'check-fixture',status:'available'};
    const invalidPayloads=[null,[],{},...['id','slug','status'].flatMap(key=>{
      const missing={...validPayload};delete missing[key];return[missing,{...validPayload,[key]:null}];
    }),{...validPayload,id:'wrong'},{...validPayload,slug:'wrong'},{...validPayload,status:'other'}];
    for(const payload of invalidPayloads) await assert.rejects(database.query('INSERT INTO catalog_products(id,slug,payload) VALUES($1,$2,$3::jsonb)',['check-fixture','check-fixture',JSON.stringify(payload)]),e=>e.code==='23514');
    let inserts=0;
    const failAt37={async connect(){const c=await database.connect();return{...c,async query(sql,values){if(sql.startsWith('INSERT INTO public.catalog_products')&&++inserts===37)throw new Error('Fallo ficticio de inserción');return c.query(sql,values);}};}};
    await assert.rejects(initializeCatalog(failAt37),/Fallo ficticio/);
    assert.equal((await database.query('SELECT count(*)::integer AS count FROM catalog_products')).rows[0].count,0);
    const failedVerification={async connect(){const c=await database.connect();return{...c,async query(sql,values){const result=await c.query(sql,values);if(sql.startsWith('SELECT id,slug,payload,position'))result.rows[0].payload.name='Contenido ficticio incorrecto';return result;}};}};
    await assert.rejects(initializeCatalog(failedVerification),/verificación completa/);
    assert.equal((await database.query('SELECT count(*)::integer AS count FROM catalog_products')).rows[0].count,0);
    assert.deepEqual(await initializeCatalog(database),{imported:74,verified:true});
    await assert.rejects(initializeCatalog(database),e=>e.status===409);
    assert.equal((await readCatalog(database)).length,74);
    let all=await readCatalog(database),p=all.find(p=>p.id==='almendras');const d={...structuredClone(p),options:editOptions(p)};
    d.shortDescription='Resumen ficticio\n\nSegundo párrafo';d.description='Descripción ficticia';d.productInfo=[{label:'Conservación',value:'Dato ficticio'}];d.highlights=['Texto ficticio'];d.options[1].price=21000;
    const saved=await saveProduct(d,database);assert.equal(saved.version,2);
    p=(await readCatalog(database)).find(p=>p.id==='almendras');assert.equal(p.shortDescription,d.shortDescription);assert.equal(p.description,d.description);assert.deepEqual(p.productInfo,d.productInfo);assert.deepEqual(p.highlights,d.highlights);assert.equal(p.variants[1].price,21000);
    await assert.rejects(saveProduct(d,database),e=>e.status===409);
    const {default:sharp}=await import('sharp');const bytes=await sharp({create:{width:7,height:9,channels:4,background:{r:40,g:70,b:30,alpha:0}}}).png().toBuffer();
    const image=await storeImage({data:bytes.toString('base64')},database);const stored=(await engine.query('SELECT bytes,width,height FROM catalog_images')).rows[0];assert.deepEqual(Buffer.from(stored.bytes),bytes);assert.equal(stored.height,9);
    await assert.rejects(storeImage({data:Buffer.from('<svg></svg>').toString('base64')},database));
    await assert.rejects(storeImage({data:'A'.repeat(2800001)},database));
    const withImage={...p,options:editOptions(p),imageMeta:[{src:image.src,alt:'Alt ficticio'},...p.imageMeta]};await saveProduct(withImage,database);
    const current=(await readCatalog(database)).find(p=>p.id==='almendras');assert.equal(current.image,image.src);assert.equal(current.imageMeta[0].alt,'Alt ficticio');
    process.env.NUTORIA_RUNTIME_ENV='preview';process.env.VERCEL_ENV='preview';process.env.ADMIN_PASSWORD='isolated-test-password';process.env.ADMIN_SESSION_SECRET='isolated-test-secret-000000000000000000000';
    assert.equal(realNotificationsAllowed(),false);
    const cookie=`${ADMIN_COOKIE}=${createAdminSession()}`;
    const call=async(query,method='GET',body,authenticated=true)=>{const response={headers:{},statusCode:0,setHeader(k,v){this.headers[k]=v;return this;},status(n){this.statusCode=n;return this;},json(value){this.body=value;return this;},send(value){this.body=value;return this;},end(){return this;}};await catalogHandler({method,query,body,headers:{cookie:authenticated?cookie:'',origin:'https://test.invalid',host:'test.invalid','content-type':'application/json'}},response,database);return response;};
    assert.equal((await call({resource:'admin-products'},'GET',null,false)).statusCode,401);
    assert.equal((await call({resource:'admin-products',q:'almendras'})).body.total,2);
    const html=await call({resource:'product-page',slug:'almendras'});assert.equal(html.statusCode,200);assert.ok(html.body.includes('Resumen ficticio'));assert.ok(html.body.includes('Alt ficticio')||html.body.includes('imageMeta'));assert.ok(html.body.includes('21000'));
    for(const category of ['', 'frutos-secos-y-mas','semillas','deshidratados','suplementos-y-alimentos-naturales']) {const r=await call({resource:'catalog-page',category});assert.equal(r.statusCode,200);assert.ok(r.body.includes('class="product-card"'));}
    const newDraft={...fixture(products[0]),id:undefined,slug:'producto-ficticio-etapa4',name:'Producto ficticio etapa 4',options:[{id:'single',presentation:'250 g',price:12345,status:'available'}]};
    const added=await call({resource:'admin-products'},'PUT',newDraft);assert.equal(added.statusCode,200);assert.equal((await readCatalog(database)).length,75);
    const hidden={...added.body.product,options:editOptions(added.body.product),status:'hidden'};await call({resource:'admin-products'},'PUT',hidden);
    assert.equal((await call({resource:'product-page',slug:newDraft.slug})).statusCode,404);assert.ok(!(await call({resource:'catalog'})).body.products.some(p=>p.id===newDraft.slug));
    assert.ok(!queries.some(q=>/^\s*(DELETE|TRUNCATE|DROP|GRANT|ALTER ROLE)/i.test(q)));assert.ok(!queries.some(q=>/UPDATE\s+(orders|order_items|notification_jobs)/i.test(q)));
    await engine.exec(sql);assert.equal((await readCatalog(database)).length,75);assert.equal((await readCatalog(database)).find(p=>p.id==='almendras').shortDescription,d.shortDescription);
    console.log('Stage 4: pruebas locales PostgreSQL/PGlite; sin conexión Neon, pedidos ni comunicaciones.');
  } finally {for(const key of Object.keys(process.env))if(!(key in env))delete process.env[key];Object.assign(process.env,env);await engine.close();}
});
