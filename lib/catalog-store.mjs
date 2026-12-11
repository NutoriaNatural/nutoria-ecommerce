import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { getDatabase } from '../db/client.mjs';
import { PRODUCT_CATEGORIES, products as seedProducts } from '../data/products.mjs';
import { runtimeEnvironment } from './runtime-environment.mjs';

export const states = ['available', 'sold_out', 'hidden'];
export const badInput = message => Object.assign(new TypeError(message), { status: 400 });
const text = (value, max = 20000) => {
  if (typeof value !== 'string' || value.length > max || /\u0000/u.test(value)) throw badInput('Texto inválido o demasiado largo.');
  return value.trim();
};
const state = value => { if (!states.includes(value)) throw badInput('Disponibilidad inválida.'); return value; };
const list = (value, max = 50) => { if (!Array.isArray(value) || value.length > max) throw badInput('Lista inválida.'); return value; };
export const imageSource = value => typeof value === 'string' && /^(?:\/?assets\/images\/[\p{L}\p{N}\s_./()%+-]+|\/api\/catalog\?asset=[a-f0-9-]{36})$/u.test(value) && !value.includes('..');

// Preserve all legacy fields, URLs and identifiers. Only explicitly editable fields change.
export function validateProduct(input, previous) {
  if (!input || typeof input !== 'object') throw badInput('Producto inválido.');
  const p = { ...(previous || {}), name: text(input.name, 160), category: text(input.category, 100), status: state(input.status) };
  if (!p.name || !PRODUCT_CATEGORIES.includes(p.category)) throw badInput('Nombre o categoría inválidos.');
  p.shortDescription = text(input.shortDescription);
  p.description = text(input.description);
  for (const key of ['ingredients', 'content', 'nutrition', 'usage', 'conservation', 'sanitaryRegistration', 'additionalInformation']) {
    if (Object.hasOwn(input, key)) p[key] = text(input[key]);
  }
  if (Object.hasOwn(input, 'composition')) p.composition = list(input.composition).map(value => text(value, 2000));
  p.productInfo = list(input.productInfo).map(row => ({ label: text(row.label, 120), value: text(row.value) }));
  if (p.productInfo.some(row => !row.label || !row.value)) throw badInput('Completa cada apartado de información.');
  p.highlights = list(input.highlights).map(value => text(value, 2000));
  if (p.highlights.some(value => !value)) throw badInput('Las propiedades no pueden estar vacías.');
  p.imageMeta = list(input.imageMeta, 10).map(image => {
    if (!imageSource(image.src)) throw badInput('Imagen no permitida.');
    return { src: image.src, alt: text(image.alt, 240) };
  });
  if (!p.imageMeta.length) throw badInput('Agrega al menos una imagen.');
  p.images = p.imageMeta.map(image => image.src); p.image = p.images[0];
  const options = list(input.options, 16).map(option => {
    const price = Number(option.price);
    if (!Number.isSafeInteger(price) || price < 1 || price > 100000000) throw badInput('El precio debe ser un entero positivo en COP.');
    const id = text(option.id, 80), presentation = text(option.presentation, 100);
    if (!/^[a-zA-Z0-9_-]+$/.test(id) || !presentation) throw badInput('Presentación inválida.');
    return { id, presentation, price, status: state(option.status) };
  });
  if (!options.length) throw badInput('Conserva al menos una presentación válida.');
  if (new Set(options.map(o => o.id)).size !== options.length || new Set(options.map(o => o.presentation)).size !== options.length) throw badInput('Revisa las presentaciones duplicadas.');
  if (previous) {
    const old = previous.variants.length ? previous.variants : [{ id: 'single', presentation: previous.presentation }];
    const retired = new Set(previous.retiredVariantIds || []);
    if (options.some(option => retired.has(option.id))) throw badInput('Una presentación retirada no puede reutilizar su identificador.');
    // Retain IDs for surviving presentations, but never rewrite historical order snapshots.
    for (const option of old) {
      const found = options.find(o => o.id === option.id);
      if (found && found.presentation !== option.presentation) throw badInput('Conserva los identificadores y nombres de las presentaciones existentes.');
      if (!found) {
        if (options.some(o => o.presentation === option.presentation)) throw badInput('Conserva el identificador de la presentación existente.');
        retired.add(option.id);
      }
    }
    if (retired.size) p.retiredVariantIds = [...retired];
  }
  if (!previous) {
    const slug = text(input.slug, 100);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw badInput('URL inválida. Usa letras minúsculas sin tildes y guiones.');
    Object.assign(p, { id: slug, slug, legacyId: slug, detailPath: `/productos/${slug}/`, composition: [], ingredients: '', content: '', nutrition: '', usage: '', conservation: '', sanitaryRegistration: '', additionalInformation: '', seoTitle: '', seoDescription: '' });
  }
  p.variants = options.length === 1 && options[0].id === 'single' && (!previous || !previous.variants.length) ? [] : options;
  const selected = options.find(o => o.presentation.replace(/[.\s]/g, '') === '250g' && o.status === 'available') || options.find(o => o.status === 'available') || options[0];
  p.presentation = selected.presentation; p.price = selected.price;
  p.singleStatus = p.variants.length ? undefined : options[0].status;
  return p;
}

