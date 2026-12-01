# 44 — Web Push: avisos en la barra del teléfono con la app cerrada

- **Riesgo:** alto (dependencia nueva, tabla nueva, service worker, datos del aviso viajan a servicios push de terceros)
- **Implementa:** Claude (`implementer`, sonnet)
- **Revisa:** Claude (`reviewer`, opus)
- **Estado:** aprobada (en implementación, sin commit)

## Historia

Como persona que usa la app en el teléfono, quiero recibir los avisos de la campana en la barra de notificaciones aunque la app esté cerrada o el celular bloqueado, para enterarme de un caso, junta o mensaje sin tener la app abierta.

## Cómo está hoy

- Los avisos nacen todos en `NotificacionModel.crear` (casos, juntas, auxiliares, auditorías): un solo punto donde enganchar el envío.
- `utils/notificacionesNavegador.js` solo notifica con la pestaña abierta pero oculta (API `Notification`). El botón de activar vive en `CampanaAvisos.vue`.
- `src-pwa/sw/custom-sw.js` existe pero `quasar.config.js` usa `GenerateSW`, así que hoy no se usa.

## Decisiones por aprobar

1. **Dependencia nueva:** `web-push` en `Backend/package.json`.
2. **Tabla nueva** `suscripciones_push` (`seed.js`, `CREATE TABLE IF NOT EXISTS`, sin DROP/ALTER destructivo): `id`, `usuario_id` (FK a `usuarios`), `endpoint` (UNIQUE, TEXT/VARCHAR 500), `p256dh`, `auth`, `user_agent` (opcional), `creada_en`. Una cuenta puede tener varias (teléfono + PC).
3. **Variables de entorno:** `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_CONTACTO` (`mailto:` del despacho). Se generan con un script en `Backend/src/utils/` y la privada nunca se versiona. Sin llaves, el envío se omite sin error (como hoy el correo sin SMTP).
4. **Service worker:** pasar `workboxMode` a `InjectManifest` y usar `src-pwa/sw/custom-sw.js` con los eventos `push` y `notificationclick`. Riesgo: cambia el mecanismo de caché de la PWA; se prueba que la app siga cargando y actualizándose.
5. **Requisitos de plataforma (no se pueden evitar):** HTTPS (túnel o dominio real; en `http://` de la LAN no funciona), Android con Chrome, iPhone con iOS 16.4+ y la app instalada en la pantalla de inicio.

## Criterios de aceptación

1. **API** (`pushRoutes.js` / `pushController.js` / `SuscripcionPushModel.js`, registrada en `app.js` y en la tabla de `autorizacionMatriz.test.js`):
   - `GET /push/clave` → clave pública VAPID (la necesita el navegador para suscribirse).
   - `POST /push/suscripciones` → guarda la suscripción de la cuenta con sesión (idempotente por `endpoint`; si el endpoint ya era de otra cuenta, se reasigna a la actual). Errores en tres partes con `buildError`.
   - `DELETE /push/suscripciones` → quita la suscripción del equipo (por `endpoint` en el cuerpo).
   - Se cierra sesión o se desactiva: se elimina la suscripción de ese equipo.
2. **Envío:** `NotificacionModel.crear` dispara `enviarPush(usuarioId, { titulo, cuerpo, url })` sin esperar (como `avisarPorCorreo`: nunca rompe ni retrasa la operación). La `url` es la misma ruta que usa el correo (`/contador/casos?casoId=…`, `/juntas?juntaId=…`). Respuesta `404/410` del servicio push → se borra esa suscripción. Otros fallos → `registrarError` de `bitacoraSeguridad.js`, no `console.error`.
3. **Privacidad:** el cuerpo del push es el mismo texto del aviso que ya ve la persona; nunca incluye datos de otras cuentas. Un tercero no recibe pushes ajenos (solo se envía a las suscripciones de `usuarioId`).
4. **Frontend:**
   - `services/pushService.js` (axios): clave, suscribir, desuscribir.
   - `utils/notificacionesPush.js`: pide permiso, suscribe con `pushManager.subscribe` y manda la suscripción al backend. Se integra en el mismo botón «Avisos en este equipo» de `CampanaAvisos.vue` (no se añade otro): al activar, se usa Web Push si el navegador lo soporta y, si no, queda la notificación actual.
   - En iPhone sin la app instalada, el texto explica: «En iPhone, agrega la app a la pantalla de inicio (Compartir → Agregar a pantalla de inicio) y actívalos desde ahí.» Textos en español, en tú, con tooltip.
   - Con la app abierta y visible no se muestra push duplicado: el service worker no notifica si hay una ventana de la app en primer plano.
   - `notificationclick` abre o enfoca la app en la `url` del aviso (pasa por el login con `?redirect=` si no hay sesión).
