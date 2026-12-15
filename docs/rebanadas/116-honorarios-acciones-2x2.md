# 116 — Honorarios: botones de acción de la tabla en matriz 2×2

- **Riesgo:** bajo (solo estilos y orden de botones en el frontend; sin endpoints, datos ni permisos nuevos)
- **Implementa:** Claude (`implementer`)
- **Estado:** implementada, pendiente de revisión

## Historia

Como persona que consulta honorarios en una laptop angosta, quiero que los cuatro botones de acción de cada fila ocupen menos ancho y sean más grandes, para que la tabla quepa y los botones se puedan pulsar con comodidad.

## Decisiones (del usuario)

- Los cuatro botones de la tabla (escritorio) pasan de una fila a una cuadrícula 2×2: arriba «Ver detalle» y «Registrar cobro / Ver cobros»; abajo «Editar» y «Borrar».
- Cada acción ocupa siempre su misma celda aunque otra no aplique.
- No cambian las tarjetas del celular, funciones, permisos, datos ni backend. `ANCHO_MINIMO_TABLA` sigue en 1280 y no se quita ninguna columna.

## Decisiones de la implementación

- **Cuadrícula CSS** (`.honorarios-mes__acciones`): `display: grid`, 2 columnas de 32 px, `grid-template-areas: 'ver cobros' 'editar borrar'` y hueco de 2 px. Cada botón lleva su clase `honorarios-mes__accion--ver|cobros|editar|borrar` con `grid-area`, así que si una acción no aplica (por ejemplo `admiteGestionarCobros` falso) su celda queda vacía y las demás no se mueven. No hay elementos de relleno.
- **Orden en el DOM** (y del Tab): Ver, Cobros, Editar, Borrar (antes Ver, Editar, Cobros, Borrar).
- **Tamaño:** cada botón mide 32 × 32 px (antes ~25 px) con CSS de la regla `.honorarios-mes__acciones .q-btn`. Conservan `size="sm"` (el icono no crece), `aria-label` y `q-tooltip`; sin `control-touch`.
- Sin colores nuevos: se conservan las clases `accion-tonal--*` de la paleta.

## Archivos

Frontend: `src/components/HonorariosMes.vue`. Prueba: `test/honorariosTabla1280.test.js` (2 pruebas nuevas). Backend sin cambios.

## Pruebas

`honorariosTabla1280.test.js`: se conserva la prueba de 4 botones con `aria-label` y tooltip y sin `control-touch`; nuevas: orden de las clases `--ver, --cobros, --editar, --borrar` en la celda; la regla de la cuadrícula (2 columnas y áreas `'ver cobros' 'editar borrar'`); un `grid-area` por botón; y los botones de 32 px.

**Rojo inicial:** con las pruebas escritas y sin código, las dos pruebas nuevas fallaron por aserto (no existían las clases de acción ni la regla de cuadrícula; la regla de 32 px no existía).

## Reporte de puertas

- Frontend: `lint:check` verde, `build` verde, `node --test` 3263/3263 (antes 3261), `prettier --check --end-of-line auto` verde en `HonorariosMes.vue` y `honorariosTabla1280.test.js`.
- Backend: no cambia, no se corrió.
- Navegador (backend 3001 + frontend 9001, cuenta administradora `zz_test_`, tres filas de prueba: cliente y concepto largos con monto grande, cobro parcial 1 de 2 y cobrada completa; el mes de diciembre ya traía una fila ajena con 0 cobros pagados que no se tocó):
  - Los 4 botones se ven en matriz 2×2, de 32 × 32 px, con Ver y Cobros arriba, Editar y Borrar abajo. Con clics reales: «Ver detalle» abre el detalle, «Cobros» abre «Cobros del honorario», «Editar» abre «Editar honorario» y «Borrar» abre «¿Borrar esta fila?» (se cerró con Esc sin borrar).
  - Si se oculta «Cobros» o «Ver», los demás botones mantienen exactamente su posición (x e y iguales).
  - Columna «Acciones»: 74 px (emulando el diseño anterior en la misma página: 114 px con botones de 25 px). Ahorro: 40 px.
  - Tabla (`scrollWidth - clientWidth` de `.q-table__middle.scroll`): 0 a 1440 y 1366 (con un monto de 9 dígitos), y 0 a 1280 con montos de hasta 8 dígitos. Holgura real a 1280 (ancho mínimo de la tabla frente al contenedor de 1101 px), con la misma página: **43 px** con la matriz frente a **2 px** con el diseño anterior emulado; con un monto de 8 dígitos (12 345 678.00) quedan 2 px, y con uno de 9 dígitos (987 654 321.00) **desborda 59 px a 1280** (con el diseño anterior desbordaba 99 px).
  - Altura de las filas sin cambio (115, 97, 151, 97 px): la celda de acciones mide 66 px de alto, menos que cualquier fila.
  - Tarjetas y documento sin desborde (0) a 1279, 1024, 768, 375 y 320 px.
  - 0 filas `zz_test_%` en usuarios, clientes y honorarios; servidores de 3001 y 9001 cerrados (puertos libres).

## Pendiente / a considerar

- La holgura a 1280 sube de ~2 px a ~43 px con los datos de esta prueba (en la 115 se midió ~41 px con otros datos). Con montos de 9 dígitos (cientos de millones) la tabla sigue desbordando a 1280 px: no se reajustó ninguna otra columna, como se pidió.
- No se probó con roles distintos del administrador ni con una cuenta sin `admiteGestionarCobros` (la celda vacía se comprobó ocultando el botón con CSS).
