import { createProductEditorNavigation } from './product-editor-navigation.mjs';
import { updateProductName } from './product-url.mjs';
import { removeProductOption } from './product-option-removal.mjs';
import { parsePrice, formatPrice, formatPresentation, bindFormattedField } from './product-field-format.mjs';
import { editorControl, editorListKeys, moveEditorItem, removeEditorItem, captureEditorView, replaceEditorView, editorDraftAfterSave } from './product-editor-view-state.mjs';

const $ = selector => document.querySelector(selector);
const node = (tag, text, className) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (className) e.className = className; return e; };
const labels = { available: 'Disponible', sold_out: 'Agotado', hidden: 'Oculto' };
let categories = [], page = 1, pages = 1, loading = 0, editorRequest = 0, timer, draft = null, original = null, dirty = false, saving = false;
let urlEdited = false;
let editRevision = 0;
const input = (value, type = 'text') => { const e = document.createElement('input'); e.type = type; e.value = value ?? ''; return e; };
const button = (text, action, className = 'secondary') => { const e = node('button', text, className); e.type = 'button'; editorControl(e, `action:${text}`); e.addEventListener('click', action); return e; };
const field = (label, control) => { const e = node('label', label); e.append(control); return e; };
const statusSelect = (value, update) => { const e = node('select'); for (const [key, label] of Object.entries(labels)) { const o = node('option', label); o.value = key; e.append(o); } e.value = value; e.addEventListener('change', () => update(e.value)); return e; };
const mark = () => { editRevision++; dirty = true; const e = $('#product-save-message'); if (e) e.textContent = 'Cambios sin guardar'; };
const mayLeave = () => !saving && (!dirty || confirm('Hay cambios sin guardar. ¿Quieres descartarlos?'));
const editorNavigation = createProductEditorNavigation({
  listPanel: $('#products-list-panel'), editorPanel: $('.product-editor-panel'),
  backButton: $('#back-to-products'), heading: $('#product-editor-title'), mayLeave,
  readListState: () => ({ search: $('#products-search').value, category: $('#products-category').value, status: $('#products-status').value, page }),
  restoreListState: state => { $('#products-search').value = state.search; $('#products-category').value = state.category; $('#products-status').value = state.status; page = state.page; },
  discardEditor: () => { editorRequest++; draft = original = null; dirty = false; $('#product-editor').textContent = 'Selecciona un producto para editarlo.'; },
});
async function api(params = {}, options = {}) {
  const response = await fetch('/api/admin/products?' + new URLSearchParams(params), { cache: 'no-store', ...options, headers: { 'Content-Type': 'application/json', ...options.headers } });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) window.dispatchEvent(new Event('nutoria:session-expired'));
  if (!response.ok) throw Object.assign(Error(data.error || 'No se pudo consultar el catálogo.'), { code: data.code });
  return data;
}
function fillCategories() {
  if ($('#products-category').options.length > 1) return;
  for (const name of categories) { const o = node('option', name); o.value = name; $('#products-category').append(o); }
}
async function loadList() {
  const request = ++loading;
  $('#products-message').textContent = 'Consultando productos…';
  try {
    const data = await api({ q: $('#products-search').value, category: $('#products-category').value, status: $('#products-status').value, page });
    if (request !== loading) return;
    categories = data.categories; fillCategories(); page = data.page; pages = data.pages;
    const table = node('table', null, 'products-table'), head = node('thead'), headings = node('tr');
    table.setAttribute('aria-label', 'Productos y disponibilidad');
    for (const title of ['Producto', 'Estado', 'Acción']) { const th = node('th', title); th.scope = 'col'; headings.append(th); } head.append(headings); table.append(head);
    const body = node('tbody');
    for (const p of data.products) {
      const row = node('tr'), name = node('td'), line = node('div', null, 'product-list-name'), img = node('img'); img.src = '/' + p.image.replace(/^\//, ''); img.alt = ''; img.loading = 'lazy';
      line.append(img, node('span', p.name)); name.append(line);
      const status = node('td'); status.append(node('span', labels[p.status], 'product-status product-status--' + p.status));
      const action = node('td'), edit = button('✎ Editar', () => openProduct(p.id), 'product-edit-button'); edit.setAttribute('aria-label', 'Editar ' + p.name); edit.setAttribute('aria-current', String(draft?.id === p.id)); action.append(edit); row.append(name, status, action); body.append(row);
    }
    table.append(body); $('#products-list').replaceChildren(table);
    $('#products-message').textContent = `${data.total} ${data.total === 1 ? 'producto' : 'productos'}`;
    $('#products-page').textContent = `${page} de ${pages}`;
    $('#products-previous').disabled = page <= 1; $('#products-next').disabled = page >= pages;
  } catch (e) { if (request === loading) {
    $('#products-message').textContent = e.message;
    if (e.code === 'CATALOG_UNINITIALIZED') $('#products-list').replaceChildren(button('Copiar los 74 productos originales a Preview', async event => {
      if (!confirm('¿Copiar el catálogo original al catálogo vacío de Neon Preview? No se modificarán pedidos ni Production.')) return;
      const b = event.currentTarget; b.disabled = true;
      try { await api({ action: 'initialize' }, { method: 'POST', body: '{}' }); await loadList(); } catch(error) { $('#products-message').textContent = error.message; b.disabled = false; }
    }));
  } }
}
async function openProduct(id) {
  if (!mayLeave()) return;
  dirty = false; draft = original = null;
  const request = ++editorRequest;
  $('#product-editor-title').textContent = 'Editar producto';
  editorNavigation.enter();
  $('#product-editor').textContent = 'Cargando producto…';
  try {
    const data = await api({ id }); if (request !== editorRequest) return;
    categories = data.categories;
    original = structuredClone(data.product); draft = { ...structuredClone(data.product), options: data.options }; dirty = false;
    renderEditor({ resetView: true });
  } catch (e) { if (request === editorRequest) $('#product-editor').textContent = e.message; }
}
function newProduct() {
  if (!mayLeave()) return;
  editorRequest++; original = null; dirty = false; urlEdited = false;
  draft = { name: '', slug: '', category: categories[0] || 'Frutos secos y más', status: 'hidden', shortDescription: '', description: '', productInfo: [], highlights: [], imageMeta: [], composition: [], options: [{ id: 'single', presentation: '250 g', price: '', status: 'available' }] };
  renderEditor({ resetView: true }); editorNavigation.enter();
}
function move(list, index, step) { const target = index + step; if (target < 0 || target >= list.length) return; moveEditorItem(list, index, target); mark(); renderEditor(); }
function actionRow(list, index, { remove = true } = {}) {
  const row = node('div', null, 'editor-item-actions');
  const key = editorListKeys(list)[index];
  const up = button('↑ Subir', () => move(list, index, -1)), down = button('↓ Bajar', () => move(list, index, 1)); up.disabled = index === 0; down.disabled = index === list.length - 1; row.append(up, down);
  editorControl(up, `${key}:up`); editorControl(down, `${key}:down`);
  if (remove) row.append(editorControl(button('Retirar', () => { removeEditorItem(list, index); mark(); renderEditor(); }), `${key}:remove`));
  return row;
}
function textarea(value, update) { const e = node('textarea'); e.value = value; e.maxLength = 20000; e.addEventListener('input', () => { update(e.value); mark(); }); return e; }
function disclosure(title, content, key) { const e = node('details', null, 'editor-disclosure'); e.dataset.editorSection = key; e.append(editorControl(node('summary', title), `section:${key}`), content); return e; }
function renderEditor({ resetView = false } = {}) {
  const container = $('#product-editor');
  const view = resetView ? null : captureEditorView(container);
  const form = node('form', null, 'product-edit-form'); form.id = 'product-edit-form';
  const name = editorControl(input(draft.name), 'name'); name.required = true; name.maxLength = 160; name.addEventListener('input', () => {
    updateProductName(draft, name.value, { existing: Boolean(original), urlEdited });
    const slugInput = form.querySelector('[data-product-slug]');
    if (slugInput && !urlEdited) slugInput.value = draft.slug;
    mark();
  });
  const category = editorControl(node('select'), 'category'); for (const value of categories) { const o = node('option', value); o.value = value; category.append(o); } category.value = draft.category; category.addEventListener('change', () => { draft.category = category.value; mark(); });
  for (const [title, control] of [['Nombre:', name], ['Categoría:', category]]) { const row = node('div', null, 'editor-row'); row.append(field(title, control)); form.append(row); }
  if (!original) { const slug = editorControl(input(draft.slug), 'slug'); slug.required = true; slug.maxLength = 100; slug.pattern = '[a-z0-9]+(?:-[a-z0-9]+)*'; slug.dataset.productSlug = ''; slug.addEventListener('input', () => { urlEdited = true; draft.slug = slug.value; mark(); }); form.append(field('URL del producto (sin tildes ni espacios)', slug)); }
  const hero = node('div', null, 'product-editor-hero');
  const photo = draft.imageMeta[0] ? node('img') : node('div', 'Sin imagen', 'product-editor-placeholder');
  if (draft.imageMeta[0]) { photo.src = draft.imageMeta[0].src; photo.alt = draft.imageMeta[0].alt || 'Imagen principal'; }
  const summary = editorControl(textarea(draft.shortDescription, value => { draft.shortDescription = value; }), 'short-description'); hero.append(photo, field('Descripción corta:', summary)); form.append(hero);
  form.append(field('Estado del producto:', editorControl(statusSelect(draft.status, value => { draft.status = value; mark(); }), 'product-status')));
  form.append(node('small', 'El estado del producto prevalece sobre las presentaciones. Agotado: visible sin compra. Oculto: fuera de la tienda.'));

  const images = node('div', null, 'editor-list');
  draft.imageMeta.forEach((image, i) => {
    const key = editorListKeys(draft.imageMeta)[i];
    const item = node('div', null, 'editor-list-item'), line = node('div', null, 'editor-image-row'), thumbnail = node('img'); thumbnail.src = image.src; thumbnail.alt = image.alt;
    const alt = editorControl(input(image.alt), `${key}:alt`); alt.maxLength = 240; alt.addEventListener('input', () => { image.alt = alt.value; mark(); });
    line.append(thumbnail, field(i === 0 ? 'Principal · Texto alternativo' : `Imagen ${i + 1} · Texto alternativo`, alt)); item.append(line, actionRow(draft.imageMeta, i));
    if (i) item.append(editorControl(button('Usar como principal', () => { moveEditorItem(draft.imageMeta, i, 0); mark(); renderEditor(); }), `${key}:primary`));
    const replace = editorControl(input('', 'file'), `${key}:replace`); replace.accept = 'image/jpeg,image/png,image/webp,image/avif'; replace.addEventListener('change', () => upload(replace, i)); item.append(field('Reemplazar imagen', replace)); images.append(item);
  });
  const file = editorControl(input('', 'file'), 'image-upload'); file.accept = 'image/jpeg,image/png,image/webp,image/avif'; file.addEventListener('change', () => upload(file)); images.append(field('Cargar imagen · JPG, PNG, WebP o AVIF · hasta 2 MB', file), node('small', 'Se conserva el archivo original. Retirar una imagen solo la desvincula; nunca elimina archivos compartidos.'));
  const imageDetails = disclosure('Imágenes · ' + draft.imageMeta.length, images, 'images'); imageDetails.open = !draft.imageMeta.length; form.append(imageDetails);

  form.append(node('h3', 'Presentaciones y precios'));
  const table = node('table', null, 'product-variants-table'); table.setAttribute('aria-label', 'Presentaciones y precios en pesos colombianos'); const head = node('thead'), header = node('tr');
  for (const title of ['Presentación', 'Precio COP', 'Estado', '']) { const th = node('th', title); th.scope = 'col'; if (!title) th.setAttribute('aria-label', 'Acciones'); header.append(th); } head.append(header); table.append(head);
  const body = node('tbody');
  draft.options.forEach((option, index) => {
    const key = editorListKeys(draft.options)[index];
    const row = node('tr'), a = node('td'), b = node('td'), c = node('td');
    const presentation = editorControl(input(formatPresentation(option.presentation)), `${key}:presentation`); presentation.required = true; presentation.maxLength = 100; presentation.disabled = Boolean(original && (original.variants.length ? original.variants.some(v => v.id === option.id) : option.id === 'single'));
    presentation.setAttribute('aria-label', 'Presentación');
    bindFormattedField(presentation, { format: formatPresentation, update: value => { option.presentation = value; mark(); } });
    const price = editorControl(input(formatPrice(option.price)), `${key}:price`); price.inputMode = 'numeric'; price.required = true; price.setAttribute('aria-label', `Precio COP ${option.presentation}`);
    bindFormattedField(price, { format: formatPrice, update: value => { option.price = parsePrice(value); mark(); }, validate: value => { const n = parsePrice(value); return n === '' || (Number.isSafeInteger(n) && n >= 1 && n <= 100000000) ? '' : 'Introduce un precio entero entre 1 y 100.000.000 COP.'; } });
    const priceField = node('div', null, 'product-price-field'), currency = node('span', '$'); currency.setAttribute('aria-hidden', 'true'); priceField.append(currency, price);
    const status = editorControl(statusSelect(option.status, value => { option.status = value; mark(); }), `${key}:status`); status.setAttribute('aria-label', `Estado ${option.presentation}`);
    const remove = editorControl(button('', () => {
      if (!removeProductOption(draft, original, index, message => confirm(message))) return;
      const nextKey = editorListKeys(draft.options)[Math.min(index, draft.options.length - 1)];
      form.querySelector(`[data-editor-focus="${nextKey}:price"]`)?.focus({ preventScroll: true });
      mark(); renderEditor();
    }, 'secondary product-option-remove'), `${key}:remove`);
    remove.disabled = draft.options.length <= 1;
    remove.setAttribute('aria-label', 'Quitar presentación');
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('viewBox', '0 0 24 24'); icon.setAttribute('width', '20'); icon.setAttribute('height', '20'); icon.setAttribute('aria-hidden', 'true'); icon.setAttribute('focusable', 'false');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7');
    path.setAttribute('fill', 'none'); path.setAttribute('stroke', 'currentColor'); path.setAttribute('stroke-width', '1.7'); path.setAttribute('stroke-linecap', 'round'); path.setAttribute('stroke-linejoin', 'round'); icon.append(path); remove.append(icon);
    if (remove.disabled) remove.title = 'Conserva al menos una presentación válida.';
    const actions = node('td'); actions.append(remove);
    a.append(presentation); b.append(priceField); c.append(status); row.append(a, b, c, actions); body.append(row);
  }); table.append(body); form.append(table);
  form.append(button('+ Agregar presentación', () => {
    if (!original && draft.options.length === 1 && draft.options[0].id === 'single') draft.options[0].id = 'v-' + crypto.randomUUID().slice(0, 8);
    draft.options.push({ id: 'v-' + crypto.randomUUID().slice(0, 8), presentation: '', price: '', status: 'available' }); mark(); renderEditor();
  }));

  const info = node('div', null, 'editor-list'); info.append(field('Descripción ampliada', editorControl(textarea(draft.description, value => { draft.description = value; }), 'description')));
  draft.productInfo.forEach((row, i) => {
    const key = editorListKeys(draft.productInfo)[i];
    const item = node('div', null, 'editor-list-item'), label = editorControl(input(row.label), `${key}:label`); label.maxLength = 120; label.addEventListener('input', () => { row.label = label.value; mark(); });
    item.append(field('Apartado', label), field('Contenido', editorControl(textarea(row.value, value => { row.value = value; }), `${key}:value`)), actionRow(draft.productInfo, i)); info.append(item);
  });
  info.append(button('+ Añadir apartado', () => { draft.productInfo.push({ label: '', value: '' }); mark(); renderEditor(); }));
  if (draft.composition?.length) info.append(field('Composición · un ingrediente por línea', editorControl(textarea(draft.composition.join('\n'), value => { draft.composition = value.split('\n').filter(Boolean); }), 'composition')));
  // Preserve and expose legacy detail fields rather than flattening them into the summary.
  for (const [key, label] of Object.entries({ ingredients: 'Ingredientes adicionales', content: 'Contenido', nutrition: 'Información nutricional existente', usage: 'Forma de consumo', conservation: 'Conservación', sanitaryRegistration: 'Registro sanitario', additionalInformation: 'Otra información' })) {
    if (draft[key]) info.append(field(label, editorControl(textarea(draft[key], value => { draft[key] = value; }), `legacy:${key}`)));
  }
  form.append(disclosure('Información completa del producto', info, 'info'));
  const properties = node('div', null, 'editor-list');
  draft.highlights.forEach((value, i) => { const key = editorListKeys(draft.highlights)[i]; const item = node('div', null, 'editor-list-item'); item.append(field(`Propiedad ${i + 1}`, editorControl(textarea(value, text => { draft.highlights[i] = text; }), `${key}:value`)), actionRow(draft.highlights, i)); properties.append(item); });
  properties.append(button('+ Añadir propiedad', () => { draft.highlights.push(''); mark(); renderEditor(); }), node('small', 'Contenido manual: no se generan afirmaciones nutricionales.'));
  form.append(disclosure('Principales propiedades nutricionales', properties, 'properties'));
  const actions = node('div', null, 'product-save-row'), message = node('p', dirty ? 'Cambios sin guardar' : '', 'product-save-message'); message.id = 'product-save-message'; message.setAttribute('role', 'status');
  const cancel = button('Descartar', () => { if (!mayLeave()) return; dirty = false; if (original) { draft = { ...structuredClone(original), options: original.variants.length ? original.variants.map(v => ({ ...v, status: v.status || 'available' })) : [{ id: 'single', presentation: original.presentation, price: original.price, status: original.singleStatus || 'available' }] }; renderEditor(); } else { draft = null; $('#product-editor').textContent = 'Selecciona un producto para editarlo.'; } });
  const save = editorControl(node('button', 'Guardar cambios'), 'save'); save.type = 'submit'; save.disabled = saving; actions.append(cancel, save, message); form.append(actions);
  form.addEventListener('submit', async event => {
    event.preventDefault(); if (saving) return;
    const submitted = draft, revision = editRevision;
    saving = true; save.disabled = true; message.textContent = 'Guardando…';
    try {
      const { product } = await api({}, { method: 'PUT', body: JSON.stringify(draft) });
      if (draft !== submitted) return;
      const keepChanges = editRevision !== revision;
      original = structuredClone(product); draft = editorDraftAfterSave(draft, product, keepChanges); dirty = keepChanges;
      renderEditor(); $('#product-save-message').textContent = keepChanges ? 'Guardado. Hay cambios posteriores sin guardar.' : 'Cambios guardados'; await loadList();
    }
    catch (e) { message.textContent = e.message; }
    finally { saving = false; if (document.contains(save)) save.disabled = false; $('#product-edit-form button[type=submit]')?.removeAttribute('disabled'); }
  });
  $('#product-editor-title').textContent = original ? 'Editar producto' : 'Nuevo producto'; replaceEditorView(container, form, view);
}
async function upload(control, index) {
  const file = control.files[0]; if (!file) return;
  const selected = draft;
  const message = $('#product-save-message');
  if (file.size > 2 * 1024 * 1024) { message.textContent = 'Máximo 2 MB por imagen.'; return; }
  control.disabled = true; message.textContent = 'Cargando imagen…';
  try {
    const data = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result.split(',')[1]); reader.onerror = reject; reader.readAsDataURL(file); });
    const image = await api({ action: 'image' }, { method: 'POST', body: JSON.stringify({ data }) });
    if (draft !== selected) return;
    const value = { src: image.src, alt: index == null ? draft.name : draft.imageMeta[index].alt };
    if (index == null) draft.imageMeta.push(value); else draft.imageMeta[index] = value;
    mark(); renderEditor();
  } catch (e) { if (draft === selected) message.textContent = e.message; }
  finally { control.disabled = false; }
}
window.addEventListener('beforeunload', event => { if (dirty) { event.preventDefault(); event.returnValue = ''; } });
// Capture before the existing section navigation, leaving other sections untouched.
$('#admin-navigation').addEventListener('click', event => {
  const target = event.target.closest('[data-admin-view]');
  if (!target) return;
  if (!mayLeave()) { event.stopImmediatePropagation(); return; }
  if (target.dataset.adminView !== 'products') {
    editorRequest++; draft = original = null; dirty = false; editorNavigation.reset();
    $('#product-editor').textContent = 'Selecciona un producto para editarlo.';
  }
}, true);
window.addEventListener('nutoria:admin-view', event => { if (event.detail === 'products') loadList(); });
$('#logout').addEventListener('click', event => { if (!mayLeave()) event.stopImmediatePropagation(); }, true);
$('#logout').addEventListener('click', () => { loading++; editorRequest++; draft = original = null; dirty = false; editorNavigation.reset(); $('#product-editor').textContent = ''; $('#products-list').textContent = ''; });
window.addEventListener('nutoria:session-expired', () => { loading++; editorRequest++; draft = original = null; dirty = false; editorNavigation.reset(); $('#product-editor').textContent = ''; $('#products-list').textContent = ''; });
$('#new-product').addEventListener('click', newProduct);
$('#products-search').addEventListener('input', () => { clearTimeout(timer); loading++; page = 1; timer = setTimeout(loadList, 300); });
for (const id of ['products-category', 'products-status']) $('#' + id).addEventListener('change', () => { page = 1; loadList(); });
$('#products-previous').addEventListener('click', () => { if (page > 1) { page--; loadList(); } });
$('#products-next').addEventListener('click', () => { if (page < pages) { page++; loadList(); } });
