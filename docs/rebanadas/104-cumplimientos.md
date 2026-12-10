# Rebanada 104 — Tablero de cumplimientos mensual fiscal (fase inicial)

Riesgo: alto (tablas nuevas, sección de permisos nueva, alcance por cartera). Revisión: `reviewer`.
Estado: **completa (104a, 104b y 104c implementadas); pendiente de revisión del `reviewer` y de commit.**

## Punto de partida

- Seguimiento ya tiene casos, auditorías y «Mi Calendario» (vencimientos). No existe un control mensual de obligaciones
  fiscales por cliente.
- `clientes` es el catálogo único; el contador de un cliente sale de `cliente_contador` (alcance propio ya resuelto por
  `req.alcance` y `condicionDeElegibles`).
- «Propuestas a clientes» (permiso por persona, generación rápida de PDF) **queda fuera**: se decide después de esta
  rebanada. Necesitaría catálogo de servicios y tarifas y una tabla de prospectos.

## Decisiones del usuario (2026-12-10)

- El tablero va como **sección nueva del módulo Seguimiento**, no como módulo aparte.
- Los estados se **capturan a mano** (no hay fuente externa).
- La **fecha límite la captura el contador por cliente** (no se calcula).
- **Administrador:** edita (ve y captura todos los clientes).
- **Contador:** edita solo la cartera propia.
- **Auxiliar:** sin acceso por omisión; se le puede dar la sección por excepción en Ajustes → Usuarios → «Permisos».
- La lista inicial de obligaciones se acepta (el despacho valida fechas y reglas fiscales antes de usarla en serio).

## Tablas nuevas (a confirmar al empezar la 104a; nada destructivo)

| Tabla | Campos |
|---|---|
| `cumplimiento_obligaciones` | id, nombre (único), activo |
| `cliente_obligaciones` | cliente_id, obligacion_id (único por pareja) |
| `cumplimientos` | id, cliente_id, obligacion_id, periodo (`AAAA-MM`), fecha_limite (DATE, nullable), estado, fecha_cumplimiento (DATE, nullable), observaciones, actualizado_por, creado/actualizado (único por cliente, obligación y periodo) |

- Estado: `pendiente`, `en_proceso`, `presentado`, `pagado`, `no_aplica`.
- Catálogo inicial: Pago provisional de ISR; IVA mensual; DIOT; Retenciones de ISR/IVA enteradas; Cuotas IMSS (SUA); ISN;
  Balanza de comprobación (contabilidad electrónica); Timbrado de nómina y conciliación; Buzón tributario y opinión de
  cumplimiento. Fuera de la fase: INFONAVIT bimestral, REPSE cuatrimestral, declaración anual, DIM.
- El semáforo **no se guarda**: «Vencido» si la fecha límite pasó y el estado no es presentado ni pagado; «Vence pronto»
  con 3 días o menos (`dg-vence-pronto`); sin fecha límite, «Sin fecha» y sin semáforo. Los valores guardados no cambian.

## Permisos

- Sección `cumplimientos` en el catálogo `seguimiento` (etiqueta «Cumplimientos»): administrador `edicion`, contador
  `edicion`. Auxiliar sin nivel por omisión.
- `ROLES_QUE_PUEDEN_RECIBIR.seguimiento.cumplimientos = ['administrador', 'contador', 'auxiliar']`.
- Cambiar `Backend/src/config/permisos.js`, su copia `permisosCatalogo.js` (prueba de igualdad), la etiqueta en
  `middlewares/permisos.js` y `permisosUsuario.js` del frontend.
- Reglas de rol detrás del permiso: el contador solo ve y edita clientes de su cartera; el auxiliar con la excepción, los de
  la cartera del contador al que apoya (misma regla que `condicionDeElegibles`); administrador, todos.

## Rebanadas

1. **104a — Base:** tablas y seed del catálogo (`migrarUnificacion` repetible), sección de permisos, API del catálogo y de
   «obligaciones del cliente» (`GET/PUT`), diálogo «Obligaciones del cliente».
2. **104b — Tablero mensual y captura:** ruta `/cumplimientos` y opción de menú junto a «Auditorías» (menú lateral y
   `opcionesDock`, con tooltip y `aria-label` en el dock), selector de mes, tabla cliente × obligación con chip de estado y
   fecha, diálogo de captura (estado, fecha límite, observaciones) con las convenciones de formularios en diálogo, vista de
   tarjetas en celular, recarga silenciosa en `visibilitychange`.
3. **104c — Vista del administrador:** filtro por contador y totales de vencidos y por vencer.

