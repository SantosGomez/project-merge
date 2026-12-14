# 112 — Honorarios: la tabla se ve desde 1280 px de ventana

- **Riesgo:** bajo (solo interfaz: estilos y formato de fechas en celdas; sin datos, API ni permisos)
- **Implementa:** Claude (`implementer`)
- **Estado:** implementada, pendiente de revisión

## Historia

Como persona que usa Honorarios en una laptop de 1280 px de ancho, quiero ver la tabla (no las tarjetas) sin desplazarme de lado, para comparar filas de un vistazo.

## Decisiones

- `ANCHO_MINIMO_TABLA` baja de 1440 a **1280** (la meta). Por debajo siguen las tarjetas.
- Sin quitar información ni funciones. Cambios solo en `HonorariosMes.vue`:
  - Celdas con 4 px de relleno lateral (antes 6), texto de celda a 0.8125rem, encabezados a 0.75rem y partidos en varias líneas, montos a 0.75rem.
  - Recortes con «…» (y tooltip que ya existía) más angostos: Encargado 88 px, Cliente 110 px, Concepto 92 px.
  - «Periodo» y «Cobro 1/2» muestran la fecha corta `DD-MM-AA` (nuevo `fechaCorta` en `utils/honorarios.js`); la fecha completa sale en un tooltip de la celda (el texto «Inicio» / «Fin» / «Cobro n» se conserva). Las tarjetas siguen con la fecha completa.
  - Acciones: los tres botones de solo icono pasan a `size="sm"` y pierden `control-touch` (24 px, separados 2 px); conservan `aria-label` y tooltip. El hueco de «Registrar cobro» ya cobrado baja de 44 a 29 px para seguir alineando «Borrar».
  - Etiqueta del cobro/factura con `max-width` de 96 px (antes 110 px).
- Pruebas de las rebanadas 88 y 110 (rangos 1240-1440 y 1280-1440): no se tocaron; siguen siendo válidas con 1280 (el mínimo de la 110 es justo 1280). La prueba nueva exige `ANCHO_MINIMO_TABLA <= 1280` (esa sí fallaba antes del cambio).
- La regla `th.honorarios-mes__encabezado-total` se conserva (la exige una prueba de la 86) aunque ahora todos los encabezados parten en líneas.

## Archivos

Frontend: `src/components/HonorariosMes.vue`, `src/pages/HonorariosPage.vue` (umbral y comentario), `src/utils/honorarios.js` (`fechaCorta`), `test/honorariosTabla1280.test.js` (nuevo). Backend: sin cambios.

## Reporte de puertas

- **Prueba en rojo:** `honorariosTabla1280.test.js`; primero por el import inexistente de `fechaCorta`; con la función ya exportada, las pruebas del componente fallaron por aserto (`ANCHO_MINIMO_TABLA` valía 1440, sin `fechaCorta` en las celdas, `control-touch` en las acciones, encabezados sin `white-space: normal` y relleno de 6 px).
- Frontend: `lint:check` verde; `prettier --check --end-of-line auto` verde en los archivos tocados; `build` verde; `node --test` 3208 pruebas, 3208 pasan, 0 fallan. Backend no cambia, no se corrió.
- **Navegador** (backend 3001 y frontend 9001 propios, ya cerrados; sin procesos escuchando en esos puertos; los de 3000/9000 no se tocaron). Cuenta administradora `zz_test_`, mes con 4 filas: una con cliente de 100 caracteres, concepto de 95, comentarios de ~290 caracteres, total de $9,999,999.00 con participaciones de millones, cobro 1 y 2 con fechas y factura; otra de $3,000,000.00 con un cobro y factura; una corta; y una sin fechas. `scrollWidth - clientWidth` de `.q-table__middle.scroll` (con la fila de totales):
  - 1440 → 0 (antes de la rebanada: 35 con estas filas); 1366 → 0; **1280 → 0** (ancho útil 1101 px; antes 108 px de desborde); sin desborde de la página.
  - 1279 (justo bajo el umbral), 1024, 768, 375 y 320 → tarjetas, sin desborde de página ni de ninguna tarjeta.
  - A 1280 la tabla ocupa exactamente el contenedor (la holgura es de unos 10 px): una fila de totales con monto de 9 dígitos ($100,000,000.00 en adelante) ya desbordaría (la medida incluyó totales de $13,085,799.00).
- Quedaron 0 filas `zz_test_%` en usuarios, clientes y honorarios (base `delgrow_merge`; sesiones borradas antes que la cuenta).

## Pendiente / a considerar

- Los botones de acción de la tabla miden ahora 24 px (mínimo WCAG 2.2 AA); en una tableta táctil de 1280 px son más chicos que los 44 px del resto de la app. Si hace falta, se puede recuperar el área táctil a costa de ~15 px de ancho.
- Con montos de nueve dígitos en un mes, a 1280 px la tabla puede desbordar; subir `ANCHO_MINIMO_TABLA` si el despacho llega a esas cifras.
