// Generates files only; never connects to PostgreSQL, Wompi, email or WhatsApp.
import { mkdir, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { customerOrderEmail } from "../lib/customer-email-template.mjs";

if (!process.argv[2]) throw new Error("Indica una carpeta local de salida fuera del árbol desplegable.");
const output = resolve(process.argv[2]);
await mkdir(output, { recursive: true });
const order = {
  reference:"NUTORIA-EJEMPLO-SIN-VALIDEZ", customer_name:"Cliente de demostración",
  shipping_address:"Dirección ficticia de demostración", shipping_address_detail:"Datos ficticios; no corresponde a una compra",
  shipping_city:"Envigado", shipping_region:"Antioquia", subtotal_in_cents:2000000, shipping_in_cents:1600000, total_in_cents:3600000,
  shipment_carrier:"coordinadora", shipment_tracking_number:"00000000001", // Synthetic; never query a carrier with this example.
  dispatched_at:"2026-12-04T15:00:00Z", delivered_at:"2026-12-05T15:00:00Z",
  items:[{product_name:"Producto de demostración",presentation:"250 g",quantity:1,unit_price_in_cents:2000000,line_total_in_cents:2000000}],
};
for (const type of ["customer_order_confirmed","customer_preparing","customer_dispatched","customer_delivered"]) {
  const email=customerOrderEmail(order,type);
  await writeFile(join(output,`${type}.html`),email.html,"utf8");
  await writeFile(join(output,`${type}.txt`),email.text,"utf8");
}
const own=customerOrderEmail({...order,shipment_carrier:"own_delivery",shipment_tracking_number:null},"customer_dispatched");
await writeFile(join(output,"customer_dispatched_own_delivery.html"),own.html,"utf8");
console.log("4 correos HTML/texto y ejemplo de domicilio propio generados con datos ficticios. No se enviaron correos.");
