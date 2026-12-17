# 109 — Honorarios: participaciones en porcentaje y nueva participación «Otros»

- **Riesgo:** medio (cambio aditivo de tabla, conversión de datos y cambio de contrato de la API)
- **Implementa:** Claude (`implementer`)
- **Estado:** implementada, pendiente de revisión

## Historia

Como persona que reparte honorarios, quiero capturar cada participación como porcentaje del «Honorario total + IVA» y tener una participación «Otros», para no calcular pesos a mano y ver cuánto del total queda sin asignar.

## Decisiones (del usuario)

- `honorarios_total` es el monto con IVA incluido. Encargado, equipo, Alex y «Otros» se capturan en **porcentaje** de ese total; el sistema calcula los pesos.
- Los cuatro porcentajes de una fila no pueden sumar más de 100 %. Lo que no se reparte se muestra como «Sin asignar» (en % y en pesos).

## Datos

- `seed.js` (`migrarHonorarios`): agrega `pct_encargado`, `pct_equipo`, `pct_alex`, `pct_otros` como `DECIMAL(5,2) NOT NULL DEFAULT 0` (en el `CREATE` y en un `ALTER … ADD COLUMN` condicional). Las columnas `participacion_*` no se tocan ni se borran: quedan sin uso y ya no se escriben.
- Conversión de filas viejas **solo en el arranque que agrega las columnas**: `pct = ROUND(participacion / honorarios_total * 100, 2)`, 0 si el total es 0 (`convertirParticipacionesAPorcentaje`, exportada). Además solo toca filas con los cuatro `pct_*` en 0, así que nunca pisa un porcentaje capturado.
- Posible caso límite: al redondear cada porcentaje a 2 decimales, una fila vieja con cuatro partes en «medios centésimos» podría sumar 100.01-100.02 % y el backend rechazaría su siguiente edición hasta bajar un porcentaje. No pasa con repartos normales.

## Regla de redondeo (documentada en `HonorarioModel.js`)

Peso = `centavos(total) × centésimas(pct) / 10000` en enteros (BigInt, sin flotantes), redondeado al centavo con la mitad hacia arriba. Cada participación se redondea por separado, así que la suma de los pesos puede pasar del total por 1 o 2 centavos; «Sin asignar» siempre se calcula con los porcentajes. Los totales de mes y año suman pesos (ahora también `participacion_otros`); los porcentajes no se suman.

## API

- Entrada: `pct_encargado`, `pct_equipo`, `pct_alex`, `pct_otros` (número o texto, 0–100, máximo 2 decimales; `null` = 0). `participacion_*` en el cuerpo da 400 «El campo no se puede editar» (en el alta se rechazan de forma explícita; en el PATCH ya caían como campo desconocido).
- Suma de los cuatro > 100 (en centésimas) → 400 «Los porcentajes suman más de 100 % sobre el campo pct_encargado, pct_equipo, pct_alex y pct_otros: …».
- Salida: `pct_*` (texto, 2 decimales) y los pesos calculados con los mismos nombres de antes más `participacion_otros`.

## Frontend

- `HonorarioFormDialog.vue`: tres campos pasan de `$` a sufijo `%` y se agrega «Participación de otros» (icono `group_add`); texto de ayuda («porcentaje sobre el “Honorario total + IVA”»); resumen «Sin asignar: 10.75 % ($8,600.03)», «Reparto completo» o aviso «Los porcentajes pasan de 100 % por X puntos. Baja alguno.».
- `utils/honorarios.js`: `porcentajeACentesimas`, `centesimasAPorcentaje`, `porcentajeParaApi`, `formatearPorcentaje(EnCampo)`, `formatearPuntos`, `pesoEnCentavos`, `sinAsignarEnCentesimas`, `sumaPasaDe100` (reemplazan a `sinAsignarEnCentavos` y `sumaPasaDelTotal`); `formularioDeHonorario`, `datosDeAlta`, `cambiosDeHonorario`, `formularioComparable`, `erroresDeHonorario`, `campoDeHonorarioConError` y `totalesDeFilas` adaptados.
- `HonorariosMes.vue`: cada participación muestra el monto y, debajo en texto pequeño y tenue, su porcentaje («18.75 %»); columna «Part. otros» (tabla, tarjetas y totales). La fila de totales queda con colspan 3 + 8 cifras/celdas = 11 columnas, solo pesos.
- `HonorariosPage.vue`: el resumen del año solo muestra «Honorario total + IVA» y «Por cobrar» (no tiene participaciones), así que ahí no cambia nada salvo `ANCHO_MINIMO_TABLA`.
- Tabla de 11 columnas: celdas de 10 px a 6 px de relleno horizontal y concepto de 130/110 px (antes 150/130). Con montos de 7 dígitos en las tres participaciones la tabla desbordaba 106 px a 1280; ahora 0. A 1270 aún desbordaba 8 px, por lo que `ANCHO_MINIMO_TABLA` sube de 1270 a **1280** (el tope del rango 1240-1280 de la prueba de la 88; no hizo falta salir del rango ni cambiar esa prueba).

