# 84 — Honorarios: destacar lo por cobrar

- **Riesgo:** medio (lógica nueva de qué meses se abren y un filtro desde el resumen; solo frontend)
- **Implementa:** Claude (`implementer`, Sonnet)
- **Revisa:** Claude (`reviewer`, Sonnet)
- **Estado:** refinada

## Historia

Como persona que cobra honorarios a fin de mes, quiero ver de inmediato qué está por cobrar y en qué meses, para no tener que abrir mes por mes ni leer cada encabezado.

Sale de la crítica de diseño de Honorarios (2026-12-07): «Por cobrar $X» iba en gris igual que todo, y los meses con pendientes empezaban cerrados. El usuario aprobó tres de cuatro propuestas; **juntar los meses vacíos en una línea no entra**.

## Criterios de aceptación

1. **«Por cobrar» en color en el encabezado del mes.** En `HonorariosPage.vue`, el encabezado de cada mes ya no pinta todo el detalle como un solo texto gris: «N trabajos · $total» sigue en `--dg-texto-secundario`, y «Por cobrar $X» va aparte, en un `q-badge`/`q-chip` (o `span`) con `bg-dg-aviso-fondo`, `text-dg-aviso-texto` y borde `dg-aviso-borde`, con icono `schedule` (el mismo del chip «Por cobrar» de `HonorariosMes.vue`). «Todo cobrado» y los textos de mes vacío («Sin honorarios», «Ningún honorario coincide con los filtros») se ven como hoy. El texto completo sigue presente (el color nunca es el único indicador) y un lector de pantalla oye lo mismo que antes.
   - La lógica del texto se parte en `utils/honorarios.js` con una función pura nueva (p. ej. `partesDelDetalleDeMes(filas, hayFiltros)` → `{ resumen, porCobrar }`, donde `porCobrar` es `'Por cobrar $80,000.00'` o `null`). `detalleDeMes` sigue devolviendo exactamente las mismas cadenas que hoy (sus pruebas no cambian) y, de preferencia, se arma con la función nueva.
2. **Abrir los meses con pendientes al cargar un año.** Al entrar a la vista y al cambiar de año (`irAAnio` sin `mesAAbrir`), cuando llegan los datos, además de lo que da `mesesAbiertosPorOmision` (mes actual en el año en curso) quedan abiertos los meses cuyas filas **visibles con los filtros actuales** tienen algo por cobrar.
   - Función pura nueva en `utils/honorarios.js` (p. ej. `mesesConPorCobrar(meses, filtros)` → periodos `AAAA-MM`), con pruebas.
   - Solo en la primera lectura de ese año. Las recargas tras guardar, cobrar o borrar **no** vuelven a abrir meses que la persona cerró (conservan `abiertos` como hoy).
   - `irAAnio(anio, mesAAbrir)` (fila guardada en otro año) sigue abriendo solo ese mes, como hoy.
   - Si la respuesta de un año llega tarde (otro año ya pedido), no se aplica (ya existe `ultimaPeticion`).
   - `ultimoMesAbierto` (mes por omisión del alta) **no** cambia por esta apertura automática: sigue siendo solo el que la persona abrió con la mano.
3. **«Por cobrar» del resumen del año filtra al hacer clic.** En la tarjeta del resumen, cuando lo por cobrar visible es mayor que 0 y el filtro Cobro no está ya en «Por cobrar», la cifra «Por cobrar» es un `q-btn` (flat, no-caps, `control-touch boton-presionable`) que conserva la etiqueta pequeña y la cifra grande, con `q-tooltip` y `aria-label` «Mostrar solo los honorarios por cobrar». Al pulsarlo: `filtroCobro = 'por_cobrar'` y se abren todos los meses que quedan con filas visibles.
   - Con $0.00 por cobrar o con el filtro ya en «Por cobrar», se ve como hoy: texto, no botón.
   - La cifra por cobrar, cuando es mayor que 0, va en `text-dg-aviso-texto` (par `aviso-texto`/`superficie` ya probado en `paletaColores.test.js`).
4. Responsivo sin desborde a 1440, 1024, 768, 375 y 320 (el encabezado del mes se parte en dos líneas en angosto, como hoy). Sin hexadecimales sueltos; movimiento solo el que ya trae `.boton-presionable`.
5. Nada cambia en el backend, en `HonorariosMes.vue` ni en los diálogos.

## Archivos autorizados

