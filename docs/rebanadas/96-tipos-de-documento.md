# Rebanada 96 — Catálogo de tipos de documento

Riesgo: bajo (datos de catálogo; sin cambio de estructura). Aprobada por el usuario el 2026-12-08.

## Pedido aprobado

1. Agregar los 20 tipos propuestos (salen del análisis de 365 formatos de recepción y entrega del despacho).
2. Reemplazar los 5 de la maqueta que no estén en la lista.
3. Dejar para después: contenedor, original/copia y rango de periodos.

## Hecho

- `Backend/src/config/tiposDocumento.js`: los 20 tipos y los 5 anteriores.
- `seed.js`: `sembrarTiposDocumento()` agrega los que faltan y quita un tipo anterior solo si ningún documento ni `cliente_doc_requeridos` lo usa (si lo usan, se conserva para no romper datos).
- `autollenado.js` (maqueta): las plantillas usan nombres del catálogo nuevo.
- Pruebas: `test/tiposDocumento.test.js` (4); `unificacion.test.js` ajustada (ya no son 5 tipos).

## Puertas

Backend: pruebas de documentos y unificación en verde, `verificarPruebas.js` OK (112 archivos, 0 fallidas). Frontend: `lint:check` 0, `prettier --check` verde, `autollenado.test.js` 9/9. Navegador no corrido (sin cambios de interfaz).
