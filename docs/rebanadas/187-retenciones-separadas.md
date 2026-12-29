# 187 — Cumplimientos: ISR, IVA y cinco retenciones separadas

- **Riesgo:** alto (migración del catálogo, fechas y todas las consultas de Cumplimientos)
- **Implementa:** Claude (`implementer`, Sonnet)
- **Revisa:** Claude (`reviewer`, Opus)
- **Estado:** implementada, revisada y probada en navegador. Solo local: no se publica ni lleva anuncio.

## Historia

Como contador, quiero ver por separado el ISR, el IVA y cada retención para saber qué pago definitivo falta de cada cliente.

## Decisiones

- Del usuario (2026-12-29): los siete nombres y siglas de abajo; DIOT y balanza no cambian; ningún cliente recibe retenciones nuevas de forma automática, el contador marca las de cada uno.
- Supuestos avisados al usuario y sin corregir: las cinco vencen como hoy (día límite más días hábiles por RFC), empiezan en el periodo 2026-12, y servicios profesionales y RESICO van en una sola columna.

| Nombre completo | Siglas | Antes |
|---|---|---|
| Pagos Provisionales de ISR | ISR | Pago provisional de ISR (se renombra) |
| Pagos Definitivos de IVA | IVA | IVA mensual (se renombra) |
| Pagos Definitivos de IVA Retenciones | IVA RET | nueva |
| Pagos Definitivos de ISR Retenciones por Sueldos y Salarios | ISR RET S&S | nueva |
| Pagos Definitivos de ISR Retenciones por Asimilables a Salarios | ISR RET ASIM | nueva |
| Pagos Definitivos de ISR Retenciones por Servicios Profesionales/RESICO | ISR RET SP | nueva |
| Pagos Definitivos de ISR Retenciones por Arrendamientos | ISR RET ARREND | nueva |

## Criterios de aceptación

### Datos (`migrarCumplimientos` en `seed.js`; repetible, sin columnas nuevas y sin borrar datos)

1. ISR e IVA se renombran en su misma fila (mismo `id`), así conservan clientes, celdas, historial y `dia_limite`. El cambio de nombre va antes de insertar el catálogo inicial. Si ya existen los dos nombres (se volvió a la versión anterior y se subió otra vez), el seed no falla y la fila con el nombre viejo queda con `activo = 0`.
2. Las cinco nuevas se insertan una sola vez, con el `dia_limite` que tenga en ese momento «Retenciones de ISR/IVA enteradas». El seed no pisa después lo que el despacho cambie en Ajustes.
3. No se crea ninguna fila en `cliente_obligaciones`.
4. «Retenciones de ISR/IVA enteradas» sigue con `activo = 1`: su vigencia termina, no se desactiva.

### Vigencia (`config/obligaciones.js`, única fuente)

5. Cada obligación puede tener `desde` y `hasta` (AAAA-MM, incluidos). La anterior: `hasta: '2026-11'`. Las cinco nuevas: `desde: '2026-12'`.
6. Fuera de su vigencia una obligación no existe, igual que una anual fuera de su mes (148): tablero, totales, filtros por semáforo, orden por fecha, resumen por persona, CSV, aviso de inicio, correo al cliente, generación de celdas, captura individual y masiva. Se logra dentro de `condicionDeMes` y `condicionDeCelda`, sin repetir la regla en cada consulta.
7. `celdasGuardadas` de `CumplimientoCalendarioModel.js` no usa esas funciones porque cruza periodos: aplica la misma vigencia sobre `cu.periodo`, con la misma función de `config/obligaciones.js`.
8. En el SQL solo entran nombres y meses constantes de la configuración, y el periodo ya validado; nunca texto recibido.
9. Las siete y la anterior llevan `diasPorRfc: true`, `llevaPago: true` y `declaracion: DECLARACION_MENSUAL`. Orden: ISR, IVA, IVA RET, S&S, ASIM, SP, ARREND, la anterior, DIOT, Balanza y el resto como hoy.
10. `GET /cumplimientos/obligaciones` agrega `siglas`, `desde` y `hasta` (null si no tiene); `GET /ajustes/obligaciones` agrega `desde` y `hasta`.

### Pantalla

