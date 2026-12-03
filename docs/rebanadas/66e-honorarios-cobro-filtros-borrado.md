# 66e — Honorarios: marcar cobrado, filtros y borrado

- **Riesgo:** medio (filtros, diálogos con validación y borrado; solo frontend)
- **Implementa:** Claude (Sonnet, `implementer`)
- **Revisa:** Claude (`reviewer`)
- **Estado:** refinada (2026-12-03)

## Léelo primero

`AGENTS.md`, `MEMORY.md`, `docs/rebanadas/66-honorarios-propuesta.md` (decisiones y reportes de 66a-66d), `Seguimiento-proyectos/src/pages/HonorariosPage.vue`, `components/HonorarioFormDialog.vue`, `utils/honorarios.js`, `services/honorarioService.js` y sus pruebas (`test/honorariosVista.test.js`, `test/honorariosFormulario.test.js`).

## Historia

Como persona con acceso total a «Honorarios», quiero marcar una fila como cobrada sin abrir todo el formulario, filtrar el mes por encargado y por cobro, y borrar una fila con confirmación, para llevar el control del mes sin pasos de más.

## Criterios de aceptación

### Marcar cobrado (solo nivel `edicion`)

1. Una fila «Por cobrar» ofrece la acción **«Marcar cobrado»**. Abre un diálogo pequeño que nombra la fila (cliente · concepto y monto) con un campo «Fecha de cobro» en `DD-MM-AAAA` (con calendario `q-date`, igual que en `HonorarioFormDialog.vue`), que empieza con la fecha de hoy (hora local, nunca `new Date('AAAA-MM-DD')`).
2. Al confirmar envía `PATCH /honorarios/:id` con **solo** `{ fecha_cobro: 'AAAA-MM-DD' }` (`fechaADominioBackend`), avisa «Marcado como cobrado.» y vuelve a leer el mes. Fecha inválida o vacía: error bajo el campo y no se envía nada. Error del backend: se muestra dentro del diálogo con reintento (`ErrorState`), sin cerrarlo.
3. Una fila ya cobrada no ofrece «Marcar cobrado» (cambiar o quitar la fecha sigue siendo desde «Editar»).
4. El contador con nivel `lectura` no ve la acción (solo «Capturar tiempo» en sus filas, como hoy).
5. Bandera de reentrada: doble clic en «Marcar cobrado» del diálogo envía una sola petición.

### Filtros (todas las personas que entran a la vista)

6. Arriba de la lista, junto al selector de mes, dos filtros:
   - **Encargado** (solo nivel `edicion`; el contador con `lectura` ya solo ve lo suyo): «Todos» más las personas encargadas que aparecen en las filas del mes cargado, con «Tú» para la sesión. Se arma en el frontend, sin ruta nueva.
   - **Cobro**: «Todos», «Por cobrar», «Cobrados».
7. Los filtros se aplican en el frontend sobre las filas cargadas, en la tabla y en las tarjetas, y **se conservan al cambiar de mes**. Si el encargado elegido no tiene filas en el mes nuevo, la lista queda vacía con el texto de filtros (no se borra el filtro solo).
8. Con algún filtro activo, la fila/tarjeta de totales suma **solo las filas visibles**, calculado en centavos enteros (`montoACentavos`/`centavosAMonto`, nunca flotante) y en minutos, y su título dice «Totales de {Mes Año} con los filtros». Sin filtros se siguen usando los totales del servidor.
9. Con filtros activos y sin filas visibles: «Ningún honorario de {mes} coincide con los filtros.» y un botón **«Quitar filtros»**. Sin filtros, el texto vacío de hoy.
10. Los filtros son `q-select` con `emit-value` y `map-options`, `label for`, tooltip donde aporte y estilos del menú fuera de `<style scoped>`; en celular ocupan el ancho y no desbordan.

### Borrar (solo nivel `edicion`)

