# Rebanada 175 — Historial de solicitudes de e.firma en un diálogo

Riesgo: bajo (solo interfaz). Pedida por el usuario el 2026-12-24: la lista estorbaba al entrar a Monitoreo SAT.

## Qué cambia

- En la pantalla queda una tarjeta de un renglón con «Ver solicitudes» y «Registrar e.firma».
- La lista completa, con su error y «Cancelar solicitud», vive en `components/SolicitudesEfirmaDialog.vue`. Al abrirlo se vuelve a consultar.
- La tarjeta resume el estado: «Todas las solicitudes están registradas.», «N en espera» o «N sin registrar: revisa el motivo» (`resumenSolicitudes`).
  Solo cuenta la última solicitud de cada RFC, así que un error ya corregido no vuelve a avisar.
- El servidor y los permisos no cambian.

## Verificación

Pruebas en rojo antes del cambio. Frontend 3914 en verde, lint, prettier y build bien.
Navegador (administrador, solicitudes simuladas): lista, cancelar, vacío, error de carga, Escape, y sin desborde a 1440, 1024, 768, 375 y 320 px.
No se probó con la cuenta de un contador, que ve el título «Mis solicitudes de e.firma» y no ve quién la subió.
