# 117 — Cumplimientos: tarjetas de totales y filtro de semáforo para contador y auxiliar

- **Riesgo:** bajo (reutiliza la consulta de totales y el filtro que ya existían; sin tablas, rutas ni permisos nuevos)
- **Implementa:** Claude
- **Estado:** implementada, sin revisión del `reviewer`, sin commit

## Historia

Como contador (o auxiliar con acceso), quiero ver en «Cumplimientos» las cifras del mes de mi propia cartera (Vencidos, Vencen pronto, Sin fecha, Pendientes y Cumplidos) y poder filtrar por «Vencidos» o «Vencen pronto», para saber qué atender sin revisar cliente por cliente.

## Decisiones (del usuario)

- Opción 2 de dos: primero esta mejora en la propia vista; después, un aviso en «Mi resumen» con el número de vencidos (rebanada aparte, aún no hecha).
- No cambia el filtro «Contador»: sigue siendo solo del administrador.

## Decisiones de la implementación

- **Backend:** `tableroDelMes` (`cumplimientoController.js`) manda `conTotales: true` a todos. `totalesDelTablero` ya aplicaba `condicionDeElegibles(usuario)`, así que cada quien recibe solo los totales de su alcance (administrador: todos; contador: su cartera; auxiliar: su cartera o la de su contador). El filtro `semaforo` ya funcionaba para todos.
- **Frontend:** `CumplimientosPage.vue` quita `v-if="veTodos"` de `CumplimientosTotales` y manda `semaforo` siempre. `veTodos` queda solo para el filtro «Contador» y la lista de contadores.
- **Texto:** el aviso sin resultados deja de decir «Cambia el contador» (quien no es administrador no tiene ese filtro): ahora «Quita el filtro para ver todos.»
- Sin cambios en el catálogo de permisos ni en `autorizacionMatriz.test.js` (no hay ruta nueva).

## Archivos

Backend: `src/controllers/cumplimientoController.js`. Frontend: `src/pages/CumplimientosPage.vue`. Pruebas: `Backend/test/cumplimientosTotales.test.js` y `Seguimiento-proyectos/test/cumplimientosTotales104c.test.js`.

## Pruebas

- Backend: la prueba «solo se devuelven con alcance total» se reemplazó por dos: el contador y el auxiliar reciben `totales` de su alcance sin contar clientes ajenos (el contador B no ve los de A), y los totales del contador no dependen de la búsqueda ni del filtro `semaforo`.
- Frontend: las tarjetas ya no dependen de `veTodos`, el filtro «Contador» sí, y `semaforo` viaja sin condición.
- **Rojo inicial:** con las pruebas escritas y sin código fallaron 2 del backend y 2 del frontend, por aserto.

## Reporte de puertas

- Backend: `cumplimientosTotales` 15/0, `cumplimientosTablero` 19/0, `cumplimientosBase` 17/0, `autorizacionMatriz` 40/0, `permisosCatalogo` 10/0; `verificarPruebas.js` OK (123 archivos, 1559 pruebas, 0 fallidas).
- Frontend: `lint:check` verde, `build` verde, `node --test` 3264/3264, `prettier --check --end-of-line auto` verde en los dos archivos tocados.
- Navegador (cuenta contadora `zz_test_` con dos clientes y celdas vencida, por vencer, sin fecha y cumplida): ve las cinco tarjetas con sus cifras, no ve el filtro «Contador»; al pulsar «Vencidos» queda solo el cliente con la obligación vencida, el aviso «Mostrando solo los clientes…» y «Quitar el filtro». Solo se probó la vista móvil del panel (833 px) y solo con contador; administrador y auxiliar quedan cubiertos por las pruebas de API. Al terminar quedaron 0 filas `zz_test_`.
