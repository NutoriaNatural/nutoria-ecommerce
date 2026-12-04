import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { updateFulfillmentStatus } from "../lib/admin-orders.mjs";
import { customerOrderEmail } from "../lib/customer-email-template.mjs";
import { shipmentCarriers, shipmentTrackingUrl, shipmentTrackingInfo, shipmentGuideError, validateShipment } from "../lib/shipment.mjs";

const fixture = () => ({ id:"00000000-0000-4000-8000-000000000047", reference:"NUTORIA-DEMO-DESPACHO", payment_status:"approved", fulfillment_status:"preparing", fulfillment_notes:"Nota privada que no debe enviarse", customer_name:"Cliente ficticio", customer_email:"demo@example.test", shipping_address:"Dirección ficticia", shipping_city:"Envigado", shipping_region:"Antioquia", subtotal_in_cents:2000000, shipping_in_cents:1600000, total_in_cents:3600000, items:[{product_name:"Producto ficticio",presentation:"250 g",quantity:1,unit_price_in_cents:2000000,line_total_in_cents:2000000}] });
function fakeDatabase(overrides = {}) {
  const order = {...fixture(), shipment_carrier:null, shipment_carrier_name:null, shipment_tracking_number:null, ...overrides}, history = [], jobs = new Set(), queries = [];
  const database = { connect:async()=>({release(){}, async query(sql, values=[]) {
    queries.push({sql,values});
    if (sql.startsWith("SELECT * FROM orders")) return {rowCount:1,rows:[{...order}]};
    if (sql.startsWith("UPDATE orders")) {
      Object.assign(order,{fulfillment_status:values[1],fulfillment_notes:values[2],shipment_carrier:values[3],shipment_carrier_name:values[4],shipment_tracking_number:values[5]});
      if (values[1]==="dispatched") order.dispatched_at ??= "2026-12-04T15:00:00Z";
      if (values[1]==="delivered") order.delivered_at ??= "2026-12-05T15:00:00Z";
      return {rowCount:1,rows:[{...order}]};
    }
    if (sql.includes("INSERT INTO order_status_history")) {history.push(values);return {rowCount:1,rows:[]};}
    if (sql.includes("INSERT INTO notification_jobs")) {const existed=jobs.has(values[1]);jobs.add(values[1]);return {rowCount:existed?0:1,rows:existed?[]:[{id:1}]};}
    return {rowCount:0,rows:[]};
  }}) };
  return {database,order,history,jobs,queries};
}
// Synthetic format examples only; never submitted to a carrier.
const shipment = {carrier:"coordinadora", trackingNumber:"00000000001", name:""};

test("transportadoras ordenadas; guía obligatoria salvo domicilio; otra exige nombre", () => {
  assert.deepEqual(shipmentCarriers.map(x=>x.name),["Coordinadora","Inter Rapidísimo","Servientrega","Envía","TCC","Deprisa","Domicilio propio","Otra transportadora"]);
  for (const carrier of shipmentCarriers.filter(x=>x.code!=="own_delivery")) assert.throws(()=>validateShipment({carrier:carrier.code}),TypeError);
  assert.equal(validateShipment({carrier:"own_delivery"}).shipment_tracking_number,null);
  assert.throws(()=>validateShipment({carrier:"other",trackingNumber:"DEMO"}),/nombre/);
  assert.equal(validateShipment({carrier:"other",trackingNumber:"DEMO",name:"Empresa ficticia"}).shipment_carrier_name,"Empresa ficticia");
  assert.throws(()=>validateShipment({carrier:"coordinadora",trackingNumber:"x".repeat(101)}),TypeError);
  assert.throws(()=>validateShipment({carrier:"coordinadora",trackingNumber:"\n"}),TypeError);
});

test("nuevo despacho valida antes de escribir y hace rollback ante datos incompletos",async()=>{
  for (const input of [undefined,{}, {carrier:"other",trackingNumber:"DEMO"}]) {
    const db=fakeDatabase();
    await assert.rejects(updateFulfillmentStatus({id:db.order.id,status:"dispatched",shipment:input},db.database),TypeError);
    assert.equal(db.queries.some(q=>q.sql.startsWith("UPDATE")),false);
    assert.ok(db.queries.some(q=>q.sql==="ROLLBACK"));
  }
});

