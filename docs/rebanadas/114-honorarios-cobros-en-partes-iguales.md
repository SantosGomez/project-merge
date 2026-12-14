# 114 — Honorarios: el honorario se divide en N cobros y cada cobro vale una parte igual

- **Riesgo:** medio (columna nueva con migración de datos una sola vez, cambio de contrato de las rutas de cobros)
- **Implementa:** Claude (`implementer`)
- **Estado:** implementada, pendiente de revisión

## Historia

Como persona que captura honorarios, quiero decir en cuántos cobros se divide un honorario y que cada cobro valga su parte automáticamente, para registrar solo la fecha de cada cobro y no equivocarme con los montos.

Ejemplo: «Honorario total + IVA» de 20,000 con «Cobros» = 2. El cobro 1 vale 10,000 (50 %) y el cobro 2 los otros 10,000.

## Decisiones (del usuario)

- Columna nueva aprobada: `honorarios.cantidad_cobros` `TINYINT UNSIGNED NOT NULL DEFAULT 1`. Rango válido de 1 a 12. Migración aditiva e idempotente en `migrarHonorarios` (se agrega solo si no existe; sin `DROP`).
- Datos de la 113: los cobros ya registrados se conservan **tal cual** (no se reescriben montos). Al crear la columna, N = cantidad de cobros del honorario (mínimo 1) si su suma ya es igual al total, y N = cantidad de cobros + 1 (mínimo 2) si es parcial. Sin cobros queda en 1. Una sola vez, al crear la columna; nunca en cada arranque.
- Campo «Cobros» en el formulario de crear y de editar (por omisión 1). Ayuda: «En cuántos cobros se divide este honorario. Cada cobro vale una parte igual.»
- El monto del cobro **no se captura**: solo la fecha (no posterior a hoy). El backend calcula el monto como el saldo (total + IVA menos lo ya cobrado) entre los cobros pendientes (N menos los registrados), en centavos enteros; el último cobro (cuando solo falta uno) toma todo el saldo, así los cobros suman exactamente el total.
- Quitar un cobro: solo el último registrado (por fecha e id).
- Estado: igual que en la 113 (`Cobrado` = suma igual al total; «Cobro parcial» = hay cobros pero la suma es menor; «Por cobrar» = sin cobros). El chip se acompaña del avance «Cobro 1 de 2», «Cobrado $X» y «Falta $Y».
- Tabla y tarjetas sin columna nueva ni cambio del umbral `ANCHO_MINIMO_TABLA` (1280).

## Decisiones de la implementación

- **Redondeo (diferencia con el texto del encargo):** el encargo decía «mitad hacia arriba», pero su ejemplo (100.00 en 3 = 33.33, 33.33 y 33.34, «el último con el sobrante») no se cumple con ese redondeo (daría 33.33, 33.34, 33.33). Se aplicó **truncado al centavo** en cada cobro que no es el último y el último toma todo el saldo: cumple el ejemplo y las sumas son exactas. Fórmula: `saldo / pendientes` truncado; con un pendiente, `saldo`. Vive en `montoDeCobroEnCentavos` (backend) y `montoPrevistoDeCobro` (frontend); las dos pruebas usan la misma tabla de 10 casos.
- **Cuerpo de las rutas de cobros (patrón de la 113):** `POST /honorarios/:id/cobros` y `PATCH /honorarios/:id/cobros/:cobroId` aceptan solo `fecha`; cualquier otro campo (`monto` incluido) da 400 «El campo no se puede enviar» sobre ese campo (se rechaza, no se ignora). La `fecha` es obligatoria también en el PATCH. El PATCH solo cambia la fecha: el monto no se toca.
- **Un cobro de más:** si ya están registrados los N cobros, `POST` da 400 sobre `cantidad_cobros`. Si no queda saldo, 400 sobre `honorarios_total`; si el saldo es menor a un centavo por cobro pendiente (por ejemplo 1 centavo entre 2), 400 sobre `cantidad_cobros`.
- **Cambiar N o el total de un honorario con cobros** (`PATCH /honorarios/:id`, transacción con el honorario bloqueado; solo se revisa si cambia `honorarios_total` o `cantidad_cobros`, así los datos de la 113 no bloquean otras ediciones):
  - el total no baja de lo ya cobrado (regla de la 113);
  - N no baja de los cobros registrados;
  - «esquema imposible» rechazado: cobros registrados = N con lo cobrado menor al total (saldo sin un cobro donde registrarlo), o cobros registrados menores a N con lo cobrado igual al total (cobros pendientes sin saldo). Para cambiar total y N juntos en un honorario con cobros se mandan los dos en el mismo PATCH.
  - Los montos ya registrados nunca se reescriben; el siguiente cobro vale la parte de lo que falta (p. ej. 1 de 2 registrado, N sube a 4: el siguiente vale 3,333.33 sobre 10,000).
