import { getDatabase } from "../db/client.mjs";
import { orderFilters } from "./order-search.mjs";

// One consistent, read-only snapshot. Never read bank credentials or internal notes.
export async function commercialData(filters = {}, database = getDatabase()) {
  const {where,values}=orderFilters(filters), client=await database.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const orders=(await client.query(`SELECT id, reference, customer_name, document_number,
      customer_phone, customer_email, shipping_address, shipping_address_detail, shipping_region,
      shipping_city, subtotal_in_cents, shipping_in_cents, total_in_cents, currency,
      order_status, payment_status, fulfillment_status, created_at, paid_at,
      shipment_carrier, shipment_carrier_name, shipment_tracking_number, dispatched_at, delivered_at
      FROM orders ${where} ORDER BY created_at DESC, id DESC`,values)).rows;
    const items=(await client.query(`SELECT order_items.* FROM order_items
      JOIN (SELECT id FROM orders ${where}) selected ON selected.id=order_items.order_id
      ORDER BY order_items.order_id,order_items.id`,values)).rows;
    await client.query("COMMIT");return {orders,items};
  }catch(error){await client.query("ROLLBACK").catch(()=>{});throw error;}finally{client.release();}
}

export async function remissionOrder(id, database = getDatabase(), { create = true } = {}) {
  const client=await database.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
    const order=(await client.query(`SELECT id, reference, customer_name,document_number,customer_phone,
      customer_email,shipping_address,shipping_address_detail,shipping_region,shipping_city,
      subtotal_in_cents,shipping_in_cents,total_in_cents,payment_status,created_at,
      shipment_carrier,shipment_carrier_name,shipment_tracking_number,dispatched_at
      FROM orders WHERE id=$1 FOR SHARE`,[id])).rows[0];
    if(!order)throw Object.assign(new Error("Pedido no encontrado."),{status:404});
    if(order.payment_status!=="approved")throw Object.assign(new Error("La remisión requiere un pago aprobado."),{status:409});
    let remission=(await client.query("SELECT number,issued_at FROM order_remissions WHERE order_id=$1",[id])).rows[0];
    if(!remission&&!create)throw Object.assign(new Error("Genera primero la remisión del pedido."),{status:409});
    if(!remission){
      remission=(await client.query("INSERT INTO order_remissions(order_id) VALUES($1) ON CONFLICT(order_id) DO NOTHING RETURNING number,issued_at",[id])).rows[0];
      if(!remission)remission=(await client.query("SELECT number,issued_at FROM order_remissions WHERE order_id=$1",[id])).rows[0];
    }
    const items=(await client.query("SELECT product_name,presentation,quantity,unit_price_in_cents,line_total_in_cents FROM order_items WHERE order_id=$1 ORDER BY id",[id])).rows;
    await client.query("COMMIT");return {...order,items,remission};
  }catch(error){await client.query("ROLLBACK").catch(()=>{});throw error;}finally{client.release();}
}
