# 158 · La campana abre los avisos de solicitudes

**Pedido:** al tocar en la campana un aviso de «Solicitud de Permisos», abrir su pantalla (aprobado el 22-12-2026).

## Qué cambia

- Columna nueva `notificaciones.ruta` (VARCHAR 255, NULL; `migrarRutaDeAvisos` en `seed.js`, repetible, no toca filas).
- `NotificacionModel.crear` guarda la `ruta` que ya recibía para el push; `GET /notificaciones` la devuelve.
- `destinoDeAviso` enlaza solo rutas que empiezan con `/rh/`. Juntas y casos conservan su destino.
- El destino lleva `?aviso=`; `usarAvisoDeCampana` relee la lista si la pantalla ya estaba abierta (en Aprobaciones vuelve
  a «Pendientes») y lo quita de la dirección.

## Límites

- Abre la pantalla y pestaña donde está la solicitud, no resalta una en particular.
- Los avisos anteriores a la migración no tienen ruta y siguen sin enlace.
- Los de proyectos y chat de auditoría ya guardan su ruta, pero no se enlazan: no se pidió.

## Reporte

Pruebas: `rhEncargado` 25, `prioridadAdmin` 6, `campanaSolicitudes158` 6; frontend 3809; lint, formato y build en verde. En
`prioridadAdmin` y `respuestasJuntas` se agregó `ruta` a las listas exactas de campos. Navegador (vista de celular): abrir desde otro
módulo, estando ya en la pantalla y desde «Historial». Sin revisión independiente (cambio pequeño).
