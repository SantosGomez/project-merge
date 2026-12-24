# Rebanada 165 — RH: kardex de vacaciones e historial anterior

- **Riesgo:** alto (columna nueva, fechas, saldo y permisos). Revisión: `reviewer` con Opus.
- **Implementa:** `implementer` (Sonnet), en tres micro-pasos: A) servidor, B) pantallas, C) PDF.
- **Estado:** aprobada y terminada el 2026-12-23. El usuario autorizó la columna nueva.

## Historia

Como Recursos Humanos, quiero ver el kardex de vacaciones de cada persona y registrar las que tomó antes de usar el sistema, para que su saldo
sea el real. Como empleado, quiero ver mi kardex para entender de dónde sale mi saldo.

Modelo: el «Kárdex de vacaciones del empleado» de CONTPAQi Nóminas. Ese PDF trae datos personales: no se versiona, no se copia y no se usa en pruebas.

## Decisiones del usuario (2026-12-23)

- Los días vencidos se restan (regla de la 145), con su propio renglón para que se entienda la diferencia con CONTPAQi.
- Los aniversarios anteriores a 2023 usan la tabla de la ley de entonces.
- Proporción del año en curso y prima vacacional: solo informativas, no se pueden pedir ni cambian «Disponibles».
- Fuera: fechas de contrato, kardex a otra fecha que no sea hoy, importar el historial desde CONTPAQi y catálogo de días festivos.

## Base de datos (`migrarRh()`, repetible, sin borrar datos)

`rh_solicitudes.registro_anterior` TINYINT(1) NOT NULL DEFAULT 0. Un registro anterior es una fila `tipo = 'vacaciones'`, `estado = 'aprobada'`,
`registro_anterior = 1`, sin encargado, `motivo = ''`, con `resuelto_por` = quien lo capturó y `resuelto_en` = cuándo.
Consecuencia: como toda solicitud, impide borrar la cuenta (RESTRICT, 161).

## A. Servidor

### Cálculo (`utils/rhVacaciones.js`, funciones puras)

1. **Tabla anterior**: un periodo cuyo aniversario (`desde`) es anterior al 2023-01-01 trae 6, 8, 10 y 12 días en los años 1 a 4; 14 del 5 al 9; 16 del 10
   al 14; 18 del 15 al 19; 20 del 20 al 24; y 2 más por cada 5 años. No la cambia la política del despacho. Va en `periodosDeServicio`, así saldo y
   kardex usan lo mismo.
2. **`kardexDeVacaciones`** recibe lo mismo que `resumenDeSaldo` (más `fecha_fin` y `registro_anterior`) y usa su reparto; no hay otra regla de saldo. Renglones por fecha:
   - `ingreso`: saldo 0.
   - `aniversario` (`numero`, `con_derecho`, `vigencia`).
   - `vacaciones` (`id`, `fecha_inicio`, `fecha_fin`, `tomadas`, `registro_anterior`): solo aprobadas, incluidas las futuras.
   - `vencidos` (`numero`, `dias`): en la fecha de caducidad ya cumplida, lo que quedó sin tomar del periodo. Si es 0, no hay renglón.
   - El mismo día van en este orden: aniversario, vencidos, vacaciones. Cada renglón trae `saldo` acumulado, que puede ser negativo si se adelantaron días.
3. **Totales**: `con_derecho`, `tomadas`, `vencidos`, `saldo`, `pendientes` y `disponibles`. Siempre `saldo − pendientes = disponibles` de `resumenDeSaldo`.
4. **Informativos**: `proporcion` = días del siguiente año de servicio × días transcurridos desde el último aniversario (o el ingreso), contando hoy, ÷ días de ese año
   de servicio, a 2 decimales. `prima_estimada` = 25 % de (`disponibles` + `proporcion`), a 2 decimales y nunca menor que 0.
5. Sin fecha de ingreso: sin renglones, totales de derecho en 0 e informativos en null.

**Caso de prueba (inventado).** Ingreso 2020-11-09, hoy 2026-11-26. Tomadas (días): 2021-12-20 a 22 (3), 2022-03-07 a 09 (3), 2022-12-26 a 30 (5),
2023-04-03 a 05 (3), 2024-01-02 a 05 (4), 2024-08-05 a 16 (10), 2024-12-30 a 31 (2), 2025-04-14 a 16 (3), 2025-08-04 a 15 (10), 2026-08-10 a 12 (3).
Resultado: con derecho 90 (6, 8, 16, 18, 20, 22), tomadas 46, vencidos 5 (periodo 4, el 2026-05-09), disponibles 39, proporción 1.08, prima 10.02.

### Rutas (`/rh`, todas en `autorizacionMatriz.test.js`)

1. `GET /vacaciones/kardex` (`mis_solicitudes`, lectura): el propio.
2. `GET /vacaciones/empleados/:id/kardex` (`vacaciones_ajustes`, lectura): 404 si la cuenta no existe o no tiene acceso al módulo.
3. `POST /vacaciones/empleados/:id/historial` (`vacaciones_ajustes`, edición) con `{ fecha_inicio, fecha_fin, dias }`:
   - 400: fechas inválidas o invertidas, fin posterior a hoy, inicio anterior al ingreso, sin días hábiles, o `dias` que no sea entero de 1 a los días hábiles del rango
     (se puede bajar por un festivo, nunca subir).
   - 403: la propia, también para un administrador. 404: como la ruta 2.
   - 409: sin fecha de ingreso, traslape con una solicitud pendiente o aprobada, o no cabe en sus periodos (`sin_cubrir > 0`).
   - Todo bajo el `SELECT … FOR UPDATE` de la cuenta. No aplica el límite de 30 días atrás, no pide autorización y no manda avisos.
