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

### Aislamiento reforzado (sin modificar Production)

- Configurar `NUTORIA_RUNTIME_ENV=preview` solo para la rama Preview.
- Usar únicamente `POSTGRES_URL_ADMIN_PREVIEW`, nunca `POSTGRES_URL` como respaldo.
- Fijar `NUTORIA_PREVIEW_NEON_BRANCH_ID` al ID real de la rama Neon de pruebas,
  obtenido del panel de Neon (no inferirlo de una URL ni de una variable genérica).
- Antes de entregar cada conexión a la aplicación se compara ese ID con
  `current_setting('neon.branch_id', true)`. Si falta o no coincide, se destruye
  la conexión y no se ejecutan consultas de pedidos.
- Señales contradictorias o entorno desconocido bloquean la base y los proveedores.
  La presencia de la credencial Preview también impide identificar Production.
- Correo y WhatsApp están bloqueados en la cola, en cada proveedor y justo antes
  de `fetch`, incluso si se configurasen accidentalmente credenciales reales.
- Antes de una futura integración a Production hará falta una señal de entorno
  Production explícita y verificada: `VERCEL_ENV=production` o
  `NUTORIA_RUNTIME_ENV=production`, sin credencial Preview. Este proyecto actualmente
  no expone automáticamente las variables del sistema de Vercel. No se modifica
  ahora ninguna configuración de Production ni se autoriza su publicación.

Prueba pendiente mínima, solo con conexión local de pruebas y rama fijada:
`node --env-file=.env.preview.local tests/shipments-preview.integration.mjs`
El archivo local debe contener `NUTORIA_RUNTIME_ENV=preview`,
`POSTGRES_URL_ADMIN_PREVIEW` y `NUTORIA_PREVIEW_NEON_BRANCH_ID`.
Prueba domicilio propio, lectura tras reconectar, corrección de guías e historial,
sin duplicar trabajos ni contactar proveedores, y elimina únicamente su pedido ficticio.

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
