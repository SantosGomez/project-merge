# 70 — La entrega al cliente en los detalles de Direccionamiento y Dashboard

- **Riesgo:** medio (consultas de dos rutas de lista del backend + dos diálogos)
- **Implementa:** Claude (`implementer`, sonnet)
- **Revisa:** Claude (`reviewer`, opus)
- **Estado:** aprobada y probada en navegador (2026-12-03, sin commit; el usuario aprobó Direccionamiento y Dashboard y el mismo estilo para el detalle del Dashboard)

## Historia

Como recepcionista o administrador, al abrir el detalle de un documento quiero ver si ya se entregó al cliente, cuándo, quién lo recogió y quién de recepción lo entregó (rebanada 67), sin tener que buscarlo en otra parte.

## Contexto

- La 67a guarda `documentos.entrega_cliente_fecha`, `entrega_cliente_recibe` y `entrega_cliente_usuario_id`, pero ninguna lista las devuelve: el detalle solo dice «Entregado al cliente» en el estado.
- Direccionamiento: el detalle se alimenta de `GET /doc/documentos/entregados` (`rutaListaEntregados`, `rutas/documentos.mjs:519`) para las filas entregadas. Su estilo nuevo es de la rebanada 69 (`.banda-detalle`, `.rejilla-detalle`, `.texto-largo-detalle`, etc.).
- Dashboard: el detalle (`<!-- Modal Ver Detalle de Documento -->`, `pages/DashboardPage.vue`) se alimenta de `GET /doc/documentos` (`rutaListaDocumentos`, `rutas/documentos.mjs:361`). Tiene el estilo viejo (barra `bg-primary`, líneas «**Folio:** …»). **Fallo encontrado:** esa consulta no trae `d.observaciones`, así que el detalle siempre dice «Sin observaciones registradas.»; se corrige aquí agregando la columna.

## Criterios de aceptación

### Backend (`Backend/src/modulos/documentos/rutas/documentos.mjs`)

1. `rutaListaEntregados` y `rutaListaDocumentos` devuelven además, por documento: `fechaEntregaCliente` (`d.entrega_cliente_fecha`, con `aTextoLocal` o `null`), `recibeCliente` (`d.entrega_cliente_recibe` o `null`) y `entregadoClientePor` (nombre de `usuarios` por `d.entrega_cliente_usuario_id` con `LEFT JOIN`, o `null`). `rutaListaDocumentos` devuelve también `observaciones` (`d.observaciones` o `null`). Sin cambio de esquema, de filtros, de orden ni de permisos; no se devuelven rutas de firmas.
2. Pruebas en `rutas/documentos.test.mjs` (o en `documentos.entregaCliente.test.mjs`) con datos `zz_test_`: un documento `ENTREGADO_CLIENTE` sale en las dos listas con los tres campos y la fecha en formato local; uno sin entrega al cliente los trae en `null`; `rutaListaDocumentos` trae `observaciones`. Deben fallar antes del cambio. Al terminar, 0 filas `zz_test_%`.

### Detalle de Direccionamiento (`pages/DireccionamientoPage.vue`)

3. Sección nueva «Entrega al cliente» después de «Entrega al contador» y antes de las observaciones, solo con `documentoSeleccionado.fechaEntregaCliente`, mismo patrón de campo de la 69 (icono `aria-hidden`, etiqueta sin dos puntos, valor): «Entregado el» (`formatearFechaHora(fechaEntregaCliente)`), «Recogió» (`recibeCliente || '—'`), «Entregó» (`entregadoClientePor || '—'`).
4. En la banda del folio, si hay `fechaEntregaCliente`, un segundo chip `chip-doc chip-doc--entregado` con icono `how_to_reg` y texto «Entregado al cliente el {formatearFechaHora(fechaEntregaCliente)}», junto al de la entrega al contador (los chips envuelven en celular).

### Detalle del Dashboard (`pages/DashboardPage.vue`)

