import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { shipmentCarriers, shipmentTrackingInfo, shipmentGuideError, shipmentCarrierName } from "../lib/shipment.mjs";
const toolsSource = readFileSync(new URL("../admin/order-tools.mjs", import.meta.url), "utf8").replace('"/lib/order-search.mjs"', JSON.stringify(new URL("../lib/order-search.mjs", import.meta.url).href));
const { inputDay, shippingText, attachCalendar } = await import(`data:text/javascript;base64,${Buffer.from(toolsSource).toString("base64")}`);

// Minimal isolated DOM: runs the actual UI with fictional data and no network.
class Element {
  constructor(tag, text = "") { this.tagName = tag; this.children = []; this.dataset = {}; this.attributes = {}; this.events = {}; this._text = text; this.className = ""; this.value = ""; this.hidden = false; }
  get textContent() { return this._text + this.children.map((child) => child.textContent).join(""); }
  set textContent(text) { this._text = String(text); this.replaceChildren(); }
  append(...elements) { for (const child of elements) { if (child.parentElement) child.parentElement.children.splice(child.parentElement.children.indexOf(child), 1); child.parentElement = this; this.children.push(child); } }
  replaceChildren(...elements) { this.children.forEach((child) => { child.parentElement = null; }); this.children = []; this.append(...elements); }
  after(element) { const parent = this.parentElement; if (element.parentElement) element.parentElement.children.splice(element.parentElement.children.indexOf(element), 1); element.parentElement = parent; parent.children.splice(parent.children.indexOf(this) + 1, 0, element); }
  setAttribute(key, value) { this.attributes[key] = value; }
  addEventListener(type, listener) { this.events[type] = listener; }
  insertRow() { const row = new Element("tr"); this.append(row); return row; }
  querySelectorAll(selector) { const result = []; for (const child of this.children) { if (selector.startsWith(".") ? child.className.split(" ").includes(selector.slice(1)) : child.tagName === selector) result.push(child); result.push(...child.querySelectorAll(selector)); } return result; }
  focus() {}
}
const order = (id) => ({ id, reference: `DEMO-${id}`, fulfillment_status: "ready_to_prepare", payment_status: "approved", customer_name: "Cliente ficticio", document_number: "DOCUMENTO-DEMO", customer_phone: "TEL-DEMO", customer_email: "demo@example.test", shipping_address: "Dirección ficticia", shipping_address_detail: "Indicaciones ficticias", shipping_region: "Departamento demo", shipping_city: "Ciudad demo", created_at: "2026-12-02T12:00:00Z", fulfillment_notes: "", subtotal_in_cents: 2000000, shipping_in_cents: 1600000, total_in_cents: 3600000, items: [{product_name:"Producto demo", presentation:"250g", quantity:1, line_total_in_cents:2000000}], history:[{fulfillment_status:"ready_to_prepare", changed_by:"wompi", created_at:"2026-12-02T12:00:00Z", notes:"Registro ficticio"}], notifications:[{notification_type:"customer_order_confirmed",channel:"customer_email",status:"sent",attempts:1}] });
async function setup(desktop = false, notificationStatus = "sent") {
  const root = new Element("main"); const nodes = {};
  for (const id of ["login-view","orders-view","orders-list","order-detail","logout","orders-message","status-filter","login-form","login-message","password","refresh","order-search","date-from","date-to","page-size","previous-page","next-page","page-summary","clear-filters"]) nodes[`#${id}`] = new Element("div");
  nodes["#page-size"].value = "20";
  nodes[".orders-layout"] = new Element("div"); root.append(nodes[".orders-layout"]); nodes[".orders-layout"].append(nodes["#orders-list"], nodes["#order-detail"]);
  const media = {matches:desktop, addEventListener(type, listener) {this.listener=listener;} };
  const requests = []; const pending = new Map(); let delay = false;
  const fetch = async (url, options = {}) => {
    requests.push({url, ...options});
    let body;
    if (url === "/api/admin/session") body={authenticated:false,configured:true};
    else if (url.startsWith("/api/admin/orders")) body={orders:[order("A"),order("B")],total:2,page:1,pages:1,pageSize:20};
    else if (url.startsWith("/api/admin/order?")) {
      const id = new URL(url,"https://example.test").searchParams.get("id");
      const fixture = order(id);
      fixture.notifications[0].status = notificationStatus;
      body = options.method === "PATCH" ? {updated:true} : {order:fixture};
      if (delay && !options.method) await new Promise(resolve => pending.set(id,resolve));
    } else if (url === "/api/admin/notifications") body={results:[]};
    else throw Error(`Unexpected mock request ${url}`);
    return {ok:true,json:async()=>body};
  };
  const source = readFileSync(new URL("../admin/admin.mjs",import.meta.url),"utf8").replace(/^import .*;\s*/gm, "");
  const api = await vm.runInNewContext(`(async()=>{${source}\nreturn {loadOrders,loadDetail,closeDetail};})()`, {shipmentCarriers,shipmentTrackingInfo,shipmentGuideError,shipmentCarrierName,inputDay,shippingText,attachCalendar,URLSearchParams,setTimeout,clearTimeout,document:{querySelector:selector=>nodes[selector],querySelectorAll:selector=>root.querySelectorAll(selector),createElement:tag=>new Element(tag),createTextNode:text=>new Element("text",text)},window:{matchMedia:()=>media,confirm:()=>true},fetch,Intl,Date,console,alert:()=>{}});
  await api.loadOrders(); return {api,nodes,media,requests,pending,setDelay:value=>{delay=value;}};
}
test("móvil abre debajo de la tarjeta, cierra y conserva un único detalle al cambiar", async () => {
  const {api,nodes}=await setup(); const list=nodes["#orders-list"], detail=nodes["#order-detail"];
  await api.loadDetail("A"); assert.equal(list.children[1],detail); assert.equal(detail.hidden,false);
  await api.loadDetail("B"); assert.equal(list.children[2],detail); assert.match(detail.textContent,/DEMO-B/); assert.doesNotMatch(detail.textContent,/DEMO-A/);
  detail.querySelectorAll(".detail-close")[0].events.click(); assert.equal(detail.hidden,true); assert.equal(detail.parentElement,nodes[".orders-layout"]);
});
test("respuestas antiguas y pendientes al cerrar no sustituyen la selección actual", async () => {
  const {api,nodes,pending,setDelay}=await setup(); setDelay(true);
  const first=api.loadDetail("A"), second=api.loadDetail("B"); pending.get("B")(); await second; pending.get("A")(); await first;
  assert.match(nodes["#order-detail"].textContent,/DEMO-B/); assert.doesNotMatch(nodes["#order-detail"].textContent,/DEMO-A/);
  const third=api.loadDetail("A"); api.closeDetail(); pending.get("A")(); await third; assert.equal(nodes["#order-detail"].hidden,true);
});
test("desktop conserva dos paneles y el cambio responsive recoloca el mismo detalle", async () => {
  const {api,nodes,media}=await setup(true); await api.loadDetail("A"); const detail=nodes["#order-detail"];
  assert.equal(detail.parentElement,nodes[".orders-layout"]); media.matches=false; media.listener(); assert.equal(detail.parentElement,nodes["#orders-list"]); media.matches=true; media.listener(); assert.equal(detail.parentElement,nodes[".orders-layout"]);
});
test("detalle ordena cliente, dirección, gestión e historial y conserva PATCH sin cambiar códigos", async () => {
  const {api,nodes,requests}=await setup(); await api.loadDetail("A"); const detail=nodes["#order-detail"];
  const grid=detail.querySelectorAll(".detail-grid")[0];
  assert.deepEqual(grid.children.map(field=>field.children[0].textContent),["Nombre completo: ","Documento: ","Teléfono: ","Correo electrónico: ","Dirección de envío: ","Departamento: ","Ciudad: "]);
  assert.match(grid.children[4].textContent,/Dirección ficticia · Indicaciones ficticias/);
  const text=detail.textContent; assert.ok(text.indexOf("Productos")<text.indexOf("Cliente y envío")); assert.ok(text.indexOf("Cliente y envío")<text.indexOf("Gestión del pedido")); assert.ok(text.indexOf("Gestión del pedido")<text.indexOf("Historial de cambios"));
  assert.equal(detail.querySelectorAll("details").length,3); assert.ok(detail.querySelectorAll("details").every(panel=>!panel.open)); assert.match(text,/Enviado al proveedor/);
  const form=detail.querySelectorAll(".status-form")[0]; form.querySelectorAll("select")[0].value="preparing"; form.querySelectorAll("textarea")[0].value="Nota demo"; await form.events.submit({preventDefault(){}});
  assert.deepEqual(JSON.parse(requests.find(r=>r.method==="PATCH").body),{id:"A",status:"preparing",notes:"Nota demo"});
});
test("panel usa fuentes locales y etiquetas actuales sin cambiar códigos internos", () => {
  const html=readFileSync(new URL("../admin/index.html",import.meta.url),"utf8"), css=readFileSync(new URL("../admin/styles.css",import.meta.url),"utf8");
  assert.match(html,/href="\/fonts.css"/); assert.doesNotMatch(html,/fonts.googleapis|fonts.gstatic/); assert.match(css,/font-family:Lora/); assert.match(css,/Plus Jakarta Sans/); assert.match(html,/value="ready_to_prepare">Pedido confirmado/); assert.match(html,/value="preparing">Preparando pedido/);
});

