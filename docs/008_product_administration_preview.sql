-- 008_product_administration.sql
-- Ejecutar UNICAMENTE en Neon Preview.
-- Conserva el catalogo original, pedidos, historiales y usuarios.
-- No concede permisos ni modifica datos existentes.
BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $guard$
BEGIN
  IF current_database() IS DISTINCT FROM 'neondb'
     OR current_setting('neon.branch_id', true)
        IS DISTINCT FROM 'br-withered-mud-aw0qbr2i'
  THEN
    RAISE EXCEPTION
      'Bloqueado: se requiere neondb en la rama Neon Preview br-withered-mud-aw0qbr2i.';
  END IF;
END
$guard$;

CREATE TABLE IF NOT EXISTS public.catalog_products (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  payload JSONB NOT NULL CHECK ((
    jsonb_typeof(payload) = 'object'
    AND payload->>'id' = id
    AND payload->>'slug' = slug
    AND payload->>'status' IN ('available', 'sold_out', 'hidden')
  ) IS TRUE),
  position INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.catalog_images (
  id UUID PRIMARY KEY,
  media_type TEXT NOT NULL CHECK (
    media_type IN ('image/jpeg', 'image/png', 'image/webp', 'image/avif')
  ),
  bytes BYTEA NOT NULL CHECK (
    octet_length(bytes) BETWEEN 1 AND 2097152
  ),
  width INTEGER NOT NULL CHECK (width > 0),
  height INTEGER NOT NULL CHECK (height > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- No se importan productos ficticios ni se reemplaza el catalogo.
-- La copia inicial de los 74 productos se realiza posteriormente
-- desde el panel autenticado, utilizando el archivo original.
-- Esa accion solo funciona si catalog_products esta vacia.

INSERT INTO public.schema_migrations (name)
VALUES ('008_product_administration.sql')
ON CONFLICT (name) DO NOTHING;

COMMIT;

SELECT
  current_database() AS database,
  current_setting('neon.branch_id', true) AS branch,
  to_regclass('public.catalog_products') AS product_table,
  to_regclass('public.catalog_images') AS image_table,
  (
    SELECT COUNT(*)
    FROM public.catalog_products
  ) AS imported_products,
  EXISTS (
    SELECT 1
    FROM public.schema_migrations
    WHERE name = '008_product_administration.sql'
  ) AS migration_registered;

