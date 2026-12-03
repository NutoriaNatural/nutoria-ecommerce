import test from "node:test";
import assert from "node:assert/strict";
import { databaseConnectionString } from "../db/client.mjs";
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
test("Production conserva POSTGRES_URL e ignora la URL administrativa de pruebas", () => {
  assert.equal(new URL(databaseConnectionString({ VERCEL_ENV:"production", POSTGRES_URL:production, POSTGRES_URL_ADMIN_PREVIEW:preview })).hostname,"production.example.test");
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
