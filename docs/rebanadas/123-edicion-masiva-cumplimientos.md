# 123 — Cumplimientos: edición masiva (presentado o pagado en varios clientes)

- **Riesgo:** medio (ruta nueva de escritura en el backend, con alcance por cartera y transacción; sin cambios de base de datos)
- **Implementa:** Claude
- **Estado:** implementada, pendiente de revisión, sin commit

## Historia

Como contador o administrador, quiero marcar una obligación como «Presentado» o «Pagado» en varios clientes a la vez, para no abrir cliente por cliente cuando presento el mismo impuesto a toda mi cartera.

## Decisiones (del usuario)

- «Modo selección» en la lista: botón «Seleccionar», una casilla por cliente y «Seleccionar todos los de la página».
- Con clientes marcados, una barra de acción: una obligación activa, un estado destino («Presentado» o «Pagado») y la fecha de cumplimiento (hoy por omisión, editable), con confirmación antes de aplicar.
- Solo con nivel `edicion` en la sección de cumplimientos. El backend respeta el alcance y omite lo que no aplica, e informa «Se actualizaron A; se omitieron B» con el motivo.

## Decisiones de la implementación

- `POST /cumplimientos/masivo` con `{ periodo, obligacion_id, estado, fecha_cumplimiento?, cliente_ids }`. Ruta con `requierePermiso('seguimiento', 'cumplimientos', 'edicion')`; ya está en la tabla de `autorizacionMatriz.test.js` (administrador y contador; el conteo de la prueba no cambia, 40).
- Validación en el controlador (400 en tres partes): periodo `AAAA-MM`; obligación entera; estado solo `presentado` o `pagado`; fecha real `AAAA-MM-DD`, no posterior a hoy (misma regla de la celda individual), y sin ella se usa hoy; `cliente_ids` de 1 a 500 enteros sin repetir. Obligación inexistente o inactiva: 400.
- Modelo `CumplimientoModel.guardarMasivo`, en una transacción: una consulta trae los clientes activos del alcance (`condicionDeElegibles`, misma regla de `clienteEnAlcance`) y otra los que tienen la obligación asignada; luego upsert por celda (llave cliente, obligación, periodo). El `ON DUPLICATE KEY UPDATE` solo cambia `estado`, `fecha_cumplimiento` y `actualizado_por`: no toca observaciones ni la fecha límite de una celda que ya existe; si la celda no existe nace con la fecha límite propuesta del catálogo (`calcularFechaLimite`, como la generación del mes) o sin ella. Repetirlo es idempotente.
- Respuesta `{ actualizados, omitidos: [{ cliente_id, motivo }] }` con motivos `fuera_de_alcance` (ajeno, inactivo o inexistente: no se distingue, para no revelar qué ids existen) y `sin_obligacion`. Bitácora de seguridad `cumplimientos_masivo` (obligación, periodo, estado y conteos; sin nombres).
- Frontend: `CumplimientosMasivoBarra.vue` (casilla de «todos» con estado intermedio, selectores de obligación y «Marcar como», fecha con calendario que no deja elegir días futuros, «Aplicar» y «Cancelar»; en celular se apila). `CumplimientosPage.vue` solo suma el botón «Seleccionar», la columna/casilla por cliente (tabla y tarjetas) y el estado de la selección. Textos en `utils/cumplimientosMasivo.js` (funciones puras con prueba).
- «Aplicar» pide confirmación con `$q.dialog` («Vas a marcar «X» como Presentado en N clientes…»), tiene bandera de reentrada (`aplicando`) y, al terminar, avisa el resultado, limpia la selección, sale del modo selección y recarga la lista en silencio. Si falla, la selección se conserva. La selección se conserva al cambiar de página, mes o filtro; el backend omite a quien ya no corresponda.
- Sin tooltips (todos los botones tienen etiqueta; el icono del calendario lleva `aria-label`). Colores de la paleta, sin hexadecimales sueltos.

## Archivos

Backend: `src/controllers/cumplimientoController.js`, `src/models/CumplimientoModel.js`, `src/routes/cumplimientoRoutes.js`, `soporte-pruebas/verificarPruebas.js` (mínimos), `test/autorizacionMatriz.test.js` (fila nueva). Prueba: `test/cumplimientosMasivo.test.js` (25, nuevo).

Frontend: `src/pages/CumplimientosPage.vue`, `src/services/cumplimientosService.js`, `src/components/CumplimientosMasivoBarra.vue` (nuevo), `src/utils/cumplimientosMasivo.js` (nuevo). Prueba: `test/edicionMasivaCumplimientos123.test.js` (15, nuevo).

Documentación: este archivo.

## Reporte de puertas

- Rojo inicial: backend, `cumplimientosMasivo.test.js` fallaba por el aserto (la ruta no existía y respondía 404 donde se esperaba 200, 400, 401 o 403); frontend, `edicionMasivaCumplimientos123.test.js` fallaba al importar `utils/cumplimientosMasivo.js` (no existía).
- Backend: `cumplimientosMasivo.test.js` 25/25; `autorizacionMatriz.test.js` 40/40; `node soporte-pruebas/verificarPruebas.js` → 128 archivos, 1622 pruebas, 0 fallidas, RESULTADO: OK.
- Frontend: `node --test` 3316 pruebas, 0 fallidas; `npm run lint:check` y `npm run build` en verde; `npx prettier --check --end-of-line auto` en los archivos tocados, en verde.
- Navegador (3000/9000 ya en marcha) con un contador `zz_test_` con 3 clientes (uno sin «IVA mensual»): «Seleccionar» → «Seleccionar todos los de la página» (3 seleccionados) → IVA mensual, Presentado, fecha de hoy → «Aplicar» → confirmación con el texto esperado → aviso «Se actualizaron 2 clientes; se omitió 1: 1 sin esa obligación asignada», lista recargada (2 «Presentado») y modo selección cerrado. En 375 px la barra se apila sin desborde (`scrollWidth` = `clientWidth` = 375); en 1440 px la tabla muestra la columna «Seleccionar» con 3 casillas y desborde 0. Con el navegador se encontró y corrigió un error: `toggle-indeterminate` hacía que el primer clic en «todos» no marcara nada.
- 0 filas `zz_test_` al terminar (usuarios, clientes y sesiones borrados).

## Pendientes

- Revisión independiente (`reviewer`) pendiente.
- No se probó en navegador con rol de administrador ni con un auxiliar con excepción `edicion` (cubierto por pruebas del backend). Las acciones con el calendario de la fecha y con teclado no se recorrieron en navegador.
- La selección entre páginas no tiene tope visible: con más de 500 clientes marcados el backend responde 400 en tres partes y la selección se conserva.
