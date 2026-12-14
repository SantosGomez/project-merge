# 111 — Honorarios: cobro en dos partes

- **Riesgo:** medio (cambio aditivo de tabla y de contrato de la API)
- **Implementa:** Claude (`implementer`)
- **Estado:** implementada, pendiente de revisión

## Historia

Como persona que captura honorarios, quiero registrar el cobro en dos fechas (dos pagos), para saber qué honorarios están cobrados del todo, cuáles a medias y cuáles sin cobrar.

## Decisiones (del usuario)

- El cobro se divide en **dos fechas**: `fecha_cobro_1` y `fecha_cobro_2` (`DATE NULL`).
- **Cobrado** = las dos fechas; con una sola, **«1 de 2 cobros»**; sin ninguna, **«Por cobrar»**. Una sola regla (`estadoDeCobro`, `etiquetaCobro` y `chipDeCobro` en `utils/honorarios.js`) para tabla, tarjetas, filtros, «Por cobrar» y vista por año.
- La fecha vieja `fecha_cobro` pasa a `fecha_cobro_1` (una sola vez) y queda sin uso, como `participacion_*`.
- Validación: cada fecha no es posterior a hoy; el cobro 2 no existe sin el cobro 1; el cobro 2 no va antes del cobro 1.

## Decisiones de la implementación

- **Desmarcar:** se hace desde «Editar» (borrando las fechas) o desde «Registrar cobro» (vaciando el cobro 2). Quitar el cobro 2 solo, o los dos a la vez, funciona. **Quitar el cobro 1 con el 2 puesto se rechaza** (400 en el backend con el campo `fecha_cobro_2`; en el formulario, el mismo error antes de enviar): es lo más simple y evita borrar una fecha sin avisar. En «Registrar cobro» el cobro 1 es obligatorio.
- **«Por cobrar» y el filtro «Por cobrar»** incluyen los cobros parciales (siguen pendientes) y suman el honorario completo: no se guarda cuánto se cobró en cada parte. El filtro «Cobrados» trae solo los que tienen las dos fechas. No se agregó una opción de filtro nueva.
- El botón de la fila se llama ahora **«Registrar cobro»** (antes «Marcar cobrado», que ya no describe el caso parcial) y el aviso es «Cobro guardado.». Desaparece solo cuando la fila está cobrada del todo.
- Mensajes del backend en tres partes, nombrando `fecha_cobro_1` o `fecha_cobro_2` (la parte «sobre el campo X» no cambia; la regex del frontend ahora acepta dígitos en el nombre).
- `fecha_cobro` ya no sale en la API ni se acepta (en el PATCH da 400 como cualquier campo desconocido).

## Datos

`seed.js` (`migrarHonorarios`): `fecha_cobro_1` y `fecha_cobro_2` `DATE NULL` en el `CREATE` y en un `ALTER … ADD COLUMN` condicional (`columnaExiste`). `copiarFechaCobroAlCobro1(ids?)` copia `fecha_cobro` a `fecha_cobro_1` solo en el arranque que crea la columna (si no, un cobro 1 quitado volvería a aparecer). Sin `DROP` ni cambios destructivos; repetible.

## API

`SELECCION` devuelve `fecha_cobro_1` y `fecha_cobro_2` (`AAAA-MM-DD`); alta y PATCH los aceptan (`null` o fecha real, no posterior a hoy). Las reglas de pareja (2 sin 1, 2 antes que 1) se validan sobre la fila **resultante**, así que cambiar solo una también falla. Rutas y permisos no cambian (todo exige `edicion`).

## Frontend

