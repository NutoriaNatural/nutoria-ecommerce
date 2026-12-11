// GET only; no credentials printed, no catalog/order writes.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { filterProducts } from '../product-catalog.mjs';
const exec=promisify(execFile), cli=process.env.NUTORIA_VERCEL_CLI, deployment=process.env.NUTORIA_PREVIEW_URL;
if(!cli || !/^https:\/\/nutoria-ecommerce-[a-z0-9]+-nutorianatural\.vercel\.app$/.test(deployment||''))throw Error('Explicit Preview URL required');
async function get(path) {
 const {stdout}=await exec(process.execPath,[cli,'curl',path,'--deployment',deployment,'--scope','nutorianatural','--','--silent','--write-out','\nHTTP_CHECK:%{http_code}'],{maxBuffer:5*1024*1024,timeout:60000,windowsHide:true});
 const at=stdout.lastIndexOf('\nHTTP_CHECK:');return {status:Number(stdout.slice(at+12)),body:stdout.slice(0,at)};
}
const identity=await get('/api/database/status');assert.equal(identity.status,200);
const db=JSON.parse(identity.body);assert.equal(db.database,'neondb');assert.equal(db.branchId,'br-withered-mud-aw0qbr2i');
const result=await get('/api/catalog');assert.equal(result.status,200);
const catalog=JSON.parse(result.body).products;
assert.equal(catalog.some(p=>p.slug==='prueba-oculta-etapa-4'||p.name==='PRUEBA OCULTA ETAPA 4'),false);
for(const query of ['PRUEBA OCULTA ETAPA 4','prueba oculta','prueba-oculta-etapa-4'])assert.equal(filterProducts(catalog,{query}).length,0);
const listing=await get('/todos-los-productos/');assert.equal(listing.status,200);
assert.equal(listing.body.includes('/productos/prueba-oculta-etapa-4/'),false);
const detail=await get('/productos/prueba-oculta-etapa-4/');assert.equal(detail.status,404);
assert.equal(detail.body.includes('Producto no disponible'),true);
console.log(JSON.stringify({environment:'Neon Preview',branch:db.branchId,publicCatalogExcludesHidden:true,searchResultsForHidden:0,catalogHtmlHasNoHiddenLink:true,hiddenDetailHttp:detail.status,methods:['GET'],writes:0}));