5. **Pruebas (TDD, sin enviar a servicios reales):** `web-push` se inyecta como dependencia falsa. Backend: guardar idempotente, reasignar, borrar, 401 sin sesión, envío omitido sin llaves, borrado ante 410, no rompe `crear` si el push falla. Frontend: utilidad con `Notification`/`pushManager` inyectados. Datos de prueba `zz_test_`.

## Archivos probables

Backend: `package.json`, `src/utils/seed.js`, `src/models/SuscripcionPushModel.js` (nuevo), `src/models/NotificacionModel.js`, `src/controllers/pushController.js` (nuevo), `src/routes/pushRoutes.js` (nuevo), `src/app.js`, `src/utils/push.js` (nuevo), script de llaves VAPID, `.env.example`, pruebas nuevas, `test/autorizacionMatriz.test.js`, `soporte-pruebas/verificarPruebas.js` (`MINIMOS`).

Frontend: `quasar.config.js`, `src-pwa/sw/custom-sw.js`, `src/services/pushService.js` (nuevo), `src/utils/notificacionesPush.js` (nuevo), `src/components/CampanaAvisos.vue`, pruebas nuevas.

## Fuera de alcance

Preferencias por tipo de aviso, push a la versión de escritorio (Electron), resumen agrupado de varios avisos, y cuenta SMTP/HTTPS de producción.

## Cómo se verifica

Puertas de AGENTS.md en ambas carpetas, más prueba manual en un Android real con HTTPS (túnel): activar, cerrar la app, provocar un aviso y tocar la notificación. iPhone queda como prueba manual del usuario.

## Reporte y opcionales

**Implementado (sin commit).**

Backend: `web-push` ^4 en `package.json`; tabla `suscripciones_push` en `seed.js` (CREATE IF NOT EXISTS, FK a `usuarios` con cascada); `SuscripcionPushModel.js`, `PushController.js` (nombre PascalCase como el resto de controladores), `pushRoutes.js` (registrada en `app.js` y en la matriz); `utils/push.js` (`enviarPush`, `web-push` inyectable, 404/410 borran la suscripción, fallos a la bitácora sin endpoint); `utils/generarLlavesVapid.js`; `NotificacionModel.crear` dispara `enviarPush` sin esperar y acepta `ruta` opcional (si no, la deduce del caso o la junta); `MensajeAuditoriaController` pasa la ruta del chat. Variables `VAPID_*` en `.env.example` (raíz) y en `docker-compose.yml`. Pruebas nuevas: `suscripcionesPush.test.js` (16) y `envioPush.test.js` (12), ambas en `MINIMOS`.

Frontend: `quasar.config.js` pasa a `InjectManifest` (`extendPWAInjectManifestOptions` conserva la exclusión de logos); `src-pwa/sw/custom-sw.js` + `avisosPush.js` (push, no notifica con la app a la vista, `notificationclick` abre o enfoca la ruta en modo hash); `pushService.js`; `notificacionesPush.js`; `CampanaAvisos.vue` y el interruptor de «Mi perfil» activan/desactivan Web Push, y con push activo la pestaña no repite la notificación; texto de iPhone; `session.cerrarSesionVoluntaria` quita la suscripción antes de revocar la sesión. Pruebas: `pushService`, `notificacionesPush`, `swPush`, y ajustes en `pwa.test.js` y `sessionStore.test.js`.

Decisiones no cubiertas por la rebanada:
- Los endpoints solo se aceptan si son https y de un servicio push conocido (googleapis.com, push.services.mozilla.com, push.apple.com, notify.windows.com): evita que el servidor haga peticiones a direcciones arbitrarias (SSRF).
- `GET /push/clave` responde 503 si falta alguna de las tres variables; el frontend entonces deja la notificación de siempre.
- Solo se quita la suscripción al cerrar sesión de forma voluntaria; un cierre por caducidad no la quita (queda pendiente).
- `NotificacionModel.crear` puede correr dentro de una transacción: el push sale antes del commit.
- Se pasó `docker-compose.yml` con las tres variables y se actualizó el texto de los tooltips («notificación de Windows» → «en este equipo»).

Puertas: backend `verificarPruebas.js` 901 pruebas, 5 fallidas en `clientes.test.js` (3) y `juntas.test.js` (1-2): son pruebas de esquema que esperan columnas de `clientes`/`juntas` y la BD compartida tiene otras (`clave`, `email`, `telefono`); no tocan esta rebanada. Resto verde, matriz incluida. Frontend: `node --test` 1948/1948, eslint limpio, `prettier --check` limpio en lo nuevo, `npm run build` y `quasar build -m pwa` correctos; `sw.js` generado con el manifiesto inyectado; en Chromium real el service worker se registra, precachea y la app carga el login.

No verificado: envío real, Android/iPhone con HTTPS. En iPhone queda por comprobar si iOS acepta no mostrar la notificación cuando la app está a la vista.
