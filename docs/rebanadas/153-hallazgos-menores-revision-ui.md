# 153 — Hallazgos menores de la revisión de interfaz

- **Riesgo:** bajo (solo frontend; estilos y tiempos)
- **Estado:** implementada y probada en navegador; sin publicar
- **Origen:** P3 de `.impeccable/critique/`; el usuario pidió «Seguir con menores».

## Cambios

- Entrada de página (`utils/aparecer.js`, toda la app): 250 ms, 12 px, sin desenfoque y 40 ms entre bloques (antes 500 ms, 24 px, 6 px de desenfoque y 90 ms). El login y el aviso de sesión caducada conservan la suya.
- Píldora de las pestañas: 250 ms (antes 450).
- `CumplimientoChip.vue`: responde al presionar (su transición no incluía `transform`) y el resaltado se va en 300 ms (antes 1200).
- `MisSolicitudesPage.vue`: al crear una solicitud, la lista se relee sin esqueleto; los dos botones van en un renglón desde 600 px.
- La pantalla «Resumen del equipo» se llama «Resumen del despacho» (decisión del usuario, 22 dic) en menú, título, encabezado, errores y ayuda de «Permisos». Los permisos conservan su nombre: `resumen_equipo` («Resumen del equipo») abre esa pantalla solo con el equipo y `resumen_despacho`, con todo el despacho. En «Mi equipo» el encabezado sigue igual.
- `CumplimientosPage.vue`: el encabezado «Seleccionar» cabe sin partirse.

## Verificación

- `test/revisionUi153.test.js` (7 pruebas) y `test/aparecer.test.js` con los tiempos nuevos: rojas antes del cambio. Lint, prettier, build y suite en verde, salvo la 139, previa.
- Navegador (administrador): Cumplimientos a 1440, Mis solicitudes a 768 y 610, Resumen a 1440, sin desborde.
- Revisión independiente (`reviewer-ligero`): si fallaba la primera carga de Mis solicitudes podía verse «Todavía no tienes solicitudes» o culparse al saldo; corregido.

## Opcionales

- Fila «Sin asignar» y `sin_cubrir` en Aprobaciones (requieren servidor).
