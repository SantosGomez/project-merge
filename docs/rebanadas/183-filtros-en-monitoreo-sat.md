# Rebanada 183 — Filtros en Monitoreo SAT

Riesgo: medio (cambia la consulta del resumen). Aprobada por el usuario el 2026-12-29: tarjetas que filtran, filtros y dos arreglos; sin commit.

## Qué cambia

- Tarjetas del resumen: «Constancias de hoy» y «Opiniones 32-D de hoy» muestran las que faltan; «Con alerta» y «e.firma vencida o por vencer», sus
  clientes. Al pulsar una se quitan los demás filtros y la búsqueda, para que la lista coincida con su número. Sin clientes que mostrar no se pulsa.
- Botón «Filtros»: falta de hoy, opinión 32-D, e.firma, estatus, régimen fiscal y sin revisión reciente. Se suman entre sí, con «Solo clientes con
  alerta» y con la búsqueda. Los activos salen como etiquetas que se quitan de una en una, con el total y «Limpiar filtros».
- Arreglo 1: si la última revisión no obtuvo la 32-D, el resumen conserva el último resultado conocido, su fecha (`fechaOpinion`) y su PDF. Antes un
  negativo desaparecía de las alertas cuando la descarga siguiente fallaba.
- Arreglo 2: cuando nadie coincide se dice «Ningún cliente coincide con la búsqueda o los filtros», no «Todavía no hay revisiones».

## Reglas

- La lógica vive en `modulos/sat/logica/filtrosSat.js`; el panel, en `components/FiltrosSat.vue`. Estatus y régimen salen de los datos.
- La opinión cuenta como «de hoy» si cualquier intento de hoy la obtuvo, aunque el último falle.
- Con cartera (contador y auxiliar), el PDF anterior solo se ofrece si está ligado al mismo cliente, igual que `pdfVigente`.
- La constancia no cambió: sigue saliendo de la última revisión.

## Verificación

Pruebas en rojo antes del cambio. Servidor 2306 e interfaz 3958 sin fallos; lint, prettier y build bien. Navegador como administrador con datos ficticios
(ya borrados) a 1440, 375 y 320 px, sin desborde. No se probó en navegador como contador ni en un teléfono real.
