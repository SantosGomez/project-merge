---
target: RH, Cumplimientos y Resumen del despacho
total_score: 28
max_score: 40
p0_count: 0
p1_count: 5
target_identity: "file:C:\\xampp\\htdocs\\Proyecto-Merge\\Seguimiento-proyectos\\src\\modulos\\rh"
timestamp: 2026-12-22T16-35-29Z
slug: seguimiento-proyectos-src-modulos-rh
---
# Crítica UI/UX: Recursos Humanos, Cumplimientos y Resumen del despacho (2026-12-22)

Nielsen: RH 27/40, Cumplimientos 31/40, Resumen 25/40. Solo revisión; nada aplicado. Cuenta de administrador, 1440 a 320 px.

## P1
1. «Aprobar» sin confirmación ni marcha atrás. `modulos/rh/pages/AprobacionesPage.vue:58,152`. Reusar el `$q.dialog` de `MisSolicitudesPage.vue`.
2. Las vencidas de clientes sin contador ni auxiliar no salen en «Cumplimientos por persona». `CumplimientoEquipoModel.js:28-46`. Texto con enlace, o fila «Sin asignar» (servidor).
3. Personas en orden alfabético: lo vencido queda enterrado. `semaforoCumplimiento.js` `agruparPersonas`: ordenar por vencidos, porVencer, nombre.
4. De 600 a 1359 px, obligación y estado en extremos opuestos (hasta 853 px). `CumplimientosPage.vue` `.cumplimientos-page__lista-obligaciones`: rejilla de `CumplimientosEquipo.vue`.
5. Casillas de «Obligaciones» sin nombre accesible. `ObligacionesClienteDialog.vue:56`: `aria-label`.

## P2
6. `control-touch` queda en 34 px en `round dense`: `.q-btn.control-touch` en `app.scss`.
7. «Vencen pronto: 0» en amarillo. `CumplimientosTotales.vue:120`: color solo si valor > 0.
8. Atención y calendario de casos encima de la pestaña Cumplimientos. `AdminDashboardPage.vue:145-165`.
9. Filtrar o paginar por persona desmonta la lista y pierde el foco. `CumplimientosEquipo.vue:302`.
10. Filas de 121 px por la columna Acciones. `CumplimientosPage.vue:296-318`.
11. Sin «Quitar los filtros» en la tabla vacía; `periodo` y `semaforo` no se escriben en la URL. `CumplimientosPage.vue:211,720-761`.
12. Nombres recortados sin tooltip. `VacacionesAjustesPage.vue:60`, `IncapacidadesPage.vue:85`, `AusenciaBloque.vue:46`.
13. «Te corresponden» en tabla de otras personas. `VacacionesAjustesPage.vue:279`.
14. Si falla el saldo, «Pedir vacaciones» desaparece. `MisSolicitudesPage.vue:22,139`.
15. RH aprueba sin ver saldo ni ausencias del periodo. `SolicitudRhItem.vue`.
16. Contraste 2.68:1 en los días de la semana del calendario del tablero.
17. «Notificar» sin correo no lleva a los datos del cliente. `NotificarClienteDialog.vue:36`.

## P3
Entrada de página 500 ms con desenfoque; píldora 450 ms; chip 1200 ms y sin `transform` en su transición; `@creada="cargar"` muestra el esqueleto; botones de RH apilados; «Resumen del equipo» o «del despacho»; «Seleccionar» partido.
