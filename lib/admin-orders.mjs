import { getDatabase } from "../db/client.mjs";
import { validateShipment, shipmentSnapshot } from "./shipment.mjs";
import { ordersQuery } from "./order-search.mjs";

export async function searchOrders(filters = {}, database = getDatabase()) {
  const query = ordersQuery(filters);
  return (await database.query(query.text, query.values)).rows[0];
}

export const fulfillmentStatuses = [
  "awaiting_payment",
  "ready_to_prepare",
  "preparing",
  "dispatched",
  "delivered",
  "cancelled",
];

const clean = (value, maximum) =>
  typeof value === "string" ? value.trim().slice(0, maximum) : "";

const customerNotificationByStatus = {
  preparing: "customer_preparing",
  dispatched: "customer_dispatched",
  delivered: "customer_delivered",
  cancelled: "customer_cancelled",
};

export async function listOrders({ status = "", limit = 100 } = {}, database = getDatabase()) {
  const filters = [];
  const parameters = [];
  if (status) {
    if (!fulfillmentStatuses.includes(status)) throw new TypeError("Estado invalido.");
    parameters.push(status);
    filters.push(`fulfillment_status = $${parameters.length}`);
  }
  parameters.push(Math.min(Math.max(Number(limit) || 100, 1), 200));
  const result = await database.query(
    `SELECT id, reference, order_status, payment_status, fulfillment_status,
            customer_name,
            total_in_cents, currency, created_at, paid_at, dispatched_at, delivered_at
     FROM orders
     ${filters.length ? `WHERE ${filters.join(" AND ")}` : ""}
     ORDER BY created_at DESC LIMIT $${parameters.length}`,
    parameters,
  );
  return result.rows;
}

export async function getOrderDetail(id, database = getDatabase()) {
  const orderResult = await database.query(
    `SELECT id, reference, order_status, payment_status, fulfillment_status,
            customer_name, customer_email, customer_phone, document_number,
            shipping_address, shipping_address_detail, shipping_city, shipping_region,
            shipping_country, currency, subtotal_in_cents, shipping_in_cents,
            total_in_cents, wompi_transaction_id, wompi_payment_method_type,
            paid_at, created_at, updated_at, dispatched_at, delivered_at,
            fulfillment_notes,
            to_jsonb(orders)->>'shipment_carrier' AS shipment_carrier,
            to_jsonb(orders)->>'shipment_carrier_name' AS shipment_carrier_name,
            to_jsonb(orders)->>'shipment_tracking_number' AS shipment_tracking_number
     FROM orders WHERE id = $1`,
    [id],
  );
  if (!orderResult.rowCount) return null;
  const [items, history, notifications] = await Promise.all([
    database.query("SELECT * FROM order_items WHERE order_id = $1 ORDER BY id", [id]),
    database.query(
      "SELECT fulfillment_status, notes, changed_by, created_at, to_jsonb(order_status_history)->'shipment_change' AS shipment_change FROM order_status_history WHERE order_id = $1 ORDER BY created_at DESC, id DESC",
      [id],
    ),
    database.query(
      `SELECT id, notification_type, channel, status, attempts, last_error, sent_at, updated_at
       FROM notification_jobs WHERE order_id = $1 ORDER BY id`,
      [id],
    ),
  ]);
  return { ...orderResult.rows[0], items: items.rows, history: history.rows, notifications: notifications.rows };
}

export async function updateFulfillmentStatus({ id, status, notes, shipment }, database = getDatabase()) {
  if (!fulfillmentStatuses.includes(status)) throw new TypeError("Estado invalido.");
  const safeNotes = clean(notes, 500);
  const client = await database.connect();
  try {
    await client.query("BEGIN");
    const current = await client.query("SELECT * FROM orders WHERE id = $1 FOR UPDATE", [id]);
    if (!current.rowCount) {
      await client.query("ROLLBACK");
      return null;
    }
    if (status === "cancelled" && current.rows[0].fulfillment_status === "delivered") {
      throw new TypeError("Un pedido entregado no se puede cancelar.");
    }
    if (status === "cancelled" && !safeNotes) {
      throw new TypeError("Debes indicar el motivo de la cancelacion en las notas internas.");
    }
    if (status !== "cancelled" && current.rows[0].payment_status !== "approved") {
      throw new TypeError("No puedes preparar o despachar un pedido que no esta pagado.");
    }
    const previous = current.rows[0];
    const stateChanged = previous.fulfillment_status !== status;
    const shipmentProvided = shipment !== undefined;
    const hasShipmentColumns = Object.hasOwn(previous, "shipment_carrier");
    if (!hasShipmentColumns && (shipmentProvided || (stateChanged && status === "dispatched"))) {
      throw new TypeError("Falta aplicar la migración 006_order_shipments.sql en la base de datos de este entorno.");
    }
    if (shipmentProvided && status !== "dispatched" && !(!stateChanged && status === "delivered")) {
      throw new TypeError("Los datos de despacho solo se guardan en pedidos despachados o entregados.");
    }
    const nextShipment = shipmentProvided || (stateChanged && status === "dispatched")
      ? validateShipment(shipment)
      : { shipment_carrier: previous.shipment_carrier || null, shipment_carrier_name: previous.shipment_carrier_name || null, shipment_tracking_number: previous.shipment_tracking_number || null };
    const before = shipmentSnapshot(previous), after = shipmentSnapshot(nextShipment);
    const shipmentChanged = JSON.stringify(before) !== JSON.stringify(after);
    if (!stateChanged && !shipmentChanged && safeNotes === previous.fulfillment_notes) {
      await client.query("COMMIT");
      return { ...previous, customerNotificationQueued: false };
    }
    const customerNotification = stateChanged && previous.payment_status === "approved"
      ? customerNotificationByStatus[status]
      : null;
    const updated = await client.query(
      `UPDATE orders SET fulfillment_status = $2, fulfillment_notes = $3,
         dispatched_at = CASE WHEN $2 = 'dispatched' THEN COALESCE(dispatched_at, CURRENT_TIMESTAMP) ELSE dispatched_at END,
         delivered_at = CASE WHEN $2 = 'delivered' THEN COALESCE(delivered_at, CURRENT_TIMESTAMP) ELSE delivered_at END,
         ${hasShipmentColumns ? "shipment_carrier = $4, shipment_carrier_name = $5, shipment_tracking_number = $6," : ""}
         updated_at = CURRENT_TIMESTAMP
       WHERE id = $1 RETURNING *`,
      hasShipmentColumns ? [id, status, safeNotes, nextShipment.shipment_carrier, nextShipment.shipment_carrier_name, nextShipment.shipment_tracking_number] : [id, status, safeNotes],
    );
    await client.query(
      `INSERT INTO order_status_history (order_id, fulfillment_status, notes, changed_by${shipmentChanged ? ", shipment_change" : ""})
       VALUES ($1, $2, $3, 'admin'${shipmentChanged ? ", $4::jsonb" : ""})`,
      shipmentChanged ? [id, status, safeNotes, JSON.stringify({ before, after })] : [id, status, safeNotes],
    );
    let queued = false;
    if (customerNotification) {
      const job = await client.query(
        `INSERT INTO notification_jobs (order_id, notification_type, channel)
         VALUES ($1, $2, 'customer_email')
         ON CONFLICT (order_id, notification_type, channel) DO NOTHING RETURNING id`,
        [id, customerNotification],
      );
      queued = job.rowCount > 0;
    }
    await client.query("COMMIT");
    return { ...updated.rows[0], customerNotificationQueued: queued };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
