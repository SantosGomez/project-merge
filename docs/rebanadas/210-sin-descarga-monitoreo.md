# Rebanada 210: «Sin descarga» en Monitoreo SAT

**Pedido (31-dic-2026):** los clientes con «No» en «¿Descargar constancia y opinión 32-D?» (208) salían como «Pendiente» o «Sin revisión reciente» y contaban como faltantes.

## Qué cambia

- La columna «Constancia» dice «Sin descarga» (gris), con el motivo al pasar el cursor.
- La opinión 32-D conserva su último resultado con fecha; si nunca hubo uno, dice «Sin descarga».
- No cuentan en «Constancias de hoy», «Opiniones 32-D de hoy» ni en los completos del encabezado, que agrega «· N sin descarga». Tampoco salen en «Falta de hoy» ni en «Sin revisión reciente».
- La tarjeta «Clientes» los sigue contando.
- Siguen siendo alerta si su e.firma vence o si su último resultado fue negativo: es información real y se ve con su fecha.

## Dónde

- `satController.resumen` agrega `sinDescarga` por RFC con `rfcsSinDescargaSat`, la misma lista que usa el motor. Sin cambios en la base.
- `logica/urgenciaSat.js`: `faltaConstancia`, `faltaOpinion` y `resumenDescargas`, que usan los filtros, las tarjetas y el orden.
- Pruebas: `test/satSinDescarga210.test.js` y una en `Backend/test/sat.test.js`.

## Límite

- Un cliente en «No» del que nunca hubo una revisión no aparece en Monitoreo SAT (la tabla sale de las revisiones).
