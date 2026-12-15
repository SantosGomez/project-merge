# 120 — Fecha límite automática de las obligaciones del mes

- **Riesgo:** medio (columna nueva en el catálogo y escritura de filas al leer el tablero)
- **Implementa:** Claude
- **Estado:** implementada, aprobada por el `reviewer`, sin commit

## Historia

Como contador, quiero que cada obligación del mes traiga su fecha límite calculada, para no capturarla a mano en cada celda y cada mes, y para que los totales y avisos cuenten lo vencido sin esperar la captura.

## Decisiones (del usuario)

- Agregar la columna `dia_limite` a `cumplimiento_obligaciones` (cambio de estructura aprobado).
- Llenar las fechas **al abrir el mes**: al cargar el tablero se crean las celdas faltantes con la fecha calculada.
- Si el día cae en sábado o domingo, se **recorre al lunes** siguiente.

## Decisiones de la implementación

- `utils/fechaLimiteCumplimiento.js` (`calcularFechaLimite(periodo, dia)`, función pura): día indicado del **mes siguiente** al periodo; si ese mes no tiene el día usa el último; sábado y domingo pasan al lunes. Sin calendario de feriados (se corrige a mano). Sin `new Date('AAAA-MM-DD')`.
- Seed (`migrarCumplimientos`): `dia_limite TINYINT NULL`. Los valores iniciales (17 para ISR, IVA, DIOT, retenciones e IMSS) se escriben **solo al crear la columna**, así el despacho puede ajustarlos en la base sin que el seed los pise. ISN, balanza, timbrado de nómina y buzón quedan sin día (su fecha depende del caso) y siguen como antes: captura manual. **El despacho debe validar estos días antes de usarlos en serio.**
- `CumplimientoModel.generarCeldasDelMes`, llamada al inicio de `listarTablero`: solo si el periodo es el **mes en curso**; por cada obligación con día, un `INSERT IGNORE … SELECT` de las parejas cliente-obligación de clientes activos que no tienen fila. Repetible y no pisa nada (llave única cliente, obligación, periodo). Genera para todos los clientes, no solo el alcance de quien consulta.
- No se generan celdas de meses anteriores a propósito: Cumplimientos arrancó en diciembre de 2026 y llenar el pasado inundaría de «vencidas» los avisos. El aviso del mes anterior empezará a mostrar vencidas reales desde enero.
- Frontend sin cambios: las celdas ya traen `fecha_limite` y el diálogo la muestra y permite corregirla.

## Archivos

Backend: `src/utils/fechaLimiteCumplimiento.js` (nuevo), `src/utils/seed.js`, `src/models/CumplimientoModel.js`, `soporte-pruebas/verificarPruebas.js` (mínimos). Pruebas: `test/fechaLimiteCumplimiento.test.js` (7, sin BD) y `test/cumplimientosFechaLimite.test.js` (7, con BD).

## Reporte de puertas

- Rojo inicial: sin código, la prueba de cálculo no cargaba (`Cannot find module`) y la de BD fallaba.
- Backend: `node soporte-pruebas/verificarPruebas.js` → 125 archivos, 1573 pruebas, 0 fallidas, RESULTADO: OK. La base `delgrow_merge` ya tiene la columna y las celdas generadas de diciembre.
- Frontend: sin cambios, no se corrió.
- Navegador: no se probó (el backend de 3000 es otra instancia y no recargó el código). La generación se probó por HTTP contra el servidor de pruebas.
- 0 filas `zz_test_` al terminar.
- Producción: al publicar, el seed agrega la columna sola al arrancar el backend.

## Revisión (`reviewer`)

Aprobada, sin bloqueantes. Notas menores: un GET escribe en la base (un `INSERT IGNORE` por obligación, 5 hoy; desde la segunda vez no inserta filas); solo `listarTablero` genera celdas (el aviso de «Mi resumen» y el tablero la disparan al abrirse); la prueba del catálogo exige los días iniciales, así que fallará en una base donde el despacho haya ajustado un día; las pruebas con BD generan celdas del mes en curso para clientes reales de `delgrow_merge`.
