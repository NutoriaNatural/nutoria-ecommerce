// UI state only. Never puts transient IDs, focus or scroll data in product payloads.
const listKeys = new WeakMap();
let nextKey = 0;
export function editorListKeys(list) {
  if (!listKeys.has(list)) listKeys.set(list, []);
  const keys = listKeys.get(list);
  while (keys.length < list.length) keys.push(`editor-item-${++nextKey}`);
  return keys;
}
export function moveEditorItem(list, index, target) {
  const keys = editorListKeys(list);
  const [item] = list.splice(index, 1), [key] = keys.splice(index, 1);
  list.splice(target, 0, item); keys.splice(target, 0, key);
}
export function removeEditorItem(list, index) {
  editorListKeys(list).splice(index, 1); list.splice(index, 1);
}
export function editorControl(element, key) { element.dataset.editorFocus = key; return element; }

export function editorDraftAfterSave(current, product, keepChanges) {
  const next = keepChanges
    ? { ...current, id: product.id, slug: product.slug, legacyId: product.legacyId, detailPath: product.detailPath, version: product.version }
    : { ...product, options: product.variants.length ? structuredClone(product.variants) : [{ id: 'single', presentation: product.presentation, price: product.price, status: product.singleStatus || 'available' }] };
  for (const field of ['imageMeta', 'options', 'productInfo', 'highlights']) {
    if (Array.isArray(current[field]) && Array.isArray(next[field]) && listKeys.has(current[field])) {
      listKeys.set(next[field], editorListKeys(current[field]).slice(0, next[field].length));
    }
  }
  return next;
}

export function captureEditorView(container, browser = window) {
  if (!container.querySelector('form')) return null;
  const active = container.ownerDocument.activeElement;
  const focused = active && container.contains(active) ? active : null;
  return {
    sections: [...container.querySelectorAll('details[data-editor-section]')].map(e => [e.dataset.editorSection, e.open]),
    focusKey: focused?.dataset.editorFocus,
    formattedValue: focused?.dataset.editorFormatted ? focused.value : undefined,
    sectionKey: focused?.closest('details[data-editor-section]')?.dataset.editorSection,
    selection: focused && typeof focused.selectionStart === 'number' ? { start: focused.selectionStart, end: focused.selectionEnd, direction: focused.selectionDirection } : null,
    inputScroll: focused ? { top: focused.scrollTop, left: focused.scrollLeft } : null,
    scroll: { top: browser.scrollY, left: browser.scrollX },
    containerScroll: { top: container.scrollTop, left: container.scrollLeft },
  };
}

export function replaceEditorView(container, form, snapshot, browser = window) {
  // Apply section state before attaching the replacement: no collapsed intermediate frame.
  if (snapshot) {
    const sections = new Map(snapshot.sections);
    for (const section of form.querySelectorAll('details[data-editor-section]')) {
      if (sections.has(section.dataset.editorSection)) section.open = sections.get(section.dataset.editorSection);
    }
  }
  container.replaceChildren(form);
  if (!snapshot) return;
  const controls = [...form.querySelectorAll('[data-editor-focus]')];
  let active = controls.find(e => e.dataset.editorFocus === snapshot.focusKey && !e.disabled);
  // A removed/now-disabled action cannot retain focus; keep it in the same row/section.
  if (!active && snapshot.focusKey) {
    const row = snapshot.focusKey.split(':')[0];
    if (row.startsWith('editor-item-')) active = controls.find(e => e.dataset.editorFocus.startsWith(row + ':') && !e.disabled);
    if (!active && snapshot.sectionKey) active = controls.find(e => e.dataset.editorFocus === `section:${snapshot.sectionKey}`);
  }
  if (active && !active.disabled) {
    if (active.dataset.editorFormatted && snapshot.formattedValue !== undefined) active.value = snapshot.formattedValue;
    active.focus({ preventScroll: true });
    if (snapshot.selection && typeof active.setSelectionRange === 'function') {
      try { active.setSelectionRange(snapshot.selection.start, snapshot.selection.end, snapshot.selection.direction); } catch { /* Non-text controls have no caret. */ }
    }
    if (snapshot.inputScroll) { active.scrollTop = snapshot.inputScroll.top; active.scrollLeft = snapshot.inputScroll.left; }
  }
  container.scrollTop = snapshot.containerScroll.top; container.scrollLeft = snapshot.containerScroll.left;
  browser.scrollTo({ ...snapshot.scroll, behavior: 'instant' });
}