5. **Mismo estilo que el detalle de Direccionamiento (69)**, con clases propias en el `<style>` de DashboardPage.vue (no se comparte CSS entre páginas en esta rebanada): encabezado claro y fijo (icono `description` en círculo `dg-fondo-seleccion`/`dg-acento`, título, ✕ con su tooltip y `aria-label` actuales que no baja de línea, separador `dg-borde`), tarjeta 560 px / `max-width: 95vw` / radio 12 px / columna flex con `max-height: 85vh`, solo el cuerpo con scroll (`overscroll-behavior: contain`), acciones fijas con separador. Se conservan el comentario `<!-- Modal Ver Detalle de Documento -->`, `v-model="mostrarDetalle"`, `aria-label`, transiciones, `v-if="docSeleccionado"` y los botones «Cerrar» y «Cambiar estado» con su `v-if`, `@click` y clases (solo «Cerrar» deja `color="grey-8"` por un color de la paleta; «Cambiar estado» se queda `color="primary"`).
6. Contenido:
   - Banda del folio (`dg-fondo-seleccion`, borde `dg-acento`, folio en `dg-acento` con `tabular-nums`) con el chip del estado actual (`estiloDeEstadoDocumento(estado).chip` + etiqueta, como hoy) y, si hay `fechaEntregaCliente`, el chip «Entregado al cliente el …» del criterio 4.
   - Sección «Documento»: Cliente, Tipo, Periodo (`formatearPeriodo(periodo, { mes: 'short' })`, como hoy), Prioridad como `q-chip` con `estiloDePrioridadDocumento(prioridad).chip` y el texto de `textoPrioridad(prioridad)` (lo que muestra hoy), Fecha límite (`formatearFecha(fechaLimite?.slice(0, 10))`) con la etiqueta del plazo como hoy (`textoDelPlazo`; vencido en `dg-error`, si no en `dg-texto-tenue`).
   - Sección «Recepción»: Fecha de recepción (`formatearFechaHora(fechaRecepcion)`).
   - Sección «Entrega al cliente» (solo con `fechaEntregaCliente`): los tres campos del criterio 3.
   - El aviso «Pasa a «En proceso» cuando se entrega a un contador en Direccionamiento.» con su mismo `v-if`, en `dg-texto-tenue`.
   - «Observaciones» como bloque de texto largo (recuadro `dg-fondo-panel`, borde `dg-borde`, `pre-wrap`, `overflow-wrap: anywhere`, `max-height: 120px`, scroll) con `observaciones || 'Sin observaciones registradas.'`.
   - Rejilla de dos columnas en escritorio, una en ≤599 px; valores con `overflow-wrap: anywhere`.
7. Textos del Dashboard (aprobado: mismo estilo): título «Detalle del documento»; etiquetas sin dos puntos y en sentence case: «Folio», «Cliente», «Tipo», «Periodo», «Prioridad», «Fecha límite», «Estado actual» (si se usa como etiqueta), «Fecha de recepción», «Observaciones». Nada más cambia de texto.
8. Paleta: en los dos diálogos y sus estilos, solo `$dg-colores` (`var(--dg-*)`, `text-dg-*`, `bg-dg-*`, `color="dg-*"`); en el del Dashboard se van `bg-primary`, `text-white`, `text-grey-8` y `text-negative` (salvo `color="primary"` del botón «Cambiar estado», que no se toca).
9. Sin cambios de lógica en los `<script>` salvo imports que hagan falta (`estiloDePrioridadDocumento` en el Dashboard si no está).

### Pruebas de frontend

10. Pruebas de texto nuevas que fallen hoy: en Direccionamiento (en `DireccionamientoPage.detalleEstilo.test.js` o un archivo nuevo) la sección «Entrega al cliente» con sus tres campos y `v-if` por `fechaEntregaCliente`, y el chip `chip-doc--entregado`; en el Dashboard (`DashboardPage.detalleEstilo.test.js` nuevo) encabezado sin `bg-primary`, secciones, chip de prioridad, sección «Entrega al cliente», bloque de observaciones con 120 px, cuerpo con scroll propio y botones conservados. Las pruebas existentes de `DashboardPage*.test.js` y `DireccionamientoPage*.test.js` siguen en verde sin editarlas.

## Archivos autorizados

- `Backend/src/modulos/documentos/rutas/documentos.mjs` (solo las dos consultas y sus `map`)
- `Backend/src/modulos/documentos/rutas/documentos.test.mjs` y/o `documentos.entregaCliente.test.mjs`
- `Seguimiento-proyectos/src/modulos/documentos/pages/DireccionamientoPage.vue` (solo el diálogo de detalle y sus estilos)
- `Seguimiento-proyectos/src/modulos/documentos/pages/DashboardPage.vue` (solo el diálogo de detalle, sus estilos e imports)
- `Seguimiento-proyectos/src/modulos/documentos/pages/DireccionamientoPage.detalleEstilo.test.js` y nuevos `*.detalleEstilo.test.js` / `*.entregaCliente.test.js` en esa carpeta

Fuera de esta lista, el implementer para y pregunta.

## Notas del orquestador

- No entra: mostrar el acuse PDF o las firmas en el detalle, la tabla del Dashboard, la pestaña «Por entregar al cliente», formato del periodo en Direccionamiento.
- Puertas: backend con cwd `Backend/` (base `delgrow_merge`, MariaDB de XAMPP): `node --test --test-concurrency=1` de los archivos tocados y del resto de `src/modulos/documentos/rutas/*.test.mjs`, y `node soporte-pruebas/verificarPruebas.js`; frontend en `Seguimiento-proyectos/`: `npm run lint:check`, `npx prettier --check` de los archivos tocados, `npm run build`, `node --test` (`test/selectorModulos.test.js` ya fallaba antes por un archivo ajeno). La prueba en navegador la hace el orquestador.
- Datos `zz_test_`; 0 filas `zz_test_%` al terminar. No dejar procesos en segundo plano, no tocar `MEMORY.md`, no hacer commit. `.vue` con Edit, no sed; nada de `git stash`.

