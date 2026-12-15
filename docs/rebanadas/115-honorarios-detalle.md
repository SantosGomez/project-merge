# 115 — Honorarios: diálogo de solo lectura con el detalle de un honorario

- **Riesgo:** bajo (solo frontend, sin endpoints, datos ni permisos nuevos)
- **Implementa:** Claude (`implementer`)
- **Estado:** implementada, pendiente de revisión

## Historia

Como persona que consulta honorarios, quiero abrir un honorario y ver toda su información con espacio para el texto completo, sin recortes ni columnas apretadas, para revisar un caso sin editarlo.

## Decisiones (del usuario)

- Se conserva la tabla en escritorio y las tarjetas en celular; cada honorario gana un botón «Ver» que abre un diálogo de **solo lectura**.
- Sin endpoints nuevos: se alimenta de la fila que ya trae la lista. El botón exige el mismo acceso que la vista (`edicion`).
- No se quitan ni recortan columnas de la tabla y `ANCHO_MINIMO_TABLA` sigue en 1280.

## Decisiones de la implementación

- **Componente:** `components/HonorarioDetalleDialog.vue`, con el patrón visual de `CasoDetalleDialog.vue` (icono por dato, secciones con `q-separator`, radius 12 px). Ancho `min(800px, 100vw - 32px)`, cuerpo con scroll propio, `aria-labelledby` con el título, animaciones `dialogo-entra`/`dialogo-sale` de 220 ms, botón «Cerrar» con foco inicial y X solo con `aria-label` («Cerrar el detalle del honorario»). Sin tooltips dentro del diálogo.
- **Secciones:** encabezado (cliente con clave y concepto completos, chip de cobro y de factura); «Datos» (periodo, encargado, caso si lo hay, fecha de inicio y final en DD-MM-AAAA); «Honorario» (total + IVA; encargado, equipo, Alex y otros con monto y porcentaje; «Sin asignar» solo si queda algo); «Tiempo de trabajo» («Sin tiempo registrado» si no hay minutos); «Cobros» (pactados, cobrado, falta y la lista «Cobro k de N · monto · fecha», o «Todavía no hay cobros»); «Comentarios» (texto completo, scroll interno de 160 px, o «Sin comentarios»).
- **Sin fórmulas nuevas:** usa `chipDeCobro`, `cantidadDeCobros`, `cobradoDeFila`, `saldoDeFila`, `espaciosDeCobro`, `formatearMonto`, `formatearPorcentaje`, `formatearTiempo`, `fechaDeTrabajo` y `etiquetaFactura` de `utils/honorarios.js`. Único helper nuevo: `sinAsignarDeFila(fila)`, que compone `sinAsignarEnCentesimas`, `formatearPuntos` y `pesoEnCentavos` (la misma regla del formulario) y devuelve `{ porcentaje, monto }` o `null`.
- **Botón «Ver»:** en la tabla, icono `visibility` solo, `size="sm"`, `aria-label` («Ver detalle: cliente, concepto») y `q-tooltip` «Ver detalle», sin `control-touch`; en las tarjetas, botón con etiqueta visible «Ver detalle» y sin tooltip. `HonorariosMes` emite `ver`.
- **Versión vigente:** la página guarda solo el id (`idDelDetalle`) y el diálogo recibe `filaDelDetalle`, buscada en el año cargado; tras una recarga muestra la fila actualizada. Si la fila ya no está (borrada o movida de año), un `watch(meses)` cierra el diálogo con el aviso «Ese honorario ya no existe.» (no se cierra si la recarga falló).
- **«Editar» y «Cobros» desde el diálogo: sí se hicieron.** Cierran el diálogo y llaman a los handlers existentes `abrirEdicion` y `abrirCobro`. «Cobros» solo aparece con `admiteGestionarCobros` y su etiqueta es la de la tabla («Registrar cobro» o «Ver cobros»).

## Archivos

Frontend: `src/components/HonorarioDetalleDialog.vue` (nuevo), `src/components/HonorariosMes.vue`, `src/pages/HonorariosPage.vue`, `src/utils/honorarios.js` (`sinAsignarDeFila`). Pruebas: `test/honorariosDetalle.test.js` (nuevo, 19 pruebas) y `test/honorariosTabla1280.test.js` (los botones de la celda de acciones pasan de 3 a 4, con el mismo criterio: todos con `aria-label` y tooltip). Backend sin cambios.

## Pruebas

`honorariosDetalle.test.js`: `sinAsignarDeFila` (reparto incompleto, reparto de 33.33 + 33.33 y completo); existencia y accesibilidad del diálogo; sin campos editables, colores sueltos ni `new Date('…')`; contenido de cada sección y textos de vacío; sin fórmulas duplicadas; «Editar»/«Cobros»; botón «Ver» en tabla (icono, aria-label, tooltip, sin `control-touch`) y tarjetas (etiqueta visible, sin tooltip); la página usa la fila vigente y avisa si ya no existe.

**Rojo inicial:** con las pruebas escritas y sin código, fallaron por aserto (el archivo del diálogo no existía, `sinAsignarDeFila` no existía, la página y `HonorariosMes` no tenían `ver`).

## Reporte de puertas

- Frontend: `lint:check` verde, `build` verde, `node --test` 3261/3261 (antes 3242), `prettier --check --end-of-line auto` verde en los 6 archivos tocados.
- Backend: no cambia, no se corrió.
- Navegador (backend 3001 + frontend 9001, cuenta administradora `zz_test_`, filas de prueba: una con cliente y concepto largos, 11 líneas de comentarios, reparto con «Otros» y «Sin asignar», 2 cobros pactados con 1 registrado y factura; otra sin tiempo, sin cobros ni comentarios):
  - Escritorio 1440: el diálogo mide 800 px, el foco cae en «Cerrar», Esc cierra, sin desborde horizontal. Muestra todas las secciones con los textos de vacío de la fila sin datos.
  - 375 px y 320 px: diálogo de 327 y 272 px, sin desborde, cuerpo con scroll interno, botones de 44 px, título largo partido sin recorte.
  - «Editar» y «Registrar cobro» cierran el detalle y abren su diálogo.
  - Con el diálogo abierto, un cambio hecho por API y una recarga en silencio mostraron el comentario nuevo; al borrar la fila por API y recargar, el diálogo se cerró con «Ese honorario ya no existe.».
  - Tabla (`scrollWidth - clientWidth` de `.q-table__middle.scroll`): 0 a 1440, 1366 y 1280. Tarjetas y documento sin desborde (0) a 1279, 1024, 768, 375 y 320. Holgura de la tabla a 1280 con el botón nuevo: ~41 px medidos en la tabla de la fila con textos largos (el botón costó ~28 px).
  - 0 filas `zz_test_%` en usuarios, clientes y honorarios al terminar; servidores de 3001 y 9001 cerrados.

## Pendiente / a considerar

- La holgura de la tabla a 1280 queda en ~41 px (antes ~80): con montos de 9 dígitos podría desbordar y habría que subir el umbral o quitar una columna (paso aparte, como se acordó).
- No se probó con roles distintos del administrador (la vista exige `edicion`; el administrativo comparte ese nivel por su rol).