test("campos de despacho se habilitan al seleccionar Despachado y envían solo datos editados", async () => {
  const {api,nodes,requests}=await setup(); await api.loadDetail("A");
  const form=nodes["#order-detail"].querySelectorAll(".status-form")[0];
  const [status,carrier]=form.querySelectorAll("select");
  const fields=form.querySelectorAll("fieldset")[0];assert.equal(fields.hidden,true);
  status.value="dispatched";status.events.change();assert.equal(fields.hidden,false);assert.equal(carrier.required,true);
  carrier.value="other";carrier.events.change();
  const [name,guide]=fields.querySelectorAll("input");assert.equal(name.required,true);
  name.value="Empresa ficticia";guide.value="DEMO-GUIA";
  await form.events.submit({preventDefault(){}});
  assert.deepEqual(JSON.parse(requests.find(r=>r.method==="PATCH").body).shipment,{carrier:"other",name:"Empresa ficticia",trackingNumber:"DEMO-GUIA"});
});

test("rastreo administrativo comparte URL y ayuda del correo; guía inválida no hace PATCH", async () => {
  const {api,nodes,requests}=await setup(true);await api.loadDetail("A");
  const form=nodes["#order-detail"].querySelectorAll(".status-form")[0];
  const [status,carrier]=form.querySelectorAll("select");const fields=form.querySelectorAll("fieldset")[0];
  const guide=fields.querySelectorAll("input")[1];const link=fields.querySelectorAll("a")[0];
  status.value="dispatched";status.events.change();carrier.value="coordinadora";carrier.events.change();
  guide.value="123";guide.events.input();await form.events.submit({preventDefault(){}});
  assert.equal(requests.some(r=>r.method==="PATCH"),false);assert.match(form.textContent,/11 dígitos/);
  guide.value="00000000001";guide.events.input();assert.equal(link.href,"https://rastreo.coordinadora.com/?guia=00000000001");
  const hints=fields.querySelectorAll(".shipment-hint");
  assert.equal(hints[1].hidden,true);
  carrier.value="servientrega";carrier.events.change();
  assert.equal(link.href,"https://www.servientrega.com/wps/portal/rastreo-envio");
  assert.equal(hints.find(p=>p.textContent.includes("Ingresa el número de guía indicado arriba")).hidden,false);
});

