# 124 — Cumplimientos: exportar CSV e historial de cambios por celda

- **Riesgo:** medio (tabla nueva, escritura dentro de las transacciones de guardado y ruta de descarga)
- **Implementa:** Claude
- **Estado:** implementada, pendiente de revisión, sin commit

## Historia

Como contador o administrador, quiero descargar el tablero del mes en un CSV para Excel y ver quién cambió una obligación, cuándo y qué cambió, para revisar el trabajo sin depender de la memoria de cada quien.

## Decisiones (del usuario)

- «Exportar CSV» del tablero con el periodo y los filtros activos, todas las filas.
- Historial de cambios por celda, con tabla nueva (cambio de estructura aprobado).

## Parte A: exportar CSV

- `GET /cumplimientos/exportar?periodo=AAAA-MM[&q=&contadorId=&semaforo=&orden=]`, permiso `seguimiento/cumplimientos` nivel `lectura` y el mismo alcance del listado (reutiliza `listarTablero` con página 1 y límite 5000; los filtros se validan con el mismo `leerFiltrosTablero` que el listado, así que el contador que manda `contadorId` recibe 403). Si el filtro trae más de 5000 clientes responde 400 en tres partes («Hay demasiados clientes para exportar de una vez…») en lugar de recortar en silencio.
- Respuesta `text/csv; charset=utf-8` con BOM, coma, filas con CRLF, `Content-Disposition: attachment; filename="cumplimientos-AAAA-MM.csv"` (solo el periodo validado, nunca texto libre) y `Cache-Control: no-store`. Bitácora de seguridad `cumplimientos_exportado` (periodo y conteo).
- Columnas: `Cliente`, `RFC`, `Contador` (varios contadores separados por «; »), y por cada obligación activa dos columnas: `<Obligación>` con «Estado (DD-MM-AAAA de la fecha límite)» (sin paréntesis si no hay fecha) y `<Obligación>: semáforo` (Vencido, Vence pronto, En tiempo, Cumplido, No aplica, Sin fecha). Si la obligación no aplica al cliente, ambas quedan vacías; una celda sin guardar sale «Pendiente» / «Sin fecha», igual que en el tablero. Etiquetas iguales a `etiquetaEstadoCumplimiento` y `semaforoDeCumplimiento` del frontend.
- Seguridad: toda celda que empiece con `=`, `+`, `-`, `@`, tabulador o retorno de carro se antecede con `'`; lo que lleva coma, comillas o saltos va entre comillas dobles con las comillas duplicadas (`utils/cumplimientosCsv.js`, funciones puras).
- Frontend: botón «Exportar CSV» (etiqueta visible, sin tooltip, `loading` y bandera de reentrada `exportando`) en la barra superior de `CumplimientosPage.vue`. `cumplimientosService.descargarExportacion` pide con `responseType: 'blob'` (misma instancia `api`, con cookie y `X-Requested-With`) y la página lo baja con un enlace temporal y el nombre `cumplimientos-AAAA-MM.csv`. Un error del servidor (cuerpo blob) se lee para mostrar su mensaje.

## Parte B: historial por celda

Tabla `cumplimientos_historial`, creada por `migrarCumplimientos()` en `seed.js` con `CREATE TABLE IF NOT EXISTS` (repetible, sin `DROP` ni `ALTER`):

| Columna | Tipo | Notas |
| --- | --- | --- |
| `id` | BIGINT AUTO_INCREMENT | PK |
| `cliente_id` | INT NOT NULL | FK `clientes(id)` ON DELETE CASCADE |
| `obligacion_id` | INT NOT NULL | FK `cumplimiento_obligaciones(id)` ON DELETE CASCADE |
| `periodo` | CHAR(7) NOT NULL | AAAA-MM |
| `usuario_id` | INT NULL | quien cambió; FK `usuarios(id)` ON DELETE SET NULL |
| `origen` | ENUM('celda','masivo') NOT NULL | guardado individual o edición masiva |
| `estado_anterior` | ENUM(los 5 estados) NULL | NULL si la celda no existía |
| `estado_nuevo` | ENUM(los 5 estados) NOT NULL | |
| `fecha_limite_anterior` / `fecha_limite_nueva` | DATE NULL | **Agregado a lo pedido:** el guardado individual también cambia la fecha límite |
| `fecha_cumplimiento_anterior` / `fecha_cumplimiento_nueva` | DATE NULL | |
| `cambio_observaciones` | TINYINT(1) NOT NULL DEFAULT 0 | solo el indicador; el texto no se copia |
| `creado_en` | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | |

Índices: `idx_cumplimientos_historial_celda (cliente_id, obligacion_id, periodo, id)` e `idx_cumplimientos_historial_usuario (usuario_id)`.