export function editOptions(product) {
  return product.variants.length ? product.variants.map(v => ({ ...v, status: v.status || 'available' })) : [{ id: 'single', presentation: product.presentation, price: product.price, status: product.singleStatus || 'available' }];
}

export async function readCatalog(database = getDatabase()) {
  const result = await database.query('SELECT payload, version FROM public.catalog_products ORDER BY position, id');
  if (!result.rows.length) throw Object.assign(new Error('El catálogo aún no está inicializado.'), { status: 503, code: 'CATALOG_UNINITIALIZED' });
  return result.rows.map(row => ({ ...row.payload, version: row.version }));
}

export async function initializeCatalog(database = getDatabase()) {
  if (runtimeEnvironment() !== 'preview') throw Object.assign(new Error('Importación bloqueada fuera de Preview.'), { status: 403 });
  const client = await database.connect();
  try {
    await client.query('BEGIN');
    const identity = (await client.query("SELECT current_database() AS database, current_setting('neon.branch_id',true) AS branch")).rows[0];
    if (identity.branch !== 'br-withered-mud-aw0qbr2i' || identity.database !== 'neondb') throw Object.assign(new Error('La importación requiere la rama y base de Preview verificadas.'), { status: 403 });
    await client.query('SELECT pg_advisory_xact_lock(78424004)');
    await client.query('LOCK TABLE public.catalog_products IN SHARE ROW EXCLUSIVE MODE');
    const count = (await client.query('SELECT count(*)::integer AS count FROM public.catalog_products')).rows[0].count;
    if (count !== 0) throw Object.assign(new Error('El catálogo ya contiene productos. No se reemplazó ningún dato.'), { status: 409 });
    const expected = seedProducts.map(original => ({ ...original, status: 'available', singleStatus: 'available', variants: original.variants.map(v => ({ ...v, status: 'available' })), imageMeta: original.images.map(src => ({ src, alt: original.name })) }));
    if (expected.length !== 74 || new Set(expected.map(p => p.id)).size !== 74 || new Set(expected.map(p => p.slug)).size !== 74) throw new Error('La fuente inicial no contiene exactamente 74 productos únicos. Importación revertida.');
    for (let index = 0; index < expected.length; index++) {
      const payload = expected[index];
      await client.query('INSERT INTO public.catalog_products(id,slug,payload,position) VALUES($1,$2,$3::jsonb,$4)', [payload.id,payload.slug,JSON.stringify(payload),index+1]);
    }
    const stored = (await client.query('SELECT id,slug,payload,position FROM public.catalog_products ORDER BY position,id')).rows;
    if (stored.length !== 74 || stored.some((row,index) => row.id !== expected[index].id || row.slug !== expected[index].slug || row.position !== index + 1 || !isDeepStrictEqual(row.payload, JSON.parse(JSON.stringify(expected[index]))))) {
      throw new Error('La verificación completa de los 74 productos falló. Importación revertida.');
    }
    await client.query('COMMIT'); return { imported: 74, verified: true };
  } catch(error) { await client.query('ROLLBACK').catch(()=>{}); throw error; }
  finally { client.release(); }
}

