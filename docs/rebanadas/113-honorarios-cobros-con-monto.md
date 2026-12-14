# 113 — Honorarios: cobros parciales con monto, en cantidad libre

- **Riesgo:** medio (tabla nueva, rutas nuevas y cambio de contrato de la API; migración de datos una sola vez)
- **Implementa:** Claude (`implementer`)
- **Estado:** implementada, pendiente de revisión

## Historia

Como persona que captura honorarios, quiero registrar cada cobro con su fecha y su monto, en 1, 2 o más pagos, para ver cuánto se ha cobrado, cuánto falta y cuándo un honorario queda cobrado completo.

Ejemplo: honorario total + IVA de 20,000. Con un primer cobro de 10,000 lo cobrado es 10,000 y faltan 10,000 («Cobro parcial»). Con un segundo de 10,000 lo cobrado es 20,000 y queda «Cobrado».

## Decisiones (del usuario)

- Tabla nueva `honorario_cobros` (`id`, `honorario_id` con FK a `honorarios` y `ON DELETE CASCADE`, `fecha DATE NOT NULL`, `monto DECIMAL(12,2) NOT NULL` —la misma precisión que `honorarios_total`—, `creado_por`, `creado_en`) con índice por `honorario_id`. Sin límite de cobros. Reemplaza a `fecha_cobro_1`/`fecha_cobro_2` (rebanada 111); esas columnas y `fecha_cobro` quedan **sin uso**, nunca `DROP`.
- Estado: sin cobros = **Por cobrar**; suma menor al «Honorario total + IVA» = **Cobro parcial**; suma igual al total = **Cobrado**. La suma no puede pasar del total (400 con mensaje en tres partes). Todo en centavos enteros.
- «Por cobrar» (filtro, suma del encabezado de cada mes y resumen del año) es ahora el **saldo real** (total menos cobrado), ya no el monto completo de los parciales. «Cobrados» = suma igual al total. El resumen del año agrega la cifra «Cobrado».
- Cada cobro lleva fecha (no posterior a hoy, igual que antes) y monto mayor a cero con formato de monto del módulo (comas de miles, 2 decimales al salir del campo).
- Migración de datos viejos (aditiva, idempotente, **una sola vez**, solo en el arranque que crea la tabla): dos fechas → dos cobros con el total repartido en dos mitades en centavos (el primero toma el redondeo hacia abajo y el segundo el resto: suman exactamente el total); solo `fecha_cobro_1` → un cobro por el total (queda «Cobrado»); sin fechas → ningún cobro.
- Interfaz: el formulario de editar ya no tiene fechas de cobro (conserva tiempo de trabajo); los cobros se gestionan solo en el diálogo «Cobros del honorario».

## Decisiones de la implementación

