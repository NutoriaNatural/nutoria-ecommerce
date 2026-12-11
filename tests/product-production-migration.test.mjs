import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { products } from '../data/products.mjs';
test('008 Production: guardia, importación atómica exacta de 74, reintento y exclusión de pruebas',async()=>{
 const {PGlite}=await import('file:///C:/Users/Karina/.codex/visualizations/2026/09/13/01a09c74-7d50-74d3-9bec-eeaf6ca19bd4/nutoria-local-pg-tools/node_modules/@electric-sql/pglite/dist/index.js');
 const engine=new PGlite();
 const sql=readFileSync(new URL('../docs/008_product_administration_production.sql',import.meta.url),'utf8');
 assert.ok(sql.includes("IS DISTINCT FROM 'br-dry-wildflower-awds0no3'"));
 assert.ok(sql.includes("current_database() IS DISTINCT FROM 'neondb'"));
 assert.ok(!sql.includes('prueba-oculta-etapa-4'));
 assert.ok(!/\b(?:DELETE|TRUNCATE|DROP TABLE|GRANT|ALTER ROLE)\b/i.test(sql));
 const local=sql.replace("current_database() IS DISTINCT FROM 'neondb'","current_database() IS DISTINCT FROM 'postgres'");
 try {
  await engine.exec("CREATE TABLE schema_migrations(name text PRIMARY KEY); SET neon.branch_id='br-withered-mud-aw0qbr2i';");
  await assert.rejects(engine.exec(local),/Bloqueado/);await engine.exec('ROLLBACK');
  assert.equal((await engine.query("SELECT to_regclass('public.catalog_products') AS t")).rows[0].t,null);
  await engine.exec("SET neon.branch_id='br-dry-wildflower-awds0no3';");
  const interrupted=local.replace('DO $verify$', "DO $abort$ BEGIN RAISE EXCEPTION 'Fallo simulado tras insertar'; END $abort$;\nDO $verify$");
  await assert.rejects(engine.exec(interrupted),/Fallo simulado/);await engine.exec('ROLLBACK');
  assert.equal((await engine.query("SELECT to_regclass('public.catalog_products') AS t")).rows[0].t,null);
  await engine.exec(local);
  const rows=(await engine.query('SELECT id,slug,payload,position FROM catalog_products ORDER BY position')).rows;
  assert.equal(rows.length,74);
  for(let i=0;i<products.length;i++){
   const p=products[i],expected={...p,status:'available',singleStatus:'available',variants:p.variants.map(v=>({...v,status:'available'})),imageMeta:p.images.map(src=>({src,alt:p.name}))};
   assert.deepEqual(rows[i].payload,JSON.parse(JSON.stringify(expected)));assert.equal(rows[i].position,i+1);
  }
  assert.equal((await engine.query('SELECT count(*) AS n FROM catalog_images')).rows[0].n,0);
  await engine.exec(local);assert.equal((await engine.query('SELECT count(*) AS n FROM catalog_products')).rows[0].n,74);
  await engine.exec("UPDATE catalog_products SET payload=jsonb_set(payload,'{name}','\"Diferente\"') WHERE position=1");
  await assert.rejects(engine.exec(local),/no coinciden/);await engine.exec('ROLLBACK');
  assert.equal((await engine.query('SELECT payload->>\'name\' AS name FROM catalog_products WHERE position=1')).rows[0].name,'Diferente');
  console.log('SQL probado solo en PostgreSQL/PGlite local, no en Neon Production.');
 }finally {await engine.close();}
});
