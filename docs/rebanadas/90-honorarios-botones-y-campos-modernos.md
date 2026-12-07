# Rebanada 90 — Honorarios: botones y campos más modernos

Riesgo: bajo (solo estilos y atributos visuales; sin cambios de lógica ni de datos). Revisión: `reviewer-ligero`.

## Pedido aprobado por el usuario

1. **Selector de año en píldora**: las flechas ‹ › y el año en un solo control redondeado (fondo suave, borde sutil, flechas sin borde). «Este año» queda fuera de la píldora.
2. **Acciones de fila tonales**: Editar/Capturar tiempo, Marcar cobrado y Borrar como botones redondos con fondo suave de color (azul suave, verde suave, rojo suave) que se intensifica al pasar el ratón.
3. **Botones principales**: «Agregar honorario», «Guardar», «Cancelar» (formulario y diálogo de cobro, y los botones de las confirmaciones de Honorarios) con radio de 10 px igual a los campos, sombra tenue y hover; «Cancelar» y secundarios en estilo tonal.
4. **Pulir campos del formulario**: icono en Año, Concepto y los demás campos sin icono; prefijo `$` en los montos; espacio parejo entre la ayuda de un campo y el siguiente.

Alcance: **clases globales en `src/css/app.scss`**, reutilizables, pero por ahora solo se usan en las vistas de Honorarios (`HonorariosPage.vue`, `HonorariosMes.vue`, `HonorarioFormDialog.vue`, `HonorarioCobroDialog.vue`). Las demás vistas no cambian.

## Reglas

- Colores solo de `$dg-colores` (`var(--dg-*)`); ningún hexadecimal suelto. Si un par texto/fondo es nuevo, va a `test/paletaColores.test.js`.
- Movimiento: `$curva-salida`, ≤160 ms, solo `transform`, `box-shadow`, `background-color`; hover solo con `(hover: hover) and (pointer: fine)`; `prefers-reduced-motion` sin transiciones. Se conserva `.boton-presionable` (escala 0.97).
- Se conservan `control-touch` (44 px), `aria-label`, tooltips y textos. Sin cambios de comportamiento.
- La tabla sigue sin desbordar a 1440/1280/1260 (y móvil 375/320 en la página).

## Reporte del implementer

**Archivos:** `src/css/app.scss`, `src/pages/HonorariosPage.vue`, `src/components/HonorariosMes.vue`, `HonorarioFormDialog.vue`, `HonorarioCobroDialog.vue`, `test/paletaColores.test.js` (3 pares nuevos), `test/honorariosBotonesModernos.test.js` (nuevo, 9 pruebas). Sin backend ni otras vistas.

**Clases globales (app.scss, tras `.boton-presionable`; todas con `transform 120ms` y 150 ms, hover solo con ratón, y en el bloque de movimiento reducido):**
- `.boton-moderno`: botón sólido, radio 10 px, `--dg-sombra-campo` y hover `--dg-sombra-campo-hover`.
- `.boton-tonal`: secundario, fondo `--dg-neutro-fondo`, texto `--dg-texto`, hover a `--dg-borde`.
- `.accion-tonal` + `--info` / `--exito` / `--error`: acción de fila, fondo suave y color del icono; hover con borde interior (`info-borde`, `exito-borde`, `error`). Redondo o con texto (radio 10 px).
- `.selector-pildora`: contenedor 999 px, `--dg-fondo-panel`, borde `--dg-borde`, sombra de campo.

**Uso:** píldora solo flecha–año–flecha (el `role="group"`/aria y `aria-live` del año se conservan; las flechas son `flat round`, con sus `:disable`); «Este año», «Quitar filtros», «Cancelar» y «Seguir editando» tonales; «Agregar honorario» (2), «Borrar», «Guardar», «Marcar cobrado» y «Descartar» modernos; acciones de fila (tabla y tarjetas): Editar/Capturar tiempo info, Marcar cobrado éxito, Borrar error (sin `color`, para que el `text-*` de Quasar no pise el color; mismo ancho de 44 px, el hueco no cambia). El botón «Por cobrar» del resumen y el del calendario no se tocaron.

**Campos:** iconos prepend en Año (`calendar_today`), Concepto (`description`), Total (`request_quote`), participaciones (`badge`, `groups`, `person`), horas (`timer`), minutos (`hourglass_bottom`), Fecha de cobro del formulario y del diálogo de cobro (`paid`). Los montos YA tenían `prefix="$"` (no hizo falta tocar `formatearMontoEnCampo`/`montoParaApi`).

**Causa del hueco desigual:** Quasar reserva 20 px de `q-field__bottom` (en flujo) cuando el campo recibe `:error` distinto de null (`shouldRenderBottom`). Todos los campos pasan `:error`, salvo «Mes», que no: por eso Mes→Año quedaba pegado y los demás dejaban 20 px extra. Solución: `:error="false"` en el selector de Mes, así todos reservan el mismo espacio y los mensajes de error siguen teniendo su sitio. No se tocó CSS del formulario.

**Prueba en rojo:** `honorariosBotonesModernos.test.js` falló al principio por aserto (sin clases en app.scss, `:error="false"` ausente, etc.). Una vez en verde, una regresión propia: `revisionAcceso.test.js` exige la regla `.boton-presionable:active:not(.disabled) {…transform: none}` exacta; la primera versión la mezclé en una lista de selectores y la rompió, así que las clases nuevas van en una regla aparte dentro del mismo bloque. No se modificó ninguna prueba existente.

**Puertas (Seguimiento-proyectos/):** `npm run lint:check` verde; `npx prettier --check` de los 7 archivos tocados verde; `npm run build` verde; `node --test` 2886/2886 verde. Navegador: pendiente del orquestador (no se levantaron servidores).

## Revisión

`reviewer-ligero` (Haiku): **CAMBIOS**. Único hallazgo: el hover de `.accion-tonal` solo añadía un anillo de 1 px y el pedido decía que el fondo «se intensifica». El resto (paleta, movimiento, hover solo con ratón, movimiento reducido, accesibilidad, `:error="false"` en «Mes» sin ocultar errores reales, pruebas que fallan sin el cambio) quedó correcto. Puertas: lint, prettier y `node --test` 2886/2886 en verde.

Corrección del orquestador (una regla de CSS): cada modificador define `--accion-tonal-fondo` y el hover pone `background-color: color-mix(in srgb, var(--accion-tonal-borde) 14%, var(--accion-tonal-fondo))` además del anillo. Puertas otra vez en verde (lint, prettier, build, `node --test` 2886/2886).

## Cierre del orquestador

Comprobado en el navegador (servidores 3000/9000 ya en marcha): a 1280 px la tabla no desborda (`scrollWidth - clientWidth` = 0); a 320 px la página no desborda, la píldora cabe y las acciones de las tarjetas miden 44 px de alto; la píldora tiene radio 999 px, fondo `--dg-fondo-panel` y sombra; «Agregar honorario» tiene radio 10 px y sombra; las acciones tonales tienen el fondo y el color de su tono; en el formulario los 13 campos tienen icono, «Mes→Año» quedó a 66 px como los demás campos con ayuda (67 px), y «Cancelar» es tonal y «Agregar honorario» moderno. El hover nuevo calcula bien en el navegador.

Pendiente fuera de esta rebanada: en la tabla, `flat round dense` mide 34 px aunque lleve `control-touch` (la regla de Quasar gana); ya pasaba antes de esta rebanada. Las capturas del panel no se refrescaban (la ventana estaba tapada), así que la comprobación se hizo con mediciones del DOM.
