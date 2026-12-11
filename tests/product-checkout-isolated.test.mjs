// Actual checkout handler + order persistence, isolated PostgreSQL/PGlite only.
// No Neon connection, real keys, HTTP payments, emails or WhatsApp.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { SourceTextModule, SyntheticModule, createContext } from 'node:vm';
import { saveProduct, readCatalog, editOptions } from '../lib/catalog-store.mjs';
import { createOrder } from '../lib/orders.mjs';

test('checkout real de la aplicación: precios, variantes, disponibilidad y conservación histórica, sin pagos reales', async () => {
  const {PGlite}=await import('file:///C:/Users/Karina/.codex/visualizations/2026/09/13/01a09c74-7d50-74d3-9bec-eeaf6ca19bd4/nutoria-local-pg-tools/node_modules/@electric-sql/pglite/dist/index.js');
  const engine=new PGlite(),queries=[];
  const database={async query(sql,values){queries.push(sql);if(sql.includes('pg_advisory_xact_lock'))return{rows:[]};const r=await engine.query(sql,values);return{...r,rowCount:r.rows.length||r.affectedRows||0};},async connect(){return{query:this.query.bind(this),release(){}};}};
  try {
    await engine.exec("CREATE TABLE schema_migrations(name text PRIMARY KEY); SET neon.branch_id='br-withered-mud-aw0qbr2i';");
    for(const name of readdirSync(new URL('../db/migrations/',import.meta.url)).filter(name=>/^00[1-7]_.*\.sql$/.test(name)).sort())await engine.exec(readFileSync(new URL('../db/migrations/'+name,import.meta.url),'utf8'));
    const sql=readFileSync(new URL('../db/migrations/008_product_administration.sql',import.meta.url),'utf8').replace("current_database() IS DISTINCT FROM 'neondb'","current_database() IS DISTINCT FROM 'postgres'");await engine.exec(sql);
    const input={slug:'ficticio-checkout',name:'Producto exclusivamente ficticio',category:'Semillas',status:'available',shortDescription:'Resumen ficticio',description:'Información ficticia',productInfo:[],highlights:[],imageMeta:[{src:'/assets/images/products/almendras/01.webp',alt:'Imagen de prueba'}],options:[{id:'125g',presentation:'125 g',price:10000,status:'available'},{id:'250g',presentation:'250 g',price:20000,status:'available'},{id:'500g',presentation:'500 g',price:39000,status:'available'},{id:'1000g',presentation:'1.000 g',price:73000,status:'available'}]};
    let product=await saveProduct(input,database),networkCalls=0;
    const context=createContext({process:{env:{VERCEL_ENV:'preview',VERCEL_URL:'isolated.example.invalid',WOMPI_PUBLIC_KEY:'pub_test_ISOLATED_NOT_A_REAL_KEY',WOMPI_INTEGRITY_SECRET:'isolated-not-a-real-secret'}},console:{error(){}},fetch(){networkCalls++;throw Error('Network forbidden in isolated checkout test');}});
    const route=new SourceTextModule(readFileSync(new URL('../api/wompi/checkout.js',import.meta.url),'utf8'),{context,identifier:'isolated-checkout-handler'});
    await route.link(specifier=>{
      if(specifier==='node:crypto')return new SyntheticModule(['createHash'],function(){this.setExport('createHash',createHash);},{context});
      if(specifier==='../../lib/orders.mjs')return new SyntheticModule(['createOrder'],function(){this.setExport('createOrder',args=>createOrder(args,database));},{context});
      throw Error('Unexpected checkout dependency');
    });await route.evaluate();
    const customer={name:'Cliente ficticio checkout',email:'checkout@example.invalid',phone:'3000000000',documentNumber:'FICTICIO-CHECKOUT',address:'Direccion ficticia sin envio',addressDetail:'No enviar',city:'Bogota',region:'Bogota'};
    let sequence=0;
    async function checkout(id,price,quantity=1){
      const response={statusCode:0,headers:{},setHeader(k,v){this.headers[k]=v;return this;},status(n){this.statusCode=n;return this;},end(body){this.body=JSON.parse(body);return this;}};
      await route.namespace.default({method:'POST',headers:{'idempotency-key':`isolated-stage4-checkout-${++sequence}`},body:{items:[{id,price,quantity}],customer}},response);return response;
    }
    const countOrders=async()=>Number((await database.query('SELECT count(*) AS count FROM orders')).rows[0].count);
    const first=await checkout('ficticio-checkout-250g',20000,2);assert.equal(first.statusCode,200);assert.equal(first.body.subtotal,40000);assert.equal(first.body.total,56000);assert.equal(first.body.parameters['amount-in-cents'],'5600000');assert.equal(first.body.parameters['public-key'],'pub_test_ISOLATED_NOT_A_REAL_KEY');assert.equal(first.body.items[0].presentation,'250 g');
    const history=await database.query('SELECT product_id,presentation,unit_price_in_cents,quantity,line_total_in_cents FROM order_items ORDER BY id');
    const stored=await database.query('SELECT subtotal_in_cents,shipping_in_cents,total_in_cents,payment_status,fulfillment_status FROM orders ORDER BY created_at');
    assert.equal(await countOrders(),1);
    const changes={...product,options:editOptions(product)};changes.options[1].price=21000;product=await saveProduct(changes,database);
    const oldPrice=await checkout('ficticio-checkout-250g',20000);assert.equal(oldPrice.statusCode,409);assert.match(oldPrice.body.error,/revisa/i);assert.equal(await countOrders(),1);
    const noPrice=await checkout('ficticio-checkout-250g',undefined);assert.equal(noPrice.statusCode,409);assert.equal(await countOrders(),1);
    const edit=async(state,variantState='available')=>{const d={...product,options:editOptions(product),status:state};d.options[1].status=variantState;product=await saveProduct(d,database);};
    for(const state of ['sold_out','hidden']){await edit(state);const r=await checkout('ficticio-checkout-250g',21000);assert.equal(r.statusCode,409);assert.equal(await countOrders(),1);}
    for(const variantState of ['sold_out','hidden']){await edit('available',variantState);assert.equal((await checkout('ficticio-checkout-250g',21000)).statusCode,409);assert.equal(await countOrders(),1);}
    // A different available variant remains purchasable.
    const other=await checkout('ficticio-checkout-125g',10000,3);assert.equal(other.statusCode,200);assert.equal(other.body.subtotal,30000);assert.equal(other.body.items[0].presentation,'125 g');
    await edit('available');const updated=await checkout('ficticio-checkout-250g',21000);assert.equal(updated.statusCode,200);assert.equal(updated.body.subtotal,21000);assert.equal(updated.body.total,37000);
    const duplicate={...input,name:'Nombre distinto, misma URL'};await assert.rejects(saveProduct(duplicate,database),error=>error.status===400&&/existe/.test(error.message));
    const renamed=await saveProduct({...product,options:editOptions(product),name:'Producto ficticio renombrado',slug:'no-debe-cambiar'},database);assert.equal(renamed.slug,'ficticio-checkout');assert.equal(renamed.detailPath,'/productos/ficticio-checkout/');
    assert.deepEqual((await database.query('SELECT product_id,presentation,unit_price_in_cents,quantity,line_total_in_cents FROM order_items ORDER BY id')).rows[0],history.rows[0]);
    assert.deepEqual((await database.query('SELECT subtotal_in_cents,shipping_in_cents,total_in_cents,payment_status,fulfillment_status FROM orders ORDER BY created_at')).rows[0],stored.rows[0]);
    assert.equal(Number((await database.query('SELECT count(*) AS count FROM notification_jobs')).rows[0].count),0);assert.equal(Number((await database.query('SELECT count(*) AS count FROM payment_events')).rows[0].count),0);assert.equal(networkCalls,0);
    const beforeRemoval=await database.query('SELECT * FROM order_items ORDER BY id');
    product=await saveProduct({...renamed,options:editOptions(renamed).filter(o=>o.id!=='250g')},database);
    assert.equal((await checkout('ficticio-checkout-250g',21000)).statusCode,409);
    const reloaded=(await readCatalog(database))[0];assert.equal(editOptions(reloaded).some(o=>o.id==='250g'),false);
    assert.deepEqual((await database.query('SELECT * FROM order_items ORDER BY id')).rows,beforeRemoval.rows);
    assert.equal(Number((await database.query('SELECT count(*) AS count FROM notification_jobs')).rows[0].count),0);
    assert.equal(networkCalls,0);
    assert.equal((await readCatalog(database)).length,1);
    console.log(JSON.stringify({environment:'local PostgreSQL/PGlite isolated',actualCheckoutHandler:true,sandboxCredentialsAreFictitious:true,validCheckout:200,stalePrice:409,missingPrice:409,productSoldOut:409,productHidden:409,variantSoldOut:409,variantHidden:409,otherVariantAvailable:true,updatedPriceAccepted:true,historicalOrderUnchanged:true,duplicateSlugRejected:true,externalPaymentCalls:networkCalls,notifications:0}));
  }finally{await engine.close();}
});
