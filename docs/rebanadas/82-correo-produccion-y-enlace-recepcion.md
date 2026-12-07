# 82 — Correo en producción y enlace del aviso de recepción

- **Estado:** hecha (2026-12-07). Pedida por el usuario: activar los avisos por correo con `avisos@delgrow.mx` y que el enlace del correo lleve a donde corresponde.
- **Riesgo:** bajo (una ruta en un aviso y variables del compose). Revisó el orquestador: el cambio es de dos líneas con su prueba.

## Cambios

1. `docker-compose.yml` pasa al backend `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` y `APP_URL` (vacías = sin correo, como antes). `.env.example` documenta Google Workspace (`smtp.gmail.com`, 465, contraseña de aplicación) y que `APP_URL` es la URL del túnel.
2. `armarAvisoRecepcion` (`Backend/src/modulos/documentos/logica/avisosCorreo.mjs`): el botón del correo «Documentación recibida» llevaba a `/documentos/direccionamiento`, que el contador no tiene («Acceso denegado»). Ahora lleva a `/documentos/dashboard` con el texto «Ver en Documentos».

## Comprobado

- La vuelta al enlace después del login ya existía (`?redirect=` en el router y en `LoginPage.vue`). En el navegador, sin sesión, `/#/documentos/dashboard` → login con `zz_test_` contador → abre Documentos. Con el enlace viejo, el mismo contador veía «Acceso denegado».
- `avisosCorreo.test.mjs` en rojo con la ruta vieja y verde con la nueva. Documentos 360/360. `verificarPruebas.js` 1358 pruebas, 0 fallidas. Cuenta de prueba borrada (0 `zz_test_`).
- La conexión con Gmail se comprobó con `transporter.verify()`, sin enviar ningún correo.

## Pendiente

- `APP_URL` es la URL del túnel: si el túnel se recrea, la URL cambia y hay que actualizarla en el `.env` (junto con `CORS_ORIGENES`) y hacer `up -d backend`.
