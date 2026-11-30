# 64 — Firmas de documentos a archivos (antes «rebanada 58» del traspaso)

- **Riesgo:** alto (cambia dónde se guardan datos de documentos con firmas, incluye una migración de datos y toca Recepción y Direccionamiento)
- **Implementa:** Claude (Sonnet, `implementer`)
- **Revisa:** Claude (`reviewer` con Opus)
- **Estado:** implementada y aprobada por el reviewer (Opus) el 2026-11-30; migración aplicada en local; sin commit

> **Número:** el traspaso la llamaba «58», pero la rama `revision-ui` usó 57 a 62. La de `cliente_id` quedó como 63; esta es la 64.

## Léelo primero

`AGENTS.md` (sección «Módulo de documentos»: firmas, adjuntos, PDF), `MEMORY.md`, `docs/traspaso-pendientes-2026-11-26.md` (2.5) y las rebanadas 49 y 60–61 (firmas en Recepción y Direccionamiento).

## Historia

Como despacho, quiero que las firmas de recepción y de entrega se guarden como imágenes en la carpeta del documento, y no como texto Base64 dentro de la base de datos, para que la base no crezca con cada documento y las firmas se puedan consultar junto con el acuse y los adjuntos.

## Lo que hay hoy (comprobado el 2026-11-30)

- `documentos` tiene cuatro columnas `LONGTEXT`: `firma_cliente` y `firma_recep` (las escribe Recepción, `POST /doc/documentos`, `documentos.mjs` ~157) y `firma_contador_recep` y `firma_contador` (las escribe Direccionamiento, `POST /doc/documentos/:id/entrega`, ~638). Cada firma es una data URL PNG de hasta ~12 KB (tope en el código: `esFirmaValida`, ~514).
- **Nadie las vuelve a leer:** ninguna consulta ni pantalla las devuelve. El acuse y la constancia se pintan en el navegador con las firmas recién dibujadas (`acuseData`), y el acuse se guarda como PDF en la carpeta del cliente (`CARPETA_ADJUNTOS/{clave} {razón social}/{año}/{MM MES}/{folio}/`).
- En `delgrow_merge`: 4 documentos, 14 firmas, ~130 KB en total. En producción cada documento suma unos 30–60 KB a la base.
- Los adjuntos ya usan `logica/almacenamiento.mjs` (`segmentosCarpeta`, `escribirArchivo`, `leerArchivo`, `sanitizarNombreArchivo`) y nunca ponen texto libre en cabeceras.

## Decisiones tomadas con el usuario (2026-11-30)

1. **Se hace ahora.**
2. **Ubicación:** en la carpeta del cliente, dentro de la carpeta del mes, igual que hoy el acuse y los adjuntos: `CARPETA_ADJUNTOS/{clave} {razón social}/{año}/{MM MES}/{folio}/`, con nombres fijos (`firma-cliente.png`, `firma-recepcion.png`, `firma-entrega.png`, `firma-contador.png`). Reutilizar `almacenamiento.mjs` sin cambiar la estructura de carpetas. Un archivo de firma nunca sobrescribe un adjunto con el mismo nombre: si ya existe uno distinto, se elige otro nombre o la operación falla con mensaje claro.
3. **Referencia:** columnas nuevas `firma_cliente_ruta`, `firma_recep_ruta`, `firma_contador_recep_ruta`, `firma_contador_ruta` (`VARCHAR(255) NULL`, ruta relativa a `CARPETA_ADJUNTOS`). Las `LONGTEXT` se conservan: lo nuevo ya no las escribe.
4. **Migración:** script único con vista previa por omisión, `--aplicar` y `--deshacer`, que escribe cada PNG, verifica que se pueda leer y coincide con el Base64, y solo entonces pone la ruta. **El Base64 viejo NO se vacía en esta rebanada**: eso va en un paso aparte, con respaldo y permiso explícito del usuario.
5. **Mostrarlas:** después; esta rebanada no agrega ruta de lectura ni pantalla.

## Criterios de aceptación

