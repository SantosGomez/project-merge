# 152 — Hallazgos medios de la revisión de interfaz

- **Riesgo:** bajo (solo frontend; sin cambios de servidor ni de datos)
- **Estado:** implementada y probada en navegador; sin publicar
- **Origen:** hallazgos 6 a 17 de `.impeccable/critique/`; el usuario pidió «Seguir con los medios».

## Cambios

- **6.** `app.scss`: `.q-btn--round.control-touch` da 44 px a los botones redondos y densos de toda la app (Quasar los dejaba en 34). `AuditoriasTabla.vue`: menos relleno bajo 1200 px, porque con ese tamaño «Acciones» se salía a 1024.
- **7.** `CumplimientosTotales.vue`: una cifra en cero no lleva color.
- **8.** `AdminDashboardPage.vue`: en la pestaña «Cumplimientos» se ocultan «Requiere atención» y el calendario, y el contenido usa todo el ancho.
- **9.** `CumplimientosEquipo.vue`: filtrar y cambiar de página conservan la lista y el foco; si falla, avisa.
- **10.** `CumplimientosPage.vue`: en la tabla, las acciones son iconos con tooltip; en las tarjetas siguen con texto.
- **11.** La tabla vacía ofrece «Quitar los filtros», y la URL sigue al mes, al filtro y al orden.
- **12.** Nombres completos: tooltip en las tablas de RH, y varios renglones en celular y en el calendario de ausencias.
- **13.** «Le corresponden» en Ajustes de vacaciones.
- **14.** Si falla el saldo, «Pedir vacaciones» queda deshabilitado y explica por qué.
- **15.** Aprobaciones muestra el saldo que queda (con permiso de «Ajustes de vacaciones») o por qué no se puede aprobar y «Ver quién falta ese mes» (con permiso del calendario, que acepta `?mes=AAAA-MM`). Usa la API que ya existía.
- **16.** `app.scss`: los días de la semana de los calendarios se leen (Quasar los dejaba al 38 % de opacidad).
- **17.** `NotificarClienteDialog.vue`: sin correo, botón a los clientes de Ajustes para quien puede abrirlos.

## Verificación

- `test/revisionUi152.test.js` (13 pruebas, rojas antes del cambio), lint, prettier y build en verde.
- Navegador (administrador): RH, Cumplimientos y Resumen entre 320 y 1440, y ocho vistas más con los mismos botones a 375, 768, 1024 y 1280, sin desborde. No se guardó, aprobó ni envió nada.
- El texto del saldo y el fallo del saldo se probaron simulando la respuesta.

- Revisión independiente (`reviewer-ligero`): encontró que el texto podía decir «le quedan -5 días»; corregido, igual que el foco al quitar filtros.

## Opcionales

- Límite conocido: si un periodo ya caducó con días sin cubrir, Aprobaciones puede mostrar saldo y el servidor rechazar la aprobación con su aviso. Evitarlo requiere que la API entregue `sin_cubrir`.
- Hallazgos menores y fila «Sin asignar» (requiere servidor), en `.impeccable/critique/`.
