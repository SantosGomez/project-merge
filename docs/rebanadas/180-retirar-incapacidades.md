# Rebanada 180 — Retirar «Incapacidades» de Recursos Humanos

Riesgo: medio (toca permisos y lo que el servidor envía a los calendarios). Pedida por el usuario el 2026-12-28: la sección no se va a usar.
Decisión del usuario: borrar el código y sus pruebas; **la tabla `rh_incapacidades` y sus datos se quedan**.

## Qué cambia

- Permisos: la sección `incapacidades` sale del catálogo del backend y de su copia del frontend. Una excepción guardada en
  `usuario_permisos` para esa sección queda sin efecto.
- Recursos Humanos: sin opción de menú, pantalla, formulario ni rutas `/rh/incapacidades`.
- «Calendario de ausencias» y «Mi Calendario»: el servidor ya no consulta la tabla, así que una incapacidad guardada no sale para nadie.
- Textos: la tarjeta del módulo dice «Permisos y vacaciones del equipo».

## Qué no cambia

- El seed sigue creando `rh_incapacidades` (con una nota de que está en desuso).
- Solicitudes, vacaciones, aprobaciones y áreas.
- Los anuncios de versiones anteriores (`novedades.js`) que mencionan incapacidades: son historial.

## Antes de publicar

- Contar las filas de `rh_incapacidades` en producción: lo que haya dejará de verse en la aplicación.

## Para recuperarla

El código está en el commit `d8c4066` (rebanada 142) y en los de las rebanadas 143 y 144.
