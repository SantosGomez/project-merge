# 103 — Acuses consultables (recepción, entrega al contador y entrega al cliente)

- **Riesgo:** medio (rutas nuevas con alcance por rol y subida de un acuse nuevo)
- **Implementa:** Claude (sonnet)
- **Revisa:** pendiente (riesgo bajado a bajo-medio al no haber rutas nuevas; `reviewer-ligero` bastaría)
- **Estado:** implementada y probada (2026-12-10); commit `3c7bd98`, más el visor «Ver» (sin commit) y sin revisión del `reviewer`

## Historia

Como recepcionista, administrador o contador, quiero ver y descargar los acuses ya generados de un folio (el de recepción,
el interno de la entrega al contador y el de entrega al cliente) para no ir a la carpeta compartida a buscarlos a mano.

## Punto de partida

- Los acuses de recepción (`acuse-{folio}.pdf`) y de entrega al cliente (`acuse-entrega-{folio}.pdf`) se generan en el
  frontend con `html2pdf` y se suben con `subirAcuse` / `subirAcuseEntrega` a `documento_archivos` (carpeta del cliente).
  Hoy solo se ven en el momento: no hay listado ni forma de reabrirlos.
- La entrega al contador (Direccionamiento, `POST /doc/documentos/:id/entrega`) guarda las dos firmas pero no genera acuse.

## Decisiones del usuario (2026-12-10)

- Se consultan en el **detalle del folio y en Seguimiento** (donde ya se busca por folio o RFC).
- **Recepción ve todos; el contador solo los de sus clientes** (mismo alcance que ya usa documentos).
- El **acuse interno** lleva folio, cliente, contador, fecha y hora y las dos firmas; **sin** la observación de la entrega.
- Se **sirven los PDF guardados** en la carpeta (sin regenerar, sin tabla nueva). El interno nuevo se guarda igual, como
  `acuse-interno-{folio}.pdf`.

## Ajuste de alcance (2026-12-10, aprobado por el usuario)

Al leer el código: Seguimiento (`rutaSeguimiento`, `SeguimientoPage.vue`) ya lista los archivos de cada folio, acuses incluidos,
y la ruta `GET /doc/documentos/:id/archivos/:archivoId` ya los descarga. Por eso **no hay rutas nuevas**: el backend solo marca
cada archivo con `tipoAcuse` y la pantalla separa un bloque «Acuses» de los adjuntos. La visibilidad del contador en
Seguimiento **no se toca** (hoy ve lo que ya ve). Los criterios 3, 4 y 7 de abajo se reemplazan por esto; el 1, 2, 5 y 6 siguen.

## Criterios de aceptación

1. Al firmar la entrega al contador en Direccionamiento se genera y sube `acuse-interno-{folio}.pdf`; un fallo al generarlo
   o subirlo se avisa pero no deshace la entrega, y la lógica de `POST /doc/documentos/:id/entrega` no cambia.
2. La subida de archivos reconoce `acuse-interno-{folio}.pdf` (sin duplicarlo si ya existe, como los otros dos acuses).
3. `GET /doc/documentos/:id/acuses` lista los acuses del folio con tipo (`recepcion`, `interno`, `entrega_cliente`), fecha y
   nombre; el contador solo los de sus clientes (ajeno → 403/404 igual que el resto de documentos); sin acuses → lista vacía.
4. Otra ruta sirve el PDF guardado para verlo o descargarlo (solo lectura, mismo alcance, sin texto libre en cabeceras).
5. En el detalle del folio de Seguimiento hay un bloque «Acuses» con una fila por acuse y botones «Ver» y «Descargar»;
   vacío dice «Este folio aún no tiene acuses.»; la lista de búsqueda indica cuántos acuses tiene cada folio.
6. Responsivo (1440, 1024, 768, 375 y 320, sin desborde), textos en tú y en español, colores de la paleta.
7. Las rutas nuevas van en `autorizacionMatriz.test.js` y piden `requierePermiso('documentos', 'seguimiento', 'lectura')`.

## Archivos autorizados

