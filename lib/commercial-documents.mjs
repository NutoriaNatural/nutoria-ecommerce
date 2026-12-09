import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import { readFileSync } from "node:fs";
import { shipmentCarrierName } from "./shipment.mjs";
const green="#042616",soft="#e8f1e9",cream="#f7f3e8",line="#dce4df";
const fontBody=new URL("../assets/fonts/admin/plus-jakarta-400.ttf",import.meta.url);
const fontBold=new URL("../assets/fonts/admin/plus-jakarta-700.ttf",import.meta.url);
const fontTitle=new URL("../assets/fonts/admin/lora-600.ttf",import.meta.url);
const logo=new URL("../assets/images/email-logo-nutoria.png",import.meta.url);
export const money=value=>new Intl.NumberFormat("es-CO",{style:"currency",currency:"COP",maximumFractionDigits:2}).format(Number(value||0)/100);
export const documentDate=value=>value?new Intl.DateTimeFormat("es-CO",{timeZone:"America/Bogota",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(value)):"";
const text=value=>String(value??"").replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,"");
function excelDate(value){if(!value)return null;const parts=new Intl.DateTimeFormat("en-GB",{timeZone:"America/Bogota",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).formatToParts(new Date(value));const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));return new Date(Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second));}
const paymentLabels={approved:"Aprobado",pending:"Pendiente",declined:"Rechazado",voided:"Anulado",error:"Error"};
const stateLabels={awaiting_payment:"Esperando pago",ready_to_prepare:"Pedido confirmado",preparing:"Preparando pedido",dispatched:"Despachado",delivered:"Entregado",cancelled:"Cancelado"};
export async function ordersWorkbook({orders,items}){
  const workbook=new ExcelJS.Workbook();workbook.creator="Nutoria";workbook.calcProperties={calcMode:"autoNoTable",iterate:true,iterateCount:100,iterateDelta:.001};
  const lookup=new Map(orders.map(o=>[o.id,o]));
  const sheets=[{name:"Pedidos",headers:["Referencia del pedido","Fecha del pedido (Bogotá)","Nombre del cliente","Documento","Teléfono","Correo","Dirección y complementos","Departamento","Ciudad","Subtotal de productos (COP)","Envío (COP)","Total (COP)","Estado del pago","Estado del pedido","Transportadora","Número de guía","Fecha de despacho (Bogotá)","Fecha de entrega (Bogotá)"],rows:orders.map(o=>[text(o.reference),excelDate(o.created_at),text(o.customer_name),text(o.document_number),text(o.customer_phone),text(o.customer_email),text([o.shipping_address,o.shipping_address_detail].filter(Boolean).join(" · ")),text(o.shipping_region),text(o.shipping_city),Number(o.subtotal_in_cents)/100,Number(o.shipping_in_cents)/100,Number(o.total_in_cents)/100,paymentLabels[o.payment_status]||text(o.payment_status),stateLabels[o.fulfillment_status]||text(o.fulfillment_status),shipmentCarrierName(o),text(o.shipment_tracking_number),excelDate(o.dispatched_at),excelDate(o.delivered_at)])},
  {name:"Detalle de productos",headers:["Referencia del pedido","Fecha (Bogotá)","Producto","Presentación","Cantidad","Valor unitario (COP)","Subtotal (COP)"],rows:items.filter(i=>lookup.has(i.order_id)).map(i=>{const o=lookup.get(i.order_id);return[text(o.reference),excelDate(o.created_at),text(i.product_name),text(i.presentation),Number(i.quantity),Number(i.unit_price_in_cents)/100,Number(i.line_total_in_cents)/100];})}];
  for(const spec of sheets){
    const sheet=workbook.addWorksheet(spec.name,{views:[{state:"frozen",xSplit:2,ySplit:5,showGridLines:false}],pageSetup:{orientation:"landscape",fitToPage:true,fitToWidth:1,fitToHeight:0,paperSize:1,printTitlesRow:"1:5",margins:{left:.25,right:.25,top:.25,bottom:.25,header:.1,footer:.1}}});
    sheet.getColumn(1).width=2;sheet.getCell("B2").value="Nutoria | "+(spec.name==="Pedidos"?"Pedidos":"Productos");sheet.getCell("B3").value=spec.name;
    for(let c=2;c<=spec.headers.length+1;c++){sheet.getColumn(c).width=c===8&&spec.name==="Pedidos"?46:25;sheet.getCell(2,c).border={bottom:{style:"thin",color:{argb:"FFDCE4DF"}}};}
    sheet.getRow(5).values=[null,...spec.headers];for(const row of spec.rows)sheet.addRow([null,...row]);
    sheet.autoFilter={from:{row:5,column:2},to:{row:5,column:spec.headers.length+1}};
    sheet.eachRow(row=>{row.height=row.number===5?32:14;row.eachCell(cell=>{cell.font={name:"Plus Jakarta Sans",size:10,color:{argb:"FF042616"}};cell.alignment={vertical:"middle",wrapText:true};if(cell.row===5){cell.font.bold=true;cell.fill={type:"pattern",pattern:"solid",fgColor:{argb:"FFE8F1E9"}};cell.alignment.horizontal="center";}else if(cell.row>5){if(typeof cell.value==="number"){cell.alignment.horizontal="right";cell.numFmt='"COP "#,##0.00';}else if(cell.value instanceof Date){cell.numFmt="dd/mm/yyyy hh:mm";}else{cell.numFmt="@";if(String(cell.value||"").length>28)row.height=Math.min(120,Math.max(row.height,14*Math.ceil(String(cell.value).length/(sheet.getColumn(cell.col).width-3))));}}});});
    if(spec.name==="Detalle de productos"){sheet.getColumn(6).numFmt="0";sheet.getColumn(6).alignment={horizontal:"center",vertical:"middle"};}
    sheet.getCell("B2").font={name:"Plus Jakarta Sans",size:14,bold:true,color:{argb:"FF042616"}};sheet.getCell("B2").alignment={vertical:"middle",wrapText:false};sheet.getRow(2).height=20;
  }
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

export function remissionPdf(order){
  return new Promise((resolve,reject)=>{
    const doc=new PDFDocument({size:"LETTER",margin:12*72/25.4,bufferPages:true,info:{Title:`Remisión ${order.remission.number}`,Author:"Nutoria"}});const buffers=[];doc.on("data",b=>buffers.push(b));doc.on("end",()=>resolve(Buffer.concat(buffers)));doc.on("error",reject);
    try{
      doc.registerFont("Body",readFileSync(fontBody));doc.registerFont("Bold",readFileSync(fontBold));doc.registerFont("Title",readFileSync(fontTitle));
      // Static instances of the original licensed local fonts; no rasterized text.
      const M=12*72/25.4,W=612-2*M,bottom=710;let y=M;
      const write=(value,x,top,width,size=10,font="Body",align="left")=>{doc.font(font).fontSize(size).fillColor(green).text(text(value),x,top,{width,align,lineGap:2});};
      const height=(value,width,size=10,font="Body")=>doc.font(font).fontSize(size).heightOfString(text(value),{width,lineGap:2});
      const rule=top=>doc.strokeColor(line).lineWidth(.5).moveTo(M,top).lineTo(M+W,top).stroke();
      function header(){const image=doc.openImage(readFileSync(logo)),logoWidth=135,logoHeight=logoWidth*image.height/image.width;doc.roundedRect(M,M,logoWidth+12,logoHeight+12,5).fill(green);doc.image(image,M+6,M+6,{width:logoWidth});write("REMISIÓN",M+W-260,M,260,24,"Title","right");write(`N.º ${String(order.remission.number).padStart(6,"0")}\nEmisión: ${documentDate(order.remission.issued_at)}`,M+W-300,M+34,300,10,"Body","right");const ref="Pedido: "+order.reference;write(ref,M+170,M+67,W-170,10,"Body","right");y=Math.max(M+93,M+67+height(ref,W-170)+8);rule(y);y+=12;}
      function page(){doc.addPage();header();}
      function space(h){if(y+h>bottom)page();}
      function heading(label){space(32);write(label,M,y,W,12,"Title");y+=23;}
      function fields(entries){const widths=entries.length===1?[W]:[W/2-8,W/2-8],xs=[M,M+W/2+8];const heights=entries.map(([label,value],i)=>height(`${label}: ${value||"No registrado"}`,widths[i])+6);space(Math.max(...heights));entries.forEach(([label,value],i)=>{doc.font("Bold").fontSize(10).fillColor(green).text(label+": ",xs[i],y,{width:widths[i],continued:true,lineGap:2});doc.font("Body").text(text(value||"No registrado"),{continued:false,lineGap:2});});y+=Math.max(...heights);}
      header();heading("Datos de Nutoria");fields([["Nombre","Cristian Villamizar"],["Documento","1098821558"]]);fields([["WhatsApp","311 741 1563"],["Correo","nutorianatural@gmail.com"]]);fields([["Página web","nutoria.com.co"]]);y+=6;rule(y);y+=12;
      heading("Datos del cliente");fields([["Nombre",order.customer_name],["Documento",order.document_number]]);fields([["Teléfono",order.customer_phone],["Correo",order.customer_email]]);fields([["Dirección",[order.shipping_address,order.shipping_address_detail].filter(Boolean).join(" · ")]]);fields([["Departamento",order.shipping_region],["Ciudad",order.shipping_city]]);y+=8;
      const columns=[W*.34,W*.16,W*.09,W*.205,W*.205],labels=["Producto","Presentación","Cant.","Valor unitario","Subtotal"],aligns=["left","center","center","right","right"];
      function tableHeader(){space(28);doc.rect(M,y,W,26).fill(soft);let x=M;labels.forEach((label,i)=>{write(label,x+4,y+6,columns[i]-8,10,"Bold",aligns[i]);x+=columns[i];});y+=26;}
      heading("Productos");tableHeader();
      for(const item of order.items){
        const cells=[item.product_name,item.presentation||"—",String(item.quantity),money(item.unit_price_in_cents),money(item.line_total_in_cents)];
        // Split exceptionally long cells into short, selectable continuation rows.
        const chunks=cells.map((value,i)=>{const chars=Math.max(180,Math.floor(columns[i]/7)*18);const words=text(value).match(new RegExp(`.{1,${chars}}(?:\\s|$)|.{1,${chars}}`,"g"))||[""];return words;});
        const count=Math.max(...chunks.map(c=>c.length));
        for(let part=0;part<count;part++){const values=chunks.map(c=>c[part]||"");const h=Math.max(24,...values.map((v,i)=>height(v,columns[i]-8)+12));if(y+h>bottom){page();tableHeader();}let x=M;values.forEach((value,i)=>{write(value,x+4,y+6,columns[i]-8,10,"Body",aligns[i]);x+=columns[i];});y+=h;rule(y);}
      }
      y+=10;space(95);const tx=M+W-225;for(const [label,value]of [["Subtotal",order.subtotal_in_cents],["Envío",order.shipping_in_cents]]){write(label,tx,y,100);write(money(value),tx+100,y,125,10,"Body","right");y+=21;}doc.roundedRect(tx-10,y-4,235,34,4).fill(soft);write("Total",tx,y+3,80,14,"Title");write(money(order.total_in_cents),tx+80,y+3,145,14,"Title","right");y+=45;
      if(order.shipment_carrier){const data=[["Transportadora",shipmentCarrierName(order)]];if(order.shipment_tracking_number)data.push(["Número de guía",order.shipment_tracking_number]);if(order.dispatched_at)data.push(["Fecha de despacho",documentDate(order.dispatched_at)]);const h=35+data.reduce((n,[k,v])=>n+height(`${k}: ${v}`,W-24)+4,0);space(h+12);doc.roundedRect(M,y,W,h,4).fillAndStroke(cream,line);y+=10;write("Información del despacho",M+12,y,W-24,12,"Title");y+=25;for(const [k,v]of data){doc.font("Bold").fontSize(10).fillColor(green).text(k+": ",M+12,y,{width:W-24,continued:true,lineGap:2});doc.font("Body").text(text(v),{continued:false,lineGap:2});y+=height(`${k}: ${v}`,W-24)+4;}y+=10;}
      const pages=doc.bufferedPageRange();for(let i=0;i<pages.count;i++){doc.switchToPage(i);doc.page.margins.bottom=0;write("Gracias por elegir Nutoria. Pequeños hábitos, grandes cambios.",M,728,W,8,"Body","center");write(`Documento de remisión. No sustituye una factura electrónica.    ${i+1}/${pages.count}`,M,742,W,8,"Body","center");doc.rect(M,756,W,2).fill(green);}doc.end();
    }catch(error){doc.destroy();reject(error);}
  });
}

const escape=value=>text(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function remissionPrintHtml(o){
  const field=(label,value)=>`<span><b>${escape(label)}:</b> ${escape(value||"No registrado")}</span>`;
  return `<!doctype html><html lang="es-CO"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Remisión ${escape(o.remission.number)}</title><link rel="stylesheet" href="/fonts.css"><style>
  @page{size:letter portrait;margin:12mm}*{box-sizing:border-box}body{font:10pt/1.45 'Plus Jakarta Sans',Arial,sans-serif;color:${green};margin:0;padding-bottom:14mm}header{display:flex;justify-content:space-between;gap:20px;border-bottom:1px solid ${line};padding-bottom:12px}header img{width:145px;object-fit:contain;align-self:flex-start}header div{text-align:right;overflow-wrap:anywhere;max-width:65%}h1,h2{font-family:Lora,Georgia,serif}h1{font-size:24pt;margin:0}h2{font-size:12pt;margin:16px 0 8px}.row{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:4px 0;overflow-wrap:anywhere}.wide{grid-template-columns:1fr}p{margin:4px 0}table{width:100%;border-collapse:collapse;table-layout:fixed;margin-top:10px}th{background:${soft}}th,td{text-align:left;border-bottom:1px solid ${line};padding:7px 4px;overflow-wrap:anywhere;font-size:10pt}th:nth-child(1){width:34%}th:nth-child(2){width:16%}th:nth-child(3){width:9%}th:nth-child(4),th:nth-child(5){width:20.5%}th:nth-child(2),td:nth-child(2),th:nth-child(3),td:nth-child(3){text-align:center}th:nth-child(n+4),td:nth-child(n+4){text-align:right}thead{display:table-header-group}tr{break-inside:avoid}.totals{margin:14px 0 0 auto;width:240px;break-inside:avoid}.totals p{display:flex;justify-content:space-between;padding:4px 8px}.total{background:${soft};font-size:14pt;font-weight:700}.shipment{margin-top:16px;background:${cream};border:1px solid ${line};padding:10px;break-inside:avoid}.shipment h2{margin-top:0}footer{font-size:8pt;text-align:center;border-bottom:3px solid ${green};padding-bottom:5px;margin-top:22px;break-inside:avoid}button{font:inherit;padding:10px 18px;background:${soft};border:1px solid ${line};border-radius:8px;margin:10px 0}@media print{button{display:none}}
  header img{width:147px;padding:6px;background:${green};border-radius:5px}
  </style><body><button onclick="window.print()">Imprimir remisión</button><header><img src="/assets/images/email-logo-nutoria.png" alt="Nutoria"><div><h1>REMISIÓN</h1><p>N.º ${escape(String(o.remission.number).padStart(6,"0"))}</p><p>Emisión: ${escape(documentDate(o.remission.issued_at))}</p><p>Pedido: ${escape(o.reference)}</p></div></header>
  <h2>Datos de Nutoria</h2><div class="row">${field("Nombre","Cristian Villamizar")}${field("Documento","1098821558")}</div><div class="row">${field("WhatsApp","311 741 1563")}${field("Correo","nutorianatural@gmail.com")}</div><div class="row wide">${field("Página web","nutoria.com.co")}</div>
  <h2>Datos del cliente</h2><div class="row">${field("Nombre",o.customer_name)}${field("Documento",o.document_number)}</div><div class="row">${field("Teléfono",o.customer_phone)}${field("Correo",o.customer_email)}</div><div class="row wide">${field("Dirección",[o.shipping_address,o.shipping_address_detail].filter(Boolean).join(" · "))}</div><div class="row">${field("Departamento",o.shipping_region)}${field("Ciudad",o.shipping_city)}</div>
  <h2>Productos</h2><table><thead><tr>${["Producto","Presentación","Cant.","Valor unitario","Subtotal"].map(t=>`<th>${t}</th>`).join("")}</tr></thead><tbody>${o.items.map(i=>`<tr><td>${escape(i.product_name)}</td><td>${escape(i.presentation)}</td><td>${escape(i.quantity)}</td><td>${escape(money(i.unit_price_in_cents))}</td><td>${escape(money(i.line_total_in_cents))}</td></tr>`).join("")}</tbody></table><div class="totals"><p><span>Subtotal</span><span>${escape(money(o.subtotal_in_cents))}</span></p><p><span>Envío</span><span>${escape(money(o.shipping_in_cents))}</span></p><p class="total"><span>Total</span><span>${escape(money(o.total_in_cents))}</span></p></div>
  ${o.shipment_carrier?`<section class="shipment"><h2>Información del despacho</h2><p>${field("Transportadora",shipmentCarrierName(o))}</p>${o.shipment_tracking_number?`<p>${field("Número de guía",o.shipment_tracking_number)}</p>`:""}${o.dispatched_at?`<p>${field("Fecha de despacho",documentDate(o.dispatched_at))}</p>`:""}</section>`:""}<footer>Gracias por elegir Nutoria.<br>Pequeños hábitos, grandes cambios.<br>Documento de remisión. No sustituye una factura electrónica.</footer><script>window.addEventListener('load',async()=>{await document.fonts.ready;window.print()});</script></body></html>`;
}
