import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { departments } from '../data/colombia-locations.mjs';
import { renderPaymentConfirmation } from '../payment-confirmation.mjs';

const { JSDOM } = createRequire(process.env.NUTORIA_DOM_TEST_MODULE || import.meta.url)('jsdom');
const read = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const approved = { id: 'tx-test', reference: 'NUTORIA-PRUEBA', status: 'APPROVED', orderStatus: 'confirmed', amountInCents: 10590000, currency: 'COP' };

test('tarjeta aprobada muestra información del servidor, entrega, correo y acciones seguras', () => {
  const dom = new JSDOM('<section hidden role="status"></section>');
  try {
    const node = dom.window.document.querySelector('section');
    assert.equal(renderPaymentConfirmation(node, approved), true);
    assert.equal(node.hidden, false);
    for (const expected of ['¡Gracias por tu compra!', 'Pago aprobado y pedido confirmado.', 'NUTORIA-PRUEBA', '105.900', '1 a 4 días hábiles desde la confirmación del pago', 'por correo', 'Seguir explorando productos']) assert.ok(node.textContent.includes(expected));
    assert.equal(node.querySelector('a').getAttribute('href'), '/todos-los-productos/');
    assert.equal(new URL(node.querySelectorAll('a')[1].href).hostname, 'wa.me');
    assert.equal(node.querySelectorAll('a')[1].rel, 'noopener noreferrer');
    renderPaymentConfirmation(node, { ...approved, reference: '<img src=x onerror=alert(1)>' });
    assert.equal(node.querySelector('img'), null);
  } finally { dom.window.close(); }
});

test('pendiente, rechazado y no verificable nunca presentan una compra confirmada', () => {
  const dom = new JSDOM('<section></section>');
  try {
    const node = dom.window.document.querySelector('section');
    for (const status of ['PENDING', 'DECLINED', 'VOIDED', 'ERROR', 'UNKNOWN']) {
      assert.equal(renderPaymentConfirmation(node, { ...approved, status }), false);
      assert.ok(!node.textContent.includes('¡Gracias por tu compra!'));
      assert.equal(node.querySelector('.payment-confirmation__summary'), null);
      if (status === 'PENDING') assert.match(node.textContent, /No realices otro pago/);
      if (status === 'DECLINED') assert.match(node.textContent, /El pago no fue aprobado/);
    }
    for (const patch of [{ orderStatus: 'pending_payment' }, { reference: '' }, { amountInCents: NaN }, { currency: 'USD' }]) assert.equal(renderPaymentConfirmation(node, { ...approved, ...patch }), false);
  } finally { dom.window.close(); }
});

async function returnedPage(result, ok = true) {
  const dom = new JSDOM(read('todos-los-productos/index.html'), { url: 'https://preview.invalid/?id=tx-test&status=APPROVED&amount=1', runScripts: 'outside-only' });
  const w = dom.window, calls = [];
  const item = { id: 'ficticio-250', name: 'Producto ficticio', presentation: '250 g', quantity: 1, price: 20000 };
  w.localStorage.setItem('nutoria_cart', JSON.stringify([item]));
  w.departments = departments;
  w.trackBeginCheckout = () => {}; w.trackCompletedPurchase = () => {};
  w.setTimeout = fn => { queueMicrotask(fn); return 0; };
  w.fetch = async (url, options) => {
    calls.push({ url, options });
    if (url.startsWith('/api/wompi/transaction?')) return { ok, json: async () => result };
    assert.equal(url, '/api/cart/reconcile');
    return { ok: true, json: async () => ({ items: [item], invalidItemIds: [] }) };
  };
  const source = ['cart-view.mjs', 'payment-confirmation.mjs', 'cart.mjs'].map(file => read(file).replace(/^import .*;\r?\n/gm, '').replace(/export /g, '')).join('\n');
  new vm.Script(source).runInContext(dom.getInternalVMContext());
  for (let i = 0; i < 4; i++) await new Promise(resolve => setImmediate(resolve));
  return { dom, w, calls, card: w.document.querySelector('[data-payment-status]') };
}

test('retorno consulta servidor sin caché y no confía en status/importe de la URL', async () => {
  const page = await returnedPage({ ...approved, status: 'DECLINED' });
  try {
    assert.equal(page.card.dataset.paymentState, 'rejected');
    assert.equal(JSON.parse(page.w.localStorage.getItem('nutoria_cart')).length, 1);
    const call = page.calls.find(c => c.url.startsWith('/api/wompi/transaction?'));
    assert.equal(call.options.cache, 'no-store');
    assert.ok(!page.calls.some(c => c.url === '/api/wompi/checkout'));
  } finally { page.w.close(); }
});

test('aprobación confirmada limpia carrito; pendiente conserva carrito y mensaje propio', async () => {
  for (const status of ['APPROVED', 'PENDING']) {
    const page = await returnedPage({ ...approved, status });
    try {
      assert.equal(page.card.dataset.paymentState, status === 'APPROVED' ? 'approved' : 'pending');
      assert.equal(JSON.parse(page.w.localStorage.getItem('nutoria_cart')).length, status === 'APPROVED' ? 0 : 1);
      if (status === 'APPROVED') assert.match(page.card.textContent, /105\.900/);
    } finally { page.w.close(); }
  }
});

test('error de consulta o transacción distinta no confirma ni borra el carrito', async () => {
  for (const [result, ok] of [[{ error: 'Fallo ficticio' }, false], [{ ...approved, id: 'otra-transaccion' }, true]]) {
    const page = await returnedPage(result, ok);
    try {
      assert.equal(page.card.dataset.paymentState, 'verifying');
      assert.equal(JSON.parse(page.w.localStorage.getItem('nutoria_cart')).length, 1);
    } finally { page.w.close(); }
  }
});

test('consulta de estado sin caché y diagnóstico Sandbox fuera del despliegue', () => {
  assert.match(read('api/wompi/transaction.js'), /Cache-Control.*no-store/);
  assert.ok(read('.vercelignore').split(/\r?\n/).includes('api/wompi/config.js'));
  const css = read('cart-redesign.css');
  assert.match(css, /payment-confirmation__help[^}]*min-height:44px/);
  assert.match(css, /payment-confirmation p[^}]*16px/);
});
