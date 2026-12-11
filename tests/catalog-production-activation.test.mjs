import test from 'node:test';
import assert from 'node:assert/strict';
import { catalogRuntimeAllowed, verifyProductionCatalogConnection } from '../lib/catalog-runtime-guard.mjs';
import { catalogHandler } from '../lib/catalog-http.mjs';
import { ADMIN_COOKIE, createAdminSession } from '../lib/admin-auth.mjs';
import { products } from '../data/products.mjs';
test('activación exige Production explícito y rechaza señales contradictorias',()=>{
 assert.equal(catalogRuntimeAllowed({VERCEL_ENV:'production'}),false);
 assert.equal(catalogRuntimeAllowed({NUTORIA_RUNTIME_ENV:'production',VERCEL_ENV:'production'}),true);
 assert.equal(catalogRuntimeAllowed({NUTORIA_RUNTIME_ENV:'production',VERCEL_ENV:'preview'}),false);
 assert.equal(catalogRuntimeAllowed({NUTORIA_RUNTIME_ENV:'production',POSTGRES_URL_ADMIN_PREVIEW:'ficticio'}),false);
 assert.equal(catalogRuntimeAllowed({VERCEL_ENV:'preview'}),true);
 assert.equal(catalogRuntimeAllowed({}),false);
});
test('guardia Production exige base y rama correctas con una consulta de lectura',async()=>{
 for(const identity of [{database:'neondb',branch:'br-withered-mud-aw0qbr2i'},{database:'otra',branch:'br-dry-wildflower-awds0no3'},{}]){
  await assert.rejects(verifyProductionCatalogConnection({query:async()=>({rows:[identity]})}),e=>e.status===503);
 }
 let query; await verifyProductionCatalogConnection({query:async sql=>{query=sql;return {rows:[{database:'neondb',branch:'br-dry-wildflower-awds0no3'}]};}});
 assert.match(query,/^SELECT/);
});
test('rutas en Production simulado: públicas habilitadas, admin protegido, inicializador bloqueado',async()=>{
 const env={...process.env}, queries=[];
 try{
  delete process.env.POSTGRES_URL_ADMIN_PREVIEW;
  Object.assign(process.env,{NUTORIA_RUNTIME_ENV:'production',VERCEL_ENV:'production',ADMIN_PASSWORD:'isolated-password-only',ADMIN_SESSION_SECRET:'isolated-secret-never-used-for-production-123'});
  const database={query:async sql=>{
   queries.push(sql);
   if(sql.startsWith('SELECT current_database'))return {rows:[{database:'neondb',branch:'br-dry-wildflower-awds0no3'}]};
   if(sql.startsWith('SELECT payload'))return {rows:[{payload:{...products[0],status:'available'},version:1}]};
   throw Error('Unexpected query');
  }};
  const request=async(resource,query={},authenticated=false)=>{
   const response={statusCode:0,setHeader(){return this;},status(n){this.statusCode=n;return this;},json(body){this.body=body;return this;},send(body){this.body=body;return this;},end(){return this;}};
   await catalogHandler({method:'GET',query:{resource,...query},headers:{cookie:authenticated?`${ADMIN_COOKIE}=${createAdminSession()}`:''}},response,database);return response;
  };
  assert.equal((await request('catalog')).statusCode,200);
  assert.equal((await request('catalog-page')).statusCode,200);
  assert.equal((await request('product-page',{slug:products[0].slug})).statusCode,200);
  const before=queries.length;
  assert.equal((await request('admin-products')).statusCode,401);assert.equal(queries.length,before);
  assert.equal((await request('admin-products',{action:'initialize'},true)).statusCode,403);assert.equal(queries.length,before);
  assert.equal((await request('admin-products',{},true)).statusCode,200);
  assert.ok(queries.every(q=>q.startsWith('SELECT')));
 }finally{for(const k of Object.keys(process.env))if(!(k in env))delete process.env[k];Object.assign(process.env,env);}
});
