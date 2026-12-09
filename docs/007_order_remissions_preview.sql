-- Execute the complete block ONLY on the existing Neon Preview branch.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
DO $guard$
BEGIN
  IF current_database() <> 'neondb'
     OR current_setting('neon.branch_id', true) IS DISTINCT FROM 'br-withered-mud-aw0qbr2i' THEN
    RAISE EXCEPTION 'Bloqueado: esta migración solo se autoriza en Neon Preview.';
  END IF;
END $guard$;
SELECT pg_advisory_xact_lock(73117411563::bigint);
CREATE TABLE IF NOT EXISTS public.order_remissions (
  order_id UUID PRIMARY KEY REFERENCES public.orders(id) ON DELETE RESTRICT,
  number BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE NOT NULL,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO public.schema_migrations(name) VALUES ('007_order_remissions.sql') ON CONFLICT(name) DO NOTHING;
COMMIT;
SELECT column_name, data_type, is_nullable FROM information_schema.columns
WHERE table_schema='public' AND table_name='order_remissions' ORDER BY ordinal_position;
