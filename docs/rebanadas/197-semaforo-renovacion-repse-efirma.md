# Rebanada 197 — Semáforo de renovación en REPSE y e.firma

Riesgo: medio. Aprobada por el usuario el 2026-12-30 («REPSE y e.firma»; sin correos ni informes). Sin cambios de base.

## Qué cambia

- **REPSE:** los tres meses previos al vencimiento van en verde («Renovar: mes 1 de 3»), amarillo («mes 2 de 3») y rojo («último mes»). Antes del
  periodo sigue «Vigente» en verde y después «Vencido» en rojo. La columna «Vigencia» pasa a «Renovación», con inicio y fin del periodo; los meses
  se cuentan hacia atrás desde el día exacto del vencimiento.
- **e.firma en REPSE:** columna «e.firma vence», tomada de la última revisión del Monitoreo SAT («Sin dato» si ahí no se revisa). Avisa «Vence antes
  que el REPSE» solo durante la renovación, porque sin e.firma no se entra al portal; si ya venció, «Renuévala para entrar al portal».
- **Monitoreo SAT:** la e.firma va en verde de 90 a 61 días, amarillo de 60 a 31 y rojo de 30 a vencida (antes, amarillo desde 30). Lo que cuenta
  como alerta no cambia: 30 días o menos.
- La tabla de REPSE pasa a tarjetas debajo de 1280 px (antes 1100), por la columna nueva.

El amarillo es el `dg-vence-pronto-fondo` de la paleta; no se agregó un naranja.

## Verificación

Pruebas en rojo antes: `satRepse`, `satUrgencia` y `repse.test.js`. Backend completo (`verificarPruebas.js`), frontend completo, lint, prettier y
build. Navegador como contador con datos `zz_test_` (borrados): 1440, 1280, 1024, 768, 375 y 320 px, sin desborde ni errores de consola, y el detalle.

Revisión independiente (Opus): APROBADO. Se aplicaron cuatro sugerencias menores: aviso con la e.firma vencida, aviso en el detalle, negrita en rojo y
prueba de cartera con RFC repetido. Tras ellas no se repitió el navegador.

## Por confirmar con quien lleva la tabla de Excel

- Que el periodo son los tres meses **antes** de vencer.
- El Excel usa meses completos; la vista, la fecha exacta.