- Se escribe una fila solo si algo cambió (estado, fecha límite, fecha de cumplimiento u observaciones), en la misma transacción que el guardado. Guardado individual (`guardarCelda`): lee la celda con `SELECT … FOR UPDATE`, guarda y llama a `registrarCambioDeCelda(ejecutar, …)`. Edición masiva (`guardarMasivo`): una consulta con `FOR UPDATE` trae las celdas previas y se registra por cada cliente actualizado (origen `masivo`). Una celda que no existía se compara contra «Pendiente sin datos»: guardarla así no escribe fila. Lo que ya funcionaba (qué se guarda y qué responde) no cambió.
- `GET /cumplimientos/historial?cliente_id=&obligacion_id=&periodo=` (lectura): parámetros inválidos 400; cliente fuera del alcance o inexistente 404 con el mismo cuerpo que las rutas de celda. Devuelve `{ historial }` con las últimas 50 entradas, la más reciente primero: `id`, `origen`, estados, las cuatro fechas (AAAA-MM-DD), `cambio_observaciones` (booleano), `creado_en` (hora local `AAAA-MM-DD HH:mm:ss`) y `usuario_nombre` («Usuario eliminado» si la cuenta ya no existe). No devuelve `usuario_id`.
- Frontend: `components/CumplimientoHistorial.vue` (`q-expansion-item` «Historial de cambios» dentro del diálogo de la celda; lee al abrir; estado vacío «Todavía no hay cambios registrados.»; reintento si falla). Textos en `utils/cumplimientosHistorial.js` (`lineasDeCambio`: «Pendiente → Presentado», fechas, «Observaciones modificadas»; una celda sin existir se lee «Pendiente»). Sin tooltips, colores de la paleta, sin desborde a 375 px.
- Limpieza de pruebas: las llaves en cascada borran el historial al borrar los clientes `zz_test_`; las pruebas lo comprueban (0 filas).

## Archivos

Backend: `src/utils/seed.js`, `src/models/CumplimientoModel.js`, `src/controllers/cumplimientoController.js` (el listado y la exportación comparten `leerFiltrosTablero`), `src/routes/cumplimientoRoutes.js`, `src/utils/cumplimientosCsv.js` (nuevo), `soporte-pruebas/verificarPruebas.js` (mínimos), `test/autorizacionMatriz.test.js` (2 filas). Pruebas nuevas: `test/cumplimientosExportar.test.js` (14), `test/cumplimientosHistorial.test.js` (22).

Frontend: `src/pages/CumplimientosPage.vue`, `src/components/CumplimientoCeldaDialog.vue`, `src/services/cumplimientosService.js`, `src/components/CumplimientoHistorial.vue` (nuevo), `src/utils/cumplimientosHistorial.js` (nuevo). Prueba: `test/exportarHistorialCumplimientos124.test.js` (14, nueva).

## Reporte de puertas

- Rojo inicial: frontend, la prueba fallaba al importar `utils/cumplimientosHistorial.js` (no existía). Backend: las pruebas se escribieron antes del código y, sin tabla ni rutas, la corrida quedó colgada (los `after` no cierran el servidor), por lo que no hubo salida con aserto; con el código pasan.
- Backend: `cumplimientosExportar` 14/14, `cumplimientosHistorial` 22/22, `autorizacionMatriz` 40/40, `cumplimientosMasivo` 25/25 y el resto de `cumplimientos*` en verde; `node soporte-pruebas/verificarPruebas.js` → 130 archivos, 1658 pruebas, 0 fallidas, RESULTADO: OK.
- Frontend: `node --test` 3330/3330; `npm run lint:check`, `npm run build` y `npx prettier --check --end-of-line auto` en lo tocado, en verde.
- Navegador (3000/9000, administrador `zz_test_`): «Exportar CSV» baja `cumplimientos-2026-05.csv` con todas las filas (217, no solo la página); en la ficha de una celda, «Historial de cambios» vacío muestra «Todavía no hay cambios registrados.» y, tras dos guardados, lista quién, cuándo (DD-MM-AAAA HH:mm) y «En proceso → Presentado», fechas y «Observaciones modificadas». En 375 px sin desborde (documento 375/375, diálogo 327/327). Al terminar: 0 filas `zz_test_` en usuarios, clientes e historial.

## Pendientes

- Revisión independiente (`reviewer`) pendiente.
- El historial solo se ve desde el diálogo de captura, que abre quien tiene nivel `edicion`; quien solo consulta no lo ve (la ruta sí es de lectura).
- No se probó en navegador con contador ni auxiliar (cubierto por pruebas del backend), ni la descarga real a disco (se comprobó el blob y el nombre del enlace).
- `Content-Disposition` no se expone por CORS al frontend (da igual: el nombre lo pone el frontend con la misma regla).
