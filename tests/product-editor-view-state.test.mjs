import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { editorListKeys, moveEditorItem, removeEditorItem, editorDraftAfterSave, captureEditorView, replaceEditorView } from '../admin/product-editor-view-state.mjs';

function fixture() {
  const doc = { activeElement: null }, calls = [];
  const browser = { scrollY: 980, scrollX: 0, scrollTo: value => calls.push(value) };
  const sections = () => ['images', 'info', 'properties'].map(key => ({ dataset: { editorSection: key }, open: false }));
  const control = (key, section, value = '') => ({
    dataset: { editorFocus: key }, value, disabled: false, selectionStart: 3, selectionEnd: 7, selectionDirection: 'backward', scrollTop: 40, scrollLeft: 2,
    closest: () => section,
    focus(options) { doc.activeElement = this; this.focusOptions = options; },
    setSelectionRange(start, end, direction) { this.selectionStart = start; this.selectionEnd = end; this.selectionDirection = direction; },
  });
  const form = (ss, cc) => ({ ss, cc, querySelectorAll: selector => selector.startsWith('details') ? ss : cc });
  const ss = sections(), old = control('description', ss[1], 'Texto escrito');
  ss[0].open = true; ss[1].open = true; doc.activeElement = old;
  const container = {
    ownerDocument: doc, current: form(ss, [old]), scrollTop: 42, scrollLeft: 4,
    querySelector: () => container.current,
    contains: e => container.current.cc.includes(e),
    querySelectorAll: selector => container.current.querySelectorAll(selector),
    replaceChildren(next) { this.current = next; doc.activeElement = null; },
  };
  return { doc, calls, browser, sections, control, form, container, old };
}

test('reconstruir conserva secciones abiertas y cerradas, foco, cursor y desplazamiento', () => {
  const f = fixture(), snapshot = captureEditorView(f.container, f.browser);
  const ss = f.sections(), next = f.control('description', ss[1], f.old.value);
  next.selectionStart = next.selectionEnd = 0;
  replaceEditorView(f.container, f.form(ss, [next]), snapshot, f.browser);
  assert.deepEqual(ss.map(s => s.open), [true, true, false]);
  assert.equal(f.doc.activeElement, next);
  assert.deepEqual(next.focusOptions, { preventScroll: true });
  assert.deepEqual([next.selectionStart, next.selectionEnd, next.selectionDirection], [3, 7, 'backward']);
  assert.equal(next.value, 'Texto escrito');
  assert.deepEqual([next.scrollTop, next.scrollLeft, f.container.scrollTop, f.container.scrollLeft], [40, 2, 42, 4]);
  assert.deepEqual(f.calls.at(-1), { top: 980, left: 0, behavior: 'instant' });
});

test('carga asíncrona conserva el campo que se escribe al terminar, no el anterior', async () => {
  const f = fixture();
  await Promise.resolve();
  f.old.dataset.editorFocus = 'short-description'; f.old.value = 'Texto nuevo durante carga';
  const snapshot = captureEditorView(f.container, f.browser), ss = f.sections();
  const next = f.control('short-description', null, f.old.value);
  replaceEditorView(f.container, f.form(ss, [next]), snapshot, f.browser);
  assert.equal(f.doc.activeElement, next); assert.equal(next.value, 'Texto nuevo durante carga');
});

test('ordenar, añadir y retirar conserva la identidad de las otras filas sin contaminar datos', () => {
  const list = [{ value: 'A' }, { value: 'B' }], keys = [...editorListKeys(list)];
  moveEditorItem(list, 0, 1);
  assert.deepEqual(editorListKeys(list), [keys[1], keys[0]]);
  list.push({ value: 'C' }); assert.equal(new Set(editorListKeys(list)).size, 3);
  removeEditorItem(list, 0); assert.equal(editorListKeys(list)[0], keys[0]);
  assert.equal(JSON.stringify(list), '[{"value":"A"},{"value":"C"}]');
});

test('un control retirado devuelve el foco al desplegable sin cerrarlo', () => {
  const f = fixture(); f.old.dataset.editorFocus = 'editor-item-99:remove';
  const snapshot = captureEditorView(f.container, f.browser), ss = f.sections();
  const summary = f.control('section:info', ss[1]);
  replaceEditorView(f.container, f.form(ss, [summary]), snapshot, f.browser);
  assert.equal(f.doc.activeElement, summary); assert.equal(ss[1].open, true);
});

test('Nuevo y otro producto no heredan la vista del editor anterior', () => {
  const f = fixture(), ss = f.sections();
  replaceEditorView(f.container, f.form(ss, []), null, f.browser);
  assert.deepEqual(ss.map(s => s.open), [false, false, false]); assert.equal(f.calls.length, 0);
});

test('guardado conserva claves de filas y no sobrescribe cambios posteriores', () => {
  const current = { shortDescription: 'Texto posterior', options: [{ id: 'v1', price: 25000 }], imageMeta: [], productInfo: [], highlights: [] };
  const keys = [...editorListKeys(current.options)];
  const product = { id: 'test', slug: 'test', version: 2, shortDescription: 'Texto enviado', variants: [{ id: 'v1', price: 20000 }], imageMeta: [], productInfo: [], highlights: [] };
  const later = editorDraftAfterSave(current, product, true);
  assert.equal(later.shortDescription, 'Texto posterior'); assert.equal(later.options[0].price, 25000); assert.equal(later.version, 2);
  const saved = editorDraftAfterSave(current, product, false);
  assert.deepEqual(editorListKeys(saved.options), keys); assert.equal(saved.options[0].price, 20000);
  assert.equal(JSON.stringify(saved).includes('editor-item-'), false);
});

test('Nuevo y Editar comparten restauración y todas las secciones tienen clave estable', () => {
  const source = readFileSync(new URL('../admin/products.mjs', import.meta.url), 'utf8');
  assert.equal((source.match(/renderEditor\(\{ resetView: true \}\)/g) || []).length, 2);
  for (const key of ['images', 'info', 'properties']) assert.ok(source.includes(`, '${key}')`));
  assert.match(source, /replaceEditorView\(container, form, view\)/);
  assert.match(source, /const keepChanges = editRevision !== revision/);
});
