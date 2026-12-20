import test from 'node:test';
import assert from 'node:assert/strict';
import { sandboxBaseUrl, sandboxEnvironments } from '../lib/wompi-preview.mjs';
import { paymentReturnUrl } from '../api/wompi/checkout.js';
import config from '../api/wompi/config.js';

test('retorno Preview explícito sin variables de sistema; Production no cambia', () => {
  const environment = { NUTORIA_RUNTIME_ENV: 'preview', NUTORIA_PREVIEW_BASE_URL: 'https://nutoria-cart-sandbox-nutorianatural.vercel.app' };
  assert.equal(paymentReturnUrl(environment), `${environment.NUTORIA_PREVIEW_BASE_URL}/?payment=return`);
  assert.throws(() => paymentReturnUrl({ NUTORIA_RUNTIME_ENV: 'preview' }));
  for (const value of ['https://nutoria.com.co', 'http://preview.vercel.app', 'https://user:pass@preview.vercel.app', 'https://preview.vercel.app/path']) assert.throws(() => sandboxBaseUrl({ NUTORIA_PREVIEW_BASE_URL: value }));
  assert.equal(paymentReturnUrl({ NUTORIA_RUNTIME_ENV: 'production' }), 'https://nutoria.com.co/?payment=return');
});

test('configuración de pruebas no utiliza aliases de Production y exige las tres llaves', () => {
  assert.deepEqual(sandboxEnvironments({ WOMPI_PUBLIC_KEY_PROD: 'pub_prod_ficticio' }), { publicKey: 'missing', integrity: 'missing', events: 'missing' });
  assert.equal(sandboxEnvironments({ WOMPI_PUBLIC_KEY: 'pub_prod_ficticio' }).publicKey, 'not_test');
  assert.deepEqual(sandboxEnvironments({ WOMPI_PUBLIC_KEY: 'pub_test_ficticio', WOMPI_INTEGRITY_SECRET: 'test_integrity_ficticio', WOMPI_EVENTS_SECRET: 'test_events_ficticio' }), { publicKey: 'test', integrity: 'test', events: 'test' });
});

test('diagnóstico funciona con runtime explícito, no expone secretos y bloquea comunicaciones', () => {
  const saved = { ...process.env };
  try {
    delete process.env.VERCEL_ENV;
    process.env.NUTORIA_RUNTIME_ENV = 'preview';
    process.env.NUTORIA_PREVIEW_BASE_URL = 'https://nutoria-cart-sandbox-nutorianatural.vercel.app';
    process.env.WOMPI_PUBLIC_KEY = 'pub_test_ficticio';
    process.env.WOMPI_INTEGRITY_SECRET = 'test_integrity_ficticio';
    process.env.WOMPI_EVENTS_SECRET = 'test_events_ficticio';
    const response = { status(code) { this.code = code; return this; }, setHeader() {}, json(body) { this.body = body; } };
    config({ method: 'GET' }, response);
    assert.equal(response.code, 200); assert.equal(response.body.safeForTestPayments, true);
    assert.equal(response.body.realCommunicationsBlocked, true);
    assert.equal(response.body.eventsUrl, `${process.env.NUTORIA_PREVIEW_BASE_URL}/api/wompi/events`);
    assert.ok(!JSON.stringify(response.body).includes('ficticio'));
  } finally { for (const key of Object.keys(process.env)) if (!(key in saved)) delete process.env[key]; Object.assign(process.env, saved); }
});
