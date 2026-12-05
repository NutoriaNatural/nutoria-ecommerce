// Server configuration only: never infer a trusted environment from request headers.
export function runtimeEnvironment(environment = process.env) {
  const explicit = environment.NUTORIA_RUNTIME_ENV?.trim();
  const vercel = environment.VERCEL_ENV?.trim();
  const hasPreviewDatabase = Boolean(environment.POSTGRES_URL_ADMIN_PREVIEW?.trim());
  const signals = [explicit, vercel].filter(Boolean);
  if (signals.some(value => !["preview", "production"].includes(value))) return "unknown";
  if (new Set(signals).size > 1) return "unknown";
  // A Preview-only credential is a second independent safety signal, not a fallback URL.
  if (hasPreviewDatabase && signals.includes("production")) return "unknown";
  if (signals.includes("preview") || hasPreviewDatabase) return "preview";
  if (signals.includes("production")) return "production";
  return "unknown";
}

export function realNotificationsAllowed(environment = process.env) {
  return runtimeEnvironment(environment) === "production";
}

export function assertRealNotificationsAllowed(environment = process.env) {
  if (!realNotificationsAllowed(environment)) {
    throw new Error("Envio real bloqueado fuera de Production identificado.");
  }
}
