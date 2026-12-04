# Despachos y seguimiento — solo Preview

Base: Production `96e102b`. Rama de pruebas: `admin-modernization-preview`.
No cambiar variables, credenciales ni datos de Production. Preview conserva el bloqueo
de envíos a Resend/WhatsApp y solo usa `POSTGRES_URL_ADMIN_PREVIEW` (sin fallback).

## Migración manual solicitada

1. En Neon, abrir el proyecto de Nutoria y seleccionar la rama **de pruebas**
   que corresponde a `POSTGRES_URL_ADMIN_PREVIEW`. No seleccionar `main`/`principal`
   ni la rama que Neon identifica con Vercel Production. Si hay duda, detenerse.
2. Abrir SQL Editor y comprobar nuevamente la rama y base seleccionadas.
   Consultar `SELECT current_setting('neon.branch_id', true);` si se necesita
   comparar su ID con el panel de la rama. No compartir cadenas de conexión.
3. Ejecutar `BEGIN;`, el contenido completo de `db/migrations/006_order_shipments.sql`,
   el registro siguiente y `COMMIT;` **en una sola ejecución**:
   `INSERT INTO schema_migrations (name) VALUES ('006_order_shipments.sql') ON CONFLICT (name) DO NOTHING;`
   Si aparece un error, hacer `ROLLBACK;` y comunicarlo. No intentar otras migraciones.
4. Verificar en `information_schema.columns` las tres columnas nullable TEXT de
   `orders` y la columna nullable JSONB de `order_status_history`; comprobar el
   registro de `schema_migrations`. No se actualizan filas de pedidos existentes.

## Comportamiento

- Nuevos despachos exigen transportadora y guía, excepto domicilio propio.
- Otra transportadora exige nombre; no se admite una URL arbitraria de rastreo.
- Los portales oficiales se derivan de `lib/shipment.mjs`; Coordinadora,
  Inter Rapidísimo y Envía reciben la guía en la URL. Los demás muestran ayuda
  para entrada manual. Evidencia y límites en `docs/shipment-tracking.md`.
- Corregir un despacho preserva la fecha original, registra antes/después en el
  historial privado y no encola ni despacha otra notificación.
- Pedidos históricos sin guía siguen consultables/gestionables. Sin migración,
  los nuevos despachos se bloquean con un mensaje explícito.
- Fechas de correos mostradas en America/Bogota; no se inventan fechas históricas.
- La cola, clave de idempotencia del proveedor y reintentos existentes se reutilizan.
- No reenviar notificaciones históricas para comprobar las nuevas plantillas.

## Validación

Pruebas aisladas:
`node --test --test-isolation=none tests/order-shipments.test.mjs tests/admin-modernization.test.mjs tests/admin-panel.test.mjs tests/admin-auth.test.mjs tests/admin-preview-isolation.test.mjs tests/customer-notifications.test.mjs`

Después de migrar, la prueba PostgreSQL `tests/admin.integration.mjs` requiere
`VERCEL_ENV=preview` y `POSTGRES_URL_ADMIN_PREVIEW`. Crea un único pedido ficticio,
simula internamente un evento sin contactar Wompi, comprueba persistencia e historial
y elimina su propio pedido con datos relacionados al terminar. No invoca proveedores.
No ejecutar contra Production ni pasarle conexiones de Production.

Vistas HTML/texto, sin DB ni envío:
`node scripts/preview-followup-emails.mjs <carpeta-local-fuera-del-despliegue>`

Portales revisados el 4 de diciembre de 2026:
- https://coordinadora.com/rastreo/rastreo-de-guia/
- https://siguetuenvio.interrapidisimo.com/
- https://www.servientrega.com/wps/portal/rastreo-envio
- https://envia.co/rastreo/
- https://tcc.com.co/rastreo/
- https://www.deprisa.com/es/rastrea
