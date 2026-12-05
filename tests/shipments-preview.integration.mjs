// Run explicitly, never as part of the unit suite. Uses only the pinned Neon Preview branch.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { getDatabase, closeDatabase } from "../db/client.mjs";
import { runtimeEnvironment } from "../lib/runtime-environment.mjs";
import { createOrder } from "../lib/orders.mjs";
import { getOrderDetail, updateFulfillmentStatus } from "../lib/admin-orders.mjs";
import { dispatchOrderNotifications, retryOrderNotifications } from "../lib/notifications.mjs";

assert.equal(runtimeEnvironment(), "preview", "Only identified Preview is allowed");
let database = getDatabase(); // Requires pinned branch identity before any application query.
let orderId;
const originalFetch = globalThis.fetch;
globalThis.fetch = () => { throw Error("External requests prohibited in this test"); };
try {
  const created = await createOrder({
    idempotencyKey: `shipment_isolation_test_${randomUUID()}`,
    requestedItems: [{ id:"producto-2-125g", quantity:1 }],
    customerInput: {
      name:"Prueba aislada despachos", email:"shipment-test@example.invalid", phone:"3000000000",
      documentNumber:"CC 1122334455", address:"Direccion ficticia 123", addressDetail:"Prueba sin entrega",
      city:"Envigado", region:"Antioquia",
    },
  }, database);
  orderId = created.order.id;
  // Only this newly created fictional order; no Wompi event, payment or provider is invoked.
  await database.query("UPDATE orders SET payment_status = 'approved', fulfillment_status = 'preparing' WHERE id = $1", [orderId]);
  await updateFulfillmentStatus({ id:orderId, status:"dispatched", notes:"Solo prueba aislada", shipment:{ carrier:"own_delivery" } }, database);
  let detail = await getOrderDetail(orderId, database);
  assert.equal(detail.shipment_carrier, "own_delivery");
  assert.equal(detail.shipment_tracking_number, null);
  assert.ok(detail.dispatched_at);
  const date = new Date(detail.dispatched_at).getTime();
  const jobs = detail.notifications.map(job => job.id);
  assert.equal(detail.notifications.filter(job => job.notification_type === "customer_dispatched").length, 1);

  await closeDatabase();
  database = getDatabase(); // New pool and fresh identity verification, not an in-memory read-back.
  detail = await getOrderDetail(orderId, database);
  assert.equal(detail.shipment_carrier, "own_delivery");
  assert.equal(new Date(detail.dispatched_at).getTime(), date);
  for (const trackingNumber of ["00000000001", "00000000002"]) {
    const result = await updateFulfillmentStatus({ id:orderId, status:"dispatched", notes:"Correccion ficticia", shipment:{ carrier:"coordinadora", trackingNumber } }, database);
    assert.equal(result.customerNotificationQueued, false);
  }
  await closeDatabase();
  database = getDatabase();
  detail = await getOrderDetail(orderId, database);
  assert.equal(detail.shipment_tracking_number, "00000000002");
  assert.equal(new Date(detail.dispatched_at).getTime(), date);
  assert.deepEqual(detail.notifications.map(job => job.id), jobs);
  assert.ok(detail.history.some(entry => entry.shipment_change?.after?.trackingNumber === "00000000002"));
  assert.deepEqual(await dispatchOrderNotifications(orderId, database), []);
  assert.deepEqual(await retryOrderNotifications(orderId, database), []);
  const fresh = await getOrderDetail(orderId, database);
  assert.ok(fresh.notifications.every(job => job.status === "pending" && job.attempts === 0));
  console.log("PASS: own delivery, persistent read-back, guide correction/history, unchanged notification jobs, zero external calls.");
} finally {
  try {
    if (orderId) {
      // Never delete by dates, customer data or patterns: only our captured, freshly generated ID.
      await database.query("DELETE FROM orders WHERE id = $1", [orderId]);
      const remaining = await database.query("SELECT id FROM orders WHERE id = $1", [orderId]);
      assert.equal(remaining.rowCount, 0);
      console.log("Fictional test order removed.");
    }
  } finally {
    globalThis.fetch = originalFetch;
    await closeDatabase();
  }
}