- **API (diseño elegido):** rutas propias por cobro, `POST /honorarios/:id/cobros`, `PATCH /honorarios/:id/cobros/:cobroId` y `DELETE /honorarios/:id/cobros/:cobroId`, todas con `requierePermiso('seguimiento','honorarios','edicion')` y todas responden `{ honorario }` con la fila completa ya actualizada. Se eligió sobre «reemplazar el arreglo en PATCH» porque cada operación es pequeña, se valida y se bloquea por separado (menos riesgo de pisar a otra persona que cobra al mismo tiempo) y el frontend recibe siempre el estado real. Salida de cada honorario: `cobros` (`[{ id, fecha, monto }]`, por fecha) y `cobrado` (suma, texto con 2 decimales). `fecha_cobro_1/2` salen de la API (en el PATCH dan 400 como campo desconocido; en el alta se ignoran, igual que cualquier campo desconocido).
- **Concurrencia:** agregar o editar un cobro corre en una transacción (`conTransaccion`) con `SELECT … FOR UPDATE` del honorario; la suma se valida con el honorario bloqueado, así dos cobros simultáneos nunca pasan del total (prueba: 5 cobros de 6,000 sobre 20,000 dejan 3). La prueba falla si se quita el `FOR UPDATE`.
- **Bajar el total:** `PATCH /honorarios/:id` con `honorarios_total` menor a lo ya cobrado da 400 sobre `honorarios_total` (misma transacción con bloqueo). No estaba pedido, pero sin esto se podía dejar un honorario cobrado de más.
- **Editar un cobro** revalida contra el total sin contarse a sí mismo. Quitar un cobro no exige confirmación en el backend; el frontend la pide («¿Quitar este cobro?», «No se puede deshacer»).
- **Bitácora:** `honorario_cobro_agregado`, `honorario_cobro_editado` y `honorario_cobro_quitado` (con `honorarioId` y `cobroId`; sin montos ni fechas).
- **Diálogo guarda cada cobro por sí solo** («Agregar cobro» / «Guardar cambios» llaman a la API de inmediato y el diálogo sigue abierto con la lista al día). Es lo más simple y consistente: lo que se ve es lo guardado, no hay un «Guardar» general que pueda dejar cosas a medias. «¿Descartar los cambios?» solo protege lo escrito en el formulario de cobro.
- **Acción de la fila:** el botón abre siempre el diálogo (antes desaparecía en una fila cobrada del todo, pero ahora hay que poder corregir o quitar un cobro). Se llama «Registrar cobro» y, con la fila cobrada completa, «Ver cobros» (`etiquetaAccionDeCobro`). Cambia `admiteMarcarCobrado(sesion, fila)` por `admiteGestionarCobros(sesion)`.
- **Tabla y tarjetas, sin columna nueva:** en la columna «Cobro», el chip («Por cobrar» / «Cobro parcial» / «Cobrado») y líneas cortas debajo: parcial → «Cobrado $X» y «Falta $Y»; cobrado → «N cobros». El detalle de cada cobro vive en el diálogo.
- **Regla única** en `utils/honorarios.js`: `cobradoDeFila`, `saldoDeFila`, `estadoDeCobro`, `chipDeCobro`, `etiquetaCobro`, `lineasDeCobro`; con `porCobrarEnCentavos` (saldo) y `cobradoEnCentavos` (suma). El backend aplica la misma suma en centavos.
- El texto de la prueba de la 88 que buscaba el literal «Registrar cobro» en `HonorariosMes.vue` ahora busca `etiquetaAccionDeCobro(` (el rótulo es dinámico y su texto está en `utils`, cubierto por `honorariosCobrosConMonto.test.js`).

## Datos

`seed.js` (`migrarHonorarios`): `CREATE TABLE IF NOT EXISTS honorario_cobros`; si la tabla no existía antes de ese arranque, `migrarCobrosDeFechas()` convierte las fechas viejas. La función solo toca honorarios con `fecha_cobro_1` y **sin ningún cobro** (por eso repetirla no duplica) y nunca crea un cobro de 0.00 (con un total de 1 centavo y dos fechas queda un solo cobro). Sin `DROP`.

## Archivos

Backend: `src/utils/seed.js`, `src/models/HonorarioModel.js`, `src/controllers/honorarioController.js`, `src/routes/honorarioRoutes.js`, `test/honorarios.test.js`, `test/autorizacionMatriz.test.js`, `soporte-pruebas/verificarPruebas.js`.
Frontend: `src/utils/honorarios.js`, `src/services/honorarioService.js`, `src/components/HonorarioCobroDialog.vue` (reescrito), `HonorarioFormDialog.vue`, `HonorariosMes.vue`, `src/pages/HonorariosPage.vue`; pruebas `honorariosCobrosConMonto.test.js` (nuevo, reemplaza a `honorariosCobroDosPartes.test.js`, que se borró), `honorariosAcciones`, `honorariosAnio`, `honorariosBotonesModernos`, `honorariosFechasFactura`, `honorariosFormulario`, `honorariosTabla1280`, `honorariosVista`, `calendarioBoton`.

## Reporte de puertas

Backend: `honorarios.test.js` 69/69, `autorizacionMatriz.test.js` 40/40, suite completa 1948/1948, `verificarPruebas.js` OK (1547 pruebas, mínimo 1428). Frontend: lint y build verdes, `node --test` 3219/3219, prettier verde. Navegador: tabla sin desborde a 1440, 1366 y 1280; tarjetas sin desborde a 1279, 1024, 768, 375 y 320. Revisor: APROBADO (hallazgo medio: la migración no es atómica con el CREATE de la tabla; respaldar `db_datos` antes de publicar). 0 filas `zz_test_%`.

## Pendiente / a considerar

- Producción: el seed crea la tabla y migra las fechas al arrancar; **respaldar `db_datos` antes de publicar**. Un honorario con dos fechas viejas queda con dos cobros iguales (mitades): el monto real de cada pago no se conocía.
- Un backend viejo (otro puerto con código anterior) que siga escribiendo `fecha_cobro_1/2` no afecta a los cobros nuevos (esas columnas ya no se leen).
