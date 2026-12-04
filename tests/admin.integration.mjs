import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { getDatabase, closeDatabase } from "../db/client.mjs";
import { createOrder } from "../lib/orders.mjs";
import { processVerifiedWompiEvent } from "../lib/wompi-events.mjs";
import { getOrderDetail, listOrders, updateFulfillmentStatus } from "../lib/admin-orders.mjs";

if (process.env.VERCEL_ENV !== "preview" || !process.env.POSTGRES_URL_ADMIN_PREVIEW) {
  throw new Error("Esta prueba solo se permite en Preview con su conexión específica.");
}
const database = getDatabase();
let orderId;
try {
  const created = await createOrder({
    idempotencyKey: `admin_test_${randomUUID()}`,
    requestedItems: [{ id: "producto-2-125g", quantity: 2 }],
    customerInput: {
      name: "Prueba Panel Preview", email: "admin-preview@example.com", phone: "3000000000",
      documentNumber: "CC 1122334455",
      address: "Direccion de prueba", addressDetail: "Detalle", city: "Envigado", region: "Antioquia",
    },
  }, database);
  orderId = created.order.id;
  const transaction = {
    id: `admin-test-tx-${randomUUID()}`, reference: created.order.reference,
    status: "APPROVED", amount_in_cents: created.order.total * 100,
    currency: "COP", payment_method_type: "TEST",
  };
  const checksum = createHash("sha256").update(randomUUID()).digest("hex");
  const result = await processVerifiedWompiEvent({
    event: "transaction.updated", environment: "test", timestamp: Date.now(),
    data: { transaction }, signature: { checksum },
  }, database);
  assert.equal(result.newlyApproved, true);

  let detail = await getOrderDetail(orderId, database);
  assert.equal(detail.payment_status, "approved");
  assert.equal(detail.fulfillment_status, "ready_to_prepare");
  assert.equal(detail.document_number, "CC 1122334455");
  assert.deepEqual(detail.notifications.map((job) => job.channel), ["email", "whatsapp", "customer_email"]);

  await updateFulfillmentStatus({ id: orderId, status: "preparing", notes: "Prueba interna" }, database);
  await updateFulfillmentStatus({ id: orderId, status: "dispatched", notes: "Transportadora de prueba", shipment:{carrier:"coordinadora",trackingNumber:"GUIA-FICTICIA"} }, database);
  detail = await getOrderDetail(orderId, database);
  const dispatchDate = detail.dispatched_at;
  assert.equal(detail.shipment_tracking_number,"GUIA-FICTICIA");
  const dispatchJob = detail.notifications.find(job=>job.notification_type==="customer_dispatched");
  const repaired = await updateFulfillmentStatus({
    id: orderId, status: "dispatched", notes: "Corrección sin reenviar", shipment:{carrier:"coordinadora",trackingNumber:"GUIA-FICTICIA-CORREGIDA"},
  }, database);
  assert.equal(repaired.customerNotificationQueued, false);
  detail=await getOrderDetail(orderId,database);
  assert.equal(detail.shipment_tracking_number,"GUIA-FICTICIA-CORREGIDA");
  assert.equal(new Date(detail.dispatched_at).getTime(),new Date(dispatchDate).getTime());
  assert.equal(detail.notifications.find(job=>job.notification_type==="customer_dispatched").id,dispatchJob.id);
  assert.equal(detail.notifications.filter(job=>job.notification_type==="customer_dispatched").length,1);
  assert.equal(detail.history[0].shipment_change.after.trackingNumber,"GUIA-FICTICIA-CORREGIDA");
  await assert.rejects(
    updateFulfillmentStatus({ id: orderId, status: "cancelled", notes: "" }, database),
    /motivo de la cancelacion/,
  );
  await updateFulfillmentStatus({ id: orderId, status: "delivered", notes: "Entrega de prueba" }, database);
  await assert.rejects(
    updateFulfillmentStatus({ id: orderId, status: "cancelled", notes: "No debe permitirse" }, database),
    /entregado no se puede cancelar/,
  );
  detail = await getOrderDetail(orderId, database);
  assert.equal(detail.fulfillment_status, "delivered");
  assert.equal(detail.history.length, 5);
  assert.deepEqual(
    detail.notifications.filter((job) => job.channel === "customer_email").map((job) => job.notification_type),
    ["customer_order_confirmed", "customer_preparing", "customer_dispatched", "customer_delivered"],
  );
  const listed = await listOrders({ status: "delivered" }, database);
  const listedOrder = listed.find((order) => order.id === orderId);
  assert.ok(listedOrder);
  assert.equal(Object.hasOwn(listedOrder, "document_number"), false);
  assert.equal(Object.hasOwn(listedOrder, "customer_email"), false);
  assert.equal(Object.hasOwn(listedOrder, "customer_phone"), false);
  console.log("Panel Preview: pedido, cola unica y seguimiento hasta entrega verificados.");
} finally {
  if (orderId) await database.query("DELETE FROM orders WHERE id = $1", [orderId]);
  await closeDatabase();
}