test("persiste despacho y fecha automática, historial y una sola notificación; corregir no reenvía",async()=>{
  const db=fakeDatabase();
  const first=await updateFulfillmentStatus({id:db.order.id,status:"dispatched",shipment,notes:"Interna"},db.database);
  assert.equal(first.customerNotificationQueued,true);
  assert.equal(db.order.shipment_tracking_number,shipment.trackingNumber);
  assert.ok(db.order.dispatched_at);
  const dispatchedAt=db.order.dispatched_at;
  assert.equal(JSON.parse(db.history[0][3]).after.trackingNumber,shipment.trackingNumber);
  const correction=await updateFulfillmentStatus({id:db.order.id,status:"dispatched",shipment:{...shipment,trackingNumber:"00000000002"},notes:"Interna"},db.database);
  assert.equal(correction.customerNotificationQueued,false);
  assert.equal(db.order.dispatched_at,dispatchedAt);
  assert.equal(db.history.length,2);
  assert.equal(JSON.parse(db.history[1][3]).before.trackingNumber,shipment.trackingNumber);
  assert.equal(db.jobs.size,1);
  const repeat=await updateFulfillmentStatus({id:db.order.id,status:"dispatched",shipment:{...shipment,trackingNumber:"00000000002"},notes:"Interna"},db.database);
  assert.equal(repeat.customerNotificationQueued,false);
  assert.equal(db.history.length,2);
});

test("no recupera ni reenvía notificaciones históricas al guardar el mismo estado",async()=>{
  const db=fakeDatabase({fulfillment_status:"dispatched",dispatched_at:"2026-11-01T10:00:00Z"});
  const result=await updateFulfillmentStatus({id:db.order.id,status:"dispatched",notes:"Corrección de nota"},db.database);
  assert.equal(result.customerNotificationQueued,false);
  assert.equal(db.jobs.size,0);
  assert.equal(db.order.shipment_tracking_number,null);
  assert.equal(db.order.dispatched_at,"2026-11-01T10:00:00Z");
  await updateFulfillmentStatus({id:db.order.id,status:"delivered",notes:"Entrega histórica"},db.database);
  assert.equal(db.order.fulfillment_status,"delivered");
});

test("la cola existente impide reenviar al volver a un estado ya notificado",async()=>{
  const db=fakeDatabase();db.jobs.add("customer_dispatched");
  const result=await updateFulfillmentStatus({id:db.order.id,status:"dispatched",shipment},db.database);
  assert.equal(result.customerNotificationQueued,false);
  assert.equal(db.jobs.size,1);
});

test("antes de migrar permite gestión histórica y bloquea únicamente nuevos datos de despacho",async()=>{
  const db=fakeDatabase();delete db.order.shipment_carrier;delete db.order.shipment_carrier_name;delete db.order.shipment_tracking_number;
  await assert.rejects(updateFulfillmentStatus({id:db.order.id,status:"dispatched",shipment},db.database),/migración 006/);
  await updateFulfillmentStatus({id:db.order.id,status:"preparing",notes:"Nota histórica"},db.database);
  const update=db.queries.find(q=>q.sql.startsWith("UPDATE orders"));
  assert.doesNotMatch(update.sql,/shipment_carrier\s*=/);assert.equal(update.values.length,3);
  assert.equal(db.history[0].length,3);
});

test("no despacha pagos no aprobados ni permite cambios de envío en estados inapropiados",async()=>{
  const db=fakeDatabase({payment_status:"pending"});
  await assert.rejects(updateFulfillmentStatus({id:db.order.id,status:"dispatched",shipment},db.database),/no esta pagado/);
  const paid=fakeDatabase();await assert.rejects(updateFulfillmentStatus({id:paid.order.id,status:"preparing",shipment},paid.database),/solo se guardan/);
});