- `utils/honorarios.js`: `estadoDeCobro`, `chipDeCobro`, `etiquetaCobro(fila)` (ahora recibe la fila), `fechasDeCobro`, `erroresDeCobro` (compartida por el formulario y el diálogo); formulario con `fechaCobro1` y `fechaCobro2`; `admiteMarcarCobrado`, `filtrarFilas` y `porCobrarEnCentavos` usan el estado.
- `HonorarioCobroDialog.vue`: «Registrar cobro» con «Fecha del cobro 1 *» y «Fecha del cobro 2 (opcional)», cada una con su `q-date` (formato DD-MM-AAAA en la UI, AAAA-MM-DD en la API); el calendario del cobro 2 no deja días futuros ni anteriores al cobro 1; mantiene `hayDatosSinGuardar`, `persistent`, `shake` y el descarte.
- `HonorarioFormDialog.vue`: dos campos de fecha de cobro con su calendario.
- `HonorariosMes.vue`: el chip de cobro sale de `chipDeCobro` y las fechas («Cobro 1: …», «Cobro 2: …») van apiladas **dentro de la misma columna «Cobro»**, sin columna nueva. Tarjetas igual.
- `HonorariosPage.vue`: solo el aviso «Cobro guardado.».

## Archivos

Backend: `src/utils/seed.js`, `src/models/HonorarioModel.js`, `src/controllers/honorarioController.js`, `test/honorarios.test.js`, `soporte-pruebas/verificarPruebas.js` (mínimo de `honorarios.test.js` de 53 a 57).
Frontend: `src/utils/honorarios.js`, `src/components/HonorarioCobroDialog.vue`, `HonorarioFormDialog.vue`, `HonorariosMes.vue`, `src/pages/HonorariosPage.vue`, `test/honorariosCobroDosPartes.test.js` (nuevo), `honorariosVista.test.js`, `honorariosAcciones.test.js`, `honorariosAnio.test.js`, `honorariosFormulario.test.js`, `honorariosFechasFactura.test.js`, `honorariosBotonesModernos.test.js`, `calendarioBoton.test.js` (cobro 2 y formulario: 2 y 4 botones de calendario).

## Reporte de puertas

- **Pruebas en rojo:** backend, `fecha_cobro_1`/`fecha_cobro_2` inexistentes en la API (aserto por valor `undefined`/201 en vez de 400 y la copia de la migración); frontend, `chipDeCobro` y `erroresDeCobro` sin exportar y textos del diálogo y de la tabla sin las dos fechas.
- Backend: `honorarios.test.js` 57/57; suite completa `node --test --test-concurrency=1` 1936 pruebas, 1936 pasan, 0 fallan; `verificarPruebas.js`: 123 archivos, 1535 pruebas (mínimas 1416), 0 fallidas, RESULTADO OK. Al terminar: 0 filas `zz_test_%` en usuarios, clientes y honorarios (base `delgrow_merge`).
- Frontend: `lint:check` verde; `build` verde; `prettier --check --end-of-line auto` verde en los archivos tocados; `node --test` 3202 pruebas, 3202 pasan, 0 fallan.
- **Navegador** (backend en 3001 y frontend en 9001 propios, ya cerrados): administrador `zz_test_`; filas «sin cobro», «cobro parcial» y «cobrado completo» (con $3,000,000). Tabla a 1440 px: `scrollWidth - clientWidth` = 0 en las dos tablas con el chip y las dos fechas apiladas. Diálogo: cobro 2 anterior al 1 da el error bajo el campo; con fechas válidas guarda y la fila pasa a «Cobrado» con «Cobro 1» y «Cobro 2». Editar: quitar solo el cobro 1 con el 2 puesto da «El cobro 2 no puede existir sin el cobro 1…»; quitar los dos guarda y la fila vuelve a «Por cobrar». Filtro «Por cobrar»: muestra «Por cobrar» y «1 de 2 cobros». A 375 px: tarjetas sin desborde (página, tarjetas y diálogo de 327 px) con el chip y las fechas. Filas y cuenta `zz_test_` borradas.
- No se probó: el filtro «Cobrados» y los calendarios `q-date` por clic (las fechas se escribieron a mano), ni 1024/768/320 px (sin cambios de estructura frente a la 110).

## Pendiente / a considerar

- Producción: el seed agrega las columnas y copia `fecha_cobro` al arrancar; respaldar `db_datos` antes de publicar.
- Mientras se probaba, otra sesión (otro servidor contra la misma base `delgrow_merge`) modificó la fila real «Previos extros» (id 531): quedó con las dos fechas de cobro el 14-12-2026. No fue de esta rebanada ni de la prueba; se dejó como estaba.
