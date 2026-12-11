# Etapa 4 — Preparación de publicación, NO ejecutada

Versión funcional revisada: `13d0a85d436e5e7eb38c516907d93be9087e0d67`.
Rama de trabajo: `admin-modernization-preview`.
Preview: https://nutoria-ecommerce-esvj344ut-nutorianatural.vercel.app/admin/
Main local y origin/main observados: `1324f52c8f6a0e0cbb9aa7340a278d60a251266d`.
No se ha consultado ni modificado la base de Production en esta preparación. Solo se consultaron metadatos de Vercel y HTTP del diagnóstico ya existente.

## Validaciones aceptadas, no repetidas

- La usuaria confirmó en Neon Preview el guardado y recarga de descripción corta, información completa, propiedades, imágenes, precios y estados.
- Diseño y navegación móviles aprobados manualmente.
- Reutilizar las pruebas aprobadas de checkout aislado, variantes retiradas, importación y demás funciones de la etapa. No generar pedidos ni pagos reales para repetirlas.

## Pendiente cerrado: producto oculto

Comprobación de solo lectura sobre el Preview anterior, con GET exclusivamente:

- Identidad devuelta: `neondb`, `br-withered-mud-aw0qbr2i`.
- `PRUEBA OCULTA ETAPA 4` / `prueba-oculta-etapa-4` ausente de `/api/catalog`.
- El algoritmo compartido del buscador, alimentado con esa respuesta real, devuelve cero coincidencias para el nombre completo, texto parcial y slug.
- `/todos-los-productos/` no contiene su enlace.
- `/productos/prueba-oculta-etapa-4/`: HTTP 404, «Producto no disponible».
- No se editó ni retiró el producto ficticio de Preview. No se utilizó sesión administrativa.
- Esta comprobación verifica datos y respuesta HTTP reales, no una nueva revisión visual del desplegable del buscador.

Script de evidencia: `tests/product-hidden-preview-readonly.mjs`.

## Migración Production preparada para revisión

Archivo completo: `docs/008_product_administration_production.sql`.
Incluye estructura, los 74 payloads originales y la carga atómica íntegra (~106 KB). No hay valores pendientes de reemplazar.
La estructura de 008 también se entrega separada en `docs/008_product_administration_production_schema.sql` para poder revisarla y copiarla en el chat. Esa copia de estructura NO importa productos: no sustituye al archivo completo al preparar la publicación. No ejecutar ambas alternativas por rutina; usar el archivo completo aprobado.
NO utilizar el archivo `db/migrations/008_product_administration.sql` en Production: está protegido para Preview.

La versión preparada:

1. Exige `neondb` y la rama `br-dry-wildflower-awds0no3`; falla si la identidad falta o no coincide.
2. Crea únicamente `catalog_products` y `catalog_images`, con restricciones de payload `IS TRUE`, claves, tamaños y formatos. No elimina ni modifica tablas anteriores.
3. Importa los 74 payloads completos del archivo original `data/products.mjs`, no de Neon Preview. El blob Git del archivo coincide en main y la versión revisada: `fec503c1101774ab8708aab114dc8d9d699151bf`.
4. Conserva ID, legacyId, slug, URL, imágenes originales, todos los contenidos, precios y presentaciones. Añade los estados iniciales disponibles y los metadatos del editor.
5. No incluye `prueba-oculta-etapa-4`, otro producto de pruebas ni bytes de imágenes de Preview. `catalog_images` queda vacía; las 74 referencias originales siguen apuntando a los archivos publicados del proyecto.
6. Bloquea la operación si ya hay imágenes cargadas en la tabla o si los datos existentes no coinciden exactamente. No borra ni reemplaza un catálogo previo.
7. Ejecuta creación, importación, comparación íntegra de 74 registros y registro de migración en una sola transacción. Cualquier fallo exige ROLLBACK y no deja importación parcial.
8. Permite repetir el bloque solo mientras el catálogo siga siendo exactamente la importación original. No reejecutarlo después de empezar a editar productos en Production.
9. Comprueba los permisos del ejecutor de SQL, sin recorrer usuarios ni conceder privilegios. Esto NO identifica al usuario real de Vercel.

El SQL se validó únicamente en PostgreSQL/PGlite aislado: rama incorrecta bloqueada, fallo simulado después de INSERT con rollback total, 74 payloads idénticos, cero imágenes cargadas, reintento sin duplicación y rechazo de catálogo distinto sin sobrescribirlo.

## Bloqueos que deben resolverse ANTES de publicar

**Habilitación preparada localmente, NO desplegada:** `lib/catalog-http.mjs` admite Preview y Production explícito. Production requiere `NUTORIA_RUNTIME_ENV=production`, señales consistentes y una consulta SELECT que confirme `neondb` / `br-dry-wildflower-awds0no3` antes de usar el catálogo. Entornos desconocidos continúan bloqueados. La API administrativa sigue autenticada y la importación desde el panel permanece bloqueada en Production.