11. Cada fila ofrece **«Borrar»**. Abre una confirmación (`q-dialog` con `dialogo-entra`/`dialogo-sale`, 220 ms) que nombra la fila (cliente · concepto, mes y monto) y dice que **no se puede deshacer**. Botones «Cancelar» (con el foco al abrir) y «Borrar» en `dg-error`.
12. Al confirmar envía `DELETE /honorarios/:id` (función `borrar` nueva en `honorarioService.js`, misma forma que las demás: valida la respuesta y lanza `crearErrorInesperado` si no viene `mensaje`), avisa «Fila borrada.» y vuelve a leer el mes. Si falla, el error se muestra dentro de la confirmación con reintento y no se cierra. Bandera de reentrada.

### Acciones de la fila y diseño

13. **Tabla (≥1340 px):** la columna «Acciones» no se ensancha: se queda el botón redondo «Editar» y se agrega un botón redondo `more_vert` («Más acciones», con `aria-label` que nombra la fila y tooltip) que abre un `q-menu` con «Marcar cobrado» (si aplica) y «Borrar». Comprobar `scrollWidth - clientWidth` de `.q-table__middle.scroll` = 0 a 1440 y 1340.
14. **Tarjetas (<1340 px):** en `q-card-actions` van los botones con texto «Editar», «Marcar cobrado» (si aplica) y «Borrar» (este en `dg-error`, `flat`); en 320 px se acomodan sin desbordar (pueden pasar a otra línea).
15. Todo botón con `.control-touch` y `.boton-presionable`, tooltip y `aria-label` que nombra la fila. Colores solo de la paleta. Textos en tú y en español.

## Archivos autorizados

- `Seguimiento-proyectos/src/pages/HonorariosPage.vue`
- `Seguimiento-proyectos/src/utils/honorarios.js` (funciones puras: filtrar filas, opciones del filtro de encargado, totales de las filas visibles en centavos, si una fila admite «Marcar cobrado», fecha de hoy en `DD-MM-AAAA`)
- `Seguimiento-proyectos/src/services/honorarioService.js` (`borrar`)
- **Nuevo:** `Seguimiento-proyectos/src/components/HonorarioCobroDialog.vue` (diálogo de «Marcar cobrado»; la confirmación de borrado puede vivir en la página)
- **Nuevo:** `Seguimiento-proyectos/test/honorariosAcciones.test.js`
- Pruebas existentes de honorarios del frontend, solo si una cambia legítimamente por esta rebanada (explicar cuál y por qué en el reporte).

Fuera de esta lista, el implementer para y pregunta. **El backend no se toca** (ya tiene `DELETE /honorarios/:id` y `PATCH` con `fecha_cobro` probados en `Backend/test/honorarios.test.js`).

## Notas del orquestador

- Decisión del usuario (2026-12-03): 66e y después 66f (vista por año con un `q-expansion-item` por mes) **por separado**. Esta rebanada no cambia el selector de mes ni pide datos por año.
- No entran aquí: ordenar columnas, resumen de cobrado/por cobrar arriba, exportar a Excel, ayuda de reparto, copiar filas del mes anterior, el nombre técnico del campo en el mensaje de error.
- El servidor ya decide qué filas ve cada quien; los filtros son solo de presentación.
- Trampas: muchas pruebas de texto fijan `v-if` literales en esta página (revisar `honorariosVista.test.js` antes de cambiar la plantilla); `q-select` necesita `emit-value` + `map-options`; con búsqueda/filtro en `q-table` poner `no-data-label` y `no-results-label`.
- Navegador: el usuario ya tiene en marcha el backend (3000) y el frontend (9000); usarlos y **no** detenerlos (si `preview_start` asigna otro puerto, cerrarlo y entrar a `http://localhost:9000`). Probar con administrador, administrativo y contador encargado, a 1440, 1340, 1024, 768, 375 y 320. Filas de prueba con concepto `zz_test_…`, borradas al terminar (0 filas `zz_test_%`). No correr pruebas del backend mientras se prueba en el navegador.

