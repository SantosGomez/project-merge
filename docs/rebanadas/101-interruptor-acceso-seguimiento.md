# Rebanada 101 — Interruptor «Tiene acceso» de Seguimiento en «Permisos»

Riesgo: medio (cambia quién puede entrar a un módulo, sin tablas nuevas). Revisión: `reviewer`.
Estado: **implementada (2026-12-09); falta la revisión y la prueba en navegador.**

## Punto de partida

- En Ajustes → Usuarios → «Permisos» (`PermisosUsuarioDialog.vue`) solo Documentos tenía el interruptor «Tiene acceso»;
  Seguimiento solo mostraba una nota («el acceso lo da su rol general») y sus secciones.
- Toda cuenta tiene una fila `usuario_modulos` de Seguimiento (rol NULL), así que `tieneAcceso` de Seguimiento era siempre
  verdadero. El frontend (`tieneAccesoSeguimiento`) ya decide la tarjeta del selector por las secciones: sin ninguna
  sección con acceso, la tarjeta sale apagada.
- `requierePermiso` lee la BD en cada petición y exige al menos `lectura` en la sección de la ruta.

## Decisiones del usuario (2026-12-09)

- Dar o quitar el acceso a ambos módulos con un interruptor, sin cambiar el rol general (`usuarios.rol`).
- Apagar Seguimiento: todas sus secciones quedan en `sin_acceso` por excepción (no cambia el rol, no borra datos).
  Encenderlo: se quitan esas excepciones y vuelve al nivel que da su rol.
- Sin tablas ni cambios de esquema: usa `usuario_permisos` y el `PUT /ajustes/usuarios/:id/permisos` existente.

## Diseño

- **Backend (`PermisoModel.construirDetalle`)**: `tieneAcceso` de Seguimiento = tiene la fila **y** al menos una sección con
  nivel distinto de `sin_acceso`. Documentos sigue igual (la fila). Efectos: el directorio de Usuarios deja de listar el chip
  «Seguimiento» de una cuenta apagada (su `personalizado` sigue en verdadero). `nivelDelRol` conserva el nivel real del rol
  para poder volver. El PUT, el controlador y `requierePermiso` no cambian: bajar todas las secciones ya era válido para
  cualquier rol que no tenga una sección protegida (solo `clientes_ajustes` de administrador y sistemas lo es).
- **Frontend (`utils/permisosUsuario.js`)**: `cambiarAccesoSeguimiento(form, valor)` (apagar → todas en `sin_acceso`; encender →
  `nivelDelRol`). `cuerpoParaGuardar` ya no salta Seguimiento apagado: manda sus secciones que cambiaron, nunca `rol`. Es una
  sola operación al guardar con `hayDatosSinGuardar` y `cuerpoParaGuardar`.
- **Diálogo**: interruptor «Tiene acceso» en la cabecera de Seguimiento (con el mismo aspecto y tooltip que Documentos),
  deshabilitado para administrador (siempre tiene acceso) y para sistemas (entra solo por sus secciones, por su rol Mi
  Calendario). Apagado, los selectores de nivel quedan deshabilitados y «Según su rol» sigue visible. Notas nuevas de tres
  partes, en tú. Nadie cambia sus propios permisos (403 ya existente).

## Corrección del reviewer: cuentas sin fila de Seguimiento

Hay cuentas reales (auxiliares y practicantes) que solo tienen Documentos y **no tienen fila** de Seguimiento en
`usuario_modulos`; para ellas el interruptor parecía encendido y no hacía nada. Decisión: el interruptor se muestra
**apagado** (mismo aspecto, sin nota de error) y **encender crea la fila** dentro de la transacción de `guardarPermisos`:
`fijarRolDeModulo(id, 'seguimiento', cuenta.rol)` con el rol general **leído de la base, nunca del cliente**. Si ese rol
no está en el catálogo de Seguimiento (p. ej. `''`): 400 de tres partes y no se crea nada. `construirDetalle` entrega
para una cuenta sin fila `tieneAcceso: false`, `nivel: sin_acceso` y `nivelDelRol` real (para saber a qué volver). Apagar una
cuenta sin fila no hace nada. Los bloqueos de administrador y sistemas siguen.

