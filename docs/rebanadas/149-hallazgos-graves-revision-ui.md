# 149 — Hallazgos graves de la revisión de interfaz

- **Riesgo:** bajo (solo frontend; sin cambios de servidor ni de datos)
- **Estado:** implementada y probada en navegador; sin publicar
- **Origen:** revisión del 2026-12-22; el usuario eligió «Los 5 graves».

## Cambios

1. `AprobacionesPage.vue`: «Aprobar» pide confirmación con persona, fechas y duración; el foco inicia en «Volver».
2. `CumplimientosEquipo.vue`: avisa que los clientes sin contador ni auxiliar no aparecen. «Ver todos los vencidos» abre Cumplimientos con el mismo mes, solo para el administrador (prop `veTodos`).
3. `agruparPersonas`: en cada grupo, primero más vencidos y luego más por vencer. Un grupo sin vencidos pasa después del que sí tiene; en los demás casos, primero los auxiliares.
4. `CumplimientosPage.vue`: obligaciones de las tarjetas en rejilla; desde 600 px el estado va pegado a su obligación.
5. `ObligacionesClienteDialog.vue`: cada casilla lleva el nombre de su obligación (`aria-label`).

## Verificación

- `test/revisionUi149.test.js` (6 pruebas, rojas antes del cambio), lint, prettier y build en verde.
- Suite del frontend: 3737 pasan y falla 1, la 139, previa, por `modulos.js` sin commit.
- Navegador (administrador): Aprobaciones a 1440, Resumen a 1440 y 320, Cumplimientos a 1280, 768 y 320. Sin desborde. No se aprobó ninguna solicitud.

## Opcionales

- Fila «Sin asignar» con sus cifras en el resumen por persona (requiere servidor).
- Hallazgos 6 a 17 y menores, en `.impeccable/critique/`.
