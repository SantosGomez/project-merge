# 69 — Estilo del diálogo «Detalle del documento» en Direccionamiento

- **Riesgo:** bajo (solo plantilla y estilos del diálogo; sin lógica, datos ni rutas)
- **Implementa:** Claude (`implementer`, sonnet)
- **Revisa:** Claude (`reviewer-ligero`)
- **Estado:** aprobada y probada en navegador (2026-12-03, sin commit; el usuario aprobó las 5 propuestas, los cambios de texto y el ajuste de la prueba de la 47)

## Historia

Como recepcionista, al abrir el detalle de un documento en Direccionamiento quiero una ficha ordenada y legible en escritorio y celular, con el mismo estilo que el acuse de recepción (rebanada 68), para entender de un vistazo qué es, cuándo llegó y a quién se entregó.

## Problemas vistos en navegador (2026-12-03)

- 1280 px: el valor de «Observaciones» se monta encima de su etiqueta (`q-item-section side` sin ancho).
- 375 px: lo mismo con «Cliente»; la ✕ baja a otra línea bajo el título; etiquetas partidas en tres líneas.
- Encabezado gris redondeado dentro de la tarjeta (`q-pa-sm` + `.cabecera-detalle` con `$secondary-white-alternative`); prioridad cruda («ALTA») sin chip; `text-grey-8/9`, `color="grey-8"`; 13 filas iguales con datos de entrega mezclados con los de recepción; el encabezado y el botón se van al desplazar.

## Alcance

Solo el `q-dialog` con `v-model="mostrarDetalle"` de `Seguimiento-proyectos/src/modulos/documentos/pages/DireccionamientoPage.vue` (comentario `<!-- Diálogo de Detalle del Documento -->`, que se conserva tal cual porque las pruebas lo usan como marca) y sus estilos (`.dialogo-detalle`, `.cabecera-detalle`, `.texto-observacion`). Referencia visual: el diálogo del acuse en `pages/IndexPage.vue` (rebanada 68: `.encabezado-acuse`, `.banda-acuse`, `.rejilla-acuse`, `.campo-acuse`, `.titulo-seccion-acuse`, `.cuerpo-acuse`, `.acciones-acuse`) y `src/components/CasoDetalleDialog.vue` (bloques de texto con scroll de 120 px). Las clases nuevas van en el `<style>` de `DireccionamientoPage.vue` con nombres propios (no se toca `IndexPage.vue`).

## Criterios de aceptación

1. **Encabezado claro y fijo:** sin la banda gris ni el `q-pa-sm` de la tarjeta. Icono `description` en círculo `dg-fondo-seleccion` con color `dg-acento`, título «Detalle del documento» (sentence case) en `dg-texto`, ✕ con su tooltip y `aria-label` actuales que nunca baja de línea (título con `min-width: 0` y recorte o salto propio; la ✕ `flex: none`). Separador inferior `dg-borde`, tarjeta con `border-radius: 12px`, ancho 560 px y `max-width: 95vw`. La tarjeta es columna flex con `max-height: 85vh`: encabezado y acciones fijos, solo el cuerpo con `overflow-y: auto` y `overscroll-behavior: contain`. Acciones con separador superior `dg-borde`; «Cerrar» sin `color="grey-8"` (color de la paleta).
2. **Banda del folio:** fondo `dg-fondo-seleccion`, borde 1 px `dg-acento`, radio 8 px; etiqueta «Folio» en `dg-texto-tenue`, folio grande en `dg-acento` con `tabular-nums`. A la derecha (debajo en ≤599 px) un chip de situación con las mismas clases e iconos que la celda `#body-cell-situacion` de la tabla: con `fechaEntrega`, `chip-doc chip-doc--completado` + `task_alt` + «Entregado el {formatearFechaHora(fechaEntrega)}»; sin ella, `chip-doc chip-doc--en-proceso` + `inventory_2` + «Por entregar».
3. **Secciones** con título pequeño en `dg-texto-tenue`, separador `dg-borde` entre secciones y campos con icono (`q-icon`, `aria-hidden`), etiqueta arriba (`dg-texto-tenue`, **sin dos puntos**) y valor debajo (`dg-texto`, `overflow-wrap: anywhere`). Rejilla de dos columnas en escritorio y una en ≤599 px. Mismos campos y mismas condiciones `v-if` que hoy:
   - «Documento»: Cliente, Tipo de documento, Prioridad, Periodo, Fecha límite (solo sin `fechaEntrega`).
   - «Recepción»: Recibido por (solo sin `fechaEntrega`), Recepción (`formatearFechaHora(fechaRecepcion)`).
   - «Entrega al contador» (sección entera solo con `fechaEntrega`): Estado actual (`estiloDeEstadoDocumento(estado).etiqueta`), Contador que recibió (`|| 'Sin contador'`), Entregado el, Entregado por (`|| '—'`).
4. **Prioridad como chip:** `q-chip` con `estiloDePrioridadDocumento(documentoSeleccionado.prioridad).chip` y el texto de `etiquetaDePrioridad(documentoSeleccionado.prioridad)` (`composables/etiquetaPrioridad.js`; importarlo) → «Alta» en vez de «ALTA». La tabla no cambia.
5. **Textos largos:** «Observación de la entrega» (si hay `comentarios`) y «Observaciones» (si hay `observaciones`) como bloques a todo el ancho al final, cada uno con icono, etiqueta arriba y texto en un recuadro `dg-fondo-panel` con borde `dg-borde`, `white-space: pre-wrap`, `overflow-wrap: anywhere`, `max-height: 120px` y `overflow-y: auto`. Nada se monta sobre su etiqueta en ningún ancho.
6. **Paleta:** en el diálogo y sus estilos ya no quedan `text-grey-*`, `color="grey-8"`, `color="primary"`, `$secondary-white-alternative` ni otro `$` fuera de `$dg-colores`/`var(--dg-*)`. `.texto-observacion` y `.cabecera-detalle` se quitan si ya nadie los usa.
7. **Textos:** título «Detalle del documento»; etiquetas sin dos puntos («Folio», «Cliente», «Tipo de documento», «Prioridad», «Estado actual», «Contador que recibió», «Entregado el», «Entregado por», «Observación de la entrega», «Recibido por», «Recepción», «Fecha límite», «Periodo», «Observaciones»); títulos de sección «Documento», «Recepción», «Entrega al contador». Nada más cambia de texto.
8. **Sin cambios de lógica:** `verDetalle`, `documentoSeleccionado`, el `aria-label` del diálogo y las transiciones quedan igual; en el `<script>` solo se agrega el import de `etiquetaDePrioridad`.

## Pruebas

- Nueva `pages/DireccionamientoPage.detalleEstilo.test.js` con pruebas de texto sobre el bloque del diálogo que fallen hoy (encabezado sin `cabecera-detalle`/`text-grey`, secciones, chip de prioridad con `etiquetaDePrioridad`, chip de situación, bloques de texto con `max-height: 120px`, cuerpo con scroll propio, sin `$secondary-white-alternative`).
- **Ajuste aprobado por el usuario:** en `DireccionamientoPage.entregados.test.js` («detalle de una entrega», líneas ~154-156) los asertos `/Entregado el:/`, `/Entregado por:/` y `/Observación de la entrega:/` pasan a exigir las etiquetas sin dos puntos (p. ej. `/>\s*Entregado el\s*</`). El resto de esa prueba (campos `documentoSeleccionado.fechaEntrega`, `entregadoPor`, `comentarios`, marca del comentario) no cambia. Ninguna otra prueba existente se edita.

## Archivos autorizados

- `Seguimiento-proyectos/src/modulos/documentos/pages/DireccionamientoPage.vue` (solo el diálogo de detalle, sus estilos y el import)
- `Seguimiento-proyectos/src/modulos/documentos/pages/DireccionamientoPage.detalleEstilo.test.js` (nuevo)
- `Seguimiento-proyectos/src/modulos/documentos/pages/DireccionamientoPage.entregados.test.js` (solo los tres asertos de etiquetas)

Fuera de esta lista, el implementer para y pregunta.

## Notas del orquestador

- No entra: el diálogo de entrega al contador, la pestaña del cliente, la tabla, la relación imprimible ni el formato del periodo.
- Puertas: `npm run lint:check`, `npx prettier --check` de los archivos tocados, `npm run build`, `node --test` en `Seguimiento-proyectos/` (`test/selectorModulos.test.js` ya fallaba antes por un archivo ajeno). La prueba en navegador la hace el orquestador.
- No dejar procesos en segundo plano, no tocar `MEMORY.md`, no hacer commit.

## Reporte del implementer

- **Archivos:** `DireccionamientoPage.vue` (diálogo de detalle, sus estilos y el import de `etiquetaDePrioridad`), `DireccionamientoPage.detalleEstilo.test.js` (nuevo, 8 pruebas) y `DireccionamientoPage.entregados.test.js` (solo los tres asertos de etiquetas sin dos puntos).
- **Rojo visto:** las 8 pruebas nuevas y el aserto ajustado de la 47 fallaron por el aserto antes del cambio; ahora pasan.
- **Puertas:** `lint:check` verde; `prettier --check` de los tres archivos verde; `npm run build` verde; `node --test` 2773 pasan y 1 falla (`test/selectorModulos.test.js`, previa y ajena).
- **Decisiones no cubiertas:** el tarjeta ya no lleva `q-pa-sm`; separadores entre secciones con `q-separator` coloreado `--dg-borde`; iconos por campo elegidos por mí (business, article, flag, event, schedule, person, move_to_inbox, sync_alt, badge, task_alt, comment, notes); «Cerrar» y ✕ en `dg-texto-tenue`. Sin probar en navegador (lo hace el orquestador).

## Veredicto del reviewer-ligero (vuelta 1)

VEREDICTO: APROBADO. Lint, prettier y `node --test` en verde salvo `test/selectorModulos.test.js` (falla previa ajena). Las 8 pruebas nuevas fallan contra el `DireccionamientoPage.vue` de HEAD y los tres asertos ajustados de la 47 también.

Opcionales (no bloquean):
- La sección «Recepción» y el campo «Recepción» se llaman igual.
- La tabla decide la situación por `situacion === 'entregado'` y el diálogo por `fechaEntrega` (lo pide la spec; hoy coinciden).
- Separadores con `background-color` sobre `q-separator` (visto bien en navegador).

## Prueba en navegador (orquestador)

Recepcionista `zz_test_` en 9000; el diálogo se abrió fijando `documentoSeleccionado`/`mostrarDetalle` desde la consola (sin escribir nada). 1280×800 con entrega: encabezado y botones fijos, cuerpo con scroll propio, desborde 0, bloques de observaciones sin montarse sobre su etiqueta. 320×700 sin entrega: chip «Por entregar», una columna, la ✕ en la línea del título, desborde 0. Sin errores en consola. Cuenta borrada: 0 filas `zz_test_%`.
