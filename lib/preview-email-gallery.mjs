import { customerOrderEmail, CUSTOMER_EMAIL_LINKS, CUSTOMER_EMAIL_TRACKING_ICON } from "./customer-email-template.mjs";

// Fixed demonstration data only. Never read an order or contact a provider here.
export const previewEmailOrder = Object.freeze({
  reference: "NUTORIA-EJEMPLO-SIN-VALIDEZ",
  customer_name: "Cliente de demostración",
  customer_phone: "000 000 0000 (ficticio)",
  shipping_address: "Dirección ficticia de demostración",
  shipping_address_detail: "Datos ficticios; no corresponde a una compra",
  shipping_city: "Envigado", shipping_region: "Antioquia",
  subtotal_in_cents: 2000000, shipping_in_cents: 1600000, total_in_cents: 3600000,
  shipment_carrier: "coordinadora", shipment_tracking_number: "00000000001",
  dispatched_at: "2026-12-04T15:00:00Z", delivered_at: "2026-12-05T15:00:00Z",
  items: [{ product_name: "Producto de demostración", presentation: "250 g", quantity: 1, unit_price_in_cents: 2000000, line_total_in_cents: 2000000 }],
});

export const previewEmailTypes = [
  ["customer_order_confirmed", "Pedido confirmado"],
  ["customer_preparing", "Pedido en preparación"],
  ["customer_dispatched", "Pedido despachado"],
  ["customer_delivered", "Pedido entregado"],
];

