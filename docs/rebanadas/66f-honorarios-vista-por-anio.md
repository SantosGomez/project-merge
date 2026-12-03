# 66f — Honorarios: vista por año con un panel por mes

- **Riesgo:** medio (parámetro nuevo en una ruta con alcance por nivel, y la vista cambia de forma)
- **Implementa:** Claude (Sonnet, `implementer`)
- **Revisa:** Claude (`reviewer`)
- **Estado:** refinada (2026-12-03)

## Léelo primero

`AGENTS.md`, `MEMORY.md`, `docs/rebanadas/66-honorarios-propuesta.md` y `docs/rebanadas/66e-honorarios-cobro-filtros-borrado.md` (lo último que se hizo en esta vista), `Seguimiento-proyectos/src/pages/HonorariosPage.vue`, `utils/honorarios.js`, `services/honorarioService.js`, `Backend/src/controllers/honorarioController.js`, `Backend/src/models/HonorarioModel.js` y `Backend/test/honorarios.test.js`.

## Historia

Como persona que consulta «Honorarios», quiero ver el año completo, con un panel por mes que pueda abrir y cerrar, para saber de un vistazo cuánto hubo y cuánto falta por cobrar en cada mes, sin ir mes por mes. En el Excel real hay unas 4 filas por mes, así que el año completo cabe bien en una pantalla.

## Criterios de aceptación

### Backend

1. `GET /honorarios?anio=AAAA` (2000 a 2100) responde `200` con `{ anio: 'AAAA', meses: [...12], totales: {...} }`:
   - `meses` trae siempre los 12 meses en orden, cada uno `{ periodo: 'AAAA-MM', honorarios: [...], totales: {...} }`, con la misma forma de fila y de totales que hoy da `?periodo=` (montos en texto con dos decimales y `minutos_trabajo`). Un mes sin filas trae `honorarios: []` y totales en cero.
   - `totales` es la suma del año, con la misma forma.
   - Sumas en centavos enteros (reusar `aCentavos`/`centavosATexto`), una sola consulta para el año (`periodo` entre `AAAA-01-01` y `AAAA-12-01`), nada de flotantes.
2. Mismo alcance que el mes: con `edicion`, todas las filas; con `lectura`, solo las propias (y 403 `ERROR_SIN_ACCESO` si no es encargado de ninguna fila).
3. `anio` inválido (no son 4 cifras, fuera de 2000-2100) → 400 con `buildError` sobre «el campo anio». Mandar `anio` y `periodo` juntos → 400. Sin ninguno de los dos, se conserva lo de hoy (mes actual).
4. `?periodo=AAAA-MM` sigue igual (sus pruebas no cambian).
5. Pruebas nuevas en `Backend/test/honorarios.test.js` (rojo antes del cambio): forma de 12 meses, totales por mes y del año exactos en centavos (p. ej. 0.10 + 0.20), filas de otro año fuera, alcance de `lectura` (solo propias) y los 400. Subir su mínimo en `MINIMOS` de `soporte-pruebas/verificarPruebas.js`. La ruta es la misma, así que `autorizacionMatriz.test.js` no debería cambiar (si cambia, explicar por qué).

### Frontend

