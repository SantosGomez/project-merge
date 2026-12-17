# 122 — Cumplimientos: ordenar por fecha límite más cercana

- **Riesgo:** bajo a medio (cambia una consulta de lectura del tablero y suma un parámetro; no toca la base de datos ni los permisos)
- **Implementa:** Claude
- **Estado:** implementada, pendiente de revisión, sin commit

## Historia

Como contador o administrador, quiero ordenar los clientes de Cumplimientos por la fecha límite más cercana de lo que aún falta cumplir, para atender primero a quien vence antes sin recorrer toda la lista por nombre.

## Decisiones (del usuario)

- Selector «Ordenar por» con dos opciones: «Nombre» (por omisión, comportamiento de siempre) y «Fecha límite más cercana».
- Con la segunda, cada cliente se ordena por la `fecha_limite` más próxima de sus obligaciones abiertas del periodo (estado `pendiente` o `en_proceso`, con fecha no nula). Los clientes sin obligación abierta con fecha van al final; el empate se desempata por nombre.
- Solo cambia el orden: sin cambios de base de datos.

## Decisiones de la implementación

- `GET /cumplimientos?orden=nombre|fecha_limite`: ausente es `nombre`; otro valor (incluido vacío o repetido) responde 400 en tres partes («El orden no es válido sobre el orden: …»). El controlador lo valida y lo pasa a `listarTablero`.
- La ordenación vive en `CumplimientoModel.listarTablero`, antes de paginar (así las páginas respetan el orden): `ORDER BY (subconsulta MIN(fecha_limite) …) IS NULL, (subconsulta), nombre, id`. La subconsulta toma solo obligaciones activas asignadas al cliente con celda del periodo en `pendiente` o `en_proceso` y fecha. Un `pendiente` sin fila (sin fecha) no cuenta. Alcance, búsqueda, filtro de contador y semáforo siguen igual; los totales no cambian.
- Frontend: `q-select` «Ordenar por» en la barra superior de `CumplimientosPage.vue` (etiqueta visible, `emit-value`, `map-options`, sin tooltip, ancho flexible con `max-width: 100%`). El valor se lee de `?orden=` (solo `nombre` o `fecha_limite`; otro valor se ignora) y al cambiarlo se escribe en la URL con `router.replace` conservando `periodo` y `semaforo`, vuelve a la página 1 y recarga en silencio. El servicio manda `orden` solo cuando es `fecha_limite` (el backend ya usa `nombre` por omisión).
- No hay ruta nueva: `autorizacionMatriz.test.js` no cambió.

## Archivos

Backend: `src/controllers/cumplimientoController.js`, `src/models/CumplimientoModel.js`, `soporte-pruebas/verificarPruebas.js` (mínimos). Prueba: `test/cumplimientosOrden.test.js` (10, nuevo).

Frontend: `src/pages/CumplimientosPage.vue`, `src/services/cumplimientosService.js`. Prueba: `test/ordenCumplimientos122.test.js` (nuevo).

Documentación: este archivo.

## Reporte de puertas

- Rojo inicial: backend, `cumplimientosOrden.test.js` fallaba por el aserto (`orden=fecha`, vacío, etc. respondían 200 en lugar de 400, y el orden por fecha no existía); frontend, 6 de 7 pruebas de `ordenCumplimientos122.test.js` en rojo (el servicio no mandaba `orden` y la página no tenía el selector).
- Backend: `cumplimientosOrden.test.js` 10/10; `cumplimientosTablero`, `cumplimientosTotales` y `autorizacionMatriz` (74) en verde; `node soporte-pruebas/verificarPruebas.js` → 127 archivos, 1597 pruebas, 0 fallidas, RESULTADO: OK.
- Frontend: `node --test` 3301 pruebas, 0 fallidas; `npm run lint:check` y `npm run build` en verde; `npx prettier --check --end-of-line auto` en los archivos tocados, en verde.
- Navegador (3000/9000 ya en marcha, nodemon con el código nuevo): con una cuenta `zz_test_` de administrador, `?orden=fecha_limite` abre con el selector en «Fecha límite más cercana» y la lista en el orden esperado (vencidas primero, luego las próximas, los clientes sin fecha después); elegir «Nombre» deja el orden alfabético y la URL en `?periodo=…&orden=nombre`. En 375 px y en 833 px no hay desborde horizontal. No se probó con rol de contador en navegador (cubierto por la prueba del backend) ni en 1440 px (tabla de escritorio).
- 0 filas `zz_test_` al terminar (se borró también la cuenta de navegador).

## Pendientes

- `orden=nombre` queda en la URL tras volver a «Nombre» (no se quita el parámetro); es inofensivo.
- Revisión independiente (`reviewer`) pendiente.
