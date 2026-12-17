# 132 — Borrador de la recepción de documentos

- **Riesgo:** medio (tabla nueva y tres rutas en `/doc`)
- **Implementa:** Claude (sonnet)
- **Estado:** aprobada por el usuario (2026-12-17: tabla nueva, todos los campos menos firmas y archivos; después, «opción 1»: borradores **compartidos** por cliente o grupo y sección para que un contador ayude a recepción); sin commit hasta que lo pida

## Historia

Como contador, quiero guardar a medias lo capturado en «Nueva recepción» ligado a un cliente o grupo, para retomarlo después y no volver a capturarlo.

## Criterios de aceptación

1. **Tabla `documento_borradores`** (`seed.js`, repetible): `usuario_id` (quien lo guardó por última vez), `clave` (`c<id>` o `g<id>`), `cliente_id`, `grupo_id`, `datos` (JSON), con índice único por `clave` (uno por cliente o grupo; la migración pasa el índice viejo por cuenta a este) y borrado en cascada con la cuenta, el cliente y el grupo.
2. **Rutas** (sección `recepcion`): `GET /doc/borradores` (lectura), `PUT /doc/borradores` y `DELETE /doc/borradores/:id` (edición). Son personales: nadie ve ni borra los de otra cuenta (404). Guardar de nuevo el mismo cliente o grupo reemplaza el borrador.
3. **Qué se guarda:** lista blanca en `logica/borradorRecepcion.mjs` (empresa que recibe, cliente, asunto, departamento, tipos, periodo, prioridad, contador, vía, carpetas, aviso por correo, observaciones, modo y empresas del grupo). **Nunca** firmas ni archivos.
4. **Pantalla:** botón «Guardar borrador» (pide haber elegido quién entrega), menú «Borradores» (traer o eliminar con confirmación) y, al elegir un cliente o grupo que tiene borrador, aviso «Tienes un borrador guardado · Traer borrador».
5. **Al traerlo** solo se usan valores que siguen en los catálogos; el resto se deja para elegirlo.
6. **Se borra** al registrar la recepción (cliente o grupo registrado), para todos.

## Archivos

Backend: `logica/borradorRecepcion.mjs`, `rutas/borradores.mjs` (+ pruebas), `documentoRoutes.js`, `seed.js`, `test/borradoresRecepcion.test.js` (en `MINIMOS`, 7), `autorizacionMatriz.test.js`.
Frontend: `composables/borradorRecepcion.js`, `servicios/api.js`, `pages/IndexPage.vue`, catálogo de permisos (copia), `modulos.js`, router y menú (+ `test/borradoresRecepcion132.test.js`).

## Reporte

Pruebas nuevas en verde en backend y frontend; `lint`, `build` y `node --test` del frontend en verde. Probado en navegador (guardar, recargar, menú, traer, aviso al elegir el cliente y vista móvil). El borrado al registrar se cubre con prueba de texto; no se hizo un registro completo con firmas en el navegador.