Backend: `src/modulos/documentos/rutas/documentos.mjs` (reconocer el acuse interno), `src/modulos/documentos/rutas/seguimiento.mjs`
o un archivo nuevo en `rutas/` para los acuses, `src/routes/documentoRoutes.js`, sus pruebas `*.test.mjs` y
`test/autorizacionMatriz.test.js`.
Frontend: `modulos/documentos/servicios/api.js`, `pages/DireccionamientoPage.vue`, `pages/SeguimientoPage.vue`, un componente
nuevo `components/AcusesFolio.vue` y un componente nuevo de hoja `components/AcuseInternoImprimir.vue`, más sus pruebas.

Fuera de esta lista, el implementer para y pregunta.

## Notas del orquestador

No entra: cambios de tabla, permisos nuevos, regenerar acuses antiguos que nunca se guardaron, tocar el flujo de firmas ni
el filtro del dashboard. Una prueba que pasa sin el cambio no prueba nada.

---

## Ampliación: botón «Ver» dentro de la app (2026-12-10, aprobada por el usuario)

El usuario pidió poder consultar los acuses ya generados sin descargarlos ni abrir otra pestaña. `VisorAcuseDialog.vue` pide el
PDF con la sesión (`descargarArchivoCrudo` en `cliente.js`, `descargarArchivo` en `api.js`), lo muestra en un `iframe` con una URL
`blob:` (se suelta al cerrar; el tipo se fuerza a PDF) y ofrece «Descargar» y cerrar; pantalla completa en celular y «Reintentar»
si falla. Sin cambios en el backend. **Producción:** la política de nginx (`nginx/cabeceras-seguridad.conf`) bloqueaba el iframe,
así que se agregó `frame-src 'self' blob:` (decisión del usuario); falta comprobarlo en un nginx real al publicar (reconstruir
el frontend). La lectura no lleva la cabecera anti-CSRF (solo las escrituras la piden; `modulosUnion.test.js` cuenta 2 usos).
Pruebas: `VisorAcuseDialog.test.js`, `descargaArchivo.test.js`, `SeguimientoPage.acuses.test.js`, `nginxCabeceras.test.js`.
Frontend `node --test` 3077/0, eslint y prettier de lo tocado en verde, build en verde; probado en navegador (PDF visible, cerrar,
error con «Reintentar»); datos `zz_test_` borrados.

## Reporte del implementer

1. Rebanada completada: acuse interno al formalizar la entrega al contador, y bloque «Acuses» en Seguimiento. Sin rutas ni tablas nuevas.
2. Archivos modificados: Backend `rutas/seguimiento.mjs` (`tipoDeAcuse`, campo `tipoAcuse` en cada archivo) y su prueba; Frontend `servicios/api.js` (`subirAcuseInterno`), `pages/DireccionamientoPage.vue`, `pages/SeguimientoPage.vue`; nuevos `components/AcuseInterno.vue`, `composables/acusesVista.js` y sus pruebas (`AcuseInterno.test.js`, `acusesVista.test.js`, `DireccionamientoPage.acuseInterno.test.js`, `SeguimientoPage.acuses.test.js`).
3. Prueba en rojo y por qué falló: `seguimiento.test.mjs` devolvía `undefined` en `tipoAcuse`; las pruebas del frontend fallaban por no existir los archivos nuevos.
4. Puertas: backend `verificarPruebas.js` 1438/0 y cada archivo de documentos por separado en verde; frontend `node --test` 3066/0, eslint 0, `prettier --check` de los archivos tocados y `build` en verde. Navegador (escritorio y 375 px): conteo en el encabezado, bloque «Acuses» ordenado, estado vacío, sin desborde; entrega real de un folio `zz_test_` generó y guardó `acuse-interno-{folio}.pdf` (PDF con encabezado, datos y dos firmas) y apareció en Seguimiento. Datos `zz_test_` y carpeta de adjuntos de prueba borrados (0 filas).
5. Decisiones no cubiertas: el botón «Ver» se resolvió después con un visor en la app (ver arriba). El acuse interno se sube con la ruta de archivos, que pide edición en Recepción: quien tenga Direccionamiento por excepción pero no Recepción verá el aviso «La entrega quedó registrada, pero…» con «Reintentar». Un folio entregado antes de esta rebanada no tiene acuse interno (no se regenera). Si falla el guardado, «Reintentar» conserva los datos y firmas en memoria; si se cierra la página se pierden.
6. Para la memoria: acuses consultables en Seguimiento; el contador sigue viendo en Seguimiento lo que ya veía (no se tocó su alcance).

## Veredicto del reviewer (vuelta 1)

VEREDICTO:
