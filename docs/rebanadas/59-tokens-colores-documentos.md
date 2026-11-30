# 59 — Revisión de UI: tokens y colores del módulo de documentos

- **Riesgo:** bajo
- **Implementa:** opencode (DeepSeek V4.1 Flash Free), con TDD
- **Revisa:** reviewer-ligero (pendiente de asignar)
- **Estado:** aprobada por el reviewer (2026-11-30); navegador pendiente

## Historia

Como persona que usa la app, quiero que el módulo de documentos pinte sus colores con la misma
paleta que el resto de la app, para que un cambio de color institucional llegue a todas las
pantallas y no queden tonos sueltos que se desvíen de la identidad visual.

## Criterios de aceptación

1. `src/modulos/documentos/css/documentos.scss` no tiene hexadecimales sueltos ni canales `rgb`
   numéricos: usa `var(--dg-*)` o variables de Quasar (`$primary`, `rgba($primary, alfa)`). Los
   nueve hexadecimales de las líneas 19, 26, 33, 185, 191, 199, 207, 243 y 253 y los siete
   `rgba(17, 30, 48, …)` de las sombras pasan a la paleta sin cambiar el aspecto de forma
   perceptible.
2. Las vistas de documentos no repiten hexadecimales fuera de los blancos de impresión
   (`AcuseImprimir.vue` y la zona de impresión de `DireccionamientoPage.vue`, incluido el
   `backgroundColor` de `html2canvas`) y del negro de la máscara de `AnimatedContent.vue`. Se
   corrigen `SelectorClienteDialogo.vue:192` (`#fff`) y los respaldos `|| '#111e30'` de la tinta de
   las firmas en `DireccionamientoPage.vue` e `IndexPage.vue`.
3. La prueba de sombras y curva de `test/paletaColores.test.js` recorre también
   `src/modulos/documentos/**` (antes solo `src/components`, `src/pages` y `src/layouts`), así que
   las vistas del módulo tampoco llevan `cubic-bezier()` ni `rgba()` sueltos. El único
   `rgba($info, 0.12)` de `DireccionamientoPage.vue` pasa a `var(--dg-info-fondo)`.
4. No se toca `getPrioridadFondo` (usa clases de Quasar), los blancos de impresión, los estilos de
   `.selector-moderno` de seguimiento, backend, dependencias ni permisos. No se relaja ninguna
   aserción existente ni se corrigen los 5 fallos preexistentes de `node --test`.
5. Oráculos nuevos aditivos en `test/paletaColores.test.js`, cada uno en rojo antes de su cambio
   mínimo. Se crea este documento con el reporte.

## Archivos autorizados

- `Seguimiento-proyectos/test/paletaColores.test.js`
- `Seguimiento-proyectos/src/modulos/documentos/css/documentos.scss`
- `Seguimiento-proyectos/src/modulos/documentos/components/SelectorClienteDialogo.vue`
- `Seguimiento-proyectos/src/modulos/documentos/pages/IndexPage.vue`
- `Seguimiento-proyectos/src/modulos/documentos/pages/DireccionamientoPage.vue`
- `docs/rebanadas/59-tokens-colores-documentos.md`
- `docs/rebanadas/pendientes-revision-ui.md` (marcar la 59 como hecha)
- `MEMORY.md` (solo el orquestador)

Fuera de esta lista, el implementer para y pregunta.

## Reporte

### Qué se cambió

- `src/modulos/documentos/css/documentos.scss`: los nueve hexadecimales sueltos pasan a
  `var(--dg-superficie)` (blancos), `var(--dg-texto)`, `var(--dg-fondo-hover)`, `var(--dg-borde)`,
  `var(--dg-borde-fuerte)` y `var(--dg-texto-tenue)`. Las siete sombras y bordes con
  `rgba(17, 30, 48, …)` usan `rgba($primary, …)` y el halo del punto de estado `rgba(white, 0.8)`,
  así el azul marino sigue a Quasar y no queda ningún color literal en el archivo.
- `src/modulos/documentos/components/SelectorClienteDialogo.vue`: la tarjeta de cliente usa
  `var(--dg-superficie)` en vez de `#fff`.
- `src/modulos/documentos/pages/IndexPage.vue` y `DireccionamientoPage.vue`: la tinta de las firmas
  ya no cae en `'#111e30'`; si `--q-primary` faltara, usa `--dg-texto` de la paleta.
- `DireccionamientoPage.vue`: la banda de contexto pasa de `rgba($info, 0.12)` a
  `var(--dg-info-fondo)` para cumplir la regla de las vistas (sin `rgba()` suelto).
- `test/paletaColores.test.js`: el recorrido de sombras y curva incluye `src/modulos/documentos/`
  de forma recursiva; dos pruebas nuevas (colores de `documentos.scss` y hexadecimales de las
  vistas de documentos, con los blancos de impresión y el negro de la máscara como únicas
  excepciones). También se corrigió el `\s` del `RegExp` existente (en una plantilla de texto
  llegaba como `s`; funcionaba de casualidad).

### Rojo antes del cambio

Las tres pruebas nuevas fallaron contra el árbol anterior: el recorrido extendido por
`rgba($info, 0.12)` de `DireccionamientoPage.vue`, la de `documentos.scss` por los 9 hexadecimales
y 7 canales numéricos, y la de las vistas por `#fff` y los dos `'#111e30'`.

### Puertas

- `node --test` (frontend): **2342 pruebas, 2337 pasan, 5 fallan**, los mismos cinco ajenos de
  siempre (`perfilAuxiliar` ×2, `revisionUiConjunto2` ×2 y `selectorModulos` ×1). `paletaColores`
  pasa 58 de 58.
- `npm run build`: verde. Se comprobó en el CSS compilado que `--dg-superficie`,
  `--dg-texto-tenue`, `--dg-info-fondo`, `--dg-fondo-hover` y `--dg-borde-fuerte` llegan al bundle.
- ESLint sobre las tres vistas tocadas: verde. `npm run lint:check` no se corrió porque formatea en
  sitio (reformatearía el árbol entero); se usó `eslint` directo, como en la 57/58.
- Prettier: `documentos.scss`, `SelectorClienteDialogo.vue`, `IndexPage.vue` y
  `DireccionamientoPage.vue` verdes (las dos vistas se formatearon después de la revisión; estaban
  verdes en `HEAD` y el cambio las había desalineado). `paletaColores.test.js` ya estaba rojo en
  `HEAD` (comprobado con `git show HEAD:…`), así que no se reformateó.
- Navegador: **pendiente**. Los servidores están arriba (3000/9000), pero no hay credenciales de
  prueba a mano y no se crearon cuentas `zz_test_` para no tocar datos sin necesidad. Los cambios
  son sustitución de valores por tokens (blanco = blanco, `#dcdfe4` ≈ `--dg-borde`, etc.); la
  comprobación visual queda para quien tenga la sesión.

### Decisiones no cubiertas

- El borde en hover de los selectores pasa de `#94a3b8` a `--dg-borde-fuerte` (`#c9d4e0`): es el
  papel «borde fuerte» de la paleta y el único que existe para ese estado; el resalte es algo más
  suave que antes.
- `--dg-texto-tenue` sustituye a `#616161` en la etiqueta y el icono del selector; es un gris
  azulado de la paleta que mantiene 4.5:1 sobre blanco.
- No se tocó `getPrioridadFondo` (usa clases de Quasar), ni los blancos de impresión, ni el
  `cubic-bezier` del `.scss` (no entra en el bloque de sombras/curva de las vistas).


## Veredicto del reviewer (vuelta 1)

VEREDICTO: APROBADA. Las tres pruebas nuevas fallan contra HEAD y pasan con el cambio; `paletaColores` 58/58 y total 2342 (2337 pasan, los 5 fallos preexistentes idénticos). Todos los `--dg-*` usados existen en `$dg-colores`; `npm run build` verde y las variables confirmadas en el CSS compilado. Solo se tocaron los 7 archivos autorizados y no se relajó ninguna aserción; las excepciones de impresión y `#000` son razonables. Observó que `IndexPage.vue` y `DireccionamientoPage.vue` sí estaban verdes en Prettier y el cambio las dejó fuera de formato: se formatearon y las puertas volvieron a verde (65/65 en las dos suites tocadas y build OK). Queda pendiente la comprobación en navegador (sin credenciales a mano).
