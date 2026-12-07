# 88 — Honorarios: filtro de encargado con búsqueda y tabla desde 1280 px

- **Riesgo:** bajo (ajustes de interfaz que copian patrones existentes)
- **Implementa:** Claude (`implementer`, Sonnet)
- **Revisa:** Claude (`reviewer-ligero`, Haiku)
- **Estado:** refinada

## Historia

Como persona que revisa honorarios en una laptop, quiero buscar al encargado en el filtro y ver la tabla completa a 1280 px, para comparar columnas sin bajar tarjeta por tarjeta.

Menores de la crítica de diseño de Honorarios (2026-12-07). **Decisión del usuario:** compactar columnas (mismas 9 columnas), no ocultar ninguna.

## Criterios de aceptación

1. **Filtro «Encargado» con búsqueda** (`HonorariosPage.vue`): el `q-select` del filtro permite escribir para buscar, con el mismo patrón que el campo «Encargado» del formulario (`use-input`, `@filter` con `filtrarEncargados` o equivalente: sin acentos ni mayúsculas, `input-debounce`, `fill-input`/`hide-selected` como allá, mensaje «Sin coincidencias» en `no-option`). «Todos» sigue siendo una opción y el valor por omisión. El filtro conserva su `label for`, tooltip y comportamiento (la persona elegida sin filas en el año sigue en la lista con su nombre).
2. **Tabla desde 1280 px** (`HonorariosMes.vue` y `ANCHO_MINIMO_TABLA` de `HonorariosPage.vue`):
   - Se compactan las columnas sin quitar ninguna: menos relleno horizontal en las celdas; «Encargado» y «Cliente y concepto» con ancho máximo, recorte con «…» (`ellipsis`) y `q-tooltip` con el texto completo; el chip «Cobrado el DD-MM-AAAA» puede partirse en dos líneas («Cobrado el» / fecha) en lugar de ensanchar la columna.
   - `ANCHO_MINIMO_TABLA` baja al menor valor en que la tabla cabe sin desbordar con el dock de escritorio, y **a 1280 px de ventana se ve la tabla**.
   - Medir en navegador real que `scrollWidth - clientWidth` de `.q-table__middle.scroll` (y de la página) sea 0 a 1440, 1280 y en el ancho mínimo elegido; por debajo siguen las tarjetas como hoy (1024, 768, 375, 320 sin desborde).
   - Las cifras siguen alineadas a la derecha y legibles (sin `tabular-nums`, rebanada 86); la fila resaltada (85) y la etiqueta «Por cobrar» (84) siguen igual.
3. Prueba que lo fije (filtro con `use-input`/`@filter` y búsqueda sin acentos si la función es pura; nuevo valor de `ANCHO_MINIMO_TABLA`; columnas con recorte y tooltip). Sin aflojar pruebas existentes.
4. Nada más cambia (backend, diálogos, lógica de filtros, otras vistas).

## Archivos autorizados

- `Seguimiento-proyectos/src/pages/HonorariosPage.vue`
- `Seguimiento-proyectos/src/components/HonorariosMes.vue`
- `Seguimiento-proyectos/src/utils/honorarios.js` (solo si conviene reutilizar o extraer la función de búsqueda del formulario; si está dentro de `HonorarioFormDialog.vue`, se puede mover aquí y el formulario la importa — en ese caso también queda autorizado `HonorarioFormDialog.vue`, solo para cambiar esa importación)
- `Seguimiento-proyectos/test/honorariosAnio.test.js`, `honorariosVista.test.js`, `honorariosAcciones.test.js`, `honorariosFormulario.test.js`
- este archivo (solo la sección «Reporte del implementer»)

## Notas del orquestador

- Para medir en navegador ya hay un frontend en `http://localhost:9000` y backend en 3000 (de otra sesión; no los cierres ni arranques otros). Entra con `admin_seed@prueba.local` (credencial en el seed del backend) si no hay sesión. Si necesitas filas, créalas por la API con concepto `zz_test_…` y bórralas al terminar (0 filas `zz_test_%`). Con el panel del navegador oculto los clics y el foco fallan: mide con `javascript_tool`.
- Puertas en `Seguimiento-proyectos/`: `npm run lint:check`, `npx prettier --check --end-of-line auto <archivos tocados>`, `npm run build`, `node --test`.
- No usar `git stash`; editar `.vue` con Edit; no dejar procesos en segundo plano; no tocar `MEMORY.md`; no hacer commit.
- No entra: el icono del calendario (rebanada 89).