export function previewEmailGallery(assetOrigin = "https://nutoria.com.co") {
  const emails = previewEmailTypes.map(([type, label]) => {
    const email = customerOrderEmail(previewEmailOrder, type);
    // New assets exist only on this approved Preview until a future release.
    // Do not change the production domain used by actual email templates.
    email.html = email.html.replaceAll(CUSTOMER_EMAIL_LINKS.logo, `${assetOrigin}/assets/images/email-logo-nutoria.png`)
      .replaceAll(CUSTOMER_EMAIL_TRACKING_ICON, `${assetOrigin}/assets/images/email-tracking-icon.png`)
      .replaceAll("https://nutoria.com.co/assets/fonts/", `${assetOrigin}/assets/fonts/`);
    return { type, label, ...email };
  });
  // Keep embedded email HTML out of the outer script's HTML parsing context.
  const data = JSON.stringify(emails).replaceAll("<", "\\u003c").replaceAll("\u2028", "\\u2028").replaceAll("\u2029", "\\u2029");
  return `<!doctype html>
<html lang="es-CO"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow,noarchive"><title>Correos de seguimiento | Nutoria Preview</title>
<link rel="stylesheet" href="/fonts.css">
<style>
*{box-sizing:border-box}body{margin:0;background:#f7f3e8;color:#042616;font:400 15px/1.5 "Plus Jakarta Sans",Arial,sans-serif}
header{background:#042616;color:#fff;padding:24px max(18px,calc((100% - 1080px)/2))}h1{font:600 clamp(25px,4vw,34px)/1.25 Lora,Georgia,serif;margin:0 0 8px}header p{margin:0;color:#e5dfd0;font-size:14px}
main{max-width:1120px;margin:22px auto;padding:0 18px 36px}button{font:600 14px/1.4 "Plus Jakarta Sans",Arial,sans-serif;border:1px solid #bac7bd;background:#fff;color:#042616;border-radius:12px;padding:11px 14px;cursor:pointer;min-height:44px}
button[aria-selected="true"],button[aria-pressed="true"]{background:#042616;color:#fff;border-color:#042616}button:focus-visible{outline:3px solid #d8a84e;outline-offset:3px}
.tabs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}.toolbar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:14px;margin:20px 0 12px}.modes{display:flex;gap:8px}.subject{margin:0;font-size:14px;overflow-wrap:anywhere}.note{font-size:13px;margin:8px 0 16px;color:#46574a}.preview{border:1px solid #dce4df;border-radius:16px;background:#e9ede8;padding:12px;overflow:hidden}.stage{width:100%;position:relative;min-height:300px}iframe{position:absolute;top:0;border:0;transform-origin:top left;display:block;pointer-events:none;background:#f7f3e8}
@media(max-width:600px){.tabs{grid-template-columns:repeat(2,minmax(0,1fr))}.tabs button{padding:10px 8px;font-size:13px}.toolbar{align-items:start;flex-direction:column}.modes{width:100%}.modes button{flex:1;font-size:13px}main{padding:0 12px 24px}.preview{padding:6px}header{padding:20px 16px}}
</style></head><body>
<header><h1>Correos de seguimiento</h1><p>Nutoria · Galería de demostración · Solo Preview</p></header>
<main><div class="tabs" role="tablist" aria-label="Plantillas del correo">${emails.map((email, index) => `<button type="button" role="tab" id="email-tab-${index}" aria-controls="email-panel" aria-selected="${index === 0}" tabindex="${index === 0 ? "0" : "-1"}" data-email="${index}">${email.label}</button>`).join("")}</div>
<div class="toolbar"><p id="subject" class="subject" aria-live="polite"></p><div class="modes" role="group" aria-label="Ancho de visualización"><button type="button" data-width="390" aria-pressed="false">Móvil · 390 px</button><button type="button" data-width="760" aria-pressed="true">Escritorio · 760 px</button></div></div>
<p class="note">Mismo pedido ficticio en las cuatro plantillas. Coordinadora · guía de ejemplo 00000000001 (11 dígitos). No se envían notificaciones. Los enlaces dentro del correo están deshabilitados en esta galería; no consultes esta guía ficticia.</p>
<section class="preview" id="email-panel" role="tabpanel" aria-labelledby="email-tab-0"><div class="stage"><iframe title="Vista previa del correo" sandbox="allow-same-origin" referrerpolicy="no-referrer"></iframe></div></section>
<noscript>Activa JavaScript para cambiar entre las cuatro vistas de correo.</noscript>
</main><script>
const emails=${data};
const frame=document.querySelector('iframe'),stage=document.querySelector('.stage'),panel=document.querySelector('#email-panel');
const tabs=[...document.querySelectorAll('[data-email]')],modes=[...document.querySelectorAll('[data-width]')];
let width=window.innerWidth<600?390:760,observer;
function layout(){
  const body=frame.contentDocument?.body;
  const height=body?Math.max(300,Math.ceil(body.getBoundingClientRect().height)):1600;
  const available=stage.clientWidth,scale=Math.min(1,available/width);
  frame.style.width=width+'px';frame.style.height=height+'px';frame.style.left=Math.max(0,(available-width*scale)/2)+'px';frame.style.transform='scale('+scale+')';stage.style.height=Math.ceil(height*scale)+'px';
}
function setWidth(value){width=value;for(const button of modes)button.setAttribute('aria-pressed',String(Number(button.dataset.width)===width));frame.style.width=width+'px';layout();requestAnimationFrame(layout);}
frame.addEventListener('load',()=>{observer?.disconnect();const body=frame.contentDocument?.body;if(body){observer=new ResizeObserver(layout);observer.observe(body);}layout();});
function selectEmail(index){
  const email=emails[index];observer?.disconnect();
  for(const tab of tabs){const active=Number(tab.dataset.email)===index;tab.setAttribute('aria-selected',String(active));tab.tabIndex=active?0:-1;}
  panel.setAttribute('aria-labelledby','email-tab-'+index);document.querySelector('#subject').textContent='Asunto: '+email.subject;frame.title=email.label;frame.srcdoc=email.html;
}
for(const tab of tabs){tab.addEventListener('click',()=>selectEmail(Number(tab.dataset.email)));tab.addEventListener('keydown',event=>{let next=Number(tab.dataset.email);if(event.key==='ArrowRight')next=(next+1)%tabs.length;else if(event.key==='ArrowLeft')next=(next+tabs.length-1)%tabs.length;else if(event.key==='Home')next=0;else if(event.key==='End')next=tabs.length-1;else return;event.preventDefault();selectEmail(next);tabs[next].focus();});}
for(const button of modes)button.addEventListener('click',()=>setWidth(Number(button.dataset.width)));
new ResizeObserver(layout).observe(stage);setWidth(width);selectEmail(0);
</script></body></html>`;
}
