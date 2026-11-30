# 58 — Revisión de UI: coherencia de iconos, movimiento, respuesta táctil y desbordes

- **Riesgo:** bajo
- **Implementa:** opencode (Big Pickle), con TDD
- **Revisa:** reviewer-ligero (pendiente de asignar)
- **Estado:** aprobada (2026-11-27)ón pendiente

## Historia

Como persona que usa la app, quiero que los iconos signifiquen lo mismo en todas las pantallas, que los menús y diálogos se muevan con la misma curva, que los botones respondan igual al dedo que al ratón y que las tablas no se salgan de la pantalla, para trabajar sin imprecisiones ni desplazamientos horizontales en el celular.

## Criterios de aceptación

1. Iconos canónicos: `email` → `mail`, `group` → `groups` (equipo/auditorías), `delete` → `delete_outline` y `add` → `add_circle` en los componentes autorizados, sin cambiar texto ni valores guardados.
2. Movimiento: los tres selectores/calendarios con `jump-down` llevan `:transition-duration="180"` y no `cover`; `CalendarioJuntas.vue` usa `var(--dg-curva-salida)` en vez de `background-color 120ms ease`; los nueve `q-dialog` del módulo de documentos entran y salen con `dialogo-entra`/`dialogo-sale` a 220 ms (`ExpedienteClienteDialog.vue` ya cumplía y no se tocó).
3. Respuesta táctil: los `q-btn`/`q-btn-toggle` de los 17 archivos autorizados llevan `control-touch` y `boton-presionable`, reutilizando las utilidades globales de `src/css/app.scss` (sin copias locales ni hex sueltos).
4. Desbordes: `AuditoriasTabla.vue` oculta solo la columna `Fase` hasta `1199.98px`; `AccesoDocumentosPage.vue` deja el selector de rol con `min-width: 0; width: 100px` bajo `359px`. En el cierre, `AuditoriaItem.vue` recorta el chip del contador con `max-width`, `ellipsis`, `overflow: hidden` y `white-space: nowrap` bajo `359px`, y ofrece el nombre completo en tooltip. Medidos en navegador real a 1440, 1024, 768, 375 y 320 px, `scrollWidth - clientWidth` de la tabla y de `documentElement` es 0 en los cinco anchos, con «Acciones» visible en escritorio.
5. Quedan fuera: `MaquetaLayout.vue`, `CampanaAvisos.vue` y `CasoItem.vue`. Los dos últimos se reportan como pendientes; no se relaja ninguna aserción existente ni se corrigen los 5 fallos preexistentes.
6. Oráculos nuevos aditivos, cada uno en rojo antes de su cambio mínimo: `revisionDirectorio.test.js`, `revisionMiResumen.test.js`, `revisionAuditorias.test.js`, `revisionFichaBitacora.test.js`, `juntasPantalla.test.js`, `ajustesClientesCompleta.test.js` y `revisionConjunto.test.js`. Se crea este documento con el reporte.

## Archivos autorizados

Pruebas:

- `Seguimiento-proyectos/test/revisionDirectorio.test.js`
- `Seguimiento-proyectos/test/revisionMiResumen.test.js`
- `Seguimiento-proyectos/test/revisionAuditorias.test.js`
- `Seguimiento-proyectos/test/revisionFichaBitacora.test.js`
- `Seguimiento-proyectos/test/juntasPantalla.test.js`
- `Seguimiento-proyectos/test/ajustesClientesCompleta.test.js`
- `Seguimiento-proyectos/test/revisionConjunto.test.js`

Componentes y vistas:

- `Seguimiento-proyectos/src/components/NewUserDialog.vue`
- `Seguimiento-proyectos/src/pages/ContadorDashboardPage.vue`
- `Seguimiento-proyectos/src/components/AuditoriaItem.vue`
- `Seguimiento-proyectos/src/components/JuntaDetalleDialog.vue`
- `Seguimiento-proyectos/src/components/BitacoraAuditoria.vue`
- `Seguimiento-proyectos/src/pages/JuntasPage.vue`
- `Seguimiento-proyectos/src/components/AjustesClientes.vue`
- `Seguimiento-proyectos/src/components/ClienteCatalogoDialog.vue`
- `Seguimiento-proyectos/src/components/ContadoresClienteDialog.vue`
- `Seguimiento-proyectos/src/components/CalendarioJuntas.vue`
- `Seguimiento-proyectos/src/components/AuditoriasTabla.vue`
- `Seguimiento-proyectos/src/modulos/documentos/components/SelectorClienteDialogo.vue`
- `Seguimiento-proyectos/src/modulos/documentos/components/AutollenadoDialogo.vue`
- `Seguimiento-proyectos/src/modulos/documentos/pages/IndexPage.vue`
- `Seguimiento-proyectos/src/modulos/documentos/pages/DireccionamientoPage.vue`
- `Seguimiento-proyectos/src/modulos/documentos/pages/DashboardPage.vue`
- `Seguimiento-proyectos/src/modulos/documentos/pages/AccesoDocumentosPage.vue`
- `docs/rebanadas/58-revision-ui-coherencia.md`

