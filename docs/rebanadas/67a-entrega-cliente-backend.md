# 67a — Entrega del trabajo al cliente: backend

- **Riesgo:** alto (estado nuevo, cambio de esquema, firmas en disco)
- **Implementa:** Claude (`implementer`, sonnet)
- **Revisa:** Claude (`reviewer`, opus)
- **Estado:** aprobada (2026-12-03, sin commit)

Propuesta y decisiones del usuario: `67-entrega-al-cliente-propuesta.md` (aprobada el 2026-12-03, incluido el cambio de esquema).

## Historia

Como recepcionista, quiero ver los trabajos que el contador marcó «Completado» y registrar su entrega al cliente con el nombre de quien recoge y las dos firmas (cliente y recepción), para dejar constancia de que el trabajo se devolvió.

## Criterios de aceptación

1. **Esquema** (`Backend/src/utils/seed.js`, CREATE y migración repetible que no borra datos): `documentos.estado` acepta `'ENTREGADO_CLIENTE'` (ENUM en el CREATE y `ALTER TABLE … MODIFY` con los 6 valores y el mismo DEFAULT); columnas nuevas con `ADD COLUMN IF NOT EXISTS`: `entrega_cliente_fecha DATETIME NULL`, `entrega_cliente_usuario_id INT NULL` (FK a `usuarios(id)`, agregada de forma repetible), `entrega_cliente_recibe VARCHAR(150) NULL`, `firma_cliente_entrega_ruta VARCHAR(255) NULL`, `firma_recep_entrega_ruta VARCHAR(255) NULL`. `seed.test.js` (o la prueba de esquema que exista) lo cubre.
2. **Reglas** (`logica/estadosDocumento.mjs` y su copia `Seguimiento-proyectos/src/modulos/documentos/logica/estadosDocumento.js`, idénticas): `ENTREGADO_CLIENTE` sin transiciones de salida; `COMPLETADO` sigue con `['EN_PROCESO', 'CANCELADO']` (no se ofrece `ENTREGADO_CLIENTE` desde el Dashboard). `motivoTransicionInvalida(_, 'ENTREGADO_CLIENTE')` → «Este trabajo se entrega al cliente desde Direccionamiento, con las firmas de recepción y del cliente.»; desde `ENTREGADO_CLIENTE` hacia cualquier estado → «Este trabajo ya se entregó al cliente: su estado ya no cambia.». La lista de estados válidos de `rutas/documentos.mjs` (`ESTADOS_DOCUMENTO`) incluye el nuevo, y `PATCH /estado` con `ENTREGADO_CLIENTE` responde 400 con ese motivo.
3. **Semáforo** (`logica/semaforo.mjs`): `ENTREGADO_CLIENTE` se trata como `COMPLETADO` (nunca vencido; mismo lugar en la lista de estados terminados).
4. **`GET /doc/documentos/por-entregar-cliente`** — `requierePermiso('documentos', 'direccionamiento', 'lectura')`. Devuelve los documentos en `COMPLETADO` con los campos que use `rutaListaEntregados` (folio, cliente, clave, asunto, periodo, prioridad, contador, fecha de recepción) más la fecha en que pasó a `COMPLETADO` (último registro del historial, si existe). Filtro opcional `?mes=AAAA-MM` y alcance propio igual que la lista de entregados.
5. **`POST /doc/documentos/:id/entrega-cliente`** `{ recibe, firmaCliente, firmaRecepcion }` — `requierePermiso('documentos', 'direccionamiento', 'edicion')` y el mismo `exigirDocumentoPropio` que la entrega al contador.
   - `recibe` recortado, obligatorio, 2-150 caracteres → si no, 400 «Escribe el nombre de quien recoge el trabajo.».
   - Las dos firmas con `decodificarFirmaPng` → si falta una, 400 «Las dos firmas son obligatorias para confirmar la entrega al cliente.».
   - Transacción con `SELECT … FOR UPDATE`: 404 si no existe; si el estado no es `COMPLETADO`, 400 (si ya es `ENTREGADO_CLIENTE`: «Este trabajo ya se entregó al cliente.»; si no: «Solo se entrega al cliente un trabajo que el contador marcó como «Completado».»).
   - Firmas PNG con `escribirFirmas` en la carpeta del documento (`firma-cliente-entrega.png`, `firma-recepcion-entrega.png`); si la transacción falla, se borran como en `rutaEntregarDocumento`.
   - `UPDATE` a `ENTREGADO_CLIENTE` + las 5 columnas (`entrega_cliente_fecha = NOW()`, usuario de la sesión), fila en `documento_historial` `COMPLETADO → ENTREGADO_CLIENTE` con comentario `Recoge: {recibe}`.
   - 200 con los datos del acuse: `id, folio, cliente, clave, asunto, periodo, contador (nombre), fechaRecepcion, fechaEntrega (YYYY-MM-DD HH:mm:ss local), recibe, entregadoPor (nombre)`.
   - Errores de BD con `clasificarFallo`/`mensajeDeFallo` como las demás rutas; formato `{ error, mensaje }`.
6. Las dos rutas en `Backend/test/autorizacionMatriz.test.js` y en la prueba de permisos de documentos que corresponda (`permisosDocumentosRutas.test.js`): administrador, recepcionista y sistemas sí; contador y practicante no (403).
7. Si se crea un archivo de prueba nuevo en `Backend/test`, va en `MINIMOS` de `soporte-pruebas/verificarPruebas.js`.