test("reintento y cancelación conservan sus endpoints y motivo usando solo API ficticia", async () => {
  const {api,nodes,requests}=await setup(false,"failed"); await api.loadDetail("A");
  const detail=nodes["#order-detail"];
  assert.match(detail.textContent,/Error de envío/);
  const retry=detail.querySelectorAll("button").find(button=>button.textContent==="Enviar o reintentar notificaciones");
  await retry.events.click();
  assert.deepEqual(JSON.parse(requests.find(r=>r.url==="/api/admin/notifications").body),{id:"A"});
  detail.querySelectorAll("textarea")[0].value="Motivo ficticio";
  await detail.querySelectorAll(".danger")[0].events.click();
  assert.deepEqual(JSON.parse(requests.find(r=>r.method==="PATCH").body),{id:"A",status:"cancelled",notes:"Motivo ficticio"});
});

test("productos separan nombre, presentación, cantidad y subtotal; cancelación cerrada", async () => {
  const {api,nodes}=await setup(); await api.loadDetail("A");
  const detail=nodes["#order-detail"], table=detail.querySelectorAll(".purchased-products")[0];
  assert.equal(table.tagName,"table");
  assert.deepEqual(table.querySelectorAll("th").map(cell=>cell.textContent),["Producto","Presentación","Cant.","Subtotal"]);
  assert.equal(table.querySelectorAll("caption")[0].textContent,"Productos comprados");
  assert.ok(table.querySelectorAll("th").every(cell=>cell.attributes.scope==="col"));
  const row=table.querySelectorAll("tbody")[0].children[0];
  assert.deepEqual(row.children.slice(0,3).map(cell=>cell.textContent),["Producto demo","250g","1"]);
  assert.match(row.children[3].textContent,/20.000/);
  const cancellation=detail.querySelectorAll(".cancel-section")[0];
  assert.equal(cancellation.tagName,"details"); assert.ok(!cancellation.open);
  assert.equal(cancellation.children[0].tagName,"summary");
  assert.match(cancellation.textContent,/no genera un reembolso automático en Wompi/);
  assert.equal(detail.querySelectorAll("textarea")[0].rows,2);
});

test("compactación visual conserva tipografía, resize, botón móvil y rejilla sin ancho fijo", () => {
  const css=readFileSync(new URL("../admin/styles.css",import.meta.url),"utf8");
  assert.match(css,/\.status-form \.message:empty\s*\{\s*display:none/);
  assert.match(css,/\.status-form textarea\s*\{[^}]*min-height:4rem;[^}]*resize:vertical/);
  assert.match(css,/\.status-form > button\s*\{\s*justify-self:stretch; width:100%/);
  assert.match(css,/\.purchased-products\s*\{[^}]*width:100%; table-layout:fixed/);
  assert.match(css,/\.purchased-products th\s*\{[^}]*white-space:nowrap; overflow-wrap:normal/);
  assert.match(css,/\.purchased-products caption\s*\{[^}]*clip-path:inset\(50%\)/);
  assert.match(css,/\.detail-grid strong\s*\{[^}]*display:inline;[^}]*font-size:inherit; font-weight:700/);
  assert.match(css,/\.detail-heading h2\s*\{[^}]*font-size:18px/);
  assert.match(css,/\.admin-header img\s*\{ width:52px; height:52px/);
});
