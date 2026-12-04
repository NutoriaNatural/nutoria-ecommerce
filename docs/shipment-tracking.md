# Guías y enlaces oficiales — revisión 2026-12-04

El panel, la validación del servidor y el correo reutilizan `lib/shipment.mjs`.
No se consulta ninguna guía real para estas comprobaciones. Un HTTP 200 prueba
accesibilidad del portal, no la existencia de una guía ni el resultado del rastreo.

| Transportadora | Regla confirmada | Enlace |
| --- | --- | --- |
| Coordinadora | Exactamente 11 dígitos | `https://rastreo.coordinadora.com/?guia=<guia>` |
| Inter Rapidísimo | Una guía numérica; sin longitud fija publicada en el formulario actual | `https://siguetuenvio.interrapidisimo.com/<guia>` |
| Servientrega | Campo de guía numérico positivo, con máximo 15 dígitos declarado por el formulario | Portal oficial; entrada manual |
| Envía | Exactamente 12 dígitos | `https://envia.co/rastreo/?guia=<guia>` |
| TCC | No se confirmó una longitud ni patrón único oficial | Portal oficial; entrada manual |
| Deprisa | Una guía alfanumérica, sin separadores; sin longitud fija publicada | Portal oficial; entrada manual |

Los identificadores se conservan como texto, incluidos ceros iniciales. El límite
general de 100 caracteres es una protección interna de Nutoria, **no** una longitud
oficial de Inter Rapidísimo, TCC o Deprisa. No se truncan entradas para ajustarlas
al formato; se rechazan con un mensaje. TCC conserva validación de presencia,
longitud interna y ausencia de caracteres de control, sin reglas inventadas.

Los pedidos anteriores no se migran ni se reescriben. Si una guía histórica no
cumple el formato actual, se conserva y el enlace utiliza el portal manual; la
regla estricta se exige al guardar nuevos datos de despacho o corregirlos.
No se genera enlace para domicilio propio u otra empresa sin URL verificada.

Para Servientrega, TCC y Deprisa no se confirmó un contrato público estable para
incluir la guía en la URL. Panel y correo indican exactamente:
“Ingresa el número de guía indicado arriba en el portal oficial.”
No se añaden parámetros inventados ni se eluden CAPTCHA, OTP o autenticación.

## Evidencia primaria

- Coordinadora, instrucciones de 11 dígitos:
  https://coordinadora.com/rastreo/rastreo-de-guia/
- Coordinadora, directorio que publica explícitamente `?guia=`:
  https://coordinadora.com/directorio-de-dominios-y-subdominios/
- Inter Rapidísimo, portal oficial:
  https://siguetuenvio.interrapidisimo.com/
  Su módulo de rutas `344.6bcd75f0c1cec19b.js` declara `:guia`.
  Su módulo público `MF-BusquedaGuias/129.35be66a8a987e381.js` lee `paramMap.get("guia")`,
  exige números en esa ruta y en el campo permite únicamente guías numéricas
  separadas por comas para búsqueda múltiple. Nutoria admite **una** guía.
- Envía, instrucciones de 12 dígitos:
  https://envia.co/rastreo/multiples-guias/
  El módulo público `https://envia.co/assets/TrackingIndividual-DqGbPmeZ.js`
  lee `guia` de los parámetros de búsqueda y lo usa para su búsqueda inicial.
- Servientrega, portal oficial:
  https://www.servientrega.com/wps/portal/rastreo-envio
  Incluye el formulario oficial `https://mobile.servientrega.com/WebSitePortal/RastreoEnvio.html`;
  el input `txtNumGuia` declara `type="number"`, `min="1"`, `maxlength="15"`.
- TCC:
  https://tcc.com.co/rastreo/
  Su canonical y título identifican el portal de rastreo. Sin evidencia suficiente
  para imponer un patrón más estricto: pendiente de confirmación oficial del formato.
- Deprisa:
  https://www.deprisa.com/es/rastrea
  El módulo público `_next/static/chunks/0c7kehks3vkm3.js` valida cada guía con
  `^[a-zA-Z0-9]+$`. No se aplica la validación de teléfono/OTP como si fuera de guía.

Los seis portales respondieron HTTP 200 durante la revisión. Los archivos JS
versionados pueden cambiar; estas reglas no se deben ampliar por suposición.