## Reporte del implementer

- **Archivos:** `Backend/src/modulos/documentos/rutas/documentos.mjs` (dos consultas y sus `map`), `documentos.entregaCliente.test.mjs` (bloque nuevo «listas con los datos de la entrega al cliente», 2 pruebas; va antes del bloque MariaDB existente porque el `after` de ese cierra el pool compartido), `DireccionamientoPage.vue` (chip, sección, `.chips-detalle`), `DashboardPage.vue` (diálogo rehecho, import de `estiloDePrioridadDocumento`, clases `*-doc` en el `<style>`), `DireccionamientoPage.detalleEstilo.test.js` (2 pruebas nuevas) y `DashboardPage.detalleEstilo.test.js` (nuevo, 8 pruebas).
- **Rojo visto:** las 2 pruebas de backend fallaron por el aserto (campos `undefined`); las 2 de Direccionamiento y 8 del Dashboard fallaron por el aserto antes del cambio.
- **Puertas:** backend, los 8 `rutas/*.test.mjs` en verde por archivo (`--test-concurrency=1`), `test/documentosModulo.test.js` verde, `verificarPruebas.js` OK; frontend `lint:check` verde, `prettier --check` de los archivos tocados verde, `npm run build` verde, `node --test` 2784 pasan y 1 falla (`test/selectorModulos.test.js`, previa y ajena). 0 filas `zz_test_%` / `ZZT%`.
- **Decisiones no cubiertas:** (1) dos pruebas existentes de `documentos.test.mjs` (`rutaListaDocumentos` línea ~51 y `rutaListaEntregados` ~1555) usan `deepStrictEqual` con filas simuladas sin las columnas nuevas; para no editarlas, el `map` no fuerza `?? null` sino que solo convierte la fecha si existe (la base real ya devuelve `null` en lo que no aplica, probado contra MariaDB). (2) `.dialogo-detalle` del Dashboard lo comparte el diálogo «Cambiar estado», así que el detalle usa clases nuevas `dialogo-doc`, `cabecera-doc`, etc. (no `encabezado-*`: `DashboardPage.tarjetasEstado.test.js` prohíbe la palabra «encabezado» en el archivo). (3) Iconos elegidos por mí: `how_to_reg` (entrega), `person_pin` (Recogió), `person` (Entregó). (4) Sin navegador.

## Veredicto del reviewer (opus, vuelta 1)

VEREDICTO: APROBADO. Backend: los `LEFT JOIN` van por clave primaria (sin duplicados), sin cambios de filtros, orden, alcance ni permisos, sin rutas de firmas; todos los `rutas/*.test.mjs`, `documentosModulo.test.js` y `verificarPruebas.js` en verde, 0 filas `zz_test_%`. Frontend: criterios 3-9 cumplidos, `.dialogo-detalle` de «Cambiar estado» intacto; las 10 pruebas nuevas fallan con los `.vue` de HEAD; `node --test` en verde salvo `test/selectorModulos.test.js` (falla previa ajena). Acepta no forzar `?? null` (MariaDB devuelve `null`).

Opcionales (no bloquean):
1. Normalizar con `?? null` los campos nuevos cuando se actualicen las filas simuladas de `documentos.test.mjs` (~51 y ~1555).
2. `observaciones` ahora también llega al contador en `GET /doc/documentos`.

## Prueba en navegador (orquestador)

Datos `zz_test_` (documento `ZZT-70-1` en `ENTREGADO_CLIENTE` con historial completo). Direccionamiento (recepcionista, «Mostrar entregados»): sección «Entrega al cliente» con fecha, «Recogió zz_test_ Juan Pérez» y «Entregó», chip «Entregado al cliente el …». Dashboard (contador): estilo nuevo, sección «Entrega al cliente» y «Observaciones» con el texto real (antes siempre «Sin observaciones registradas.»). 320 px: una columna, desborde 0, ✕ en la línea del título. Sin errores en consola salvo el 403 esperado de la recepcionista en el Dashboard. Con el panel oculto la animación de entrada del diálogo no corre y las capturas se congelan: se terminó la animación desde la consola y se verificó por DOM. Datos borrados: 0 filas `zz_test_%`/`ZZT%`.

Observación para el usuario: en Direccionamiento, «Observación de la entrega» (la del contador) queda debajo de «Entrega al cliente».
