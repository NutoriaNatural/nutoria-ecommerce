import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { departments } from '../data/colombia-locations.mjs';

// Optional isolated DOM test tool; no browser, network, database or payment is used.
const { JSDOM } = createRequire(process.env.NUTORIA_DOM_TEST_MODULE || import.meta.url)('jsdom');
const read = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const item = { id: 'ficticio-250', name: 'Producto ficticio de nombre largo para comprobar el carrito', displayName: 'Producto ficticio de nombre largo para comprobar el carrito', presentation: '250 g', price: 20000, quantity: 1, image: '/ficticia.webp' };
const flush = () => new Promise(resolve => setImmediate(resolve));

async function fixture(items = [item]) {
  const dom = new JSDOM(read('todos-los-productos/index.html'), { url: 'https://preview.invalid/', runScripts: 'outside-only' });
  const w = dom.window;
  const calls = []; let reconcileFailure = false, unavailable = false, price = 20000, checkoutFailure = true;
  w.localStorage.setItem('nutoria_cart', JSON.stringify(items));
  w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  w.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new w.Event('close')); };
  let submitted = 0;
  w.HTMLFormElement.prototype.submit = function () { submitted++; };
  w.departments = departments;
  w.trackBeginCheckout = () => {}; w.trackCompletedPurchase = () => {};
  w.fetch = async (url, options) => {
    calls.push({ url, options });
    const body = JSON.parse(options.body);
    if (url === '/api/cart/reconcile') {
      if (reconcileFailure) throw new Error('Error ficticio de conexión');
      return { ok: true, json: async () => ({ items: unavailable ? [] : body.items.map(i => ({ ...item, ...i, price })), invalidItemIds: unavailable ? body.items.map(i => i.id) : [] }) };
    }
    assert.equal(url, '/api/wompi/checkout');
    await flush();
    return { ok: !checkoutFailure, status: checkoutFailure ? 503 : 200, json: async () => checkoutFailure ? { error: 'Error ficticio de pago' } : { total: 36000, items: [item], checkoutUrl: 'https://sandbox.invalid/', parameters: { reference: 'SOLO-FICTICIO' } } };
  };
  const source = read('cart-view.mjs').replace(/^import .*;\r?\n/gm, '').replace(/export /g, '') + '\n' + read('cart.mjs').replace(/^import .*;\r?\n/gm, '').replace(/export /g, '');
  new vm.Script(source).runInContext(dom.getInternalVMContext());
  await flush(); await flush();
  const q = s => w.document.querySelector(s);
  const click = async s => { q(s).click(); await flush(); await flush(); };
  return { w, q, click, calls, close: () => w.close(), setFailure: v => { reconcileFailure = v; }, setUnavailable: () => { unavailable = true; }, setPrice: v => { price = v; }, success: () => { checkoutFailure = false; }, get submitted() { return submitted; } };
}

test('vacío oculta resumen, pasos y formulario; explorar abre el catálogo', async () => {
  const f = await fixture([]);
  try {
    assert.equal(f.q('[data-cart-empty]').hidden, false);
    assert.equal(f.q('[data-cart-content]').hidden, true);
    assert.equal(f.q('.cart-stepper').hidden, true);
    assert.equal(f.q('[data-cart-empty] a').getAttribute('href'), '/todos-los-productos/');
    assert.equal(f.calls.length, 0);
  } finally { f.close(); }
});

test('dos pasos conservan valores, validación y municipios coherentes sin crear pedidos', async () => {
  const f = await fixture();
  try {
    await f.click('[data-cart-next]');
    assert.equal(f.q('#cart-dialog').dataset.cartStep, 'delivery');
    const form = f.q('[data-checkout-form]');
    assert.equal(form.checkValidity(), false);
    f.q('[name=name]').value = 'Cliente ficticio';
    const region = f.q('[name=region]'); region.value = 'Antioquia'; region.dispatchEvent(new f.w.Event('change'));
    assert.ok([...f.q('[name=city]').options].some(o => o.value === 'Medellín'));
    assert.ok(![...f.q('[name=city]').options].some(o => o.value === 'Cali'));
    f.q('[name=city]').value = 'Medellín';
    await f.click('[data-cart-back]'); await f.click('[data-cart-next]');
    assert.equal(f.q('[name=name]').value, 'Cliente ficticio');
    assert.equal(f.q('[name=city]').value, 'Medellín');
    assert.equal(f.calls.filter(c => c.url.includes('checkout')).length, 0);
    assert.equal(f.q('[data-checkout-button]').form, form);
    assert.equal(f.q('[name=email]').type, 'email');
    assert.equal(f.q('[name=phone]').type, 'tel');
    assert.equal(f.q('[name=documentNumber]').inputMode, 'numeric');
    assert.equal(f.q('[name=addressDetail]').required, false);
    region.value = 'Valle Del Cauca'; region.dispatchEvent(new f.w.Event('change'));
    assert.equal(f.q('[name=city]').value, '');
    assert.ok([...f.q('[name=city]').options].some(o => o.value === 'Santiago De Cali'));
  } finally { f.close(); }
});

