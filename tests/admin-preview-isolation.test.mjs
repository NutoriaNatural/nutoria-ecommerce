import test from "node:test";
import assert from "node:assert/strict";
import { databaseConnectionString, previewBranchId, verifiedPreviewConnection } from "../db/client.mjs";
import { runtimeEnvironment, realNotificationsAllowed, assertRealNotificationsAllowed } from "../lib/runtime-environment.mjs";
import { dispatchOrderNotifications, retryOrderNotifications } from "../lib/notifications.mjs";

const production = "postgresql://example:fake@production.example.test/nutoria?sslmode=require";
const preview = "postgresql://example:fake@preview.example.test/nutoria?sslmode=require";
test("Preview requiere su URL específica y nunca utiliza POSTGRES_URL como fallback", () => {
  assert.throws(() => databaseConnectionString({ VERCEL_ENV:"preview", POSTGRES_URL:production }), /POSTGRES_URL_ADMIN_PREVIEW/);
  assert.throws(() => databaseConnectionString({ VERCEL_ENV:"preview", POSTGRES_URL:production, POSTGRES_URL_ADMIN_PREVIEW:"  " }), /Conexión bloqueada/);
  const result = new URL(databaseConnectionString({ VERCEL_ENV:"preview", POSTGRES_URL:production, POSTGRES_URL_ADMIN_PREVIEW:preview }));
  assert.equal(result.hostname,"preview.example.test");
  assert.equal(result.searchParams.get("sslmode"),"verify-full");
});
test("Production identificado conserva POSTGRES_URL", () => {
  assert.equal(new URL(databaseConnectionString({ VERCEL_ENV:"production", POSTGRES_URL:production })).hostname,"production.example.test");
});

test("Production mantiene los tres canales e idempotencia; cambio a Preview bloquea cada proveedor", async () => {
  const keys = ["VERCEL_ENV", "NUTORIA_RUNTIME_ENV", "POSTGRES_URL_ADMIN_PREVIEW", "RESEND_API_KEY", "ORDER_FROM_EMAIL", "ORDER_NOTIFICATION_EMAIL", "WHATSAPP_ACCESS_TOKEN", "WHATSAPP_PHONE_NUMBER_ID", "ORDER_NOTIFICATION_WHATSAPP", "WHATSAPP_ORDER_TEMPLATE", "WHATSAPP_GRAPH_VERSION", "WHATSAPP_TEMPLATE_LANGUAGE"];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  const originalFetch = globalThis.fetch;
  try {
    delete process.env.VERCEL_ENV;
    delete process.env.POSTGRES_URL_ADMIN_PREVIEW;
    for (const key of keys.filter(key => !["VERCEL_ENV", "NUTORIA_RUNTIME_ENV", "POSTGRES_URL_ADMIN_PREVIEW"].includes(key))) process.env[key] = "fake-test-only";
    for (const channel of ["email", "customer_email", "whatsapp"]) {
      for (const interrupt of [false, true]) {
        process.env.NUTORIA_RUNTIME_ENV = "production";
        let requests = 0;
        globalThis.fetch = async (url, options) => {
          requests++;
          assert.ok(String(url).startsWith(channel === "whatsapp" ? "https://graph.facebook.com/" : "https://api.resend.com/"));
          if (channel !== "whatsapp") assert.equal(options.headers["Idempotency-Key"], "order/demo/customer_order_confirmed/" + channel);
          return { ok:true, json:async () => ({ id:"mock-provider", messages:[{ id:"mock-provider" }] }) };
        };
        const database = { async query(sql) {
          if (sql.startsWith("SELECT id FROM notification_jobs")) return { rowCount:1, rows:[{ id:1 }] };
          if (sql.startsWith("SELECT * FROM orders")) return { rowCount:1, rows:[{ id:"demo", reference:"DEMO", customer_name:"Ficticio", customer_email:"demo@example.invalid", total_in_cents:100, subtotal_in_cents:100, shipping_in_cents:0 }] };
          if (sql.startsWith("SELECT * FROM order_items")) return { rowCount:0, rows:[] };
          if (sql.includes("status = 'processing'")) {
            if (interrupt) process.env.NUTORIA_RUNTIME_ENV = "preview";
            return { rowCount:1, rows:[{ id:1, channel, notification_type:"customer_order_confirmed" }] };
          }
          return { rowCount:1, rows:[] };
        } };
        const result = await dispatchOrderNotifications("demo", database);
        assert.equal(requests, interrupt ? 0 : 1);
        assert.equal(result[0].sent, !interrupt);
      }
    }
  } finally {
    globalThis.fetch = originalFetch;
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key];
    }
  }
});