## Criterios de aceptación (generales)

1. Contador: ve y captura solo sus clientes; cliente ajeno → 404. Administrador: todos. Sin permiso: 403 y sin opción en el
   menú. Auxiliar: 403 salvo excepción.
2. Un cliente solo muestra las obligaciones que le aplican; cambiar el mes no pierde lo capturado.
3. Una sola fila por cliente, obligación y mes (reintentos no duplican).
4. Rutas nuevas en `autorizacionMatriz.test.js`; ruta de la sección declarada en el router (`meta.seccion`).
5. Puertas: backend `node --test --test-concurrency=1` por archivo + `verificarPruebas.js` (datos `zz_test_`, 0 filas al
   terminar); frontend `lint:check`, `prettier --check`, `build`, `node --test`; navegador con administrador, contador y
   auxiliar con excepción (escritorio y 375 px).

## Reporte

### 104a — Base (implementada; pendiente de revisión)

**Backend:** `migrarCumplimientos()` en `utils/seed.js` (tablas `cumplimiento_obligaciones`, `cliente_obligaciones` y `cumplimientos`, repetibles, y siembra de las 9 obligaciones con `INSERT IGNORE`); sección `cumplimientos` en `config/permisos.js` (administrador y contador `edicion`; puede recibirla el auxiliar) y etiqueta «Cumplimientos» en `middlewares/permisos.js`; `routes/cumplimientoRoutes.js`, `controllers/cumplimientoController.js` y `models/CumplimientoModel.js` con `GET /cumplimientos/obligaciones`, `GET` y `PUT /cumplimientos/clientes/:clienteId/obligaciones` (alcance con `condicionDeElegibles`, ahora exportada de `ClienteModel`; cliente fuera de alcance o inexistente → 404 igual; PUT en transacción, valida ids existentes, activos y sin repetir; bitácora `cliente_obligaciones_actualizadas` con ids). Pruebas: `Backend/test/cumplimientosBase.test.js` (17, en `MINIMOS`), filas nuevas en `autorizacionMatriz.test.js`, y se completaron `permisosCatalogo.test.js` (tabla esperada + prueba nueva, mínimo 8→9) y `rolAdministrativo.test.js` sin relajar asertos.

**Frontend:** copia del catálogo y `permisosUsuario.js` («Cumplimientos»); `services/cumplimientosService.js`; `components/ObligacionesClienteDialog.vue` (sin enlazar a ninguna vista, lo conecta la 104b). Pruebas: `test/cumplimientosBase104.test.js` (11).

**Decisiones:** las llaves de `cumplimientos` hacia clientes y obligaciones son `ON DELETE CASCADE` (y `actualizado_por` `SET NULL`) para que la limpieza de pruebas y el borrado de un cliente no dejen huérfanos; `cliente_obligaciones` usa llave primaria (cliente, obligación). Alcance igual que `condicionDeElegibles` para todos los roles (el administrador ve todos, el contador su cartera, el auxiliar su cartera o la de su contador). Sin ruta ni opción de menú todavía.

**Pendientes:** 104b (ruta `/cumplimientos`, menú, tablero y captura) y 104c; comprobación en navegador del diálogo cuando la 104b lo enlace.

### Reporte 104b — Tablero mensual y captura (implementada; pendiente de revisión)

**Backend:** `GET /cumplimientos?periodo=AAAA-MM` (`q`, `pagina`, `limite` con tope de 100; clientes activos del alcance con sus obligaciones activas y la fila del mes o `pendiente` implícito; clientes sin obligaciones salen con lista vacía) y `PUT /cumplimientos/clientes/:clienteId/obligaciones/:obligacionId/:periodo` (upsert con `ON DUPLICATE KEY UPDATE`, valida estado, fechas reales, `fecha_cumplimiento` no futura y solo con presentado o pagado, observaciones ≤ 1000; obligación no asignada → 400; cliente fuera de alcance → 404 igual al inexistente; bitácora `cumplimiento_guardado` con ids). Código en los mismos `routes/controllers/models` de `cumplimiento*`. Pruebas: `Backend/test/cumplimientosTablero.test.js` (18, en `MINIMOS`) y dos filas en `autorizacionMatriz.test.js`.