Fuera de esta lista, el implementer para y pregunta.

## Notas del orquestador

- No se tocan los cambios sin confirmar de la 56e/57: `MaquetaLayout.vue`, las 5 pruebas preexistentes acordadas, `--dg-texto-oscuro`, `getPrioridadFondo`, `normalizar.js`, backend, dependencias ni permisos.
- El criterio 5 excluye `MaquetaLayout.vue`, `CampanaAvisos.vue` y `CasoItem.vue`; estos dos últimos deben figurar como pendientes en el reporte.
- Línea base: `node --test` = 2322 pruebas, 2317 pasan, 5 fallan; `prettier --check` global rojo por formato previo.
- Puertas solo de frontend: `npm run lint:check`, `npm run build`, `node --test` y `npx prettier --check` sobre archivos tocados. Backend no aplica.
- Servidores `merge-backend` (3000) y `merge-frontend` (9000) ya levantados: no arrancarlos ni cerrarlos.
- Usar `admin_seed`/`contador_seed` solo en lectura; si se crean datos, prefijo `zz_test_` y `@ejemplo.com`, borrarlos al terminar.
- Navegador: panel visible, cinco anchos (1440/1024/768/375/320), cerrar pestañas abiertas y dejar `about:blank`.
- Oráculos rojos → cambio mínimo → verde; no borrar ni relajar aserciones.
- `MEMORY.md` lo edita solo el orquestador; el implementer no hace `git add`, commit ni push.

---

## Reporte del implementer

1. **Rebanada completada:** los seis criterios quedaron cubiertos con sus oráculos en verde y las dos vistas con desborde medido quedaron en delta 0 en los cinco anchos pedidos. Cierre incluido: el desborde de página de 16 px en `/#/auditorias` a 320 px quedó resuelto sin nuevos archivos ni aumentar el número de pruebas.
2. **Archivos modificados:** los 24 archivos de código/prueba de la lista autorizada más este documento. No se tocó backend, dependencias, permisos, `MEMORY.md`, `MaquetaLayout.vue`, `CampanaAvisos.vue` ni `CasoItem.vue`. No se crearon datos `zz_test_`.
3. **Prueba en rojo y por qué falló:** cinco ciclos rojos. (1) Iconos: `NewUserDialog.vue` seguía con `name="email"` y los otros cinco con `group`, `delete` o `add`. (2) Movimiento: faltaban tres `:transition-duration="180"` y `CalendarioJuntas.vue` tenía `background-color 120ms ease`. (3) Diálogos: el primer fallo era del extractor del oráculo (interpretaba `=>` y rutas destructuradas como pares); corregido el extractor, el fallo real fue en `AutollenadoDialogo.vue`, que no entraba con `dialogo-entra`/`dialogo-sale`. (4) Desbordes: `Fase` no tenía `ocultar-bajo-lg` y `.acceso-page__rol` conservaba `min-width` amplio; las mediciones previas daban 117 px en Auditorías a 1024 y 7 px en Accesos a 320. (5) Táctil: faltaban `control-touch`/`boton-presionable` en botones de los 17 archivos autorizados. (6) Cierre: el oráculo ampliado falló porque el chip no tenía tooltip y no había `@media (max-width: 359px)` con el recorte; al añadirlos, pasó. Cada oráculo pasó solo después de su cambio mínimo; no se borró ni relajó ninguna aserción.
4. **Puertas (verde / rojo / no aplica):**
   - `npm run lint:check`: **verde** (`EXIT=0`).
   - `npm run build`: **verde** (`Build succeeded`).
   - `node --test`: **rojo por los 5 fallos preexistentes**, sin ninguno nuevo. Línea base 2322 / 2317 / 5; final 2336 / 2331 / 5 (14 oráculos nuevos, todos verdes). El cierre amplió el oráculo de `revisionAuditorias.test.js` en vez de añadir una prueba, para conservar la cifra. Fallos: `test/perfilAuxiliar.test.js:15`, `:22`, `test/revisionUiConjunto2.test.js:71`, `:177` y `test/selectorModulos.test.js:50`.
   - `npx prettier --check` sobre los 24 archivos tocados: **10 verdes y 14 rojos por formato previo, no introducido por esta rebanada**. Diez ya fallaban en `HEAD` (`test/revisionDirectorio.test.js`, `test/revisionMiResumen.test.js`, `test/revisionAuditorias.test.js`, `test/revisionFichaBitacora.test.js`, `test/revisionConjunto.test.js`, `NewUserDialog.vue`, `ContadorDashboardPage.vue`, `AuditoriaItem.vue`, `BitacoraAuditoria.vue`, `AuditoriasTabla.vue`) y cuatro tienen CRLF en el árbol de trabajo con el blob de `HEAD` en LF (`test/juntasPantalla.test.js`, `JuntaDetalleDialog.vue`, `JuntasPage.vue`, `CalendarioJuntas.vue`). Los seis archivos de documentos que sí se desformatearon con mis líneas se corrigieron y quedaron verdes; no se reformateó código ajeno a la rebanada.
   - Navegador: **verde**. Panel visible y 1440/1024/768/375/320 px. Auditorías: tabla `1271/1271` y `855/855` (antes `972`, delta 117), con «Acciones» visible; tarjetas en 768/375/320. El chip del contador pasó de `clientWidth=233 / scrollWidth=255–280` y página `305/321` (delta 16) a `233/233` con `text-overflow: ellipsis` y página `305/305` (delta 0) a 320 px; al pasar el ratón aparece «Nombre completo: MARTHA YOLANDA TORRES SANTIAGO». La tabla sigue en 0 en los cinco anchos y la página también. Accesos (`http://localhost:9000/#/ajustes?tab=accesos`): página y tabla con delta 0 en los cinco anchos; a 320 el selector de rol pasó de `min-width: 110px` y delta 7 a `min-width: 0`, `width: 100px` y delta 0. El estilo temporal de medición se retiró, la pestaña queda en `about:blank` y los servidores del usuario no se tocaron.
   - Backend: **no aplica** (ningún archivo del backend entra en la rebanada).
