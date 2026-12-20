export function sandboxEnvironments(environment = process.env) {
  const identify = (name, prefix) => {
    const value = environment[name]?.trim();
    return !value ? 'missing' : value.startsWith(prefix) ? 'test' : 'not_test';
  };
  return {
    publicKey: identify('WOMPI_PUBLIC_KEY', 'pub_test_'),
    integrity: identify('WOMPI_INTEGRITY_SECRET', 'test_integrity_'),
    events: identify('WOMPI_EVENTS_SECRET', 'test_events_'),
  };
}

export function sandboxBaseUrl(environment = process.env) {
  const candidate = environment.NUTORIA_PREVIEW_BASE_URL?.trim() ||
    (environment.VERCEL_URL ? `https://${environment.VERCEL_URL}` : '');
  const url = new URL(candidate);
  if (url.protocol !== 'https:' || !url.hostname.endsWith('.vercel.app') ||
      url.username || url.password || url.port || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Falta una URL segura y exclusiva de Vercel Preview.');
  }
  return url.origin;
}