test("correo despachado HTML y texto: datos y enlace oficial, sin notas internas ni URLs suministradas",()=>{
  const order={...fixture(),...validateShipment(shipment),dispatched_at:"2026-12-05T02:00:00Z",tracking_url:"javascript:alert(1)"};
  const email=customerOrderEmail(order,"customer_dispatched");
  for (const output of [email.html,email.text]) {
    assert.match(output,/Coordinadora/);assert.match(output,/00000000001/);assert.match(output,/4 de diciembre de 2026/);
    assert.match(output,/Rastrear mi pedido/);assert.ok(output.includes(shipmentTrackingUrl(order)));
    assert.doesNotMatch(output,/Nota privada|javascript:|\/admin\//);
  }
});

test("domicilio propio adapta mensaje y omite guía y botón; otra y antiguos no inventan rastreo",()=>{
  for (const type of ["own_delivery","other",null]) {
    const order={...fixture(),shipment_carrier:type,shipment_carrier_name:"Empresa ficticia",shipment_tracking_number:"DEMO",dispatched_at:"2026-12-04T15:00:00Z"};
    const email=customerOrderEmail(order,"customer_dispatched");
    assert.doesNotMatch(email.html,/Rastrear mi pedido/);assert.doesNotMatch(email.text,/Rastrear mi pedido/);
    if(type==="own_delivery") {assert.match(email.text,/domicilio propio de Nutoria/);assert.doesNotMatch(email.html,/Número de guía/);}
  }
});

test("entregado muestra fecha y cuatro checks; preparación confirma empacado; confirmado confirma pago",()=>{
  const order={...fixture(),delivered_at:"2026-12-05T15:00:00Z"};
  const delivered=customerOrderEmail(order,"customer_delivered");
  assert.match(delivered.html,/Fecha de entrega/);assert.match(delivered.text,/5 de diciembre de 2026/);
  assert.equal([...delivered.html.matchAll(/>✓<\/span>/g)].length,4);
  assert.match(customerOrderEmail(order,"customer_preparing").text,/preparando y empacando/);
  assert.match(customerOrderEmail(order,"customer_order_confirmed").text,/Hemos recibido tu pago correctamente/);
});

test("datos escapados y enlaces restringidos al catálogo verificado de transportadoras",()=>{
  const order={...fixture(),shipment_carrier:"other",shipment_carrier_name:"<script>NO</script>",shipment_tracking_number:"<img src=x>",dispatched_at:"2026-12-04T15:00:00Z"};
  const email=customerOrderEmail(order,"customer_dispatched");
  assert.doesNotMatch(email.html,/<script>|<img src=x>/);assert.match(email.html,/&lt;script&gt;/);
  for (const carrier of shipmentCarriers) {
    const url=shipmentTrackingUrl({shipment_carrier:carrier.code,shipment_tracking_number:"DEMO"});
    if(url) assert.equal(new URL(url).protocol,"https:");
  }
  assert.equal(shipmentTrackingUrl({shipment_carrier:"https://malicious.test",shipment_tracking_number:"DEMO"}),"");
});

test("migración exclusivamente aditiva y compatible con pedidos sin guía",()=>{
  const sql=readFileSync(new URL("../db/migrations/006_order_shipments.sql",import.meta.url),"utf8");
  assert.doesNotMatch(sql,/\b(UPDATE|DELETE|DROP|TRUNCATE|NOT NULL)\b/i);
  assert.equal([...sql.matchAll(/ADD COLUMN IF NOT EXISTS/g)].length,4);
});

test("formatos oficiales confirmados, sin imponer longitudes no publicadas",()=>{
  const cases=[
    ["coordinadora","00000000001",["123","123456789012","1234567890A"]],
    ["envia","000000000001",["12345678901","1234567890123","A12345678901"]],
    ["interrapidisimo","3000000000001",["ABC","123,456","12 34"]],
    ["servientrega","00000000001",["0","0000","1234567890123456","A123"]],
    ["deprisa","ABC00123456",["123 456","123,456","abc/123"]],
  ];
  for(const [carrier,valid,invalid] of cases){
    assert.equal(shipmentGuideError(carrier,valid),"");
    assert.equal(validateShipment({carrier,trackingNumber:valid}).shipment_tracking_number,valid);
    for(const guide of invalid) assert.throws(()=>validateShipment({carrier,trackingNumber:guide}),TypeError);
  }
  assert.equal(shipmentGuideError("interrapidisimo","123456789012"),"");
  assert.equal(shipmentGuideError("deprisa","A123"),"");
  assert.equal(validateShipment({carrier:"tcc",trackingNumber:"REMESA-PRUEBA"}).shipment_tracking_number,"REMESA-PRUEBA");
});

test("panel y correo comparten enlaces directos confirmados y ayuda manual en los demás",()=>{
  const cases=[
    ["coordinadora","00000000001","https://rastreo.coordinadora.com/?guia=00000000001",false],
    ["interrapidisimo","3000000000001","https://siguetuenvio.interrapidisimo.com/3000000000001",false],
    ["envia","000000000001","https://envia.co/rastreo/?guia=000000000001",false],
    ["servientrega","12345678911","https://www.servientrega.com/wps/portal/rastreo-envio",true],
    ["tcc","REMESA-PRUEBA","https://tcc.com.co/rastreo/",true],
    ["deprisa","ABC00123456","https://www.deprisa.com/es/rastrea",true],
  ];
  for(const [carrier,guide,url,manual] of cases){
    const order={...fixture(),shipment_carrier:carrier,shipment_tracking_number:guide};
    const info=shipmentTrackingInfo(order);assert.equal(info.url,url);assert.equal(info.manual,manual);
    const email=customerOrderEmail(order,"customer_dispatched");
    assert.ok(email.html.includes(`href="${url}"`));assert.ok(email.text.includes(url));
    assert.equal(email.text.includes("Ingresa el número de guía indicado arriba en el portal oficial."),manual);
    assert.equal(email.html.includes("Ingresa el número de guía indicado arriba en el portal oficial."),manual);
  }
  const old=shipmentTrackingInfo({shipment_carrier:"coordinadora",shipment_tracking_number:"ANTIGUA"});
  assert.equal(old.manual,true);assert.equal(old.url,shipmentCarriers[0].trackingUrl);
});