## Archivos autorizados

- `Backend/src/utils/seed.js`
- `Backend/src/modulos/documentos/logica/estadosDocumento.mjs` y `.test.mjs`
- `Backend/src/modulos/documentos/logica/semaforo.mjs` y `.test.mjs`
- `Backend/src/modulos/documentos/rutas/documentos.mjs` y sus `documentos*.test.mjs` (se puede crear `documentos.entregaCliente.test.mjs`)
- `Backend/src/routes/documentoRoutes.js`
- `Backend/test/autorizacionMatriz.test.js`, `Backend/test/permisosDocumentosRutas.test.js`, `Backend/test/seed.test.js`, `Backend/test/documentosModulo.test.js`
- `Backend/soporte-pruebas/verificarPruebas.js` (solo si hay archivo nuevo en `Backend/test`)
- `Seguimiento-proyectos/src/modulos/documentos/logica/estadosDocumento.js` (copia idéntica) y la prueba de frontend que compare las copias, si existe

Fuera de esta lista, el implementer para y pregunta.

## Notas del orquestador

- No entra: interfaz (pestaña, diálogo, acuse PDF, etiquetas) → 67b. El PDF del acuse lo sube el frontend con la ruta de archivos que ya existe.
- El árbol tiene cambios de la 66f (Honorarios) sin commit: no tocarlos.
- Scripts y pruebas con el directorio de trabajo en `Backend/` (base `delgrow_merge`). Pruebas con carpetas temporales, nunca `CARPETA_ADJUNTOS` real (apunta a una unidad de red).
- Datos de prueba `zz_test_`; al terminar, 0 filas `zz_test_%`. Nada de `DROP`/`ALTER` destructivo.

---

## Reporte del implementer

1. Rebanada completada: 67a; todas las puertas en verde.
2. Archivos modificados: `seed.js` (ENUM con `ENTREGADO_CLIENTE` en CREATE + `ALTER … MODIFY` repetible; 5 columnas `ADD COLUMN IF NOT EXISTS`; FK `fk_documentos_entrega_cliente_usuario` con `FOREIGN KEY IF NOT EXISTS`), `estadosDocumento.mjs` (+ copia idéntica del frontend), `semaforo.mjs`, `rutas/documentos.mjs` (`rutaListaPorEntregarCliente`, `rutaEntregarAlCliente`, `ESTADOS_DOCUMENTO` con 6), `documentoRoutes.js`; pruebas `estadosDocumento.test.mjs`, `semaforo.test.mjs`, `seed.test.js`, `autorizacionMatriz.test.js`, `permisosDocumentosRutas.test.js`; nuevo `documentos.entregaCliente.test.mjs` (15 pruebas; entra por el glob, sin `MINIMOS`).
3. Rojo: motivos nuevos (aserto), semáforo daba ÁMBAR, ENUM sin el valor (aserto), archivo nuevo por import (funciones inexistentes), rutas 404 en vez de 403. Una fila de `autorizacionMatriz` no se vio en rojo.
4. Puertas: por archivo verde; suite completa 1665/1665; `verificarPruebas.js` 110 archivos, 1329 pruebas, OK; frontend `DashboardPage.test.js` 4/4 (no hay prueba que compare `estadosDocumento`, solo `diff`); `prettier --check` de la copia falla como ya fallaba en HEAD (copia que no se formatea). 0 filas `zz_test_%`.
5. Decisiones no cubiertas: POST devuelve fechas `YYYY-MM-DD HH:mm:ss`, GET con `T` como las demás listas; `mes` filtra por la fecha de paso a `COMPLETADO` (MAX del historial, sin historial `fecha_recepcion`), mes inválido se ignora, orden ascendente; el GET trae además `rfc`, `estado`, `fechaCompletado`, `contadorId`, `contador`; desde `ENTREGADO_CLIENTE` el motivo «ya se entregó» gana aun si `desde === hacia`; hacia `ENTREGADO_CLIENTE` gana el de Direccionamiento; `recibe` no texto/<2/>150 → mismo 400 antes de conectar; `ESTADOS_TERMINADOS` en semáforo; el POST no devuelve rutas ni Base64.
6. Para la memoria: FK repetible en MariaDB = `ADD CONSTRAINT n FOREIGN KEY IF NOT EXISTS (…)`; firmas `{folio} firma-cliente-entrega.png` y `{folio} firma-recepcion-entrega.png`.

## Veredicto del reviewer (vuelta 1)

VEREDICTO: APROBADO (opus). Puertas: archivos tocados en verde (entregaCliente 15, estados 19, semáforo 26, seed 31, matriz 40, permisos 42, módulo 20), resto de `rutas/*.test.mjs` verde, `verificarPruebas.js` 110 archivos / 1329 pruebas OK, 0 filas `zz_test_%`, copia del frontend idéntica. Acepta las decisiones no cubiertas.

Opcionales (no bloquean):
1. `semaforo.mjs:10, 25, 85`: comentarios dicen «los cinco» estados; ahora son seis.
2. `rutas/documentos.mjs:982-1007`: la respuesta se arma tras el `commit` dentro del mismo `try`; si algo lanzara, el `catch` borraría firmas de una entrega ya confirmada (hoy no puede pasar). Calcular antes del `commit`.
3. FK `entrega_cliente_usuario_id` sin `ON DELETE`, igual que `fk_documentos_recepcion` (coherente; solo anotado).