- `Seguimiento-proyectos/src/utils/honorarios.js`
- `Seguimiento-proyectos/src/pages/HonorariosPage.vue`
- `Seguimiento-proyectos/test/honorariosAnio.test.js` (y `honorariosVista.test.js` solo si una prueba de texto existente lo exige; no aflojar lo que comprueba)
- este archivo (solo la sección «Reporte del implementer»)

Fuera de esta lista, el implementer para y pregunta.

## Notas del orquestador

- TDD: primero las pruebas de las funciones puras nuevas (rojo), luego el código.
- Si hace falta una prueba de texto sobre la plantilla (como las de `honorariosVista.test.js`), que compruebe el comportamiento, no que el texto viva en un archivo.
- Puertas en `Seguimiento-proyectos/`: `npm run lint:check`, `npx prettier --check --end-of-line auto <archivos tocados>`, `npm run build`, `node --test`. No hace falta backend ni base de datos (no se tocan); el navegador lo revisa el orquestador al cerrar.
- No usar `git stash`. Varios `.vue` usan CRLF: editar con Edit.
- No dejar procesos en segundo plano; no tocar `MEMORY.md`.
- No entra: juntar meses vacíos, recarga sin parpadeo, formato de montos ni nada de los diálogos.

---

## Reporte del implementer

1. Rebanada completada: 84 completa (criterios 1 a 5). Solo frontend.
2. Archivos modificados: `Seguimiento-proyectos/src/utils/honorarios.js` (nuevas `partesDelDetalleDeMes` y `mesesConPorCobrar`; `detalleDeMes` ahora se arma con la primera y devuelve las mismas cadenas), `Seguimiento-proyectos/src/pages/HonorariosPage.vue`, `Seguimiento-proyectos/test/honorariosAnio.test.js`, y este archivo.
3. Prueba en rojo: las pruebas de `partesDelDetalleDeMes` y `mesesConPorCobrar` fallaron al importar (funciones inexistentes, el archivo entero cayó); la prueba de texto de la página falló por el aserto (`mes.porCobrar`, `bg-dg-aviso-fondo`, `aria-label` del botón, `mesesConPorCobrar(` ausentes). Tras el código, las dos quedaron en verde.
4. Puertas: `lint:check` verde; `prettier --check --end-of-line auto` verde en los 3 archivos; `npm run build` verde; `node --test` 2840 pasan, 0 fallan. Backend y base de datos: no aplica. Navegador: lo revisa el orquestador.
5. Decisiones: la apertura inicial usa un indicador no reactivo `abrirMesesConPendientes` (true al montar y en `irAAnio` sin `mesAAbrir`; se consume solo cuando la respuesta se aplica, así un reintento tras error también abre y una respuesta tardía no lo gasta). Une con `abiertos` sin tocar `ultimoMesAbierto`. El badge del encabezado es un `span` (no `q-chip`) con borde `--dg-aviso-borde`, icono `schedule` `aria-hidden`; el texto sigue completo. El botón del resumen es `q-btn` flat con contenido en `div`. Con filtro «Por cobrar» ya activo o $0, el resumen es texto (la cifra va en `text-dg-aviso-texto` si es mayor que 0).
6. Para la memoria: `detalleDeMes` conserva sus cadenas; el encabezado usa `partesDelDetalleDeMes` (`resumen` + `porCobrar`). Solo la primera lectura de un año abre los meses con pendientes.

## Veredicto del reviewer (vuelta 1)

VEREDICTO: APROBADA (reviewer, Sonnet). Puertas en verde (lint, prettier, build, 2840 pruebas); criterios 1-5 cumplidos en el código. Opcionales: una prueba de texto para la bandera `abrirMesesConPendientes` y el orden alfabético de la importación de `partesDelDetalleDeMes`.

## Cierre del orquestador (2026-12-07)

- Corrección menor tras la revisión: el `aria-label` fijo del botón «Por cobrar» del resumen tapaba la cifra; ahora es «Por cobrar $X. Mostrar solo los honorarios por cobrar» (prueba de texto ajustada). Build, lint, prettier y 2840 pruebas en verde.
- Navegador (admin_seed, 1024 y 375): con una fila temporal `zz_test_` por cobrar en octubre, octubre se abrió solo junto con diciembre, el encabezado muestra la etiqueta ámbar «Por cobrar $45,000.00» con icono, la cifra del resumen va en ámbar y el clic dejó el filtro en «Por cobrar» y el resumen como texto. A 375 la etiqueta baja a su propia línea, sin desborde. La fila se borró (0 `zz_test_`).
- Visto en la prueba: las cifras con `tabular-nums` siguen saliendo con huecos («$45,000.00» espaciado), punto P2 de la crítica, fuera de esta rebanada.