test("Preview no depende de VERCEL_ENV: marcador o credencial especifica impiden fallback", () => {
  for (const environment of [
    { NUTORIA_RUNTIME_ENV:"preview", POSTGRES_URL_ADMIN_PREVIEW:preview, POSTGRES_URL:production },
    { POSTGRES_URL_ADMIN_PREVIEW:preview, POSTGRES_URL:production },
  ]) {
    assert.equal(runtimeEnvironment(environment), "preview");
    assert.equal(new URL(databaseConnectionString(environment)).hostname, "preview.example.test");
    assert.equal(realNotificationsAllowed(environment), false);
    assert.throws(() => assertRealNotificationsAllowed(environment), /bloqueado/);
  }
});

test("Entornos desconocidos o contradictorios bloquean DB y todos los envios", () => {
  for (const environment of [
    { POSTGRES_URL:production },
    { VERCEL_ENV:"development", POSTGRES_URL:production },
    { NUTORIA_RUNTIME_ENV:"production", VERCEL_ENV:"preview", POSTGRES_URL:production },
    { VERCEL_ENV:"production", POSTGRES_URL_ADMIN_PREVIEW:preview, POSTGRES_URL:production },
    { NUTORIA_RUNTIME_ENV:"typo", POSTGRES_URL_ADMIN_PREVIEW:preview },
  ]) {
    assert.equal(runtimeEnvironment(environment), "unknown");
    assert.throws(() => databaseConnectionString(environment), /bloqueada/i);
    assert.equal(realNotificationsAllowed(environment), false);
  }
  assert.equal(realNotificationsAllowed({ NUTORIA_RUNTIME_ENV:"production" }), true);
});

test("Preview exige identidad Neon explicita antes de abrir una conexion", () => {
  assert.throws(() => previewBranchId({}), /bloqueada/i);
  assert.throws(() => previewBranchId({ NUTORIA_PREVIEW_NEON_BRANCH_ID:"main" }), /bloqueada/i);
  assert.equal(previewBranchId({ NUTORIA_PREVIEW_NEON_BRANCH_ID:"br-isolated-test" }), "br-isolated-test");
});

test("La comprobacion de rama solo permite conexiones coincidentes y destruye las inseguras", async () => {
  for (const actual of ["br-isolated-test", "br-production", null]) {
    const queries = [], releases = [];
    const client = { async query(sql) { queries.push(sql); return { rows:[{ branch_id:actual }] }; }, release(destroy) { releases.push(destroy); } };
    const pool = { async connect() { return client; } };
    if (actual === "br-isolated-test") assert.equal(await verifiedPreviewConnection(pool, actual), client);
    else await assert.rejects(verifiedPreviewConnection(pool, "br-isolated-test"), /bloqueada/i);
    assert.deepEqual(queries, ["SELECT current_setting('neon.branch_id', true) AS branch_id"]);
    assert.deepEqual(releases, actual === "br-isolated-test" ? [] : [true]);
  }
});

test("Sin VERCEL_ENV Preview y entorno desconocido no consultan cola ni proveedores", async () => {
  const keys = ["VERCEL_ENV", "NUTORIA_RUNTIME_ENV", "POSTGRES_URL_ADMIN_PREVIEW"];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  const originalFetch = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = () => { requests++; throw Error("Proveedor prohibido"); };
  const database = { query() { throw Error("Cola prohibida"); } };
  try {
    for (const key of keys) delete process.env[key];
    for (const marker of [undefined, "preview"]) {
      if (marker) process.env.NUTORIA_RUNTIME_ENV = marker;
      assert.deepEqual(await dispatchOrderNotifications("demo", database), []);
      assert.deepEqual(await retryOrderNotifications("demo", database), []);
    }
    assert.equal(requests, 0);
  } finally {
    globalThis.fetch = originalFetch;
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key];
    }
  }
});
test("Preview bloquea notificaciones y reintentos antes de acceder a DB o proveedores", async () => {
  const previous = process.env.VERCEL_ENV;
  process.env.VERCEL_ENV="preview";
  const database = { query(){throw Error("No debe consultar ni modificar trabajos");} };
  try {
    assert.deepEqual(await dispatchOrderNotifications("demo",database),[]);
    assert.deepEqual(await retryOrderNotifications("demo",database),[]);
    assert.deepEqual(await dispatchOrderNotifications("demo"),[]);
  } finally {
    if (previous === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV=previous;
  }
});