11. Tabla de escritorio: el encabezado muestra las siglas, con `q-tooltip` y texto `.sr-only` con el nombre completo; sin siglas, el nombre como hoy. El chip conserva el nombre completo en su texto accesible.
12. `obligacionesDelMes` aplica también `desde` y `hasta`: noviembre de 2026 muestra la columna anterior y ninguna nueva; diciembre, las cinco y no la anterior.
13. Ancho: la tabla sigue desde 1360 px (tarjetas por debajo). Cada columna de obligación mide al menos 104 px; si no caben, la tabla se desliza de lado **dentro de su recuadro** con las columnas Seleccionar, Cliente y Acciones siempre a la vista (fijas, con fondo opaco y sin que nada se transparente debajo). La página nunca se desborda. El texto de un chip no se parte a media palabra. Si todo cabe (noviembre, o pantalla ancha), se ve como hoy. El área que se desliza se alcanza con el teclado.
14. Tarjetas del celular, diálogo de captura, barra masiva, historial, correo y CSV usan el nombre completo.
15. `ObligacionesClienteDialog.vue` y `AjustesObligaciones.vue`: bajo la obligación con vigencia, «Hasta noviembre de 2026» o «Desde diciembre de 2026» (función pura en `semaforoCumplimiento.js`, junto a `textoDeEntregaAnual`).
16. «Mi Calendario»: siguen juntas como «Declaración mensual». `IMPUESTOS_DE_LA_DECLARACION` usa las siglas nuevas y conserva «Retenciones» para la anterior. En `CumplimientoClientesDialog.vue`, con más de tres impuestos en la lista, cada cliente muestra solo los que le faltan, en su propia línea y con salto, también en escritorio; con tres o menos, se ve como hoy.

## Archivos autorizados

- Backend: `src/config/obligaciones.js`, `src/utils/seed.js` (solo `migrarCumplimientos` y sus constantes), `src/models/CumplimientoModel.js`, `src/models/CumplimientoCalendarioModel.js`, comentario de `src/utils/fechaLimiteCumplimiento.js`.
- Frontend: `src/pages/CumplimientosPage.vue`, `src/components/ObligacionesClienteDialog.vue`, `src/components/AjustesObligaciones.vue`, `src/components/CumplimientoClientesDialog.vue`, `src/components/CumplimientoChip.vue` (solo si el criterio 13 lo exige), `src/utils/semaforoCumplimiento.js`, `src/utils/vencimientosEnCalendario.js`.
- Pruebas de cumplimientos de las dos carpetas y las que usen los nombres anteriores; una nueva por carpeta. En el backend, la nueva va en `MINIMOS` de `soporte-pruebas/verificarPruebas.js`.

Fuera de esta lista, el implementer para y pregunta.

## Notas del orquestador

- Una prueba existente solo se cambia por el nombre nuevo o porque usa «Retenciones» en un periodo fuera de su vigencia; nunca se relaja un aserto. Las pruebas que dependan de la fecha de hoy deben pasar también en enero de 2027.
- El seed corre con el directorio de trabajo en `Backend/`; comprobar que la base sea `delgrow_merge` antes de escribir.
- Hay cambios ajenos sin commit en el módulo SAT, `skills-lock.json`, `docs/correos/` y `Backend/src/assets/novedades/`: no tocarlos.
- No entra: `novedades.js`, versión, producción, DIOT y balanza.
- Al publicar (cuando se pida): la versión anterior de la app no conoce los nombres nuevos; para volver atrás hay que restaurar el respaldo o devolver los dos nombres.

---

## Reporte (2026-12-29)

- **Implementer:** completa, con pruebas primero (8 nuevas en el backend y 7 en el frontend). Backend: 157 archivos, 2315 pruebas, 0 fallidas. Frontend: 3974, 0 fallidas; lint, formato y compilación en verde. También pasa con el reloj en enero de 2027.
- **Reviewer (Opus), vuelta 1:** VEREDICTO: APROBADO, sin hallazgos que bloqueen.
- **Orquestador, después de la revisión:** el nombre de la sección acompaña al deslizar, se tapó una raya que se asomaba en la orilla de las columnas fijas y se acomodó un comentario de `seed.js`. Se repitieron las pruebas nuevas del backend y todas las puertas del frontend.
- **Navegador:** administrador (1440 y 1360 px: noviembre, diciembre, selección, obligaciones, captura y calendario) y contador (375 px: marcó una retención y la guardó). La página no se desborda.

## Pendiente

- ~~Confirmar con el contador los tres supuestos.~~ Confirmados, sin cambios (el usuario lo avisó).
- Publicada en producción el 29 dic 2026 (versión 2.6.2). Las 7 celdas de «Retenciones de ISR/IVA enteradas» de 2026-12 estaban vacías: no se ocultó nada capturado.
- Un cliente cuya única obligación esté fuera de vigencia dice «Sin obligaciones asignadas» ese mes (`datosCliente.js`, fuera de esta rebanada).