test('cantidades, foco, contadores y eliminación persisten y vuelven al vacío', async () => {
  const f = await fixture();
  try {
    f.q('[data-cart-action=increase]').focus();
    await f.click('[data-cart-action=increase]');
    assert.equal(JSON.parse(f.w.localStorage.getItem('nutoria_cart'))[0].quantity, 2);
    assert.equal(f.w.document.activeElement.dataset.cartAction, 'increase');
    assert.ok([...f.w.document.querySelectorAll('[data-cart-count]')].every(c => c.textContent === '2'));
    assert.match(f.q('[data-cart-total]').textContent, /56\.000/);
    assert.match(f.q('.cart-item__price').textContent, /40\.000/);
    assert.equal(f.q('.cart-item__unit-price'), null);
    assert.equal(f.q('.cart-item__name').textContent, item.name);
    await f.click('[data-cart-action=remove]');
    assert.equal(f.q('[data-cart-content]').hidden, true);
    assert.equal(f.q('[data-checkout-button]').disabled, true);
    assert.equal(f.w.localStorage.getItem('nutoria_cart'), '[]');
  } finally { f.close(); }
});

test('precio cambiado exige revisar; presentación no disponible se retira sin pagar', async () => {
  const f = await fixture();
  try {
    f.setPrice(23000); await f.click('[data-cart-next]');
    assert.equal(f.q('#cart-dialog').dataset.cartStep, 'cart');
    assert.match(f.q('[data-checkout-message]').textContent, /Revisa el total/);
    assert.match(f.q('[data-cart-subtotal]').textContent, /23\.000/);
    await f.click('[data-cart-next]'); assert.equal(f.q('#cart-dialog').dataset.cartStep, 'delivery');
    await f.click('[data-cart-back]'); f.setUnavailable(); await f.click('[data-cart-next]');
    assert.equal(f.q('[data-cart-empty]').hidden, false);
    assert.equal(f.calls.filter(c => c.url.includes('checkout')).length, 0);
  } finally { f.close(); }
});

test('fallo de conexión permite reintentar; errores de pago conservan formulario y evitan doble envío', async () => {
  const f = await fixture();
  try {
    f.setFailure(true); await f.click('[data-cart-next]');
    assert.equal(f.q('#cart-dialog').dataset.cartStep, 'cart');
    assert.equal(f.q('[data-cart-next]').disabled, false);
    f.setFailure(false); await f.click('[data-cart-next]');
    for (const [name, value] of Object.entries({ name: 'Cliente Ficticio', email: 'ficticio@example.com', phone: '3001234567', documentNumber: '1234567', address: 'Dirección ficticia' })) f.q(`[name=${name}]`).value = value;
    const region = f.q('[name=region]'); region.value = 'Antioquia'; region.dispatchEvent(new f.w.Event('change')); f.q('[name=city]').value = 'Medellín';
    const submit = () => f.q('[data-checkout-form]').dispatchEvent(new f.w.Event('submit', { bubbles: true, cancelable: true }));
    submit(); submit(); await flush(); await flush(); await flush();
    assert.equal(f.calls.filter(c => c.url.includes('checkout')).length, 1);
    assert.equal(f.q('[name=name]').value, 'Cliente Ficticio');
    assert.match(f.q('[data-checkout-message]').textContent, /Error ficticio de pago/);
    assert.equal(f.q('[data-checkout-button]').disabled, false);
    f.success(); submit(); await flush(); await flush(); await flush();
    assert.equal(f.submitted, 1);
    const requests = f.calls.filter(c => c.url.includes('checkout'));
    assert.equal(requests[0].options.headers['Idempotency-Key'], requests[1].options.headers['Idempotency-Key']);
    assert.equal(JSON.parse(requests[1].options.body).items[0].price, 20000);
  } finally { f.close(); }
});

test('DIVIPOLA local tiene códigos únicos y municipios pertenecientes a su departamento', () => {
  assert.equal(departments.length, 33);
  const codes = departments.flatMap(d => d.cities.map(c => { assert.ok(c.code.startsWith(d.code)); return c.code; }));
  assert.equal(codes.length, 1122); assert.equal(new Set(codes).size, codes.length);
});
