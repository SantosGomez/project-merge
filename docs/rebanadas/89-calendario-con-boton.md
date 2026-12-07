# 89 — Botón de calendario accesible en todos los formularios

- **Riesgo:** medio (mismo cambio en muchos formularios de la app)
- **Implementa:** Claude (`implementer`, Sonnet)
- **Revisa:** Claude (`reviewer`, Sonnet)
- **Estado:** refinada

## Historia

Como persona que usa el teclado, quiero abrir el calendario de una fecha con Enter o con Espacio, como cualquier botón, para elegir fechas sin el ratón.

Sale de la crítica de diseño de Honorarios (2026-12-07). Hoy el disparador del calendario es un `q-icon` con `role="button"` y `tabindex="0"`: el `q-popup-proxy` solo lo abre con Enter, no con Espacio, y no es un botón real. **Decisión del usuario:** cambiarlo en toda la app, no solo en Honorarios.

## Criterios de aceptación

1. En todos los lugares donde un `q-icon` con `role="button"` abre un calendario o selector de fecha/hora (`q-popup-proxy` con `q-date` o `q-time`), se reemplaza por un `q-btn` real: `flat round dense`, mismo icono (`event`, `schedule`, etc.), mismo `aria-label` y mismo `q-tooltip`, con el `q-popup-proxy` dentro (mismas `transition-show/hide`, duración 180 ms y `cover` como estén hoy; no cambiar el comportamiento del popup).
   - Archivos con el patrón hoy (comprobar uno por uno; incluir solo los que abren un calendario/hora): `AuditoriaFormDialog.vue`, `BitacoraAuditoria.vue`, `CaseFormDialog.vue`, `HonorarioCobroDialog.vue`, `HonorarioFormDialog.vue`, `InformesActividades.vue`, `JornadaFormDialog.vue`, `JuntaFormDialog.vue`, `ProximaJunta.vue`, `modulos/documentos/pages/DashboardPage.vue`. Si alguno de esos `role="button"` no abre un calendario, no se toca y se anota.
2. Se abre con clic, con Enter y con Espacio; al cerrar el calendario (botón «Listo» o Escape) el foco vuelve al botón o al campo, como hace Quasar por omisión.
3. Mismo aspecto visual que hoy (icono del mismo tamaño y color dentro del `append` del campo; sin fondo extra salvo el hover/foco de `q-btn`), foco visible, sin desborde. Se quitan las clases CSS que quedaron sin uso (p. ej. `registro-caso__calendario-icono`, `honorario-cobro__icono`) **solo si** ya no las usa nada; si llevaban color o cursor, el `q-btn` conserva el color equivalente de la paleta.
4. Las pruebas de texto que fijaban `role="button"` en esos iconos se ajustan para exigir el `q-btn` con su `aria-label` (sin aflojarlas), y una prueba nueva verifica que no quede ningún `q-icon` con `role="button"` que abra un `q-popup-proxy` en `src/`.
5. Nada más cambia: validación, máscaras, fechas, textos ni lógica.

## Archivos autorizados

- Los `.vue` de la lista del criterio 1.
- Las pruebas de `Seguimiento-proyectos/test/` (y `*.test.js` dentro de `src/modulos/documentos/`) que fijen ese patrón, más un archivo de prueba nuevo si hace falta (`test/calendarioBoton.test.js`).
- este archivo (solo la sección «Reporte del implementer»)

Fuera de esta lista, el implementer para y pregunta.

## Notas del orquestador

- Depende de que la rebanada 88 esté terminada (no tocan los mismos archivos, pero se implementan en serie).
- TDD: primero la prueba que busca `q-icon` con `role="button"` + `q-popup-proxy` (rojo), luego los cambios.
- Puertas en `Seguimiento-proyectos/`: `npm run lint:check`, `npx prettier --check --end-of-line auto <archivos tocados>`, `npm run build`, `node --test`. Sin backend.
- No usar `git stash`; editar `.vue` con Edit (CRLF); no dejar procesos en segundo plano; no tocar `MEMORY.md`; no hacer commit. El navegador lo revisa el orquestador.

---

## Reporte del implementer

1. Rebanada completada: los 8 archivos con calendario/reloj usan `q-btn flat round dense` con `icon`, `aria-label` y `q-tooltip` y el `q-popup-proxy` dentro (mismas transiciones y 180 ms). Total 12 disparadores (Auditoria 1, Bitacora 1, CaseForm 2, HonorarioCobro 1, HonorarioForm 1, Informes 2, Jornada 1, Junta 2: fecha y 2 relojes). `ProximaJunta.vue` (q-card) y `DashboardPage.vue` (tarjeta de filtro) tienen `role="button"` pero no abren calendario: no se tocaron.
2. Archivos modificados: `src/components/{AuditoriaFormDialog,BitacoraAuditoria,CaseFormDialog,HonorarioCobroDialog,HonorarioFormDialog,InformesActividades,JornadaFormDialog,JuntaFormDialog}.vue`; pruebas `test/calendarioBoton.test.js` (nueva), `test/t9Pages.test.js`, `test/revisionUiActividades.test.js`.
3. Prueba en rojo: `calendarioBoton.test.js` fallaba por el aserto (0 q-btn con popup por archivo; y q-icon con role="button" + q-popup-proxy encontrados). Ya en verde.
4. Puertas: lint:check verde; prettier --check (archivos tocados, `--end-of-line auto`) verde; build verde; `node --test` 2875 pass, 0 fail. Navegador: lo revisa el orquestador. Backend: no aplica.
5. Decisiones: (a) Auditoria y Bitacora no tenian tooltip: agregue `Elegir la fecha «{etiqueta}» en el calendario.` (pedido por AGENTS.md y por el criterio de aceptacion). (b) Se quitaron las clases CSS sin uso (las 8); el color `dg-acento` pasa a `color="dg-acento"` del q-btn en los que lo tenian; Informes y Jornada no tenian color (heredan) y perdieron su outline de foco propio (lo da q-btn). (c) Ajustes de pruebas existentes: t9Pages (regex de `q-icon` a `q-btn icon="event"`), revisionUiActividades (el test de `.jornada-form__calendario:focus-visible` ahora exige el q-btn con su aria-label). (d) `revisionConjunto.test.js` (rebanada 58) exige `control-touch boton-presionable` en todo q-btn de `BitacoraAuditoria.vue`: se las puse al boton de calendario; el area minima de 44 px puede crecer 4 px la altura del campo de fecha de la bitacora (revisar en navegador, vista movil incluida). (e) Prettier colapso el q-btn de Jornada a una linea.
6. Para la memoria: el calendario de los formularios es `q-btn` real (Enter y Espacio); `test/calendarioBoton.test.js` impide volver a `q-icon role="button"` + `q-popup-proxy`.

## Veredicto del reviewer (vuelta 1)

VEREDICTO: APROBADA (reviewer, Sonnet). 12 disparadores revisados en el diff (Junta tiene 3: fecha y dos relojes, no 2 como dice el reporte), popups sin cambios, clases borradas sin uso, pruebas ajustadas sin aflojar y la nueva falla sin el cambio. Puertas en verde (2875 pruebas).

## Cierre del orquestador (2026-12-07)

- Navegador: en el formulario de Honorarios el calendario es un `BUTTON` (34×34 dentro del campo de 40 px), abre con Espacio, cierra con Escape y el foco vuelve al botón con su anillo visible. En la bitácora de auditorías («Agregar evento») el campo de fecha mide 40 px, igual que los demás, en escritorio y a 375 px, sin desborde. Se cerró sin guardar.
