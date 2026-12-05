import pg from "pg";
import { runtimeEnvironment } from "../lib/runtime-environment.mjs";

const { Pool } = pg;

let pool;
let database;
let poolIdentity;

export function secureConnectionString(value) {
  const url = new URL(value);
  if (["prefer", "require", "verify-ca"].includes(url.searchParams.get("sslmode"))) {
    url.searchParams.set("sslmode", "verify-full");
  }
  return url.toString();
}

export function databaseConnectionString(environment = process.env) {
  const runtime = runtimeEnvironment(environment);
  if (runtime === "unknown") throw new Error("Entorno no identificado. Conexion bloqueada.");
  const key = runtime === "preview" ? "POSTGRES_URL_ADMIN_PREVIEW" : "POSTGRES_URL";
  const value = environment[key]?.trim();
  if (!value) throw new Error(`Falta la variable de entorno ${key}. Conexión bloqueada.`);
  return secureConnectionString(value);
}

export function previewBranchId(environment = process.env) {
  const branch = environment.NUTORIA_PREVIEW_NEON_BRANCH_ID?.trim();
  if (!branch || !/^br-[a-z0-9-]+$/.test(branch)) {
    throw new Error("Falta identificar NUTORIA_PREVIEW_NEON_BRANCH_ID. Conexion bloqueada.");
  }
  return branch;
}

// Only this read-only identity query can run before the Preview connection is trusted.
export async function verifiedPreviewConnection(pool, branchId) {
  const client = await pool.connect();
  try {
    const result = await client.query("SELECT current_setting('neon.branch_id', true) AS branch_id");
    if (result.rows[0]?.branch_id !== branchId) {
      throw new Error("La base de datos no corresponde a Neon Preview. Conexion bloqueada.");
    }
    return client;
  } catch (error) {
    client.release(true);
    throw error;
  }
}

export function getDatabase() {
  const connectionString = databaseConnectionString();
  const runtime = runtimeEnvironment();
  const branchId = runtime === "preview" ? previewBranchId() : null;
  const identity = JSON.stringify([runtime, connectionString, branchId]);
  if (pool && identity !== poolIdentity) throw new Error("Cambio de entorno de conexion bloqueado.");

  if (!pool) {
    pool = new Pool({
      connectionString,
      max: 5,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 10_000,
    });
    poolIdentity = identity;
    database = runtime === "production" ? pool : {
      connect: () => verifiedPreviewConnection(pool, branchId),
      async query(...args) {
        const client = await verifiedPreviewConnection(pool, branchId);
        try { return await client.query(...args); }
        finally { client.release(); }
      },
    };
  }

  return database;
}
export async function closeDatabase() {
  if (!pool) return;
  await pool.end();
  pool = undefined;
  database = undefined;
  poolIdentity = undefined;
}
