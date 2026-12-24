# Rebanada 166 — Permisos: dar «Confirmar horas repuestas» desde Ajustes

Riesgo: medio (permiso nuevo y datos de otras personas). Revisión: `reviewer`. Aprobada por el usuario el 2026-12-24.

## Decisiones del usuario

- La cuenta de recepción debe poder confirmar que se repusieron las horas (rebanada 164), sin aprobar permisos.
- Se habilita por persona en Ajustes → Usuarios → «Permisos». Los administradores y el rol RH ya confirman desde «Aprobaciones».
- El encargado de cada persona conserva su casilla.

## Servidor (sin cambios en la base)

1. Sección `reposiciones` del módulo `rh`: ningún rol la tiene por omisión, solo la recibe un `empleado` y solo como «Puede editar».
2. `GET /rh/reposiciones?estado=pendiente|historial`: permisos aprobados con horas por reponer, menos los propios. Sin motivo,
   descripción ni quién aprobó: el motivo puede ser de salud.
3. `PATCH /rh/solicitudes/:id/reposicion` acepta también esta sección, solo para las solicitudes de esa lista (las demás, 404) y
   responde con los mismos campos recortados. La propia, 403.

## Pantallas

- «Horas repuestas» (`/rh/horas-repuestas`, `HorasRepuestasPage.vue`): pestañas «Por confirmar» y «Confirmadas» con la ficha y la
  casilla de siempre, sin «Ver pase». Al marcar o desmarcar avisa a qué pestaña pasó.
- En «Permisos», con el rol RH la opción sale apagada y explica que ya confirma desde «Aprobaciones».

## Para habilitarla en producción

Después de publicar: Ajustes → Usuarios → la cuenta de recepción → «Permisos» → Solicitud de Permisos con rol «Empleado» →
«Confirmar horas repuestas» en «Puede editar».

## Cierre (2026-12-24)

`reviewer`: APROBADO. Se corrigieron dos detalles que señaló: la línea «Aprobada» repetida en la ficha y una primera carga fallida que
podía verse como lista vacía. Backend 2256 pruebas y frontend 3875, sin fallas. Navegador con administrador (dar el permiso) y recepcionista
(marcar, desmarcar, casilla apagada antes del día, «Aprobaciones» denegada) a 1024 y 320 px.
Opcional sin hacer: al marcar con teclado, el foco se pierde porque la ficha sale de la lista; `PUT` de permisos guarda (sin efecto)
una sección de `rh` que el rol no puede recibir (anterior a esta rebanada).
