# Rebanada 214: listas, cifras y páginas en celular (prioridad media)

Estado: hecha el 31-12-2026, sin subir a producción. Sale de la revisión de la versión de teléfono (ver 213).

## Qué cambia

- **Paginación, en toda la app:** los números miden 44 px de alto en pantallas táctiles. La regla ya existía en `app.scss`, pero QPagination pone `min-height: 0` en línea y la anulaba (quedaban en 28 × 30); ahora lleva `!important`. El ancho es de 44 px a 375 y cede hasta unos 36 px a 320 (o si hay botones de inicio y final) para no partirse en dos renglones.
- **Monitoreo SAT (menos de 600 px):** tarjetas de cifras compactas en dos columnas y lista de 10 en 10 (`logica/paginasSat.js`). Al cambiar de página se sube al inicio de la lista; al buscar o filtrar se vuelve a la primera. En tableta y escritorio siguen todos los clientes.
- **Direccionamiento (menos de 600 px):** las tres cifras en una fila, sin icono.
- **Nueva recepción (menos de 600 px):** «Guardar borrador» también al final, junto a «Registrar y generar acuse».

## Qué se dejó igual

- **Filtros de estado de Auditorías:** se ven de 32 px, pero su área táctil ya llega a 44 px (comprobado tocando 5 px afuera del borde). El hallazgo de la revisión era falso: medía solo lo visible.

## Comprobado

- `test/celularMedia214.test.js`, pruebas completas del frontend, lint, prettier y build.
- Navegador a 375 y 320 px sin desborde, y a 1280 px sin cambios. Monitoreo SAT pasó de 10,217 a 3,789 px de alto a 375 px.
- Sin comprobar: teléfono real y guardar un borrador desde el botón de abajo (usa la misma función que el de arriba).
