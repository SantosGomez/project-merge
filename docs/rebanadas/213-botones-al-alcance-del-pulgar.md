# Rebanada 213: botones al alcance del pulgar en celular

Estado: hecha el 31-12-2026, sin subir a producción. Sale de la revisión de la versión de teléfono a 375 px; el usuario eligió solo la prioridad alta.

## Qué cambia

- **Botón de crear abajo (menos de 600 px):** `components/BotonFlotante.vue`, fijo abajo a la derecha, en «Mis casos», Resumen del despacho (caso o auditoría, según la pestaña), Honorarios, Proyectos especiales, Mis solicitudes y Ajustes → Clientes. El de arriba lleva `gt-xs` y sale desde 600 px. Respeta los mismos permisos.
- **Texto visible** (`con-texto`) en Resumen del despacho y Mis solicitudes, porque ahí el «+» solo sería ambiguo.
- **Iconos de fecha y hora a 44 px:** `control-touch` en los 26 botones que faltaban (también en escritorio, donde el campo sigue midiendo lo mismo).
- **Ayuda del vencimiento** en «Registrar caso»: 44 × 44 px, sin encimarse con el calendario.

## Qué se dejó igual

- **Documentos:** «Nueva recepción» ya es la primera opción de la barra inferior; un botón flotante la repetiría.
- Con la lista vacía, el botón de la tarjeta y el flotante conviven, como ya pasaba en Auditorías.

## Comprobado

- `test/botonesPulgar213.test.js`; dos pruebas anteriores que comparaban la lista exacta de clases aceptan `gt-xs`.
- Pruebas 4142/4142, lint, prettier y build.
- Navegador: las seis pantallas a 375 px, «Registrar caso» a 320 px y, menos «Mis casos», también a 1280 px (sin flotante). Al cerrar «Nuevo cliente» el foco vuelve al botón flotante.
- Sin comprobar: teléfono real y los demás formularios con fecha uno por uno.

## Opcionales (de la misma revisión)

Paginación de Cumplimientos (28 × 30 px), filtros de estado de Auditorías (32 px), tarjetas de Monitoreo SAT y Direccionamiento, «Guardar borrador» abajo en Nueva recepción y `viewport-fit=cover` para iPhone.