6. **Selector de año** en lugar del selector de mes: botones «Año anterior» / «Año siguiente» (`chevron_left`/`chevron_right`, tooltip y `aria-label`), el año en medio (`tabular-nums`) y «Este año» solo cuando se ve otro año. Se retira el menú de 12 meses y las flechas de mes (las funciones de `utils/honorarios.js` que ya no se usen pueden quedarse si alguna prueba las usa).
7. **Resumen del año** arriba de los paneles, en un `q-card`: «Honorarios de {año}» con el total del año y «Por cobrar» (suma de `honorarios_total` de las filas sin `fecha_cobro`, en centavos). Con filtros activos, ambas cifras salen de las filas visibles y el título dice «… con los filtros».
8. **Un `q-expansion-item` por mes** (los 12, de enero a diciembre). El encabezado dice el mes y, si tiene filas visibles: número de trabajos, total del mes y «Por cobrar {monto}» (o «Todo cobrado» si no queda nada), por ejemplo «Junio · 4 trabajos · $230,000.00 · Por cobrar $80,000.00». El texto nunca depende solo del color. En celular el encabezado puede partirse en dos líneas sin desbordar.
9. Un mes sin filas visibles dice «Sin honorarios» (o «Ningún honorario coincide con los filtros» si hay filtros) y no se abre (sin flecha o deshabilitado), pero su texto conserva el contraste de la paleta (no usar una opacidad que lo deje ilegible).
10. **Qué se abre:** al ver el año en curso, el mes actual empieza abierto; en otro año, todos cerrados. Se pueden tener varios abiertos a la vez. Al cambiar de año o recargar tras guardar, se conservan los meses que la persona tenía abiertos si siguen en el mismo año.
11. **Dentro de cada mes**, lo mismo que hoy da la vista de un mes: tabla (≥1340 px) con su fila de totales del mes, o tarjetas por debajo, con las acciones de la 66e (iconos en la tabla, botones con texto en tarjetas), «Tú», chip de cobro y los totales «con los filtros». Reutilizar el marcado actual (de preferencia un componente nuevo para el contenido de un mes, para no repetirlo 12 veces en la plantilla). Comprobar que la tabla dentro del panel no desborda a 1440 y 1340 (el panel quita ancho; si desborda, subir `ANCHO_MINIMO_TABLA` y anotarlo).
12. **Filtros** de la 66e (encargado y cobro) aplican a todo el año: las opciones de encargado salen de las filas del año, se conservan al cambiar de año, y los encabezados, el resumen y las tablas reflejan lo filtrado. «Quitar filtros» aparece en el resumen cuando hay filtros y nada coincide en todo el año.
13. **Agregar honorario:** el mes por omisión del formulario es el último mes que la persona abrió en este año; si no abrió ninguno, el mes actual (año en curso) o enero del año visto. Tras guardar o marcar cobrado o borrar, se vuelve a leer el año; si la fila guardada quedó en otro año, se pasa a ese año, y su mes queda abierto.
14. Estados: esqueleto de carga, error con reintento (`ErrorState`) y año sin ninguna fila («No hay honorarios registrados en {año}.», con «Agregar honorario» si tiene `edicion`). Una sola petición por año, con la guarda de «solo vale la última respuesta».
15. El contador con `lectura` ve lo mismo con solo sus filas, sin «Agregar», sin filtro de encargado y con «Capturar tiempo».
16. `honorarioService.js`: `listarAnio(anio)` valida la forma (`meses` con 12 elementos y `totales`) y lanza `crearErrorInesperado` si no.
17. Movimiento y estilo: transición de los paneles de Quasar (sin animaciones nuevas), colores de la paleta, Quasar en todo, textos en tú y en español, tooltips donde aporten, responsivo (1440, 1340, 1024, 768, 375, 320 sin desborde del documento).

## Archivos autorizados

- `Backend/src/controllers/honorarioController.js`, `Backend/src/models/HonorarioModel.js`
- `Backend/test/honorarios.test.js`, `Backend/soporte-pruebas/verificarPruebas.js` (solo el mínimo de honorarios)
- `Seguimiento-proyectos/src/pages/HonorariosPage.vue`, `src/utils/honorarios.js`, `src/services/honorarioService.js`
- **Nuevo:** `Seguimiento-proyectos/src/components/HonorariosMes.vue` (contenido de un mes: tabla o tarjetas, con sus acciones y totales)
- **Nuevo:** `Seguimiento-proyectos/test/honorariosAnio.test.js`
- Pruebas de honorarios del frontend que cambian legítimamente porque se retira el selector de mes (`honorariosVista.test.js`, `honorariosAcciones.test.js`): explicar cada cambio en el reporte. Nunca esquivar una prueba moviendo el texto a otro archivo sin decirlo.

Fuera de esta lista, el implementer para y pregunta. `HonorarioFormDialog.vue` y `HonorarioCobroDialog.vue` no deberían cambiar (el formulario ya recibe `periodo`).

## Notas del orquestador

- Decisión del usuario (2026-12-03): vista por año con un `q-expansion-item` por mes y la tabla de ese mes dentro; va como rebanada aparte después de la 66e (ya con commit 5d39f1c).
- No entran: ordenar columnas, exportar a Excel, ayuda de reparto, copiar filas del mes anterior, el nombre técnico del campo en el error.
- Trampas: muchas pruebas de texto fijan `v-if` literales; `q-select` con `emit-value` + `map-options`; `sticky` no sirve dentro de `q-tab-panels`; con búsqueda en `q-table`, `no-data-label` y `no-results-label`; `tabular-nums` solo en cifras.
- Backend: correr `node --test --test-concurrency=1` por archivo y `node soporte-pruebas/verificarPruebas.js`, con el directorio de trabajo en `Backend/` (comprobar que la base sea `delgrow_merge`). Nunca `DROP`/`ALTER`. 0 filas `zz_test_%` al terminar.
- Navegador: el usuario tiene backend (3000) y frontend (9000) en marcha; usarlos, no detenerlos. **Ojo:** el backend corre con nodemon; si no recarga solo tras cambiar el controlador, avisar en el reporte en lugar de reiniciarlo. No correr pruebas del backend mientras se prueba en el navegador. En la base hay una fila del usuario («asd», diciembre 2026): no tocarla. Probar con administrador, administrativo y contador encargado; filas de prueba con concepto `zz_test_…` en varios meses y en otro año, borradas al terminar.

