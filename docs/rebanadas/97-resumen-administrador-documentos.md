# Rebanada 97 — Resumen del administrador en Documentos (propuesta)

Estado: **propuesta, pendiente de aprobación**. Riesgo: medio (sección de permisos nueva, rutas nuevas y consultas de agregación). Sin cambios de estructura de datos.

## Objetivo

Una vista de supervisión para el administrador de Recepción de documentos: cuánto entra, quién lo lleva y qué está atorado. Se calcula con lo que ya guarda la base (`documentos`, `documento_historial`, `cliente_contador`, `cliente_doc_requeridos`); no hay tablas ni columnas nuevas.

## Decisiones propuestas (por confirmar)

- **Dónde:** pantalla propia «Resumen» en el menú de Documentos (ruta `/documentos/resumen`), no una pestaña del dashboard actual.
- **Permiso:** sección nueva `resumen` del módulo `documentos`. Nivel por omisión: `administrador: 'lectura'` (solo consulta; no cambia datos). Sin acceso para los demás roles. Se agrega en las dos copias del catálogo (`Backend/src/config/permisos.js` y `Seguimiento-proyectos/src/utils/permisosCatalogo.js`) y en la tabla de `autorizacionMatriz.test.js`. Decidir si es de `ROLES_QUE_PUEDEN_RECIBIR` (que el administrador pueda dárselo por excepción a otros).
- **Periodo:** mismo selector de mes que el dashboard actual (`periodo` AAAA-MM por fecha de recepción, más lo que sigue vivo de meses anteriores).

## Primera versión (esta rebanada)

1. **Cifras clave:** recibidos en el mes, en trámite, completados, entregados al cliente; vencidos y por vencer (fecha límite SLA).
2. **Carga por contador:** por contador, documentos en trámite y vencidos (tabla ordenable; el contador sale de `documentos.contador_id`, y si no tiene, de `cliente_contador`).
3. **Requieren atención:** lista de vencidos y de los que llevan N días en «Recepcionado» sin entregarse al contador (N por definir, propuesta 3 días hábiles), con enlace al detalle.

Backend: `GET /doc/resumen?periodo=AAAA-MM` con `requierePermiso('documentos', ['resumen'], 'lectura')`, en `Backend/src/modulos/documentos/rutas/` + `logica/` (sin lógica en el router). Respuesta `{ error, mensaje }` en fallos, como el resto de `/doc`.

Frontend: `ResumenPage.vue` en `src/modulos/documentos/pages/`, ruta con `meta.seccion = 'resumen'`, opción en `MenuDock.vue` y `opcionesDock`/menú lateral (cambiar las dos, con tooltip y `aria-label`), componentes Quasar, colores de la paleta, textos en español y responsiva (320–1440 px). Recarga en silencio en `visibilitychange`.

## Segunda versión (rebanada aparte, no incluida)

- Tiempos promedio: recepción → entrega al contador → entrega al cliente (desde `documento_historial`).
- Clientes: quiénes más entregan y quiénes tienen requeridos pendientes.
- Volumen por tipo de documento y por vía de entrega.

## Pasos con TDD

1. Lógica de agregación pura (`logica/resumen.mjs`) con pruebas: conteos, vencidos, carga por contador, «sin entregar al contador».
2. Ruta `GET /doc/resumen` con pruebas (permiso por rol, periodo inválido, contador sin datos) y fila en `autorizacionMatriz.test.js`.
3. Catálogo de permisos en las dos copias + prueba de igualdad.
4. Vista, ruta, menú y pruebas de texto/estructura.
5. Puertas: lint, prettier, build, `node --test`, `verificarPruebas.js` y navegador con cada rol (administrador ve; los demás no).

## Decisiones del usuario (2026-12-08)

- **Atorado:** más de 3 días hábiles en «Recepcionado» sin entregarse al contador.
- **Vencido:** `fecha_limite_sla` pasada con el documento en trámite (Recepcionado, En proceso, Pendiente del cliente), **y también** «Completado» que aún no se entrega al cliente.
- **Cerrado:** «Completado» y «Entregado al cliente» cuentan como terminados; se muestran en dos cifras separadas.
- **Visual:** cifras arriba, carga por contador como barras horizontales (en trámite y vencidos) y lista «Requieren atención».
- La sección `resumen` no se da a otros roles por excepción (solo administrador).

## Hecho (implementer, 2026-12-08)

Estado: implementada, pendiente de revisión.

- **Backend:** `logica/resumen.mjs` (agregación pura: cifras, carga por contador, «requieren atención») y `rutas/resumen.mjs` (`GET /doc/resumen?periodo=AAAA-MM`, 400 `PERIODO_INVALIDO` si el mes viene mal, 503/500 como el resto), montada en `documentoRoutes.js` con `permiso('resumen', 'lectura')`. Sección `resumen` en las dos copias del catálogo (`administrador: 'lectura'`, fuera de `ROLES_QUE_PUEDEN_RECIBIR`) y nombre legible en `permisosUsuario.js`.
- **Frontend:** `ResumenPage.vue`, `composables/resumenAdministrador.js`, `obtenerResumen` en `servicios/api.js`, ruta `doc-resumen`, opción «Resumen» en `opcionesDocumentos` (el dock y el menú lateral salen de esa misma lista), `?folio=` en `SeguimientoPage.vue` para el botón «Ver».
- **Pruebas:** `logica/resumen.test.mjs` (12), `rutas/resumen.test.mjs` (5), `test/documentosResumen.test.js` (4, contra MariaDB; en `MINIMOS`), filas en `autorizacionMatriz`, `permisosCatalogo` y `permisosDocumentosRutas`; frontend `ResumenPage.test.js` y `resumenAdministrador.test.js`.
- **Decisiones menores:** «por vencer» = vence hoy o en los próximos 2 días (solo en trámite); el contador de un documento sin `contador_id` es el primero (`MIN(usuario_id)`) de `cliente_contador`; la consulta incluye también los completados de meses anteriores aún sin entregar (para que cuenten como vencidos/atención); un documento aparece en la lista con un solo motivo (vencido > atorado > sin entregar); la lista se corta en 50; «Ver» abre Seguimiento con el folio buscado (la búsqueda es por coincidencia).

## Puertas

- Backend: `node --test` de `src/modulos/documentos/logica/*.test.mjs` y `rutas/resumen.test.mjs` verde; `permisosCatalogo`, `autorizacionMatriz`, `permisosDocumentosRutas` y `documentosResumen` verdes con `--test-concurrency=1`; `verificarPruebas.js`: RESULTADO OK (114 archivos, 1380 pruebas).
- Frontend: `eslint` limpio, `prettier --check` (normalizando CRLF) limpio en los archivos tocados, `npm run build` verde, `node --test` 2995 de 2995.
- Navegador (servidores ya en marcha 9000/3000): administrador ve la pantalla (barras, cifras y lista) y la opción «Ir a Resumen» del dock; contador recibe «Acceso denegado» y no ve la opción. Sin desborde horizontal en 1440, 768, 375 y 320 (y 1024). Datos `zz_test_` borrados: 0 filas.