export async function saveProduct(input, database = getDatabase()) {
  const client = await database.connect();
  try {
    await client.query('BEGIN');
    // Checkout holds the shared version of this lock through order persistence.
    await client.query('SELECT pg_advisory_xact_lock(78424004)');
    const row = input.id ? (await client.query('SELECT payload, version FROM public.catalog_products WHERE id=$1 FOR UPDATE', [input.id])).rows[0] : null;
    if (input.id && !row) throw Object.assign(new Error('Producto no encontrado.'), { status: 404 });
    if (row && row.version !== input.version) throw Object.assign(new Error('Otro cambio fue guardado. Recarga el producto antes de editar.'), { status: 409 });
    const p = validateProduct(input, row?.payload);
    const sources = p.images.filter(src => src.startsWith('/api/catalog?asset=')).map(src => src.split('=')[1]);
    if (sources.length) {
      const found = await client.query('SELECT id FROM public.catalog_images WHERE id=ANY($1::uuid[])', [sources]);
      if (found.rows.length !== new Set(sources).size) throw badInput('No se encuentra una de las imágenes cargadas.');
    }
    const result = row
      ? await client.query('UPDATE public.catalog_products SET payload=$2::jsonb, version=version+1, updated_at=now() WHERE id=$1 RETURNING version', [p.id, JSON.stringify(p)])
      : await client.query('INSERT INTO public.catalog_products(id, slug, payload, position) VALUES($1,$2,$3::jsonb,(SELECT COALESCE(MAX(position),0)+1 FROM public.catalog_products)) RETURNING version', [p.id, p.slug, JSON.stringify(p)]);
    await client.query('COMMIT');
    return { ...p, version: result.rows[0].version };
  } catch (error) { await client.query('ROLLBACK').catch(() => {}); if (error.code === '23505') throw badInput('Ese identificador o URL ya existe.'); throw error; }
  finally { client.release(); }
}

export async function storeImage(input, database = getDatabase()) {
  if (typeof input?.data !== 'string' || input.data.length > 2800000 || !/^[A-Za-z0-9+/]*={0,2}$/.test(input.data)) throw badInput('Imagen inválida. Máximo 2 MB.');
  const bytes = Buffer.from(input.data, 'base64');
  if (!bytes.length || bytes.length > 2 * 1024 * 1024) throw badInput('Imagen inválida. Máximo 2 MB.');
  const { default: sharp } = await import('sharp');
  let metadata;
  try { metadata = await sharp(bytes, { limitInputPixels: 40000000 }).metadata(); }
  catch { throw badInput('No se pudo leer la imagen.'); }
  const types = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', avif: 'image/avif' };
  if (!types[metadata.format] || !metadata.width || !metadata.height || metadata.width * metadata.height > 40000000 || metadata.pages > 1) throw badInput('Usa JPG, PNG, WebP o AVIF estático, hasta 40 megapíxeles.');
  try { await sharp(bytes, { limitInputPixels: 40000000 }).stats(); }
  catch { throw badInput('La imagen está incompleta o dañada.'); }
  // Store original bytes: no recompression, cropping, color or transparency changes.
  const id = randomUUID();
  await database.query('INSERT INTO public.catalog_images(id, media_type, bytes, width, height) VALUES($1,$2,$3,$4,$5)', [id, types[metadata.format], bytes, metadata.width, metadata.height]);
  return { src: `/api/catalog?asset=${id}`, width: metadata.width, height: metadata.height };
}