1. Recepción y Direccionamiento guardan cada firma como PNG con `almacenamiento.mjs` (decodificar la data URL, validar que sea PNG, tamaño máximo) dentro de la transacción del documento; si escribir el archivo falla, no se guarda el documento ni la entrega (o se deshace lo escrito). La base guarda solo la ruta relativa.
2. Las reglas actuales no cambian: las dos firmas son obligatorias, `RECEPCIONADO` → `EN_PROCESO` solo por Direccionamiento con `SELECT … FOR UPDATE`, la observación va a `documento_historial.comentarios`, el acuse se pinta desde `acuseData`.
3. Esquema (decisión 3) agregado en `seed.js` con `ADD COLUMN IF NOT EXISTS`, repetible y sin borrar ni cambiar datos.
4. Script de migración (decisión 4) en `Backend/src/utils/` con pruebas en carpetas temporales: vista previa por omisión; no toca documentos ya migrados; repetible; `--deshacer` quita las rutas (y los PNG que creó) sin tocar el Base64; nunca deja un documento sin firma; no vacía el Base64.
5. Pruebas: rutas de documentos con carpetas temporales (como las de adjuntos), migración, y que ninguna respuesta de la API devuelva el Base64 ni la ruta absoluta. Las pruebas de documentos son `src/modulos/documentos/**/*.test.mjs` más `test/documentosModulo.test.js`.
6. Navegador: registrar un documento con firmas y hacer una entrega, con cada rol del módulo que pueda hacerlo; comprobar que los PNG aparecen en la carpeta y que el acuse sigue saliendo igual.
7. **Respaldo previo** de `delgrow_merge` y de la carpeta de adjuntos local antes de migrar.

## Qué NO entra

- Producción (fase 5): esta rebanada se prueba solo en local.
- Cambiar el lienzo de firma, el acuse o la constancia en PDF.
- Importar documentos de `dca_documentos` (el importador solo trae usuarios y clientes).

---

## Reporte del implementer

1. **Rebanada completada:** Recepción y Direccionamiento guardan cada firma como PNG con `almacenamiento.mjs` en la carpeta del documento (`firma-cliente.png`, `firma-recepcion.png`, `firma-entrega.png`, `firma-contador.png`; si el nombre existe, `(2)`), y la base guarda solo la ruta en `firma_*_ruta`. Validación estricta de PNG antes de pedir conexión; rollback y borrado de lo escrito si algo falla. Script `Backend/src/utils/migrarFirmasAArchivos.js` (vista previa, `--aplicar`, `--deshacer`; no vacía el Base64).
2. **Archivos:** `documentos.mjs`, `almacenamiento.mjs`, `seed.js` (4 columnas), script nuevo, pruebas nuevas (`documentos.firmas.test.mjs` 12, `migrarFirmasAArchivos.test.js` 10, 8 en `almacenamiento.test.mjs`), ajustes en `documentos.test.mjs` y `documentosModulo.test.js` (firmas de prueba con PNG real; ahora comprueban rutas), `MINIMOS`.
3. **Puertas:** `verificarPruebas.js` OK (100 archivos, 1116 pruebas); documentos 316/316.

## Veredicto del reviewer (vuelta 1)

VEREDICTO: APROBADA (Opus). Integridad correcta (firmas dentro de la transacción, `wx` sin sobrescribir, borrado solo de lo propio), rutas seguras, migración repetible y segura. Opcionales atendidos por el orquestador: el router pasa `carpetaAdjuntos()` a Recepción y Entrega; constante reordenada; se borraron 108 carpetas temporales `dca-firmas-*` de las pruebas. Opcionales pendientes: limpiar carpetas temporales en las pruebas (`after`), no borrar los PNG si el fallo vino de un `commit` dudoso, mensaje del servidor en Recepción, sanear la clave en `nombreCarpetaCliente` cuando no hay razón social (ya existía).

## Cierre (orquestador, 2026-11-30)

- **Criterio 7:** respaldos `~/respaldos-seguimiento-proyectos/64-20261130-1557.sql` (301 748 bytes, «Dump completed») y `64-adjuntos-20261130-1557/` (15 archivos). `--aplicar` en local: 14 firmas de 4 documentos migradas; cada PNG verificado; el Base64 sigue intacto; una segunda vista previa no propone nada.
- **Criterio 6 (navegador, administrador de prueba):** registrar un documento con firmas creó `firma-cliente.png` y `firma-recepcion.png` junto al acuse, con ruta y sin Base64; la entrega a un contador creó `firma-entrega.png` y `firma-contador.png` y pasó el documento a `EN_PROCESO`; el acuse se ve igual. Todo lo de prueba se borró (documento, carpeta, cliente, cuentas y sesiones). El consecutivo de folio avanzó (`DCA-2026-0103` quedó usado).
- **Pendiente con el usuario:** vaciar el Base64 viejo (paso aparte, con respaldo y permiso); las rutas usan `\` en Windows, igual que los adjuntos que ya existían: si los datos se mueven a Docker (Linux) habrá que normalizar las rutas de adjuntos y firmas juntas.

