# 108 — Honorarios: «Cliente» y «Concepto» en columnas separadas, y título «Honorario total + IVA»

- **Riesgo:** bajo (textos y estructura de una tabla de interfaz)
- **Implementa:** Claude (`implementer`)
- **Estado:** implementada, pendiente de revisión

## Historia

Como persona que revisa honorarios, quiero ver el cliente y el concepto en columnas distintas y que el monto diga que ya incluye IVA, para leer la tabla sin confundir qué es cada dato ni cuánto se cobró en realidad.

## Decisión

- La columna «Cliente y concepto» pasa a dos columnas: «Cliente» (`cliente`) y «Concepto» (`concepto`). La línea «Caso: …» va bajo el concepto. Ambas con recorte con «…» y `tooltip-recortado`.
- «Honorarios» pasa a «Honorario total + IVA»: el monto capturado ya incluye IVA, **no se calcula nada**, solo cambia el título. Aplica a: encabezado de la tabla, `<dt>` del resumen de totales en tarjetas, la cifra «Total» del resumen del año en `HonorariosPage.vue` y la etiqueta «Total de honorarios» del formulario (cuya ayuda ahora dice «En pesos, con IVA incluido y máximo 2 decimales.»). No se tocan nombres de campos de la API/BD (`honorarios_total`).
- Fila de totales: `colspan` de 2 a 3 (cubre Encargado, Cliente y Concepto); con las 5 cifras y 2 celdas vacías suman las 10 columnas.
- Desborde (criterio de la 88, `scrollWidth - clientWidth` = 0 desde 1280): con la columna extra la tabla desbordaba 66 px a 1280. Se compactó: concepto máx. 150 px (recorte 130), cliente máx. 160 px (recorte 140; antes un solo bloque de 260/240), y el título «Honorario total + IVA» parte en dos líneas (`headerClasses` + `white-space: normal`). A 1260 quedaban 2 px, así que `ANCHO_MINIMO_TABLA` sube de 1260 a 1270 (sigue dentro del rango 1240-1280 de la prueba y a 1280 se ve la tabla).
- Tarjetas (celular/tableta): sin cambios salvo el texto.

## Archivos

- `Seguimiento-proyectos/src/components/HonorariosMes.vue`
- `Seguimiento-proyectos/src/pages/HonorariosPage.vue` (etiqueta del resumen y `ANCHO_MINIMO_TABLA`)
- `Seguimiento-proyectos/src/components/HonorarioFormDialog.vue` (etiqueta y ayuda del monto)
- `Seguimiento-proyectos/test/honorariosAnio.test.js`, `honorariosVista.test.js`, `honorariosFormulario.test.js`

## Reporte de puertas

- **Prueba en rojo:** antes del cambio fallaron por aserto 7 pruebas (columnas `cliente` y `concepto` separadas, ausencia de «Cliente y concepto»/«Honorarios», «Honorario total + IVA» en tabla, tarjetas, resumen del año y formulario, `colspan="3"`, «IVA incluido» en la ayuda). Después se agregó la prueba del encabezado que parte en dos líneas (también en rojo antes del CSS).
- `npm run lint:check`: verde. `npx prettier --check --end-of-line auto` sobre los 6 archivos tocados: verde.
- `npm run build`: verde.
- `node --test`: 3152 pruebas, 3152 pasan, 0 fallan.
- **Navegador** (frontend 9000 y backend 3000 que ya estaban en marcha; no se abrieron ni se cerraron; `admin_seed`; 2 filas `zz_test_` con montos de 7 dígitos y un concepto de 1154 px, ya borradas): `scrollWidth - clientWidth` de `.q-table__middle.scroll` y de la página: 1440 → 0; 1280 → 0 (con el concepto largo recortado a 130 px); 1270 → 0; 1260 → 2 (de ahí el nuevo umbral). A 1024, 768, 375 y 320 salen tarjetas (el resumen dice «Honorario total + IVA») y la página no desborda (0). Encabezados de la tabla: Encargado, Cliente, Concepto, Honorario total + IVA, Part. encargado, Part. equipo, Part. Alex, Tiempo, Cobro, Acciones; la fila de totales tiene 8 celdas (colspan 3 + 7). La línea «Caso: …» se ve bajo el concepto.
- Base `delgrow_merge`: 0 filas `zz_test_%` en `honorarios` al terminar.
- No se probó a mano el diálogo del formulario en el navegador (solo por prueba de texto).