---

## Reporte del implementer

1. **Rebanada completada:** sí (2026-12-03), backend y frontend.
2. **Archivos modificados:** backend `HonorarioModel.js` (`sumarFilas`, `listarDelAnio`; una consulta `BETWEEN AAAA-01-01 AND AAAA-12-01`), `honorarioController.js` (`leerAnio`, `listar` con `anio`), `test/honorarios.test.js` (3 pruebas «listado del año (66f)», año 2031), `verificarPruebas.js` (mínimo de honorarios 30 → 44). Frontend `HonorariosPage.vue` (reescrita), `utils/honorarios.js` (`porCobrarEnCentavos`, `etiquetaTrabajos`, `detalleDeMes`, `mesesAbiertosPorOmision`, `periodoParaAlta`), `honorarioService.js` (`listarAnio`), nuevos `components/HonorariosMes.vue` y `test/honorariosAnio.test.js`. Pruebas existentes ajustadas porque el marcado pasó a `HonorariosMes.vue` o se retiró el selector de mes: `honorariosVista.test.js`, `honorariosAcciones.test.js` y **un aserto de `honorariosFormulario.test.js` (fuera de la lista: «Capturar tiempo» ahora se busca en el componente)**.
3. **Prueba en rojo:** backend, `?anio=2031` respondía 200 sin `anio` y los inválidos 200 en vez de 400; frontend, faltaba `detalleDeMes` (import) y luego 5 pruebas de texto de la página.
4. **Puertas:** backend `honorarios` + `autorizacionMatriz` 84 verdes (matriz sin cambios), `verificarPruebas` OK (1325/1227); frontend lint, Prettier, build verdes, `node --test` 2715/2716 (fallo conocido). Navegador con administrador, administrativo y contador encargado: mes actual abierto en el año en curso y todo cerrado en otro año, «Este año», filtros con «Todo cobrado» y «con los filtros», meses vacíos deshabilitados con `opacity: 1`, año vacío con «Agregar honorario», alta en el último mes abierto, fila movida a otro año salta a ese año con su mes abierto. Sin desborde de 1440 a 320; tablas en paneles con desborde 0 a 1440/1340 (`ANCHO_MINIMO_TABLA` sigue en 1340). nodemon recargó solo. 0 filas `zz_test_%`; la fila «asd» intacta.
5. **Decisiones no cubiertas:** meses vacíos con `disable` + `opacity: 1 !important` en `.q-item.disabled`; `padding: 12px` en `.honorarios-mes`; los 12 paneles se renderizan aunque estén cerrados (sin `lazy`), los vacíos no montan contenido; año vacío (también con filtros) muestra el estado vacío del año; resumen con «Total» y «Por cobrar»; tooltip de «Agregar honorario» menciona el último mes abierto; Prettier avisa en 3 archivos del backend ya sin formato antes (no se reformatearon).
6. **Para la memoria:** trampa: Quasar deshabilita `.q-item` con opacidad 0.6 (forzar `opacity: 1` para el contraste).

## Veredicto del reviewer (vuelta 1)

VEREDICTO: APROBADA (reviewer, 2026-12-03)

- Puertas: `verificarPruebas` OK (110 archivos, 1325/1227), matriz sin cambios; frontend lint, Prettier, build verdes, `node --test` 2715/2716 (fallo conocido). 0 filas `zz_test_%`.
- Criterios comprobados contra el código (alcance de `lectura` en `?anio=`, validación, centavos, meses abiertos, alta, salto de año, filtros, contraste, guarda de última respuesta). Los cambios a pruebas existentes no las debilitan; el de `honorariosFormulario.test.js` es inevitable (el texto pasó al componente) y está declarado.
- Menores: al cerrar el último mes abierto, el alta cae al mes actual o a enero (no al penúltimo abierto); el salto de año y la conservación de meses abiertos solo tienen pruebas de texto (cubiertos en navegador); el mes actual vacío queda en `abiertos` (inocuo).
- Orquestador: vista comprobada en navegador a 1440 como administrador (resumen, meses vacíos, diciembre abierto con su tabla y acciones).
