import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import ExcelJS from "exceljs";
import { salesReport, customerGroups } from "../lib/commercial-metrics.mjs";
import { ordersWorkbook, remissionPdf, remissionPrintHtml } from "../lib/commercial-documents.mjs";
import { commercialData, remissionOrder } from "../lib/commercial-data.mjs";
import { ordersQuery } from "../lib/order-search.mjs";
import handler from "../api/admin/commercial.js";

export const fixture=(i,extra={})=>({id:`00000000-0000-4000-8000-${String(i).padStart(12,"0")}`,reference:`DEMO-NUTORIA-${i}`,customer_name:"Cliente ficticio de revisión",document_number:"00012345",customer_email:"ejemplo@example.invalid",customer_phone:"3000000000",shipping_address:"Dirección ficticia para revisión, no corresponde a una entrega real",shipping_address_detail:"Complemento de ejemplo",shipping_region:"Antioquia",shipping_city:"Envigado",subtotal_in_cents:2000000,shipping_in_cents:1600000,total_in_cents:3600000,currency:"COP",order_status:"confirmed",payment_status:"approved",fulfillment_status:"ready_to_prepare",created_at:"2026-12-08T12:00:00Z",paid_at:"2026-12-08T13:00:00Z",shipment_carrier:"own_delivery",shipment_tracking_number:null,dispatched_at:null,remission:{number:1,issued_at:"2026-12-08T14:00:00Z"},...extra});
export const item=(order,index=1)=>({id:index,order_id:order.id,product_id:"producto-demo",product_name:"Almendras de ejemplo",presentation:"250 g",quantity:1,unit_price_in_cents:2000000,line_total_in_cents:2000000});

