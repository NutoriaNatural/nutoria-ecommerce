import pg from "pg";

const { Pool } = pg;

let pool;

export function secureConnectionString(value) {
  const url = new URL(value);
  if (["prefer", "require", "verify-ca"].includes(url.searchParams.get("sslmode"))) {
    url.searchParams.set("sslmode", "verify-full");
  }
  return url.toString();
}

export function databaseConnectionString(environment = process.env) {
  const key = environment.VERCEL_ENV === "preview" ? "POSTGRES_URL_ADMIN_PREVIEW" : "POSTGRES_URL";
  const value = environment[key]?.trim();
  if (!value) throw new Error(`Falta la variable de entorno ${key}. Conexión bloqueada.`);
  return secureConnectionString(value);
}

export function getDatabase() {
  const connectionString = databaseConnectionString();

  if (!pool) {
    pool = new Pool({
      connectionString,
      max: 5,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 10_000,
    });
  }

  return pool;
}
export async function closeDatabase() {
  if (!pool) return;
  await pool.end();
  pool = undefined;
}