**Frontend:** `utils/semaforoCumplimiento.js` (semáforo, etiquetas, periodo y validación del formulario), `pages/CumplimientosPage.vue` (selector de mes, búsqueda con debounce, `QTable` desde 1360 px y tarjetas por cliente en pantallas más angostas, paginación, esqueleto, recarga silenciosa y en `visibilitychange`, resaltado 1.5 s), `components/CumplimientoChip.vue`, `components/CumplimientoCeldaDialog.vue`, `cumplimientosService.js` (`obtenerTablero`, `guardarCelda`), ruta `/cumplimientos` (`meta.seccion`), `SECCIONES_SEGUIMIENTO` y opción de menú en el menú lateral y en `opcionesDock`. Pruebas: `semaforoCumplimiento.test.js` (12) y `cumplimientosTablero104b.test.js` (15). Se actualizaron sin relajar asertos `permisosSeguimientoVistas.test.js` (menú por rol y pares de ruta) y `layout-drawer-check.js` (ahora «Auditorías» y «Cumplimientos» llevan `v-if` del contador).

**Rojo:** las pruebas del backend fallaron con 404 (la ruta no existía) y las del frontend por módulo inexistente; después de implementar, todas en verde.

**Decisiones:** los errores del servicio de seguimiento traen `.mensaje` (no `mensajeParaUsuario`, que es del módulo de documentos); un error de campo del backend lleva `campo` y el diálogo lo muestra bajo ese campo. Se agregó `/cumplimientos` a `DATO_POR_RUTA` de `api.js` para el texto de los errores de red. El auxiliar con la excepción entra por «Otras secciones»; con `lectura` ve badges sin acción. La ruta declara `perfil` admin y contador (el nivel por sección es lo que decide).

**Pendientes:** 104c (filtro por contador y totales); revisión del `reviewer`. Nota: la prueba de 104a «todavía no está enlazado» sigue pasando porque solo mira dos archivos, pero su título quedó desactualizado.

### Reporte 104c — Vista del administrador (implementada; pendiente de revisión)

**Backend:** `GET /cumplimientos?periodo=` acepta `contadorId` (solo administrador: contador o auxiliar reciben 403 de tres partes aunque pidan su propio id; entero positivo o 400) y `semaforo` (`vencido` o `vence-pronto`, para cualquier rol y dentro de su alcance; otro valor, 400). Con alcance total (administrador) la respuesta trae `totales` `{ vencidos, porVencer, sinFecha, pendientes, cumplidos }`: cuenta obligaciones (celdas) de clientes activos, respeta solo `contadorId` (no búsqueda, página ni `semaforo`) y no cuenta `no_aplica`. `pendientes` es todo lo que falta por cumplir (incluye vencidas, por vencer y sin fecha). Nuevo `GET /cumplimientos/contadores` (id y nombre de quienes tienen clientes activos; solo administrador, el resto 403). `utils/semaforoCumplimiento.js` repite la regla del frontend con fecha local (`fechasDeCorte`, `semaforoDeCumplimiento`); el SQL de totales y del filtro usa los cortes de hoy y hoy + 3. Pruebas: `cumplimientosTotales.test.js` (14), `semaforoCumplimientoParidad.test.js` (3: backend igual al frontend en más de 1000 combinaciones y cortes de mes y año) y fila nueva en `autorizacionMatriz.test.js`; ambas en `MINIMOS`.

**Frontend:** `components/CumplimientosTotales.vue` (cinco tarjetas con franja, icono en `q-avatar` y texto que explica cada cifra; «Vencidos» y «Vencen pronto» son botones con `aria-pressed` que filtran; esqueleto mientras llegan) y `tarjetasDeTotales` en `semaforoCumplimiento.js`. `CumplimientosPage.vue`: filtro «Contador» en píldora y tarjetas solo con `session.esAdministrador`; cualquier filtro vuelve a la página 1; aviso con «Quitar el filtro»; sin resultados ofrece «Quitar los filtros». `cumplimientosService.js`: `contadorId`, `semaforo` y `obtenerContadores`. Pruebas: `cumplimientosTotales104c.test.js` (13). Se corrigió el título de la prueba de 104a que decía «todavía no está enlazado».

**Rojo:** las pruebas de backend fallaron por aserto (13 de 14; el filtro `contadorId` se ignoraba, `totales` no existía, `/contadores` daba 404) y las de frontend por funciones y componente inexistentes.

**Navegador:** administrador (totales 2/1/2/6/2 con datos de prueba, filtro por contador cambió las cifras y la lista, «Vencidos» dejó el cliente correcto con `aria-pressed`) y contador (sin filtro ni tarjetas, solo su cartera); sin desborde a 1440, 375 y 320 px.

**Decisiones:** los totales no cambian con la búsqueda ni con el filtro de semáforo (son del mes y del contador elegido). El contador no puede usar `contadorId` ni con su propio id (403, no se ignora).