---

## Reporte del implementer

1. Rebanada completada: filtro «Encargado» con búsqueda (sin acentos ni mayúsculas, «Sin coincidencias») y tabla compactada; `ANCHO_MINIMO_TABLA` baja de 1340 a 1260.
2. Archivos modificados: `src/utils/honorarios.js` (nueva `filtrarOpcionesPorTexto`), `src/pages/HonorariosPage.vue`, `src/components/HonorariosMes.vue`, `test/honorariosAnio.test.js`. No se tocó `HonorarioFormDialog.vue`.
3. Prueba en rojo: describe «rebanada 88» en `honorariosAnio.test.js` (4 pruebas) fallaron por aserto: la función provisional no filtraba, el select no tenía `use-input`/`@filter`/`no-option`, `ANCHO_MINIMO_TABLA` valía 1340 y las celdas no tenían recorte ni tooltip.
4. Puertas: lint:check verde; prettier --check --end-of-line auto verde (4 archivos); build verde; `node --test` 2866 pass / 0 fail. Navegador (localhost:9000, admin, 2 filas zz_test_ con montos de 7 dígitos, ya borradas; 0 `zz_test_`): `scrollWidth - clientWidth` de la tabla y de la página = 0 a 1440, 1280 y 1260; con tabla el desborde es 9 px a 1240 y 0 a 1250 (mínimo medido ~1250, se dejó 1260 por margen); a 1259, 1024, 768, 375 y 320 salen tarjetas sin desborde. El input del filtro es un `INPUT` con «Todos» relleno. No se probó a mano el chip en dos líneas ni la escritura en el filtro (clics no fiables); el chip lleva `max-width: 110px` con `white-space: normal`.
5. Decisiones: la función de búsqueda es nueva en `honorarios.js` (la del formulario solo pasa a minúsculas, no quita acentos, y no se modificó). Celdas: ya había relleno de 10 px (rebanada anterior); se agregó recorte (`honorarios-mes__recorte`) con tooltip en encargado, cliente, concepto y caso; cliente máx. 260 px, encargado 140 px.
6. Para la memoria: la tabla de honorarios mide ~1250 px de ancho útil con montos de 7 dígitos; `ANCHO_MINIMO_TABLA = 1260`. La tabla no se renderiza bajo ese ancho, así que para medir más abajo hay que bajar la constante temporalmente.

### Vuelta 2

- `HonorariosMes.vue`: el límite de ancho también va en el bloque que recorta (`.honorarios-mes__celda-cliente .honorarios-mes__recorte` 240 px y `.honorarios-mes__celda-encargado .honorarios-mes__recorte` 120 px); `.honorarios-mes__linea .honorarios-mes__recorte` con `min-width: 0` para el «Caso:».
- `honorariosAnio.test.js`: aserciones de esas tres reglas (en rojo antes del CSS) y `ANCHO_MINIMO_TABLA` acotado a 1240-1280.
- Navegador (fila zz_test_ con cliente y concepto largos, ya borrada; 0 `zz_test_`): a 1280 y 1260 desborde 0 en `.q-table__middle`; bloques recortados de 240 px con scrollWidth 478 y 649 y `text-overflow: ellipsis`.
- Puertas: lint, prettier, build y `node --test` verdes.

## Veredicto del reviewer (vuelta 1)

VEREDICTO: CAMBIOS NECESARIOS (reviewer-ligero, Haiku). El `max-width` estaba solo en el `td` (con `table-layout: auto` la especificación no garantiza el recorte), el span «Caso:» dentro de una línea flex no se recortaba y ninguna prueba fijaba el límite. El orquestador midió que en Chromium sí recortaba (celda 260, «…» visible, desborde 0), pero se pidió hacerlo robusto.

## Veredicto del reviewer (vuelta 2)

VEREDICTO: APROBADA (reviewer-ligero, Haiku). Límite de ancho también en el bloque que recorta (240/120 px), `min-width: 0` en «Caso:», tres aserciones que fallan sin el cambio; puertas en verde (2875 pruebas).

## Cierre del orquestador (2026-12-07)

- Navegador a 1280 (admin_seed): se ve la tabla (no tarjetas) con desborde 0. El filtro «Encargado» encuentra «contador_seed» al escribir «CONTADÓR» y muestra «Sin coincidencias» con «qqq». Un concepto muy largo se corta con «…» sin ensanchar la tabla. Filas `zz_test_` borradas (0).