- **Concurrencia:** registrar, cambiar fecha y quitar corren en transacción con `SELECT … FOR UPDATE` del honorario. Cinco cobros simultáneos en un honorario de 2 cobros dejan exactamente 2, de 10,000.00 cada uno.
- **Quitar el último:** si se intenta quitar otro, 400 «Solo se puede quitar el último cobro registrado». En el diálogo el botón de quitar solo aparece en el último cobro.
- **Bitácora:** sin cambios de eventos (`honorario_cobro_agregado`, `_editado` —ahora solo de fecha— y `_quitado`).
- **API:** cada honorario sale además con `cantidad_cobros` (número). Alta y PATCH aceptan `cantidad_cobros` solo como número entero de 1 a 12 (no texto, no decimales, no `null`); por omisión 1.
- **Frontend:** `utils/honorarios.js` gana `cantidadDeCobros`, `montoPrevistoDeCobro`, `espaciosDeCobro`, `puedeRegistrarCobro`, `ultimoCobroDeFila`, `erroresDeCobro` (solo fecha; reemplaza a `erroresDeCobroNuevo`) y `MAX_COBROS`; `datosDeCobro` ya no manda monto; `erroresDeHonorario(f, fila)` valida «Cobros» y, al editar, las mismas reglas del backend contra los cobros registrados. `lineasDeCobro`: «En N cobros» (sin cobros y N > 1), «Cobro 1 de 2 / Cobrado $X / Falta $Y» (parcial) y «N cobros» (cobrado). En la celda solo crece el alto; el ancho de las columnas no cambió.
- **Diálogo `HonorarioCobroDialog.vue`:** resumen (total + IVA, cobrado, falta), «k de N cobros registrados» y la lista de los N cobros: «Cobro k de N · $monto · Cobrado el DD-MM-AAAA» o «Pendiente: este es el monto previsto». Para registrar se elige solo la fecha («Registrar cobro»); la ayuda dice por cuánto se registrará. Cualquier cobro registrado puede cambiar su fecha; solo el último se quita (confirmación «¿Quitar este cobro?» con «No se puede deshacer»). Sin campo de monto.

## Datos

`seed.js` (`migrarHonorarios`): si la columna `cantidad_cobros` no existe, `ALTER TABLE … ADD COLUMN` y `asignarCantidadDeCobros()` (un `UPDATE` con subconsulta de los cobros; calcula siempre desde los cobros, así repetirla da lo mismo). Sin `DROP`. En `delgrow_merge` la migración corrió sobre las filas reales de desarrollo (fijó N de las que ya tenían cobros); no se tocó ningún monto.

## Archivos

Backend: `src/utils/seed.js`, `src/models/HonorarioModel.js`, `src/controllers/honorarioController.js`, `test/honorarios.test.js`, `soporte-pruebas/verificarPruebas.js` (mínimo de honorarios 69 a 79). Las rutas no cambiaron de forma, así que `autorizacionMatriz.test.js` queda igual.
Frontend: `src/utils/honorarios.js`, `src/components/HonorarioCobroDialog.vue` (reescrito), `HonorarioFormDialog.vue` (campo «Cobros»); pruebas `honorariosCobrosPartesIguales.test.js` (nuevo; reemplaza a `honorariosCobrosConMonto.test.js`, que se borró con criterio equivalente) y `honorariosFormulario.test.js` (aserto del alta con `cantidad_cobros: 1`; `erroresDeCobro`).

## Reporte de puertas

- Backend: `honorarios.test.js` 79/79 (antes 69; 21 pruebas fallaron en rojo antes del código: columna inexistente, `POST` sin monto da 400, reparto, etc.), `autorizacionMatriz.test.js` 40/40, suite completa 1958/1958 (antes 1948), `verificarPruebas.js` OK (1557 pruebas, mínimo 1438).
- Frontend: `lint:check` y `build` verdes, `node --test` 3242/3242 (antes 3219), `prettier --check --end-of-line auto` verde en los archivos tocados.
- Navegador (backend 3001 + frontend 9001, cuenta administradora `zz_test_`): honorario de 20,000 con «Cobros» = 2; «Cobros» = 13 se rechaza en el formulario; cobro 1 solo con fecha = 10,000.00 («Cobro parcial», «Cobro 1 de 2», falta 10,000.00); cobro 2 = Cobrado; tercer cobro por API = 400; quitar el último con confirmación; cambiar la fecha de un cobro (fecha futura rechazada); 100.00 en 3 = 33.33, 33.33 y 33.34; editar «Cobros» a 1 con un cobro registrado se rechaza con mensaje claro y a 4 se acepta; filtro «Por cobrar» y totales del año (400,100.00 total, 390,100.00 cobrado, 10,000.00 por cobrar). Tabla sin desborde (`scrollWidth - clientWidth` de `.q-table__middle.scroll` = 0) a 1440, 1366 y 1280 (a 1280 la holgura medida es de 80 px); tarjetas sin desborde a 1279, 1024, 768, 375 y 320. 0 filas `zz_test_%` en usuarios, clientes y honorarios al terminar.

## Pendiente / a considerar

- Producción: **respaldar `db_datos` antes de publicar** (el arranque agrega la columna y fija N de los honorarios con cobros). Un honorario con cobros de la 113 y suma menor al total queda con un cobro pendiente cuyo monto previsto es el saldo entre los cobros que faltan, no necesariamente la mitad original.
- Con todos los cobros registrados no se puede subir el total ni N sin quitar antes el último cobro (decisión de coherencia; si molesta, se puede relajar).
