# Rebanada 145 — Vacaciones por periodo anual (caducidad a 18 meses y descuento del periodo más antiguo)

Riesgo: medio-alto (cambia la regla de saldo que valida al pedir, aprobar y cambiar la fecha de ingreso). Revisión: `reviewer`.
Aprobada por el usuario el 2026-12-21. Sin cambios de estructura: no hay tablas ni columnas nuevas, el saldo sigue calculándose en cada consulta.
Quedan fuera: prima vacacional, días festivos y cualquier cambio de la tabla de política.

## Decisiones del usuario

- Periodo **por aniversario de ingreso** (el año de servicio `n` empieza en el aniversario `n`).
- Los días no tomados de un periodo **caducan a los 18 meses** de su aniversario (6 meses para concederlas, art. 81 LFT, más 1 año de prescripción, art. 516).
- Los días se descuentan **del periodo más antiguo con saldo** que no haya caducado.

## Reglas

- Periodo `n` (1 hasta los años cumplidos a hoy): `dias` = días del año de servicio `n` según la política; `desde` = aniversario `n`;
  `caduca` = `desde` + 18 meses (si el día no existe en ese mes, el último día del mes). Un periodo está **vigente** para una fecha si `fecha < caduca`.
- **Reparto**: las solicitudes de vacaciones `aprobada` y `pendiente` se ordenan por `fecha_inicio` (luego `id`). Cada una descuenta sus `dias_habiles`
  del periodo más antiguo con saldo que esté vigente en su **fecha de inicio**; si ese no alcanza, sigue con el siguiente. Lo que no cabe en ningún
  periodo es `sin_cubrir`.
- **Disponibles** = suma de lo que queda en los periodos vigentes **hoy** − `sin_cubrir`. Los días caducados ya no cuentan (`caducados` = lo que
  se perdió sin tomar). Una solicitud ya aprobada nunca se anula por caducidad.
- Resumen de saldo (`resumenDeSaldo`) conserva `fecha_ingreso`, `anios_cumplidos`, `tomados` (total aprobado), `pendientes` (total pendiente),
  `disponibles` y `proximo_aniversario`; `ganados` pasa a ser la suma de los días de los periodos vigentes hoy; se agregan `caducados` y
  `periodos` (arreglo `{ numero, desde, caduca, dias, tomados, pendientes, disponibles, vigente }`, fechas `AAAA-MM-DD`).
- Pedir vacaciones: cabe si, al sumar la solicitud nueva como pendiente, `sin_cubrir` sigue en 0 (se revisa bajo el mismo `SELECT … FOR UPDATE` de la cuenta).
  Aprobar: se revisa igual (409 si ya no alcanza). Cambiar fecha de ingreso: 409 si el saldo quedaría negativo (misma regla).

## Criterios

1. **Lógica pura** `Backend/src/utils/rhVacaciones.js` (periodos, caducidad a 18 meses con fin de mes, reparto por el más antiguo, `resumenDeSaldo`
   recibe la lista de solicitudes `{ fecha_inicio, dias_habiles, estado }` en lugar de totales) con pruebas primero en `rhVacacionesLogica.test.js`.
2. **Modelo** `RhModel.saldoDeVacaciones` y `listarEmpleadosConSaldo` leen las solicitudes (no solo sumas); `crearVacacionesSinTraslape`,
   la aprobación en `rhController` y `fijarFechaDeIngreso` usan la regla nueva. Sin ruta nueva ni columna nueva. Pruebas primero en `rhVacaciones.test.js`.
3. **Frontend**: `src/modulos/rh/logica/vacaciones.js` (espejo; la prueba que compara con el backend sigue), `SaldoVacacionesCard.vue` muestra el desglose por
   periodo («Periodo 3 · 16 días · te quedan 10 · caduca el 01-09-2027»), con un periodo caducado marcado y los días perdidos; el diálogo de solicitud
   calcula en vivo con el reparto. Textos en tú, colores de la paleta, sin tooltips que el texto visible ya dé. Pruebas primero en `rhVacaciones141.test.js` o un archivo nuevo.
4. Los documentos de 141 que describen «ganados = suma de años» se dejan como historia; esta rebanada los reemplaza (se anota en el reporte).

## Reporte del implementer

**Hecho.** Lógica pura por periodos (`periodosDeServicio`, `sumarMeses` con fin de mes, `repartirSolicitudes`, `resumenDeSaldo` recibe `solicitudes`), modelo (`saldoDeVacaciones`, `crearVacacionesSinTraslape`, `listarEmpleadosConSaldo`, `fijarFechaDeIngreso`), controlador (aprobar revisa `sin_cubrir > 0`; el mensaje de «no alcanza» cuenta lo que cabía en esas fechas) y frontend (espejo `repartoDeSolicitud`, `textoDePeriodo`, `textoDiasCaducados`, tarjeta con desglose por periodo y periodos caducados en un `q-expansion-item`, diálogo con reparto en vivo).

**Decisiones fuera de la letra de la spec.**
- `resumenDeSaldo` agrega `sin_cubrir` (la aprobación y el cambio de ingreso lo usan; `disponibles` solo puede ser negativo por eso).
- Un periodo no vigente trae `disponibles: 0`; lo perdido es `dias - tomados - pendientes` (se muestra como «perdiste N días»).
- `listarEmpleadosConSaldo` también devuelve `caducados` (sin ruta ni columna nueva).
- Se quitó `diasGanados` (ya nadie la usaba; su prueba se reemplazó por las de periodos).
- El reparto en el frontend es una vista previa; el backend decide al guardar.

**Pruebas que dependían de la regla vieja (actualizadas).** `rhVacacionesLogica.test.js`: «días ganados» (suma de todos los años) y «el saldo resta lo tomado…» (firma con `tomados/pendientes`). `rhVacaciones.test.js`: «RH la captura…» y «la lista de empleados…» esperaban 80 días con ingreso hace 5 años; ahora solo cuentan los periodos 4 y 5 (38), porque los de 1 a 3 años atrás ya caducaron.

## Cierre (orquestador)

Revisión (reviewer): APROBADO, sin fallos bloqueantes. Puertas: backend `rhVacacionesLogica` 49, `rhVacaciones` 32, `rhSolicitudes` 29, `autorizacionMatriz` 40 y `verificarPruebas` OK (2078 pruebas); frontend `rhVacaciones145`/`141` 35, eslint y prettier limpios, build OK (implementer); 0 filas `zz_test_%`. La prueba 139 de `rhModulo` falla por `modulos.js` sin commit (cambio del usuario), no por esta rebanada.

La API de `GET /rh/vacaciones/saldo` ahora trae además `periodos`, `caducados` y `sin_cubrir` (datos propios); `GET /rh/vacaciones/empleados` agrega `caducados`.

Observaciones menores (sin bloquear): no hay prueba de paridad entre `repartirSolicitudes` y `repartoDeSolicitud`; la vista previa del diálogo puede decir «cabe» si la solicitud nueva empieza antes que otras ya pedidas (el backend decide); «Te quedarían N» usa el total `disponibles` en un borde raro con periodo caducado; algunas pruebas usan fechas relativas a hoy y podrían fallar en fin de mes.
