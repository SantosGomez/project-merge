# Rebanada 91 — Honorarios: filtros en píldora

Riesgo: bajo (presentación de los filtros; el filtrado no cambia). Revisión: `reviewer-ligero`.

## Pedido aprobado por el usuario

1. **Filtro en píldora** para «Encargado» y «Cobro» de `HonorariosPage.vue`: control redondeado con la etiqueta dentro («Encargado: Todos», «Cobro: Todos»). Con un filtro puesto (valor distinto de «todos») se pinta en azul suave (`info-fondo`, borde `info-borde`, texto `info-texto`) y muestra una «×» que regresa el filtro a «Todos»; sin filtro muestra el chevron.
2. **Menú de Encargado**: cada opción con un círculo de iniciales (Todos con icono de grupo) y una palomita ✓ en la opción elegida. Se conserva la búsqueda sin acentos de la 88 y «Sin coincidencias».
3. **Menú de Cobro**: punto de color por opción con los colores de las etiquetas de la tabla (ámbar «Por cobrar», verde «Cobrados») y la palomita en la elegida.

No se pidió contador por opción.

Alcance: clase global reutilizable en `src/css/app.scss` (como en la 90), usada por ahora solo en Honorarios.

## Reglas

- Colores solo de `$dg-colores`; hover solo con ratón; `prefers-reduced-motion`; `$curva-salida` ≤160 ms.
- Accesibilidad: cada filtro conserva un nombre accesible («Encargado», «Cobro»), la «×» tiene `aria-label` («Quitar el filtro de encargado»), 44 px de toque, tooltip.
- Sin desborde a 1440/1280/1260/768/375/320.

## Reporte del implementer

Archivos: `Seguimiento-proyectos/src/css/app.scss` (`.filtro-pildora`, `--activo`, `__quitar`; hover con ratón y regla en movimiento reducido; `.boton-presionable` intacta), `src/pages/HonorariosPage.vue`, `src/utils/honorarios.js` (`inicialesDeNombre`), pruebas nuevas `test/honorariosFiltrosPildora.test.js` (15) y un ajuste en `test/honorariosAnio.test.js` (la regex de la 88 buscaba `v-model="filtroEncargado"`; ahora `:model-value`, cambio legítimo).

- Etiqueta visible reemplazada por `prefix` («Encargado:», «Cobro:»); el `<label for>` queda con `.sr-only`, `for`/`id` intactos.
- «×»: Quasar con `clearable` emite `null` y su icono lleva `aria-label` genérico («Limpiar», sin prop para cambiarlo). Se usó un slot `#append` con `q-icon close` (`role=button`, `tabindex=0`, `aria-label` «Quitar el filtro de encargado/cobro», clic y Enter/Espacio) solo si el valor es distinto de «todos», y `:hide-dropdown-icon` en ese caso. `:model-value` + `@update:model-value` convierten `null` en «todos». No se usa `clearable`.
- Menú de Encargado: avatar de iniciales (`bg-dg-info-fondo text-dg-info-texto`, «Todos» con `groups`) y palomita; Cobro: `punto-estado-sm` con `--dot-color` (aviso-borde, exito, texto-tenue) y palomita. Se conserva la búsqueda sin acentos y «Sin coincidencias».
- Móvil: `.honorarios-page__filtro` pasa a `flex: 0 1 auto; max-width: 100%`; la píldora tiene `min-width: 200px` y `max-width: 100%`, así que se envuelven y a 320 px caben (sin comprobar en navegador).
- Puertas: lint:check 0, prettier --check verde, build verde, `node --test` 2901/2901.
- Rojo inicial: la prueba nueva falló por la importación de `inicialesDeNombre` (aún no existía) y por los asertos de la clase y la vista.
- Pendiente del navegador (lo hace el orquestador): ancho real de la píldora, apariencia del prefix con `use-input`/`fill-input`, foco de la «×».

### Vuelta 2

- La «×» de los dos filtros es ahora `q-btn flat round dense icon="close"` con `aria-label`, `q-tooltip` («Quita este filtro y muestra todos»), `class="filtro-pildora__quitar control-touch boton-presionable"`, `@click.stop.prevent`, `@mousedown.stop` y `@touchstart.stop` (no abre el menú); sin role, tabindex ni keyup a mano. En `app.scss`, `.q-btn.filtro-pildora__quitar` fija 44 px de mínimo con mayor especificidad que `.q-btn--dense` de Quasar.
- El `q-tooltip` de cada q-select se desactiva con el menú abierto (`menuEncargadoAbierto` / `menuCobroAbierto` con `@popup-show` / `@popup-hide` y `:disable`).
- Pruebas (4 nuevas, en rojo antes): `?? 'todos'` del `@update:model-value`, «×» como `q-btn` con tooltip y sin `q-icon role="button"`, tooltip deshabilitado con el menú abierto, y `max-width: 100%` acotado a `.honorarios-page__filtro`.
- Puertas: lint 0, prettier verde, build verde, `node --test` completo en verde.

## Revisión

`reviewer-ligero` (Haiku), vuelta 1: **CAMBIOS**. La «×» era `q-icon role="button"`, que contradice la rebanada 89; no tenía tooltip; con `q-icon` el toque de 44 px no estaba asegurado; y faltaba comprobar que la «×» no abriera el menú. Colores, movimiento, nombre accesible, valor nunca `null`, filtrado intacto, `inicialesDeNombre` y pruebas: correctos. Además, el orquestador vio en el navegador que el tooltip del filtro tapaba la primera opción del menú abierto. La vuelta 2 del implementer corrigió los cuatro puntos.

Corrección del orquestador tras la vuelta 2: `:disable` en el tooltip no bastaba, porque el tooltip ya programado por el hover aparecía con el menú abierto. Se cambió a `v-if="!menu…Abierto"` y la prueba quedó en rojo antes del cambio. Puertas en verde: lint 0, prettier, `node --test` 2905/2905.

## Cierre del orquestador

Comprobado en el navegador con clics reales:

- A 1280 px: las dos píldoras miden 44 px de alto, con radio 999 px y prefijo en `--dg-texto-tenue`.
- Al elegir «Por cobrar», la píldora pasa al estado activo (fondo `--dg-info-fondo`) y muestra la «×». La «×» es un `BUTTON` de 44×44 px con `aria-label`; al pulsarla regresa a «Todos» sin abrir el menú.
- Menú de Encargado: «Todos» con icono `groups` y ✓, y cada persona con su círculo de iniciales («C»).
- Menú de Cobro: puntos de color (`texto-tenue`, `aviso-borde`, `exito`) y ✓ en la opción elegida.
- Con el menú abierto no hay ningún tooltip.
- A 320 y 375 px la página no se desborda; a 320 px las píldoras se envuelven y caben.
