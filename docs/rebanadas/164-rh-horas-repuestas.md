# Rebanada 164 — Permisos: confirmar que se repusieron las horas

Riesgo: medio (columnas nuevas y permiso de escritura). Revisión: `reviewer`. Aprobada por el usuario el 2026-12-23.

## Decisiones del usuario

- Casilla «Sí repuso las horas» en los permisos aprobados que llevan reposición.
- La marcan el encargado de esa solicitud o Recursos Humanos; nadie la suya.
- Se puede desmarcar. Cada cambio queda en la bitácora.
- Dos columnas nuevas en `rh_solicitudes`: quién confirmó y cuándo. Se habilita desde el día de la reposición.

## Servidor

1. `rh_solicitudes.reposicion_confirmada_por` (INT NULL, llave a `usuarios`, SET NULL) y `reposicion_confirmada_en` (DATETIME NULL).
   Hay confirmación si `reposicion_confirmada_en` no es NULL.
2. `PATCH /rh/solicitudes/:id/reposicion` con `{ cumplida: true|false }` (otro valor, 400).
   - Puede quien es el encargado guardado con edición en «Mis solicitudes» o quien tiene edición en «Aprobaciones». Los demás, 404.
   - La propia: 403 si puede aprobar; si no, 404.
   - 409 si no está aprobada, no lleva reposición, falta para ese día (solo al marcar) o ya estaba así. UPDATE condicional.
   - Bitácora `rh_reposicion` con la solicitud y el valor.
3. Las listas traen `reposicion_confirmada_en` y `nombre_reposicion_confirmada_por`.

## Pantallas

- `SolicitudRhItem.vue`: bajo «Reposición de horas» se lee si falta confirmar, desde cuándo se puede o quién lo confirmó y cuándo.
  Lo ve también quien pidió el permiso. La casilla sale en los historiales de «Por autorizar» y «Aprobaciones» con permiso de edición.
- «Pedir permiso»: al activar la reposición se avisa que el encargado o Recursos Humanos confirmará que se repusieron las horas.
- El pase en PDF no cambia.

## Cierre (2026-12-23)

`reviewer`: APROBADO, sin fallos que bloqueen. Navegador con encargado, Recursos Humanos y auxiliar: marcar, desmarcar con teclado, casilla
apagada antes del día, 409 con dos sesiones (avisa y relee) y sin desborde a 1024, 768, 375 y 320 px. Opcional sin hacer: si se guarda pero
falla la relectura inmediata, el texto bajo la casilla queda atrasado hasta la siguiente recarga.