---

## Reporte del implementer

1. **Rebanada completada:** sí (2026-12-03). Marcar cobrado, filtros de encargado y cobro, y borrado con confirmación, en tabla (≥1340) y tarjetas (<1340). Backend sin cambios.
2. **Archivos modificados:** `pages/HonorariosPage.vue`; `utils/honorarios.js` (`fechaDeHoy`, `admiteMarcarCobrado`, `filtrarFilas`, `hayFiltrosActivos`, `opcionesDeEncargado`, `totalesDeFilas` en centavos); `services/honorarioService.js` (`borrar`); nuevos `components/HonorarioCobroDialog.vue` y `test/honorariosAcciones.test.js`. Ninguna prueba existente cambió.
3. **Prueba en rojo:** `honorariosAcciones.test.js` falló por falta del export `admiteMarcarCobrado`; después, el bloque de texto de la página y del diálogo, hasta escribirlos.
4. **Puertas:** lint, Prettier (5 archivos) y build verdes; `node --test` 2696/2697 (fallo conocido de `selectorModulos`); 83 pruebas de honorarios verdes. Navegador con administrador, administrativo y contador encargado: marcar cobrado (fecha inválida no envía), filtros con totales «con los filtros» y conservados al cambiar de mes, «Quitar filtros», borrar con foco en «Cancelar»; contador solo con filtro «Cobro» y «Capturar tiempo». Desborde 0 a 1440/1340/1024/768/375/320. No probado en navegador: error del backend dentro de los diálogos y doble clic (cubierto por bandera de reentrada y prueba de texto). 0 filas `zz_test_%`.
5. **Decisiones no cubiertas:** «Todos» del filtro de encargado = `'todos'`; el encargado elegido que no aparece en el mes nuevo se agrega a las opciones con su nombre recordado; vacío de la tabla en el slot `#no-data` (se conservan `no-data-label` y `no-results-label`); confirmación de borrado en la página; sin filas visibles no se muestran totales; el tooltip de los filtros queda sobre la primera opción con el menú abierto (cosmético).
6. **Para la memoria:** filtros solo de frontend y se conservan al cambiar de mes; marcar cobrado manda solo `fecha_cobro`; trampa `vue/no-side-effects-in-computed-properties`.

## Veredicto del reviewer (vuelta 1)

VEREDICTO: APROBADA (reviewer, 2026-12-03)

- Puertas: lint, Prettier, build verdes; `node --test` 2696/2697 (fallo conocido de `selectorModulos`); 83 de honorarios verdes.
- Criterios 1-15 comprobados contra el código. Sin hallazgos bloqueantes.
- Menores: las pruebas de texto de la página son laxas (`/Borrar/` pasaría con un comentario) y no hay prueba de comportamiento del cableado ni de los diálogos (limitación habitual de los `.vue`); tooltip de los filtros sobre la primera opción con el menú abierto; `nombresDeEncargados` es un objeto plano mutado desde un `watch` (un `Map`/`ref` sería más claro).
- El reviewer no probó en navegador: se apoya en el del implementer.

## Ajuste pedido por el usuario (2026-12-03, orquestador)

- En la tabla, sin menú `more_vert`: las tres acciones a la vista como botones redondos de solo icono (`edit`, `check_circle` en `primary`, `delete` en `dg-error`), cada uno con tooltip y `aria-label` que nombra la fila. En filas ya cobradas va un hueco de 44 px (`.honorarios-page__hueco-accion`) para que «Borrar» quede alineado. Las tarjetas (<1340) conservan sus botones con texto.
- Prueba en `honorariosAcciones.test.js` (en rojo con el menú: `more_vert` presente). Lint, Prettier, build verdes; `node --test` 2696/2697 (fallo conocido). Navegador como administrador: desborde 0 a 1440 y 1340, también con chip «Cobrado el …» y cliente largo.
