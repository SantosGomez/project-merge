# Rebanada 140 — Solicitud de permisos (día completo o por horas) con aprobación de RH

Riesgo: medio-alto (tabla nueva, endpoints nuevos con permisos por sección, avisos y concurrencia). Revisión: `reviewer`.
Aprobada por el usuario el 2026-12-21 (2 de 5 del módulo de Recursos Humanos), incluida la tabla nueva `rh_solicitudes`.
Quedan fuera: vacaciones (141), incapacidades (142), calendario de ausencias y fecha de ingreso (143).

## Decisiones del usuario

- El permiso es por **día completo** (uno o varios días) o **por horas** (un solo día, con hora de inicio y de fin).
- Aprueba o rechaza **solo RH** (rol `rh` del módulo, incluido el administrador). Nadie resuelve su propia solicitud.

## Criterios

1. **Tabla** `rh_solicitudes` (`migrarRh()` en `seed.js`, repetible, sin borrar datos): `id`, `usuario_id` (FK a `usuarios`, CASCADE),
   `tipo` (`'permiso'` por omisión; la 141 agregará `'vacaciones'`), `fecha_inicio`/`fecha_fin` DATE, `hora_inicio`/`hora_fin` TIME NULL,
   `motivo` VARCHAR(500), `estado` ENUM(`pendiente`,`aprobada`,`rechazada`,`cancelada`), `resuelto_por` (FK, SET NULL), `resuelto_en`,
   `motivo_rechazo`, `creado_en`, `actualizado_en`; índices `(usuario_id, estado)` y `(estado, creado_en)`.
2. **API** (`/rh`, `rhRoutes.js` → `rhController.js` → `RhModel.js`; reglas puras en `utils/rhSolicitudes.js`; fechas y horas como
   AAAA-MM-DD y HH:MM; errores con `buildError`; bitácora `rh_solicitud_creada`, `_cancelada` y `_resuelta`, sin el motivo):
   - `GET /rh/solicitudes/mias` (`mis_solicitudes`, lectura): solo las propias, la más reciente primero.
   - `POST /rh/solicitudes` (`mis_solicitudes`, edición): crea siempre a nombre de quien llama. 400 si falta el motivo o pasa de 500, si
     `fecha_fin` < `fecha_inicio`, si por horas la fecha final no es la inicial, falta una de las horas, la hora de fin no es posterior o el
     formato no es HH:MM, o si el inicio es de hace más de 30 días. 409 si se traslapa con una pendiente o aprobada de la misma persona (días;
     dentro del mismo día, horas; las horas contiguas no chocan; un permiso por horas y uno de día completo del mismo día sí). La revisión y
     el INSERT van en una transacción con `SELECT … FOR UPDATE` sobre la cuenta, así dos peticiones iguales a la vez no pasan las dos.
   - `PATCH /rh/solicitudes/:id/cancelar` (`mis_solicitudes`, edición): solo el dueño y solo si está pendiente (UPDATE condicional). Una
     ajena o inexistente responde 404 con el mismo mensaje; una ya resuelta o cancelada, 409.
   - `GET /rh/solicitudes?estado=pendiente|historial` (`aprobaciones`, lectura): todas, con `nombre_solicitante` y `nombre_resuelto_por`;
     pendientes, las más antiguas primero; historial (aprobadas, rechazadas y canceladas), las más recientes primero. Sin estado: 400.
   - `PATCH /rh/solicitudes/:id/resolver` (`aprobaciones`, edición), `{ decision: 'aprobar'|'rechazar', motivo_rechazo }`: el motivo es
     obligatorio al rechazar (≤ 500); UPDATE `WHERE estado = 'pendiente'` (409 si ya se resolvió o canceló: de dos resoluciones a la vez
     gana una); guarda `resuelto_por` y `resuelto_en`; 403 si es la propia solicitud (aunque sea RH o administrador). Avisa al solicitante
     con `NotificacionModel.crear` (campana y push «Delgrow Flow», abre `/rh/mis-solicitudes`): «Tu permiso del 22-12-2026 fue aprobado.» /
     «… de 09:00 a 11:00 fue rechazado. Motivo: …». Si el aviso falla, se registra y la resolución se queda guardada.
3. **Pruebas del backend**: `Backend/test/rhSolicitudes.test.js` (en `MINIMOS`) y las cinco rutas en `autorizacionMatriz.test.js`.
4. **Frontend**: `Seguimiento-proyectos/src/services/rhService.js`; lógica pura en `src/modulos/rh/logica/solicitudes.js` (etiquetas,
   resúmenes, validación del formulario con los mismos criterios del backend); componentes `SolicitudRhItem.vue`,
   `SolicitudPermisoDialog.vue` y `RechazarSolicitudDialog.vue`; `MisSolicitudesPage.vue` y `AprobacionesPage.vue` reemplazan
   `SeccionPronto` (las otras tres secciones siguen igual).
   - Mis solicitudes: lista con chip de estado (texto visible y colores de la paleta), motivo de rechazo, botón «Pedir permiso» (diálogo con
     «Día completo» / «Por horas», q-date y q-time, motivo), «Cancelar solicitud» con confirmación solo en las pendientes, estado vacío.
     Sin edición, la página es de solo consulta.
   - Aprobaciones: pestañas «Pendientes» e «Historial», «Aprobar» y «Rechazar» (diálogo con motivo obligatorio), recarga en silencio en
     `visibilitychange`, sin desborde de 1440 a 320 px.
5. **Pruebas del frontend**: `test/rhSolicitudes140.test.js` (lógica, servicio con api falsa y estructura de las pantallas). Se ajustó
   `test/rhModulo.test.js` (139): ahora solo exige `SeccionPronto` en las tres páginas que siguen pendientes.

## Reporte del implementer

Hecha el 2026-12-21, sin commit.

Rojo: `rhSolicitudes.test.js` fallaba con 404 en todas las rutas y «Table rh_solicitudes doesn't exist»; `rhSolicitudes140.test.js` no
cargaba por módulos inexistentes.

Puertas: backend `rhSolicitudes.test.js` 29 y `autorizacionMatriz.test.js` 40 en verde; `verificarPruebas.js` OK (1929 pruebas, 0 fallidas).
Frontend `node --test` 3618 en verde, eslint sin errores, prettier limpio en lo tocado, `npm run build` OK. Navegador real con un empleado
`zz_test_` (pidió por día completo y por horas, vio el 409 por traslape, canceló) y un RH `zz_test_` (aprobó, rechazó con motivo, vio el
historial); sin desborde a 1440, 1024, 768, 375 y 320 px (la vista de 375 y 320 con la emulación del panel). 0 filas `zz_test_%` al final.

## Cierre (orquestador)

Revisión (reviewer): APROBADO, sin fallos bloqueantes. Puertas: backend rhSolicitudes 29, autorizacionMatriz 40 y verificarPruebas OK (1929 pruebas); frontend `node --test` 3618, eslint y prettier limpios; 0 filas `zz_test_%`.

Observaciones pendientes (sin bloquear):
- `AprobacionesPage.vue` (corregido el 2026-12-21): RH veía «Aprobar» y «Rechazar» en sus propias solicitudes y el servidor respondía 403. Ahora se ocultan y dice «Es tu solicitud. Otra persona de RH debe resolverla.» (`esSolicitudPropia`, con prueba). Sin probar en navegador.
- `rhController.js`: el aviso corta el texto a 500 caracteres y con un motivo de rechazo muy largo se pierde el final en la campana.
- El mensaje de traslape suena rígido.
