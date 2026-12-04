# 71 — Avisos internos por correo en Recepción de documentos

- **Riesgo:** medio (lógica nueva en rutas de documentos; sin cambios de esquema)
- **Implementa:** Claude (`implementer`, Sonnet)
- **Revisa:** Claude (`reviewer`, Sonnet)
- **Estado:** aprobada por el reviewer (2026-12-03), sin commit

## Estado para continuar (2026-12-03, corte por límite de uso)

- **Hecho:** implementación con puertas en verde y aprobada por el reviewer.
- **Falta:** commit (sin push sin permiso) y decidir con el usuario si se quita el respaldo al contador principal (hoy no se alcanza).
- No hay cambios de frontend ni de esquema en esta rebanada.

## Historia

Como contador, quiero recibir un correo cuando llega documentación de mi cliente y cuando me la entregan firmada, para enterarme sin tener que estar revisando Direccionamiento o el Dashboard.

## Criterios de aceptación

1. **Recepción** (`POST /doc/documentos`, `rutaDocumentos`): después del `commit`, se avisa por correo al contador del documento (`datos.contadorId`); si viene vacío, al contador principal del cliente (`SQL_PRINCIPAL_DE_C`). Si no hay ninguno, no se envía nada.
   - Asunto: `Documentación recibida: {razón social}`; categoría `Documentos`.
   - Detalles: Folio, Cliente, Periodo, Asunto, Prioridad y Fecha límite (si la hay, `DD-MM-AAAA HH:mm`).
   - Botón «Ver en Direccionamiento» → ruta `/documentos/direccionamiento`.
2. **Entrega al contador** (`POST /doc/documentos/:id/entrega`, `rutaEntregarDocumento`): después del `commit`, se avisa al contador que recibió (`datos.contadorId`).
   - Asunto: `Documentación entregada: {razón social}`; detalles: Folio, Cliente, Periodo y quién entregó.
   - Botón «Ver en Documentos» → ruta `/documentos/dashboard`.
3. El correo se envía con `avisarPorCorreo` de `utils/correo.js` (cargado con `createRequire`, como ya se hace con `ClienteContadorModel.js`), con `void`: nunca retrasa ni cambia la respuesta, y si falla el envío la operación sigue con su 200/201 de siempre.
4. Si la operación falla (400, 409, 500, rollback) **no** se envía ningún correo.
5. No se envía correo a quien hizo la operación si es el mismo destinatario (p. ej. un contador que registra su propia recepción).
6. Las observaciones internas y la observación de la entrega **no** van en el correo.
7. Pruebas con `configurarCorreoPrueba` (transportador falso + lector de usuarios): un caso por criterio 1, 2, 4 y 5, más el respaldo al contador principal. Ninguna prueba envía correo real.

## Archivos autorizados

- `Backend/src/modulos/documentos/rutas/documentos.mjs`
- `Backend/src/modulos/documentos/logica/avisosCorreo.mjs` (nuevo: arma asunto, texto y detalles; función pura y probada)
- `Backend/src/modulos/documentos/logica/avisosCorreo.test.mjs` (nuevo)
- `Backend/src/modulos/documentos/rutas/documentos.test.mjs` y `documentos.firmas.test.mjs` (casos de envío / no envío)

Fuera de esta lista, el implementer para y pregunta.

## Notas del orquestador

- `utils/correo.js` ya existe y lo usan Casos, Juntas y Auditorías; no se modifica.
- Sin `SMTP_HOST` no se envía nada (comportamiento actual). Configurar el SMTP del despacho y `APP_URL` es aparte, sin código.
- **NO entra:**
  - Aviso al cambiar de estado (Pendiente del cliente / Cancelado), queda para otra rebanada si se pide.
  - Aviso en la campana: `notificaciones` solo enlaza casos y juntas; un aviso de documento saldría sin enlace. Si se quiere con enlace, hace falta columna nueva (`documento_id`) → otra rebanada de riesgo alto.
  - Correo al cliente (`notificar_correo`), es la fase 2.
  - Preferencia por persona para apagar estos correos.

---

## Reporte del implementer

1. Rebanada completada: sí. La recepción (`rutaDocumentos`) y la entrega al contador (`rutaEntregarDocumento`) avisan por correo después del `commit`, con `avisarPorCorreo` (vía `createRequire`), sin esperar (`avisarSinEsperar`, errores a `registrarError`). Las observaciones no van en ningún correo.
2. Archivos modificados: `logica/avisosCorreo.mjs` (nuevo: `armarAvisoRecepcion`, `armarAvisoEntrega`, `destinatarioDelAviso`, `formatearFechaLimite`; la fecha se lee del texto, sin `new Date`), `logica/avisosCorreo.test.mjs` (nuevo, 7 pruebas), `rutas/documentos.mjs` y `rutas/documentos.firmas.test.mjs` (describe «avisos por correo de recepción y entrega», 5 pruebas con `configurarCorreoPrueba` y correos `zz_test_N@ejemplo.com`).
3. Prueba en rojo: `avisosCorreo.test.mjs` falló por el import (el módulo no existía); las pruebas de envío de recepción y entrega fallaron por aserto (`enviados.length` 0 en vez de 1). Las de «no envío» pasaban desde el inicio (esperado; las de envío son las que prueban).
4. Puertas: verde. `avisosCorreo` 7, `documentos.firmas` 17, `documentos` 53, `documentos.entregaCliente` 17, `documentos.archivos` 8, `documentosModulo` + `correo` 30; `verificarPruebas.js` OK (110 archivos, 1329 pruebas, 0 fallidas). Base `delgrow_merge`, 0 filas `zz_test_%`. `autorizacionMatriz` y frontend no aplican. Prettier: el backend no tiene configuración y los `.mjs` originales ya fallan `--check`; se respetó el estilo de cada archivo.
5. Decisiones no cubiertas: `validarDocumento` exige `contadorId` en la recepción, así que el respaldo al contador principal hoy no se alcanza por la ruta (solo lo cubre la prueba pura). Las consultas tras el `commit` usan `pool.query`. Textos: «Llegó documentación de tu cliente X. Está pendiente de entrega en Direccionamiento.» y «Te entregaron la documentación de tu cliente X, con las firmas de entrega.»; detalle «Entregó»; prioridad como «Alta».
6. Para la memoria: avisos de documentos por `avisarPorCorreo` sin esperar, armados en `logica/avisosCorreo.mjs`; el respaldo al principal no se alcanza mientras la validación exija `contadorId`.

## Veredicto del reviewer (vuelta 1)

VEREDICTO: APROBADA (reviewer Sonnet, 2026-12-03)

- Criterios 1-7 cumplidos: aviso tras el `commit` en recepción y entrega; sin correo en 400/503/rollback (probados los tres caminos); SMTP caído deja el 200; mismo destinatario excluido (`Number()`); observaciones fuera del texto y del HTML; fecha `20-10-2026 14:30` sin `new Date`.
- Puertas: `avisosCorreo` 7/7, `documentos.firmas` 17/17, `documentos` 53/53, `verificarPruebas.js` OK (110 archivos, 1329 pruebas); `delgrow_merge`, 0 filas `zz_test_%`. Solo archivos autorizados.
- Opcionales: (a) las pruebas de «no envío» esperan `esperar(80)` fijo; (b) el respaldo al contador principal es código sin uso por la ruta (decidir con el usuario); (c) las pruebas de ruta no verifican `ruta`/`textoBoton` (lo cubre `avisosCorreo.test.mjs`).