5. **Decisiones no cubiertas:** interpreté «respuesta táctil» como `control-touch` + `boton-presionable` en todos los `q-btn`/`q-btn-toggle` de los 17 archivos autorizados, no solo en los visibles en móvil. Traté `AccesoDocumentosPage.vue` como autorizado implícitamente por `/#/ajustes?tab=accesos` para el criterio de desbordes; conviene confirmarlo. Quedan pendientes `CampanaAvisos.vue` y `CasoItem.vue`, excluidos por el criterio 5. El desborde de 16 px de las tarjetas ya no está pendiente. Los 5 fallos viejos y el formato previo se reportan, no se arreglan.
6. **Para la memoria:** la rebanada 58 unifica iconos, duraciones 180/220 y clases táctiles, y lleva los desbordes de tabla y de página de Auditorías y Accesos a 0 en los cinco anchos; el chip largo se recorta con tooltip bajo 359 px. Siguen los 5 fallos preexistentes y Prettier rojo en 14 archivos tocados (10 ya rojos en `HEAD`, 4 por CRLF); pendientes `CampanaAvisos.vue` y `CasoItem.vue`.

## Veredicto del reviewer (vuelta 1)

VEREDICTO: APROBADA. Los iconos quedaron canónicos (`mail`, `groups`, `delete_outline`, `add_circle`), los selectores y menús a 180 ms, los diálogos de documentos a 220 ms, y `boton-presionable`/`control-touch` en los botones de acción. Los desbordes se cerraron en navegador a los cinco anchos: Auditorías 1024 de 117→0, Accesos 320 de 7→0 y tarjetas de Auditorías 320 de 16→0 (chip con `q-tooltip` y `@media (max-width: 359px)` en `AuditoriaItem.vue`). Excluidos `CampanaAvisos.vue` y `CasoItem.vue` (requieren confirmación) y `MaquetaLayout.vue` (56e). Puertas: `node --test` 2336/2331/5 (solo los 5 fallos viejos), lint y build verdes; Prettier rojo por deuda previa en 14 archivos. (Transcrito del reporte y de la aprobación registrada en `MEMORY.md`; la respuesta original del reviewer no se conservó en este archivo.)
