export function slugFromProductName(name) {
  return String(name ?? '').normalize('NFD').replace(/\p{Mark}/gu, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 100).replace(/^-+|-+$/g, '');
}

export function updateProductName(draft, name, { existing = false, urlEdited = false } = {}) {
  draft.name = name;
  if (!existing && !urlEdited) draft.slug = slugFromProductName(name);
}
