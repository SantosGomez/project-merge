# 118 — «Mi resumen»: aviso de obligaciones vencidas con enlace a Cumplimientos

- **Riesgo:** bajo (solo frontend; reutiliza `GET /cumplimientos` y sus `totales`; sin endpoints, datos ni permisos nuevos)
- **Implementa:** Claude
- **Estado:** implementada, sin revisión del `reviewer`, sin commit

## Historia

Como contador, quiero ver en «Mi resumen» cuántas obligaciones fiscales de mi cartera están vencidas o vencen pronto, y llegar con un clic a «Cumplimientos» ya filtrado, para no tener que entrar a revisar cliente por cliente.

## Decisiones (del usuario)

- Segunda parte de la mejora de Cumplimientos (la primera es la 117): aviso en «Mi resumen» con el número de vencidos.

## Decisiones de la implementación

- **Sin endpoint nuevo:** `AvisoCumplimientos.vue` pide `obtenerTablero({ periodo: mesActual(), limite: 1 })` y usa `totales` (que desde la 117 llegan a todos, calculados sobre la cartera de quien consulta).
- **Cuándo se muestra** (`avisoDeCumplimientos` en `utils/semaforoCumplimiento.js`, función pura):
  - con vencidos: tono rojo, «Tienes N obligaciones fiscales vencidas este mes.», y si además hay por vencer, «Además, M vencen hoy o en los próximos 3 días.»;
  - sin vencidos pero con por vencer: tono amarillo, «Tienes M obligaciones fiscales que vencen hoy o en los próximos 3 días.»;
  - sin ninguno de los dos, o si la lectura falla: no se muestra nada (no se avisa del fallo, `Mi resumen` sigue igual).
- **Alcance del aviso:** solo cuenta el mes actual (el tablero es por mes); las vencidas de meses anteriores no suman. El texto dice «este mes».
- **Quién lo ve:** `veCumplimientos` en `ContadorDashboardPage.vue` = contador con nivel distinto de `sin_acceso` en `cumplimientos`. El auxiliar no lo ve porque la ruta de Cumplimientos es de administrador y contador. Va al inicio de la pestaña «Casos».
- **Enlace:** botón «Ver cumplimientos» a `{ name: 'cumplimientos', query: { semaforo } }`. Para que llegue filtrado, `CumplimientosPage.vue` toma `?semaforo=` como filtro inicial, solo si vale `vencido` o `vence-pronto`.
- **Recarga:** el aviso se relee en `visibilitychange`.
- Colores de la paleta (`bg-dg-error-fondo`/`text-dg-error`, `bg-dg-aviso-fondo`/`text-dg-aviso-texto`); sin tooltip (el botón tiene etiqueta visible) y sin hexadecimales.

## Archivos

Frontend: `src/components/AvisoCumplimientos.vue` (nuevo), `src/utils/semaforoCumplimiento.js`, `src/pages/ContadorDashboardPage.vue`, `src/pages/CumplimientosPage.vue`. Prueba: `test/avisoCumplimientos118.test.js` (nueva). Backend sin cambios.

## Pruebas

`avisoCumplimientos118.test.js`: texto del aviso (sin aviso, singular y plural, vencidos con por vencer, solo por vencer, filtro que lleva cada tono); forma del componente (`q-banner` con `role="status"`, enlace con `semaforo`, paleta, sin hexadecimales ni tooltip, mes actual, fallo silencioso, recarga al volver); `ContadorDashboardPage` lo muestra solo con `veCumplimientos`; `CumplimientosPage` lee `route.query.semaforo` validado.

**Rojo inicial:** con el archivo de pruebas escrito y sin código, falló al cargar (la función `avisoDeCumplimientos` no existía).

## Reporte de puertas

- Frontend: `lint:check` verde, `build` verde, `node --test` 3272/3272 (antes 3264), `prettier` aplicado a los cinco archivos tocados.
- Backend: no cambia, no se corrió de nuevo.
- Navegador (backend 3000 + frontend 9000 de `.claude/launch.json`, cuenta contadora `zz_test_` con una obligación vencida, una por vencer, una sin fecha y una cumplida): «Mi resumen» muestra el aviso rojo «Tienes 1 obligación fiscal vencida este mes. Además, 1 vence hoy o en los próximos 3 días.»; «Ver cumplimientos» abre `/cumplimientos?semaforo=vencido` con el filtro «Vencidos» activo y solo el cliente con la obligación vencida. Solo se probó la vista angosta (833 px) y solo con contador. No se probaron los casos «solo por vencer» ni «sin aviso» en navegador (los cubre la función pura). Servidores cerrados y 0 filas `zz_test_` al terminar.