## Límite conocido

Las rutas `/actividades`, `/jornadas`, `/informes`, `GET /clientes`, `/clientes/mi-cartera|catalogo|vinculos` y
`/eventos/pase` no usan `requierePermiso`: siguen abiertas para una cuenta con Seguimiento apagado. No se cambian aquí.

## Hallazgo (difiere del encargo)

El encargo decía que sistemas «no entra a Seguimiento por su rol». Desde la rebanada 73 sí entra por **Mi Calendario**
(`calendario: edicion` en su rol). Además `clientes_ajustes` es `edicion` fija para administrador y sistemas (no baja), así
que apagar a esas dos cuentas daría 400. Por eso el interruptor va deshabilitado para ambas y la nota de sistemas lo explica.

## Criterios de aceptación

1. Apagar (PUT con todas las secciones en `sin_acceso`) a contador, auxiliar, recepcionista o administrativo: 200,
   `tieneAcceso: false`, todas las secciones en `sin_acceso`, `usuarios.rol` igual.
2. Encender (secciones al nivel del rol): `tieneAcceso: true`, sin excepciones guardadas.
3. Con Seguimiento apagado, sus rutas dan 403 (`/auditorias`, `/juntas`), el perfil trae todo en `sin_acceso` y Documentos se
   conserva.
4. Administrador y sistemas: apagar da 400 y no se guarda nada a medias; los propios permisos siguen en 403.
5. Cuenta sin fila: el GET la muestra apagada; el PUT que la enciende crea la fila con su rol general y deja el nivel del rol (entra a `/auditorias`); rol general inválido → 400 sin fila; apagarla no crea nada.
6. Frontend: pruebas de `cambiarAccesoSeguimiento`, cuerpo del PUT y texto del diálogo.
7. Puertas: backend por archivo + `verificarPruebas.js`; frontend `lint:check`, `prettier --check`, `build`, `node --test`;
   navegador (escritorio y 375 px) con cuenta de contador: apagar, guardar, ver tarjeta apagada en `/modulos` y que Documentos siga.

## Archivos

Backend: `src/models/PermisoModel.js`, `test/interruptorSeguimiento.test.js` (15, en `MINIMOS`),
`soporte-pruebas/verificarPruebas.js`. Frontend: `src/utils/permisosUsuario.js`, `src/components/PermisosUsuarioDialog.vue`,
`test/interruptorSeguimiento101.test.js` (10), `test/permisosUsuario.test.js` (una aserción de texto actualizada).

## Reporte

Implementada. Roja primero: backend, `tieneAcceso` seguía en `true` tras apagar (5 fallos); frontend, faltaba el export
`cambiarAccesoSeguimiento`. Se actualizó en `permisosUsuario.test.js` la aserción `/lo da su rol general/` (texto de la nota
obsoleta) por `/Su rol general es/`; ningún otro aserto cambió. Puertas verdes: backend todos los archivos con
`--test-concurrency=1` y `verificarPruebas.js` (117 archivos, OK), frontend `lint:check`, `prettier --check`, `build` y
`node --test` (3044). 0 filas `zz_test_`. Pendiente: reviewer y navegador.

Corrección (cuentas sin fila): `PermisoModel.js` crea la fila al encender y valida el rol general; pruebas nuevas en
`interruptorSeguimiento.test.js` (3; en rojo, encender no creaba la fila y apagar daba 400) y una de frontend (el cuerpo del
PUT de una cuenta apagada; pasó sin cambio porque el contrato ya servía). Puertas verdes: backend por archivo y
`verificarPruebas.js` (1437 de 1320), frontend `lint:check`, prettier y `node --test` (3045); 0 filas `zz_test_`.
