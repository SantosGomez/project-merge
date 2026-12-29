# Rebanada 188 — El contador ve en Monitoreo SAT los clientes de su equipo

Riesgo: medio (permisos). Aprobada por el usuario el 2026-12-29.

## Qué cambia

- En Monitoreo SAT, el contador ve sus clientes y los asignados directamente a sus auxiliares: tabla, historial y PDF. Antes solo veía los suyos.

## Reglas

- El auxiliar sigue viendo los suyos y los de su contador; no ve los propios de otro auxiliar del mismo equipo.
- Un contador no ve los clientes de otro equipo. Si el auxiliar deja el equipo, el contador deja de ver los clientes de ese auxiliar.
- Es solo consulta: registrar e.firma y elegir clientes en las demás pantallas siguen con la regla anterior (`condicionDeElegibles`, sin cambios).
- Sin migración ni cambios de interfaz.

## Verificación

- Prueba en rojo antes del cambio: `Backend/test/sat.test.js` («el contador ve también los clientes de sus auxiliares…», 188).
- Suite del backend: 157 archivos, 2316 pruebas, 0 fallidas. Revisión independiente (Opus): APROBADO, sin hallazgos que bloqueen; se aplicó su sugerencia de usar un RFC exclusivo en la prueba.
- No se probó en navegador: la interfaz no cambia.
