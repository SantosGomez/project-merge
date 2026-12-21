# Rebanada 141 — Vacaciones: fecha de ingreso, saldo según la LFT y solicitudes de vacaciones

Riesgo: alto (columnas y tabla nuevas, saldo bajo concurrencia, permisos por sección). Revisión: `reviewer`.
Aprobada por el usuario el 2026-12-21 (3 de 5 del módulo de Recursos Humanos), incluidos los cambios de estructura de abajo.
Quedan fuera: incapacidades (142), calendario de ausencias (143) y la tabla de días festivos.

## Decisiones del usuario

- La fecha de ingreso la captura RH en el sistema.
- Las vacaciones siguen la tabla de la LFT (art. 76, reforma 2023) y se cuentan **solo en días hábiles** (lunes a viernes). No hay tabla de
  festivos: las pantallas dicen «No se descuentan días festivos».

## Reglas

- Años de servicio cumplidos → días: 1:12, 2:14, 3:16, 4:18, 5:20, 6 a 10:22, 11 a 15:24, 16 a 20:26, 21 a 25:28, 26 a 30:30, 31 en adelante:32.
  Con menos de un año, 0. **Ganados** = suma de los días de cada año cumplido. **Disponibles** = ganados − días hábiles aprobados − días hábiles
  pendientes (las pendientes reservan saldo). Quien ingresó un 29 de febrero cumple el 1 de marzo en los años no bisiestos.

## Criterios

1. **Estructura** (`migrarRh()` en `seed.js`, repetible, sin borrar datos): `usuarios.fecha_ingreso DATE NULL`; `rh_solicitudes.dias_habiles INT NULL`;
   tabla `rh_vacaciones_politica` (`anios_desde` PK, `dias`) sembrada con la LFT (`INSERT IGNORE`). RH puede subir los días, nunca bajarlos del mínimo de ley.
2. **Lógica pura** `Backend/src/utils/rhVacaciones.js` (años cumplidos, días por año, ganados, días hábiles, próximo aniversario, saldo y validación de la
   solicitud) con `Backend/test/rhVacacionesLogica.test.js`.
3. **API** (`/rh`, `rhRoutes.js` → `rhController.js` → `RhModel.js`):
   - `POST /rh/solicitudes` con `tipo: 'vacaciones'` (sección `mis_solicitudes`, edición): solo fechas, motivo opcional; 400 si no hay día hábil, sin
     fecha de ingreso («RH aún no captura tu fecha de ingreso») o si pide más que el disponible; 409 si se traslapa. Saldo y traslape se revisan e
     insertan bajo el mismo `SELECT … FOR UPDATE` de la cuenta (dos peticiones a la vez que juntas excedan el saldo: solo pasa la que cabe). Un `tipo`
     distinto de `permiso` o `vacaciones` es 400. Los permisos no cambian.
   - `PATCH /rh/solicitudes/:id/resolver` al aprobar vacaciones revisa que el saldo no sea negativo (409 si ya no alcanza). Los avisos dicen «Tus vacaciones … fueron aprobadas/rechazadas».
   - `GET /rh/vacaciones/saldo` (`mis_solicitudes`, lectura).
   - `GET /rh/vacaciones/empleados` y `GET /rh/vacaciones/politica` (`vacaciones_ajustes`, lectura).
   - `PATCH /rh/vacaciones/empleados/:id/ingreso` (`vacaciones_ajustes`, edición): AAAA-MM-DD, no futura, desde 1950, `null` la borra; 409 si el cambio dejaría
     saldo negativo; bitácora `rh_ingreso_actualizado` (sin la fecha).
   - `PATCH /rh/vacaciones/politica/:anios_desde` (edición): entero de mínimo de ley a 60; tramo inexistente 404; bitácora `rh_politica_vacaciones_actualizada`.
   - Rutas en `autorizacionMatriz.test.js`; `rhVacaciones.test.js` y `rhVacacionesLogica.test.js` en `MINIMOS`.
4. **Frontend**: `src/modulos/rh/logica/vacaciones.js` (espejo; una prueba compara `contarDiasHabiles` con el backend), `rhService.js`,
   `SaldoVacacionesCard.vue` («Mis vacaciones»), `SolicitudVacacionesDialog.vue` (cálculo en vivo «Son N días hábiles. Te quedarían M disponibles.», bloquea si
   excede), `FechaIngresoDialog.vue`, `VacacionesAjustesPage.vue` real (pestañas «Fecha de ingreso» y «Días por antigüedad») y `SolicitudRhItem.vue` /
   `RechazarSolicitudDialog.vue` con «Vacaciones · N días hábiles». Sin fecha de ingreso, «Pedir vacaciones» queda deshabilitado con el motivo a la vista.
5. **Pruebas del frontend**: `test/rhVacaciones141.test.js`; `rhModulo.test.js` (139) y `rhSolicitudes140.test.js` ya no exigen `SeccionPronto` en Ajustes de vacaciones
   (siguen exigiéndolo en Incapacidades y Calendario).

## Reporte del implementer

Hecha el 2026-12-21, sin commit.

Rojo: `rhVacacionesLogica.test.js` no cargaba (`../src/utils/rhVacaciones` no existía); `rhVacaciones.test.js` fallaba por la columna `fecha_ingreso`, la
tabla de política y las rutas inexistentes; `rhVacaciones141.test.js` por los módulos y componentes inexistentes.

Puertas: backend `rhVacacionesLogica` 36, `rhVacaciones` 24, `rhSolicitudes` 29 y `autorizacionMatriz` 40 en verde; `verificarPruebas.js` OK (1989 pruebas, 0 fallidas).
Frontend `node --test` 3640 en verde, eslint y prettier limpios, `npm run build` OK. Navegador real: empleado `zz_test_` sin fecha (botón deshabilitado con el motivo a la
vista), RH captura la fecha (saldo 26), el empleado pide 5 y 2 días (el saldo baja a 21 y 19; el rango de 30 días hábiles se bloquea con texto), RH aprueba una y rechaza
otra con motivo; sin desborde de la página ni de la tabla a 1024, 768, 375 y 320 px (se corrigió un desborde de 15 px a 375 y de 24 px a 320 en Ajustes de vacaciones).
0 filas `zz_test_%` al final y la política igual a la LFT.

## Cierre (orquestador)

Revisión (reviewer): APROBADO, sin fallos bloqueantes. Puertas: backend rhVacacionesLogica 36, rhVacaciones 24, rhSolicitudes 29, autorizacionMatriz 40 y verificarPruebas OK (1989 pruebas); frontend `node --test` 3640, eslint y prettier limpios, build OK (implementer); 0 filas `zz_test_%` y política igual a la LFT.

Observaciones pendientes (sin bloquear):
- `fijarTramo` no revisa saldos: si RH sube un tramo, alguien pide con ese saldo y RH lo regresa al mínimo, el saldo puede quedar negativo. Caso raro; se cubre con un aviso o una revisión futura.
- El estado vacío de Aprobaciones sigue diciendo «Cuando alguien pida un permiso…» sin mencionar vacaciones (texto de la 140 con prueba).
- Los días ganados se calculan a hoy, no a la fecha de inicio: no se adelantan días del próximo aniversario.
- La revisión de saldo al aprobar va fuera de la transacción; el revisor la juzga una red de seguridad inofensiva (las pendientes ya reservan saldo).
