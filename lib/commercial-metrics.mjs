import { createHash } from "node:crypto";
import { validIsoDate } from "./order-search.mjs";
export const commercialPolicy = "COP. Ventas vigentes: pago aprobado, sin cancelación. Bruto aprobado: incluye aprobados cancelados. No hay registro conciliado de reembolsos: no se presume que una cancelación devuelva dinero. No representa utilidad ni liquidaciones bancarias. Fechas de venta: aprobación del pago; si falta, creación del pedido. Zona America/Bogota.";
export const isCancelled=o=>o.order_status==="cancelled"||o.fulfillment_status==="cancelled";
export const isSale=o=>o.payment_status==="approved"&&!isCancelled(o);
export const bogotaDate=value=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Bogota",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(value));
const amount=(o,key)=>Number(o[key]||0);
const add=(map,key,value)=>map.set(key,(map.get(key)||0)+value);
function products(orders,items){const ids=new Set(orders.map(o=>o.id)),map=new Map();for(const i of items){if(!ids.has(i.order_id))continue;const key=JSON.stringify([i.product_id,i.product_name,i.presentation]);const row=map.get(key)||{product:i.product_name,presentation:i.presentation,quantity:0,amount:0};row.quantity+=Number(i.quantity);row.amount+=Number(i.line_total_in_cents);map.set(key,row);}return [...map.values()].sort((a,b)=>b.quantity-a.quantity||b.amount-a.amount);}
export function salesReport(allOrders,items,{from,to}={}){
  if(!validIsoDate(from)||!validIsoDate(to)||from>to)throw new TypeError("Selecciona un rango válido.");
  const unique=[...new Map(allOrders.map(o=>[o.id,o])).values()];
  const approved=unique.filter(o=>o.payment_status==="approved"&&bogotaDate(o.paid_at||o.created_at)>=from&&bogotaDate(o.paid_at||o.created_at)<=to);
  const active=approved.filter(o=>!isCancelled(o)),cancelled=approved.filter(isCancelled),sum=(rows,key)=>rows.reduce((a,o)=>a+amount(o,key),0);
  const timeline=new Map(),regions=new Map(),states=new Map(),payments=new Map();
  for(const o of unique){const day=bogotaDate(o.created_at);if(day>=from&&day<=to){add(states,o.fulfillment_status,1);add(payments,o.payment_status,1);}}
  for(const o of active){add(timeline,bogotaDate(o.paid_at||o.created_at),amount(o,"total_in_cents"));const key=JSON.stringify([o.shipping_region,o.shipping_city]);const row=regions.get(key)||{department:o.shipping_region,city:o.shipping_city,orders:0,amount:0};row.orders++;row.amount+=amount(o,"total_in_cents");regions.set(key,row);}
  const days=[];for(let day=new Date(`${from}T12:00:00Z`);day.toISOString().slice(0,10)<=to;day.setUTCDate(day.getUTCDate()+1)){const date=day.toISOString().slice(0,10);days.push({date,amount:timeline.get(date)||0});if(days.length>3660)throw new TypeError("El rango admite hasta diez años.");}
  return {from,to,policy:commercialPolicy,summary:{products:sum(active,"subtotal_in_cents"),shipping:sum(active,"shipping_in_cents"),paidOrders:active.length,activeApproved:sum(active,"total_in_cents"),grossApproved:sum(approved,"total_in_cents"),average:active.length?sum(active,"total_in_cents")/active.length:0,approvedCancelledCount:cancelled.length,approvedCancelledAmount:sum(cancelled,"total_in_cents")},states:[...states].map(([status,count])=>({status,count})),payments:[...payments].map(([status,count])=>({status,count})),products:products(active,items),regions:[...regions.values()].sort((a,b)=>b.amount-a.amount),timeline:days};
}
const normalize=v=>String(v||"").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase();
const documentKey=v=>{const s=normalize(v).replace(/[^a-z0-9]/g,"");return s.length>=3&&s.length<=30&&!/^(0+|noregistrado|sindocumento|na)$/.test(s)?s:"";};
const emailKey=v=>{const s=String(v||"").normalize("NFC").trim().toLowerCase();return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)?s:"";};
const phoneKey=v=>{const s=String(v||"").replace(/\D/g,"");return s.length>=7&&s.length<=15?s:"";};
export function customerGroups(allOrders,items){
  const orders=[...new Map(allOrders.map(o=>[o.id,o])).values()],docs=new Map(),pairs=new Map(),contactNames=new Map(),conflicts=new Set();
  const identity=o=>({doc:documentKey(o.document_number),email:emailKey(o.customer_email),phone:phoneKey(o.customer_phone)});
  for(const o of orders){const {doc,email,phone}=identity(o);if(email&&phone){const names=contactNames.get(email+"|"+phone)||new Set();names.add(normalize(o.customer_name));contactNames.set(email+"|"+phone,names);}if(!doc)continue;const rows=docs.get(doc)||[];rows.push(o);docs.set(doc,rows);if(email&&phone){const key=email+"|"+phone,set=pairs.get(key)||new Set();set.add(doc);pairs.set(key,set);}}
  for(const [doc,rows]of docs){if(new Set(rows.map(o=>normalize(o.customer_name))).size>1&&new Set(rows.map(o=>emailKey(o.customer_email))).size>1&&new Set(rows.map(o=>phoneKey(o.customer_phone))).size>1)conflicts.add(doc);}
  const groups=new Map();
  for(const o of orders){const {doc,email,phone}=identity(o);let key,warning="";
    if(doc&&!conflicts.has(doc))key="document:"+doc;
    else if(doc){key="conflict:"+o.id;warning="Documento con datos incompatibles: revisar sin fusionar.";}
    else if(email&&phone){const pair=email+"|"+phone,candidates=pairs.get(pair)||new Set(),docCandidate=[...candidates][0];if(candidates.size===1&&!conflicts.has(docCandidate)&&docs.get(docCandidate).some(row=>normalize(row.customer_name)===normalize(o.customer_name)))key="document:"+docCandidate;else if(candidates.size===0&&contactNames.get(pair).size===1)key="contacts:"+pair;else{key="conflict:"+o.id;warning="Contacto ambiguo o compartido: sin fusionar.";}}
    else{key="unidentified:"+o.id;warning="Identificación insuficiente: pedido sin agrupar.";}
    const group=groups.get(key)||{id:createHash("sha256").update(key).digest("hex"),orders:[],warnings:[]};group.orders.push(o);if(warning&&!group.warnings.includes(warning))group.warnings.push(warning);groups.set(key,group);
  }
  return [...groups.values()].map(g=>{g.orders.sort((a,b)=>new Date(b.created_at)-new Date(a.created_at));const paid=g.orders.filter(isSale).sort((a,b)=>new Date(a.paid_at||a.created_at)-new Date(b.paid_at||b.created_at));const latest=g.orders[0];const total=paid.reduce((sum,o)=>sum+amount(o,"total_in_cents"),0);return {...g,name:latest.customer_name,document:g.orders.find(o=>documentKey(o.document_number))?.document_number||latest.document_number,email:latest.customer_email,phone:latest.customer_phone,paidPurchases:paid.length,firstPurchase:paid[0]?.paid_at||paid[0]?.created_at||null,lastPurchase:paid.at(-1)?.paid_at||paid.at(-1)?.created_at||null,total,average:paid.length?total/paid.length:0,recurrent:paid.length>=2,products:products(paid,items)};});
}