4. `PATCH /vacaciones/historial/:id/anular` (`vacaciones_ajustes`, edición): pasa a `cancelada`, no borra. Solo registros anteriores (otro id, 404); la propia, 403; ya
   anulado, 409. UPDATE condicional.
5. Bitácora: `rh_historial_registrado` y `rh_historial_anulado`, solo con ids.

Los registros anteriores no salen en «Mis solicitudes», «Aprobaciones» ni «Por autorizar»: se ven en el kardex. En los calendarios de ausencias sí salen, porque
fueron ausencias reales.

## B. Pantallas

- **Kardex** (`KardexVacacionesDialog.vue`): persona, fecha de ingreso, antigüedad en años, meses y días, y «Al {hoy}». Columnas: Concepto, Fecha inicial, Fecha final, Tomadas,
  Con derecho, Saldo y Vigencia. En celular, lista sin desplazamiento lateral. Los vencidos dicen «Días vencidos del año 4» (texto, no solo color).
  Debajo, totales, pendientes si hay, y aparte «Informativo»: proporción y prima estimada, con la nota de que no se pueden pedir como vacaciones.
- **Mis solicitudes**: botón «Ver kardex» en la tarjeta «Mis vacaciones». Solo consulta.
- **Ajustes de vacaciones › Personas**: botón de icono por fila con tooltip y `aria-label` «Ver kardex de {nombre}». La tabla no debe desbordar.
- Con edición y si no es el propio, dentro del kardex:
  - «Registrar vacaciones anteriores» (`HistorialVacacionesDialog.vue`): fecha inicial, fecha final y días (se proponen los hábiles y se pueden bajar si hubo un festivo). Al guardar
    deja el formulario listo para otro registro.
  - «Anular» en los registros anteriores, con confirmación que dice que los días vuelven al saldo.
- Sin fecha de ingreso: aviso de que hay que capturarla antes, sin tabla.
- Al guardar o anular se releen el kardex y la lista de personas; un fallo al releer no se presenta como fallo del guardado.

## C. PDF

«Descargar PDF» en el kardex: carta vertical con el diseño del pase (`PaseSalidaImprimir.vue`, `html2pdf.js` con importación estática), las mismas columnas y totales, y la fecha de emisión.
Con historial largo pasa a otra hoja sin cortar renglones. Bandera de reentrada. Trampa: `html2canvas` no soporta `object-fit`.

## Archivos autorizados

- Backend: `utils/rhVacaciones.js`, `utils/seed.js` (`migrarRh`), `models/RhModel.js`, `controllers/rhController.js` (o `rhKardexController.js`, nuevo), `routes/rhRoutes.js`; pruebas
  `rhVacacionesLogica`, `rhVacaciones`, `autorizacionMatriz`, `rhKardex.test.js` (nueva) y `MINIMOS` en `verificarPruebas.js`.
- Frontend: `services/rhService.js`, `modulos/rh/logica/kardex.js`, `components/KardexVacacionesDialog.vue`, `HistorialVacacionesDialog.vue` y `KardexImprimir.vue` (nuevos), `SaldoVacacionesCard.vue`,
  `MisSolicitudesPage.vue`, `VacacionesAjustesPage.vue`; prueba `test/rhKardex165.test.js` (nueva).

Fuera de esta lista, el implementer para y pregunta.

## Verificación

Puertas de `AGENTS.md` en las dos carpetas. Navegador con RH, administrador y empleado a 1440, 1024, 768, 375 y 320 px: registrar, anular, intentar el propio, y PDF de una y de dos hojas.
Comprobar que nadie con solo «Mis solicitudes» lee el kardex de otra persona. 0 filas `zz_test_%`.

## Límites conocidos

- Días tomados antes de cumplir el primer año no se pueden registrar hasta ese aniversario: todavía no hay periodo del cual descontarlos.
- Hasta que RH capture el historial de una persona, su saldo sale más alto que el real.
- «Disponibles» puede ser menor que en CONTPAQi, que sigue sumando los días vencidos.

## Cierre (2026-12-23)

`reviewer` (Opus): APROBADO, sin fallos que bloqueen; 20 000 casos aleatorios cumplen `saldo − pendientes = disponibles`. Backend: `verificarPruebas` 2248 pruebas en verde.
Navegador con RH y empleado, y permisos del administrador por la API: registrar, rechazos, anular, kardex propio y ajeno, PDF de una y tres hojas; sin desborde a 1440, 1024, 768, 375 y 320 px.

- Pruebas anteriores ajustadas: 11 de `rhVacacionesLogica` (sus fechas pasan 3 años adelante, mismos valores) y 1 de `rhVacaciones`, porque suponían 12 y 14 días antes de 2023.
- Corregido al probar: desborde de «Personas» en tableta, «Saldo» y «Vigencia» pegados en el PDF y, tras la revisión, un fallo de lectura que podía dejar el esqueleto sin «Reintentar».
- El PDF reparte 20 renglones en la primera hoja y 26 en las demás (`logica/kardex.js`), con alto fijo de 9 mm en `KardexImprimir.vue`: si cambia uno, ajustar el otro.

Agregado después de la revisión, a petición del usuario: la fecha de ingreso no puede quedar después de vacaciones pendientes o aprobadas (409 «La persona tiene vacaciones registradas
antes de esa fecha»); antes se aceptaba si los días cabían. Prueba en `rhKardex.test.js` (18). El `reviewer` no vio este cambio.
Fuera de la rebanada: a 600 px «Personas» ya se desbordaba (99 px; ahora 136).
