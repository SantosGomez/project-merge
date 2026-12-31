# Rebanada 212: acuses de Seguimiento y cliente del visor de PDFs en celular

**Pedido (31-dic-2026):** dos capturas del usuario. En Seguimiento de documentos, «Ver» y «Descargar» dejaban el nombre del acuse en unos 60 px. En el visor de PDFs, elegir cliente abría la lista cruda de Quasar.

## Qué cambia (solo interfaz)

- **Acuses:** en menos de 600 px, «Ver» y «Descargar» bajan a su propia línea, del mismo ancho y 44 px de alto. En computadora siguen al lado.
- **Visor de PDFs (menos de 1024 px):** el campo «Cliente» muestra nombre y RFC con «Cambiar», y abre el selector de Recepción de documentos (regla de `AGENTS.md`). Cada tarjeta dice qué documentos hay: CSF, 32-D, IMSS. Busca por nombre sin acentos o RFC; Enter elige si queda uno. La lista fija de escritorio no cambia.

## Dónde

- `modulos/documentos/pages/SeguimientoPage.vue`: `.acuse` y `.acuse__acciones`.
- `modulos/sat/pages/VisorSatPage.vue` y `opcionesDelVisor` en `modulos/sat/logica/historialVisor.js`.
- `SelectorClienteDialogo.vue`: prop opcional `sinClave` (el RFC encabeza la tarjeta; se usa junto con `ocultarRfc`), `etiquetas` opcionales por cliente, y `seleccionado` acepta texto. Apagado por omisión: las demás pantallas no cambian.
- `test/seguimientoVisorCelular212.test.js`.

## Comprobación

- Pruebas del frontend, eslint, prettier y build en verde.
- En navegador con cuenta `zz_test_` (borrada): acuses a 320, 375 y 1280 px; visor a 375 px (abrir, buscar, elegir con Enter y ver que cambia el documento).
- **Sin comprobar:** teléfono real y el visor en tableta.
