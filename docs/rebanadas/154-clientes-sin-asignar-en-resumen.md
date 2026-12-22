# 154 — Fila «Sin asignar» en los cumplimientos por persona

- **Riesgo:** medio (consulta nueva de clientes de todo el despacho; los permisos no cambian)
- **Estado:** implementada, revisada (`reviewer`, Opus) y probada en navegador; sin publicar
- **Origen:** opcional de la rebanada 149; el usuario pidió «Empieza con la fila «Sin asignar»».

## Reglas

- «Sin asignar» son los clientes activos que no llevan ningún contador ni auxiliar en `cliente_contador`. Un cliente ligado solo a una cuenta de otro rol también cuenta: tampoco sale en la lista por persona.
- La fila aparece solo si hay clientes y sube con la misma regla que los grupos (primero el que tiene vencidos). No lleva «Capturó».
- La ve quien ya veía la lista: el administrador y el contador con «Resumen del despacho». Con edición también se notifica.

## Cambios

- `GET /cumplimientos/equipo` devuelve además `sin_asignar`; `GET /cumplimientos/equipo/sin-asignar` da su tablero (mismos filtros, totales y páginas que una persona).
- `CumplimientosEquipo.vue`: se retira el aviso «no aparecen en esta lista»; «Ver todos los vencidos» sigue para el administrador. El detalle dice quién y dónde se asigna un contador.
- De paso, los nombres de dos líneas quedan alineados a la izquierda (salían centrados).

## Verificación

- Backend: `cumplimientosEquipoYNotificar.test.js`, prueba nueva roja antes del cambio (incluye el 403 sin permiso). Frontend: `cumplimientosEquipo147.test.js` y `revisionUi149.test.js`.
- Navegador (contador con lectura de «Resumen del despacho»): 833 y 320 px, sin desborde.