- Pasaron tres pruebas NUEVAS de activación simulada: señales de entorno, identificación de base/rama y acceso a rutas públicas/administrativas con inicializador bloqueado. No se repitieron las pruebas funcionales aprobadas. No son una validación del runtime real de Vercel.
- Mantener el inicializador del panel bloqueado en Production: la importación se hace con el SQL atómico revisado, no copiando la base Preview ni habilitando su endpoint de pruebas.
- Verificar el usuario efectivo, base y rama de la conexión REAL de Vercel Production mediante SELECT autenticado de solo lectura; no inferir el usuario del selector de Neon ni del ejecutor del SQL. Reutilizar un mecanismo seguro disponible; no crear diagnósticos públicos.
- Tras crear las tablas, verificar para ese usuario únicamente USAGE sobre public; SELECT/INSERT/UPDATE sobre catalog_products; SELECT/INSERT sobre catalog_images. No necesita DELETE, TRUNCATE, administración de roles ni nuevas secuencias para este catálogo. No conceder automáticamente permisos.
- Si origin/main o Production cambiaron después del SHA observado, actualizar el plan y comparar cambios antes de integrar. No descartar cambios posteriores ni forzar el push.

### Verificación efectiva de Vercel: bloqueo concreto

Las consultas GET a Vercel confirman proyecto `nutoria-ecommerce`, Production Ready, SHA `1324f52c8f6a0e0cbb9aa7340a278d60a251266d`, despliegue `dpl_HURhEfv3AeQvhPNVyTafwiG4Ur7i` / `nutoria-ecommerce-2rpn2pl4q-nutorianatural.vercel.app`.

Se comprobó sin mostrar valores sensibles que `NUTORIA_RUNTIME_ENV` tiene el valor correcto, `POSTGRES_URL` está configurada como sensible para Production y `POSTGRES_URL_ADMIN_PREVIEW` está ausente de ese entorno. No se descargó la cadena de conexión.

El endpoint actual `https://nutoria.com.co/api/database/status` devuelve HTTP 404 y el código publicado no ofrece un diagnóstico administrativo de usuario efectivo/permisos. No es posible afirmar `current_user`/`session_user` ni permisos reales desde ese runtime sin un mecanismo de diagnóstico existente o un despliegue técnico adicional. Este último NO está autorizado en esta tarea. No se debe inferir el rol a partir de nombres de variables o del selector de Neon.

Solución cuando se autorice: diagnóstico mínimo temporal autenticado, no-cache, exclusivamente SELECT, que devuelva `current_user`, `session_user`, `current_database()`, `current_setting('neon.branch_id', true)` y permisos sobre las dos tablas. Verificar antes y después de la migración según existan las tablas; no devolver URLs, contraseñas ni datos de clientes. Retirarlo antes del despliegue final. Requiere autorización expresa de ese despliegue técnico; no se ha añadido ni publicado aquí.

## Secuencia propuesta, pendiente de aprobación

1. Revisar y aprobar este SQL y el pequeño cambio de habilitación de Production pendiente. Mantener el Preview como está hasta esa revisión.
2. Confirmar el despliegue y SHA reales que se usarán como reversión. Registrar un inventario de solo lectura de pedidos/estados antes de publicar; no incluir datos personales ni credenciales en el reporte.
3. En Neon, seleccionar explícitamente Production y ejecutar el bloque SQL COMPLETO únicamente tras autorización. Revisar el resultado: rama/base correctas, `imported_products = 74`, `migration_registered = true`. Si hay error, ejecutar `ROLLBACK` en esa sesión y detenerse; no reparar borrando tablas o datos.
4. Verificar conexión efectiva y permisos de Vercel con SELECT, como se indicó arriba. Mantener la cadena de conexión original y no transferir variables de Preview.
5. Preparar un commit de publicación que incluya solo Etapa 4 aprobada y la habilitación revisada. Excluir `.env*`, debug.log, arneses privados, galerías, ejemplos y cualquier fichero no relacionado. No copiar tablas ni imágenes de Preview. Auditar el artefacto de despliegue, no solo Git.
6. Actualizar referencias remotas, comprobar que main es ancestro del commit final y usar `git merge --ff-only <commit-aprobado>` seguido de `git push origin main`, solo con autorización de publicación. Si no es fast-forward, detenerse; no usar force push ni reset destructivo.
7. Esperar Vercel Production Ready y verificar por lectura inicio, catálogo, categoría, ficha y panel. Confirmar 74 originales, ausencia del ficticio y sus imágenes, API administrativa protegida, y fuentes de catálogo coherentes entre tienda, carrito y checkout. No crear pedidos, remisiones, pagos ni comunicaciones reales de prueba.
8. Comparar conservación de pedidos con el inventario de lectura, considerando actualizaciones operativas legítimas. Reutilizar las validaciones funcionales aprobadas.

## Reversión sin pérdida de datos

Si el despliegue falla, devolver el dominio al despliegue Production operativo registrado antes de publicar mediante el flujo normal de rollback de Vercel. No usar Preview como rollback ni tocar variables.

Conservar `catalog_products`, `catalog_images` y el registro 008: no ejecutar una migración inversa, DROP, DELETE, TRUNCATE ni restaurar pedidos desde Preview. El despliegue anterior utiliza el catálogo original versionado y no requiere borrar estas tablas. Si se editaron productos después de publicar, conservar esas ediciones en PostgreSQL y reconciliarlas antes de otro despliegue: un rollback al catálogo estático deja temporalmente de reflejar esas ediciones.

Conservar pagos, historiales, remisiones, notificaciones y todos los pedidos. Retirar cualquier diagnóstico temporal del despliegue final. No restablecer credenciales ni desactivar correos para realizar esta preparación.

## Estado

Preparación y evidencia pendientes de revisión. Activación de rutas preparada localmente y probada de forma simulada. Identidad efectiva y permisos de la conexión de Vercel aún pendientes por el bloqueo descrito. Migración NO ejecutada en Neon Production. Sin push ni despliegue en esta tarea. Main, Production, variables, pedidos y catálogo real NO modificados.
