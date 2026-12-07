import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { ordersQuery, validIsoDate } from "../lib/order-search.mjs";
import { searchOrders } from "../lib/admin-orders.mjs";

const helperSource=readFileSync(new URL("../admin/order-tools.mjs",import.meta.url),"utf8").replace('"/lib/order-search.mjs"',JSON.stringify(new URL("../lib/order-search.mjs",import.meta.url).href));
const { inputDay, displayDay, bogotaDay, monthDays, shippingText }=await import(`data:text/javascript;base64,${Buffer.from(helperSource).toString("base64")}`);

test("fechas DD/MM/AAAA, meses completos y día de Bogotá",()=>{
  assert.equal(inputDay("07/12/2026"),"2026-12-07");assert.equal(displayDay("2026-12-07"),"07/12/2026");
  assert.equal(bogotaDay(new Date("2026-12-08T04:59:59Z")),"2026-12-07");
  assert.equal(bogotaDay(new Date("2026-12-08T05:00:00Z")),"2026-12-08");
  assert.equal(validIsoDate("2028-02-29"),true);assert.equal(validIsoDate("2026-02-29"),false);
  assert.throws(()=>inputDay("31/04/2026"),TypeError);assert.throws(()=>inputDay("12/7/2026"),TypeError);
  for(let month=0;month<12;month++){const result=monthDays(2026,month);assert.ok(result.offset>=0&&result.offset<7);assert.equal(result.days,new Date(Date.UTC(2026,month+1,0)).getUTCDate());}
});
test("solo ocho datos de envío, ordenados; sin pagos ni notas",()=>{
  const text=shippingText({customer_name:"Ficticio",document_number:"DEMO",customer_phone:"TEL",customer_email:"test@example.invalid",shipping_address:"Dirección ficticia",shipping_address_detail:"Piso demo",shipping_region:"Antioquia",shipping_city:"Envigado",fulfillment_notes:"PRIVADO",wompi_transaction_id:"PAGO"});
  assert.deepEqual(text.split("\n").map(line=>line.split(":")[0]),["Nombre","Documento","Teléfono","Correo","Dirección","Complementos o indicaciones","Departamento","Ciudad"]);
  assert.doesNotMatch(text,/PRIVADO|PAGO/);assert.match(shippingText({}),/No registrado/);
});
test("validación estricta y parámetros SQL, sin interpolar búsqueda",()=>{
  const q="%' OR 1=1 --";const built=ordersQuery({q,status:"preparing",from:"2026-12-07",to:"2026-12-07",page:2,pageSize:50});
  assert.ok(!built.text.includes(q));assert.match(built.text,/ILIKE/);assert.match(built.text,/America\/Bogota/);assert.match(built.text,/LIMIT/);assert.match(built.text,/OFFSET/);
  for(const options of [{from:"2026-12-08",to:"2026-12-07"},{from:"2026-02-30"},{page:"1 OR 1=1"},{page:0},{pageSize:200},{q:["a","b"]},{status:"fake"}])assert.throws(()=>ordersQuery(options),TypeError);
  assert.equal(ordersQuery({q:"100%_"}).values[0],"%100\\%\\_%");
});

test("PostgreSQL aislado: búsqueda global, filtros combinados, límites Bogotá y paginación",{skip:!process.env.NUTORIA_TEST_PGLITE_MODULE},async()=>{
  const {PGlite}=await import(pathToFileURL(process.env.NUTORIA_TEST_PGLITE_MODULE).href);const db=new PGlite();
  try {
    await db.exec(`CREATE TABLE orders(id uuid PRIMARY KEY,reference text,order_status text,payment_status text,fulfillment_status text,customer_name text,document_number text,customer_phone text,customer_email text,total_in_cents bigint,currency text,created_at timestamptz,paid_at timestamptz,dispatched_at timestamptz,delivered_at timestamptz);`);
    for(let i=0;i<65;i++)await db.query(`INSERT INTO orders(id,reference,fulfillment_status,customer_name,document_number,customer_phone,customer_email,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,[`00000000-0000-4000-8000-${String(i).padStart(12,"0")}`,`TEST-${i}`,i%2?"preparing":"dispatched",i===63?"Ana Pérez":`Persona ${i}`,`DOC-${i}`,`TEL-${i}`,`persona${i}@example.invalid`,i===62?"2026-12-07T04:59:59.999Z":i===61?"2026-12-08T05:00:00Z":i===64?"2026-12-08T04:59:59.999Z":"2026-12-07T05:00:00Z"]);
    const query=filters=>searchOrders(filters,db);
    const initial=await query({});assert.equal(initial.total,65);assert.equal(initial.orders.length,20);assert.equal(initial.pages,4);assert.equal(initial.pageSize,20);
    assert.ok(!initial.orders.some(o=>o.reference==="TEST-3"));assert.equal((await query({q:"persona3@"})).orders[0].reference,"TEST-3");
    const seen=[];for(let page=1;page<=4;page++)seen.push(...(await query({page})).orders.map(o=>o.id));assert.equal(new Set(seen).size,65);
    assert.equal((await query({pageSize:50})).orders.length,50);assert.equal((await query({pageSize:100})).orders.length,65);assert.equal((await query({page:999})).page,4);
    for(const q of ["aNA pÉ","doc-63","tel-63","PERSONA63@","test-63"]){const found=await query({q});assert.equal(found.total,1);assert.equal(found.orders[0].reference,"TEST-63");}
    assert.equal((await query({q:"aNA pÉ",status:"preparing",from:"2026-12-07",to:"2026-12-07"})).total,1);
    assert.equal((await query({q:"aNA pÉ",status:"dispatched"})).total,0);
    const day=await query({from:"2026-12-07",to:"2026-12-07",pageSize:100});assert.equal(day.total,63);assert.ok(day.orders.some(o=>o.reference==="TEST-64"));assert.ok(!day.orders.some(o=>["TEST-61","TEST-62"].includes(o.reference)));
    const none=await query({q:"inexistente",page:10});assert.equal(none.total,0);assert.deepEqual(none.orders,[]);assert.equal(none.page,1);assert.equal(none.pages,1);
    assert.equal((await query({q:"%"})).total,0);
  } finally {await db.close();}
});
