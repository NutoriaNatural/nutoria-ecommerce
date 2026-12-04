import test from "node:test";
import assert from "node:assert/strict";
import { CUSTOMER_EMAIL_LINKS, CUSTOMER_EMAIL_TRACKING_ICON, customerOrderEmail } from "../lib/customer-email-template.mjs";

const order = {
  reference: "NUTORIA-PRUEBA-1",
  customer_name: "Cliente <Nutoria>",
  customer_email: "cliente@example.com",
  document_number: "DOCUMENTO-NO-DEBE-APARECER",
  shipping_address: "Carrera 1 # 2-3",
  shipping_address_detail: "Apto 4",
  shipping_city: "Envigado",
  shipping_region: "Antioquia",
  subtotal_in_cents: 1950000,
  shipping_in_cents: 1600000,
  total_in_cents: 3550000,
  items: [{
    product_name: "Producto de prueba",
    presentation: "125 g",
    unit_price_in_cents: 1950000,
    quantity: 1,
    line_total_in_cents: 1950000,
  }],
};

test("genera confirmacion factual para el cliente sin exponer el panel", () => {
  const email = customerOrderEmail(order, "customer_order_confirmed");
  assert.match(email.subject, /NUTORIA-PRUEBA-1/);
  assert.match(email.html, /Cliente &lt;Nutoria&gt;/);
  assert.match(email.html, /Producto de prueba/);
  assert.match(email.html, /125 g/);
  assert.match(email.html, /Cant\./);
  assert.match(email.html, /Precio/);
  assert.match(email.html, /Carrera 1 # 2-3/);
  assert.match(email.html, /Apto 4/);
  assert.match(email.html, /Departamento:<\/strong> Antioquia/);
  assert.match(email.html, /Ciudad:<\/strong> Envigado/);
  assert.match(email.html, /Seguimiento del pedido/);
  assert.ok(email.html.includes("¡Gracias por tu compra!"));
  assert.ok(email.html.includes("Hemos recibido tu pago correctamente. ¡Gracias por confiar en Nutoria! Pronto comenzaremos a preparar tu pedido."));
  assert.match(email.text, /Cantidad: 1/);
  assert.match(email.text, /Subtotal:/);
  assert.match(email.text, /Información de entrega/);
  assert.doesNotMatch(email.html, /\/admin\//);
  assert.doesNotMatch(email.text, /\/admin\//);
  assert.doesNotMatch(email.html, /DOCUMENTO-NO-DEBE-APARECER/);
  assert.doesNotMatch(email.text, /DOCUMENTO-NO-DEBE-APARECER/);
});

test("genera los seguimientos aprobados con la misma referencia", () => {
  const expected = {
    customer_preparing: ["Estamos preparando tu pedido", "Estamos preparando y empacando tus productos con mucho cuidado para que lleguen en excelentes condiciones."],
    customer_dispatched: ["¡Tu pedido ya va en camino!", "Hemos despachado tus productos. A continuación, encontrarás la información de envío para consultar su recorrido."],
    customer_delivered: ["¡Tu pedido ha sido entregado!", "¡Tu pedido ha llegado! Gracias por permitirnos acompañarte en el camino hacia mejores hábitos. Esperamos que disfrutes tus productos."],
    customer_cancelled: ["Tu pedido ha sido cancelado", "no confirma una devolución, reversión ni reembolso"],
  };
  for (const [type, phrases] of Object.entries(expected)) {
    const email = customerOrderEmail(order, type);
    assert.match(email.subject, /NUTORIA-PRUEBA-1/);
    assert.match(email.html, /NUTORIA-PRUEBA-1/);
    assert.match(email.text, /NUTORIA-PRUEBA-1/);
    for (const phrase of phrases) {
      assert.ok(email.html.includes(phrase));
      assert.ok(email.text.includes(phrase));
    }
  }
});

test("muestra el progreso correcto y separa la cancelacion", () => {
  const preparing = customerOrderEmail(order, "customer_preparing");
  assert.match(preparing.html, /Confirmado/);
  assert.match(preparing.html, /En preparación/);
  assert.match(preparing.text, /Confirmado → En preparación/);

  const delivered = customerOrderEmail(order, "customer_delivered");
  assert.match(delivered.text, /Confirmado → En preparación → Despachado → Entregado/);

  const cancelled = customerOrderEmail(order, "customer_cancelled");
  assert.match(cancelled.html, /Estado: Cancelado/);
  assert.doesNotMatch(cancelled.html, /Seguimiento del pedido/);
  assert.doesNotMatch(cancelled.text, /Confirmado →/);
  assert.match(cancelled.text, /no confirma una devolución, reversión ni reembolso/);
});

test("usa exclusivamente los enlaces publicos oficiales de Nutoria", () => {
  const email = customerOrderEmail(order, "customer_order_confirmed");
  for (const url of Object.values(CUSTOMER_EMAIL_LINKS)) assert.match(email.html, new RegExp(url.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.equal(CUSTOMER_EMAIL_LINKS.logo, "https://nutoria.com.co/assets/images/email-logo-nutoria.png");
  assert.equal(CUSTOMER_EMAIL_LINKS.whatsapp, "https://wa.me/573117411563");
  assert.match(email.html, /alt="Sitio web"[^>]*>Sitio web/);
  assert.match(email.html, /alt="WhatsApp"[^>]*>WhatsApp/);
  assert.match(email.html, /alt="Instagram"[^>]*>Instagram/);
  assert.match(email.html, /alt="Facebook"[^>]*>Facebook/);
  assert.match(email.html, /class="email-logo"[^>]*width:280px;height:112px/);
  const publicResources = [...email.html.matchAll(/(?:href|src)="([^"]+)"/g)].map((match) => match[1]);
  assert.ok(publicResources.length > 0);
  assert.equal(publicResources.every((url) => Object.values(CUSTOMER_EMAIL_LINKS).includes(url)), true);
});

test("usa estructura compatible con clientes de correo comunes", () => {
  const email = customerOrderEmail(order, "customer_dispatched");
  assert.match(email.html, /role="presentation"/);
  assert.match(email.html, /style="[^"]+"/);
  assert.doesNotMatch(email.html, /<script|display:\s*(flex|grid)|position:\s*(fixed|absolute)/i);
  assert.match(email.html, /@media only screen and \(max-width:620px\)/);
});

test("omite el complemento cuando no existe y escapa contenido dinamico", () => {
  const unsafe = {
    ...order,
    customer_name: '<img src=x onerror="alert(1)">',
    shipping_address_detail: "",
    items: [{ ...order.items[0], product_name: "<script>malicioso</script>" }],
  };
  const email = customerOrderEmail(unsafe, "customer_order_confirmed");
  assert.doesNotMatch(email.html, /<script>malicioso<\/script>/);
  assert.doesNotMatch(email.html, /<img src=x/);
  assert.match(email.html, /&lt;script&gt;malicioso&lt;\/script&gt;/);
  assert.doesNotMatch(email.html, /Apto 4/);
});

test("rechaza tipos de correo al cliente no definidos", () => {
  assert.throws(() => customerOrderEmail(order, "otro"), /invalido/);
});

test("las notificaciones no incluyen el documento del cliente", async () => {
  const source = await import("node:fs/promises").then(({ readFile }) =>
    readFile(new URL("../lib/notifications.mjs", import.meta.url), "utf8"));
  assert.doesNotMatch(source, /document_number|documentNumber|Número de documento/);
});

test("cuatro correos usan franja verde, logo proporcional, fuentes con fallback y referencia apilada",()=>{
  for(const type of ["customer_order_confirmed","customer_preparing","customer_dispatched","customer_delivered"]){
    const email=customerOrderEmail({...order,reference:"REFERENCIA-COMPLETA-SIN-RECORTAR-000000000001"},type);
    assert.match(email.html,/bgcolor="#042616"[^>]*border-top:5px solid #d8a84e/);
    assert.match(email.html,/width="280" height="112" class="email-logo"/);
    assert.doesNotMatch(email.html,/logo-nutoria-180\.png/);
    assert.match(email.html,/@font-face\{font-family:Lora/);
    assert.match(email.html,/font-family:'Plus Jakarta Sans',Arial,Helvetica,sans-serif/);
    assert.match(email.html,/\[if mso\]/);
    assert.match(email.html,/Georgia,'Times New Roman',serif!important/);
    assert.match(email.html,/Referencia del pedido<\/p><p[^>]*>REFERENCIA-COMPLETA-SIN-RECORTAR-000000000001<\/p>/);
    assert.match(email.html,/text-align:center/);
  }
});

test("entrega vertical con etiquetas y valores del mismo tamaño, sin documento ni notas",()=>{
  const email=customerOrderEmail({...order,customer_phone:"TELÉFONO FICTICIO",fulfillment_notes:"NOTA-PRIVADA-NO-INCLUIR"},"customer_order_confirmed");
  const labels=["Nombre","Teléfono","Dirección","Complementos o indicaciones","Departamento","Ciudad"];
  let previous=-1;
  for(const label of labels){
    const i=email.html.indexOf(`<strong style="font-weight:700;">${label}:</strong>`);assert.ok(i>previous);previous=i;
    assert.ok(email.text.includes(`${label}:`));
  }
  assert.match(email.html,/font-size:14px;line-height:22px;font-weight:400;[^>]*><strong style="font-weight:700;">Nombre:/);
  assert.doesNotMatch(email.html,/NOTA-PRIVADA-NO-INCLUIR|DOCUMENTO-NO-DEBE-APARECER/);
  assert.doesNotMatch(email.text,/NOTA-PRIVADA-NO-INCLUIR|DOCUMENTO-NO-DEBE-APARECER/);
});

test("despacho conserva rastreo y botón de ancho completo con icono PNG y ayuda manual",()=>{
  const email=customerOrderEmail({...order,shipment_carrier:"servientrega",shipment_tracking_number:"12345678911",dispatched_at:"2026-12-04T15:00:00Z"},"customer_dispatched");
  assert.match(email.html,/Información del despacho/);
  assert.match(email.html,/background:#f7eedb;border:1px solid #d8a84e/);
  assert.ok(email.html.includes(CUSTOMER_EMAIL_TRACKING_ICON));
  assert.match(email.html,/mso-padding-alt:14px 8px/);
  assert.match(email.html,/<a href="https:\/\/www.servientrega.com\/wps\/portal\/rastreo-envio" style="display:block;[^>]*text-align:center/);
  for(const body of [email.html,email.text]){
    assert.match(body,/Consulta el recorrido de tu pedido directamente con la transportadora\./);
    assert.match(body,/Ingresa el número de guía indicado arriba en el portal oficial\./);
  }
});

test("ajuste final compacta solo padding del logo, unifica títulos y centra despacho",()=>{
  const fixture={...order,shipment_carrier:"coordinadora",shipment_tracking_number:"00000000001",dispatched_at:"2026-12-05T02:00:00Z"};
  for(const type of ["customer_order_confirmed","customer_preparing","customer_dispatched","customer_delivered"]){
    const email=customerOrderEmail(fixture,type);
    assert.match(email.html,/bgcolor="#042616" style="padding:12px 20px;background:#042616;border-top:5px solid #d8a84e/);
    assert.match(email.html,/width="280" height="112" class="email-logo"/);
    const titles=[...email.html.matchAll(/<h2 class="email-section-title" style="([^"]+)">([^<]+)<\/h2>/g)];
    assert.equal(titles.length,type==="customer_dispatched"?4:3);
    for(const [,style] of titles)assert.ok(style.includes("font-family:Lora,Georgia,'Times New Roman',serif;font-size:21px;line-height:28px;font-weight:600;color:#042616;"));
    if(type==="customer_dispatched"){
      assert.ok(titles.find(([, ,label])=>label==="Información del despacho")[1].includes("text-align:center"));
      assert.match(email.html,/<p style="[^"]*text-align:center;">Consulta el recorrido/);
      assert.match(email.text,/Fecha de despacho: 04\/12\/2026/);
      assert.match(email.html,/Fecha de despacho:<\/strong> 04\/12\/2026/);
      const visible=email.html.slice(email.html.indexOf('<h1'));
      assert.equal([...visible.matchAll(/¡Tu pedido ya va en camino!/g)].length,1);
    }
  }
});