test("Etapa 3: indicadores únicos, cancelados separados, Bogotá, cero ventas y límites",()=>{
  const a=fixture(1),b=fixture(2,{fulfillment_status:"cancelled"}),c=fixture(3,{payment_status:"pending"}),d=fixture(4,{payment_status:"voided"}),e=fixture(5,{paid_at:"2026-12-09T04:59:59Z"}),f=fixture(6,{paid_at:"2026-12-09T05:00:00Z"});
  const r=salesReport([a,a,b,c,d,e,f],[item(a),item(e)],{from:"2026-12-08",to:"2026-12-08"});
  assert.equal(r.summary.paidOrders,2);assert.equal(r.summary.products,4000000);assert.equal(r.summary.shipping,3200000);assert.equal(r.summary.activeApproved,7200000);assert.equal(r.summary.grossApproved,10800000);assert.equal(r.summary.approvedCancelledCount,1);assert.equal(r.summary.average,3600000);assert.equal(r.products[0].quantity,2);assert.equal(r.regions[0].orders,2);assert.equal(r.timeline[0].amount,7200000);
  assert.equal(r.payments.find(p=>p.status==="pending").count,1);assert.equal(salesReport([],[],{from:"2026-12-01",to:"2026-12-08"}).timeline.length,8);assert.throws(()=>salesReport([],[],{from:"2026-12-08",to:"2026-12-07"}),TypeError);
});
test("Etapa 3: clientes por documento, contactos fiables y conflictos sin fusionar por nombre",()=>{
  const a=fixture(1),b=fixture(2),c=fixture(3,{document_number:"67890"}),d=fixture(4,{document_number:"",customer_email:"otro@example.invalid",customer_phone:"3011111111"}),e=fixture(5,{document_number:"",customer_email:"otro@example.invalid",customer_phone:"3011111111"});
  const groups=customerGroups([a,b,c,d,e],[item(a)]);assert.equal(groups.length,3);assert.equal(groups.find(g=>g.document==="00012345").paidPurchases,2);assert.equal(groups.find(g=>g.document==="00012345").recurrent,true);
  const conflict=customerGroups([fixture(6,{customer_name:"Persona A",customer_phone:"3001111111",customer_email:"a@example.invalid"}),fixture(7,{customer_name:"Persona B",customer_phone:"3002222222",customer_email:"b@example.invalid"})],[]);assert.equal(conflict.length,2);assert.ok(conflict.every(g=>g.warnings.length));
  const missing=customerGroups([fixture(8,{document_number:"",customer_phone:"",customer_email:""}),fixture(9,{document_number:"",customer_phone:"",customer_email:""})],[]);assert.equal(missing.length,2);
  const household=customerGroups([fixture(10,{document_number:"",customer_name:"Persona A"}),fixture(11,{document_number:"",customer_name:"Persona B"})],[]);assert.equal(household.length,2);assert.ok(household.every(g=>g.warnings.length));
});
test("Etapa 3: todas las rutas comerciales exigen administrador antes de acceder a datos",async()=>{
  for(const report of ["sales","clients","client","export","remission","print"]){const res={headers:{},setHeader(k,v){this.headers[k]=v;},status(s){this.code=s;return this;},json(v){this.body=v;return this;}};await handler({method:report==="remission"?"POST":"GET",query:{report},headers:{}},res);assert.equal(res.code,401);assert.match(res.headers["Cache-Control"],/no-store/);}
});
test("Etapa 3: Excel completo, dos hojas, tipos numéricos/fechas e identificadores seguros",async()=>{
  const orders=Array.from({length:65},(_,i)=>fixture(i+1,{customer_name:i===0?'=HYPERLINK("https://example.invalid")':"Cliente ficticio",shipment_tracking_number:"00000001234"})),items=orders.map((o,i)=>item(o,i+1));
  const bytes=await ordersWorkbook({orders,items}),book=new ExcelJS.Workbook();await book.xlsx.load(bytes);assert.deepEqual(book.worksheets.map(s=>s.name),["Pedidos","Detalle de productos"]);assert.equal(book.worksheets[0].rowCount,70);assert.equal(book.worksheets[1].rowCount,70);assert.equal(book.worksheets[0].getCell("E6").value,"00012345");assert.equal(book.worksheets[0].getCell("Q6").value,"00000001234");assert.equal(book.worksheets[0].getCell("D6").type,ExcelJS.ValueType.String);assert.ok(book.worksheets[0].getCell("C6").value instanceof Date);assert.equal(book.worksheets[0].getCell("K6").value,20000);assert.equal(book.worksheets[0].getCell("M6").value,36000);assert.equal(book.worksheets[1].getCell("F6").value,1);
  for(const sheet of book.worksheets)sheet.eachRow(row=>row.eachCell(cell=>assert.notEqual(cell.type,ExcelJS.ValueType.Formula)));
  if(process.env.NUTORIA_STAGE3_OUTPUT){mkdirSync(process.env.NUTORIA_STAGE3_OUTPUT,{recursive:true});writeFileSync(process.env.NUTORIA_STAGE3_OUTPUT+"/Nutoria-pedidos-ejemplo.xlsx",await ordersWorkbook({orders:orders.map(o=>({...o,customer_name:"Cliente ficticio de revisión"})),items}));}
});
test("Etapa 3: PDF seleccionable, una y muchas filas, impresión sin datos privados",async()=>{
  const o=fixture(1);o.items=[item(o)];o.fulfillment_notes="NOTA_INTERNA_SECRETA";o.wompi_transaction_id="BANCO_SECRETO";
  const pdf=await remissionPdf(o);assert.equal(pdf.subarray(0,4).toString(),"%PDF");const html=remissionPrintHtml(o);assert.doesNotMatch(html,/NOTA_INTERNA_SECRETA|BANCO_SECRETO/);assert.match(html,/@page\{size:letter portrait;margin:12mm/);assert.doesNotMatch(html,/Número de guía/);
  const many={...o,reference:"DEMO-MULTIPAGINA-REFERENCIA-COMPLETA-SIN-VALIDEZ",customer_name:"Cliente ficticio con nombre y apellidos extensos para verificar saltos naturales de línea",items:Array.from({length:65},(_,i)=>({...item(o,i+1),product_name:`Producto ficticio ${i+1} con un nombre suficientemente largo para revisar su presentación completa`,presentation:"1.000 g"}))};
  many.subtotal_in_cents=many.items.reduce((sum,row)=>sum+row.line_total_in_cents,0);
  many.total_in_cents=many.subtotal_in_cents+many.shipping_in_cents;
  const multi=await remissionPdf(many);
  if(process.env.NUTORIA_STAGE3_OUTPUT){mkdirSync(process.env.NUTORIA_STAGE3_OUTPUT,{recursive:true});writeFileSync(process.env.NUTORIA_STAGE3_OUTPUT+"/Nutoria-remision-ejemplo.pdf",pdf);writeFileSync(process.env.NUTORIA_STAGE3_OUTPUT+"/Nutoria-remision-multipagina.pdf",multi);writeFileSync(process.env.NUTORIA_STAGE3_OUTPUT+"/remision-impresion.html",html);}
});
test("Etapa 3: migración aditiva, filtros de exportación y consecutivo persistente en PostgreSQL aislado",{skip:!process.env.NUTORIA_TEST_PGLITE_MODULE},async()=>{
  const {PGlite}=await import(pathToFileURL(process.env.NUTORIA_TEST_PGLITE_MODULE).href),engine=new PGlite();
  // PGlite is single-connection: this lease queue models isolated API transactions, not a Neon load test.
  let queue=Promise.resolve();const db={async connect(){const previous=queue;let unlock;queue=new Promise(r=>unlock=r);await previous;return{query:(sql,values)=>engine.query(sql,values),release:unlock};}};
  try{
    for(const name of ["001_orders.sql","002_payment_event_idempotency.sql","003_admin_fulfillment_notifications.sql","004_customer_order_notifications.sql","005_customer_document_number.sql","006_order_shipments.sql"])await engine.exec(readFileSync(new URL("../db/migrations/"+name,import.meta.url),"utf8"));
    const o=fixture(1);await engine.query(`INSERT INTO orders(id,idempotency_key,checkout_fingerprint,reference,customer_name,customer_email,customer_phone,shipping_address,shipping_city,shipping_region,subtotal_in_cents,shipping_in_cents,total_in_cents,payment_status)VALUES($1,'demo-key','demo-fingerprint',$2,$3,$4,$5,$6,$7,$8,2000000,1600000,3600000,'approved')`,[o.id,o.reference,o.customer_name,o.customer_email,o.customer_phone,o.shipping_address,o.shipping_city,o.shipping_region]);
    await engine.query("INSERT INTO order_items(order_id,product_id,product_name,presentation,unit_price_in_cents,quantity,line_total_in_cents) VALUES($1,'demo','Producto ficticio','250 g',2000000,1,2000000)",[o.id]);
    const before=JSON.stringify((await engine.query("SELECT row_to_json(orders) AS row FROM orders")).rows);await engine.exec(readFileSync(new URL("../db/migrations/007_order_remissions.sql",import.meta.url),"utf8"));
    const data=await commercialData({q:"Cliente",status:"awaiting_payment"},db);assert.equal(data.orders.length,1);assert.equal(data.items.length,1);assert.equal((await commercialData({q:"inexistente"},db)).orders.length,0);
    const results=await Promise.all(Array.from({length:8},()=>remissionOrder(o.id,db)));assert.equal(new Set(results.map(r=>String(r.remission.number))).size,1);assert.equal(new Set(results.map(r=>String(r.remission.issued_at))).size,1);assert.equal((await engine.query("SELECT * FROM order_remissions")).rows.length,1);
    assert.equal(JSON.stringify((await engine.query("SELECT row_to_json(orders) AS row FROM orders")).rows),before);assert.equal((await engine.query("SELECT * FROM notification_jobs")).rows.length,0);
    await engine.query("UPDATE orders SET payment_status='pending' WHERE id=$1",[o.id]);await assert.rejects(remissionOrder(o.id,db),/pago aprobado/);
    assert.equal(ordersQuery({q:"Cliente"}).values[0],"%Cliente%");
  }finally{await engine.close();}
});