## Archivos

Backend: `src/utils/seed.js`, `src/models/HonorarioModel.js`, `src/controllers/honorarioController.js`, `test/honorarios.test.js`, `soporte-pruebas/verificarPruebas.js` (mínimo de `honorarios.test.js` de 39 a 43).
Frontend: `src/utils/honorarios.js`, `src/components/HonorarioFormDialog.vue`, `src/components/HonorariosMes.vue`, `src/pages/HonorariosPage.vue`, `test/honorariosFormulario.test.js`, `honorariosAnio.test.js`, `honorariosVista.test.js`, `honorariosAcciones.test.js`, `honorariosBotonesModernos.test.js`.

## Reporte de puertas

- **Pruebas en rojo:** backend (`honorarios.test.js`): fallaban por aserto las de porcentajes, pesos, suma > 100, `participacion_*` rechazado, totales con `participacion_otros` y esquema `pct_*`; las de migración fallaban por columna inexistente. Frontend: las pruebas de `utils` fallaban por import inexistente y las del diálogo/tabla por texto («Participación de otros», `suffix="%"`, `Part. otros`, `formatearPorcentaje`, 11 columnas).
- Backend: `honorarios.test.js` 43/43; suite completa `node --test --test-concurrency=1` 1922 pruebas, 1922 pasan, 0 fallan; `verificarPruebas.js`: 123 archivos, 1521 pruebas (mínimas 1402), 0 fallidas, RESULTADO OK. Base `delgrow_merge`; 0 filas `zz_test_%` en usuarios, clientes y honorarios.
- Frontend: `lint:check` verde; `prettier --check --end-of-line auto` verde en los archivos tocados; `build` verde; `node --test` 3160 pruebas, 3160 pasan, 0 fallan.
- **Navegador** (backend propio en 3001 y frontend en 9001, ya cerrados; los de 3000/9000 siguen en marcha y el 3000 corre código anterior: reiniciarlo para ver el cambio). `admin_seed`: alta de una fila `zz_test_` por el formulario (80000.30; 18.75 / 20 / 40 / 10.5): «Sin asignar: 10.75 % ($8,600.03)»; con 50 % en otros «Los porcentajes pasan de 100 % por 28.75 puntos. Baja alguno.»; guardada con pesos 15000.06 / 16000.06 / 32000.12 / 8400.03 y su porcentaje bajo cada monto. Segunda fila por la API con montos de 7 dígitos y concepto largo. Edición en 375 px: con 5 % en «otros» (suma 104.99) el formulario bloquea con el aviso; con 0 % guarda. `scrollWidth - clientWidth` de `.q-table__middle.scroll`: 1440 → 0; 1280 → 0 (antes de compactar 106); 1270 → 8 (por eso el umbral 1280). 1024, 768, 375 y 320 salen tarjetas y la página no desborda (0); el diálogo a 375 no desborda. Las filas viejas del entorno de desarrollo quedaron convertidas por la migración (p. ej. 15000/80000 → 18.75 %). Filas `zz_test_` borradas; viewport vuelto a escritorio.

## Pendiente / a considerar

- Producción: al arrancar el backend nuevo el seed agrega las columnas y convierte las filas existentes una sola vez; respaldar `db_datos` antes de publicar.
