import { runtimeEnvironment } from './runtime-environment.mjs';

export function catalogRuntimeAllowed(environment = process.env) {
  const runtime = runtimeEnvironment(environment);
  return runtime === 'preview' || (runtime === 'production' && environment.NUTORIA_RUNTIME_ENV?.trim() === 'production');
}

export async function verifyProductionCatalogConnection(database) {
  const result = await database.query("SELECT current_database() AS database, current_setting('neon.branch_id', true) AS branch");
  const identity = result.rows[0];
  if (identity?.database !== 'neondb' || identity?.branch !== 'br-dry-wildflower-awds0no3') {
    throw Object.assign(new Error('Conexión de catálogo no identificada. Operación bloqueada.'), { status: 503 });
  }
}
