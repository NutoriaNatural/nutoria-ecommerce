import { readFileSync } from 'node:fs';
import { isAdminRequest } from './admin-auth.mjs';
import { runtimeEnvironment } from './runtime-environment.mjs';
import { catalogRuntimeAllowed, verifyProductionCatalogConnection } from './catalog-runtime-guard.mjs';
import { readCatalog, saveProduct, storeImage, editOptions, initializeCatalog } from './catalog-store.mjs';
import { getDatabase } from '../db/client.mjs';
import { PRODUCT_CATEGORIES } from '../data/products.mjs';
import { categories } from '../data/categories.mjs';
import { renderProductDocument } from './product-page-template.mjs';
import { renderCategoryDocument } from './category-page-template.mjs';
import { renderStaticCatalogCard } from './catalog-static-cards.mjs';

const visible = product => product.status !== 'hidden' && (product.variants.length ? product.variants.some(v => v.status !== 'hidden') : product.singleStatus !== 'hidden');
const publicProduct = product => ({ ...product, variants: product.variants.filter(v => v.status !== 'hidden') });
export async function catalogHandler(request, response, database) {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('CDN-Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  // Production requires its explicit server signal and verified original Neon branch.
  if (!catalogRuntimeAllowed()) return response.status(404).end();
  const { resource, asset, slug, category, id, q = '', status = '', page = '1' } = request.query || {};
  const admin = resource === 'admin-products';
  if (admin && !isAdminRequest(request)) return response.status(401).json({ error: 'Acceso no autorizado.' });
  if (admin && request.query.action === 'initialize' && runtimeEnvironment() !== 'preview') return response.status(403).json({ error: 'Importación del panel bloqueada fuera de Preview.' });
  try {
    if (runtimeEnvironment() === 'production') {
      database ||= getDatabase();
      await verifyProductionCatalogConnection(database);
    }
    if (admin && request.method !== 'GET') {
      const origin = request.headers?.origin;
      if (!origin || new URL(origin).host !== request.headers.host || !String(request.headers['content-type']).startsWith('application/json')) return response.status(403).json({ error: 'Origen o formato no permitido.' });
      if (request.method === 'POST' && request.query.action === 'initialize') return response.status(201).json(await initializeCatalog(database));
      if (request.method === 'POST' && request.query.action === 'image') return response.status(201).json(await storeImage(request.body, database));
      if (request.method === 'PUT') return response.status(200).json({ product: await saveProduct(request.body, database) });
      return response.status(405).end();
    }
    if (request.method !== 'GET') return response.status(405).end();
    if (!admin && asset) {
      if (!/^[a-f0-9-]{36}$/.test(asset)) return response.status(404).end();
      const row = (await (database || getDatabase()).query('SELECT media_type,bytes FROM public.catalog_images WHERE id=$1', [asset])).rows[0];
      if (!row) return response.status(404).end();
      response.setHeader('Content-Type', row.media_type);
      return response.status(200).send(row.bytes);
    }
    const all = await readCatalog(database);
    if (admin) {
      if (id) { const product = all.find(p => p.id === id); return product ? response.status(200).json({ product, options: editOptions(product), categories: PRODUCT_CATEGORIES }) : response.status(404).end(); }
      if (typeof q !== 'string' || q.length > 200 || !/^[1-9]\d{0,5}$/.test(String(page))) throw new TypeError('Filtros inválidos.');
      const normalize = s => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
      const found = all.filter(p => (!q || normalize(p.name).includes(normalize(q))) && (!category || p.category === category) && (!status || p.status === status));
      const pages = Math.max(1, Math.ceil(found.length / 20)), current = Math.min(Number(page), pages);
      return response.status(200).json({ products: found.slice((current - 1) * 20, current * 20), page: current, pages, total: found.length, categories: PRODUCT_CATEGORIES });
    }
    const products = all.filter(visible).map(publicProduct);
    if (resource === 'product-page') {
      const product = products.find(p => p.slug === slug);
      if (!product) return response.status(404).send('<!doctype html><html lang="es"><title>Producto no disponible</title><h1>Producto no disponible</h1><a href="/todos-los-productos/">Ver todos los productos</a></html>');
      response.setHeader('Content-Type', 'text/html; charset=utf-8');
      return response.status(200).send(renderProductDocument(product));
    }
    if (resource === 'catalog-page') {
      response.setHeader('Content-Type', 'text/html; charset=utf-8');
      const c = categories.find(c => c.slug === category);
      if (category && !c) return response.status(404).end();
      const selection = c ? products.filter(p => p.category === c.name) : products;
      let html = c ? renderCategoryDocument(c, selection) : readFileSync(new URL('../todos-los-productos/index.html', import.meta.url), 'utf8');
      // Shared approved markup, with current database data also in initial HTML.
      html = html.replace(/(<div class="product-grid"[^>]*>)[\s\S]*?(<\/div>\s*<\/div>\s*<\/section>)/, (_,open,close) => open + selection.map(renderStaticCatalogCard).join('') + close);
      if (c) html = html.replace(/(<div class="product-grid"[^>]*>)<\/div>/, (_,open) => open + selection.map(renderStaticCatalogCard).join('') + '</div>');
      return response.status(200).send(html);
    }
    return response.status(200).json({ products });
  } catch (error) {
    if (error instanceof TypeError || error.status) return response.status(error.status || 400).json({ error: error.message, ...(error.code === 'CATALOG_UNINITIALIZED' && admin ? { code: error.code } : {}) });
    console.error('Catalogo no disponible.', { code: error.code });
    return response.status(503).json({ error: error.code === '42P01' ? 'Aplica la migración 008 en Neon Preview antes de usar Productos.' : 'No se pudo guardar o consultar el catálogo. No se usó una copia anterior.' });
  }
}
