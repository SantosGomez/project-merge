# Rebanada 199 — REPSE: periodo de renovación por meses completos

Riesgo: medio (corrige una fecha límite). Aprobada por el usuario el 2026-12-30 («Corregir periodo»). Solo interfaz.

## Causa

La 197 contaba tres meses hacia atrás desde el día exacto del vencimiento. El calendario de la STPS (DOF, 21-02-2024) usa meses completos: los tres
anteriores al mes en que vence, y al terminar el portal cierra la renovación. La vista habría dado días de más: con vencimiento 10-10-2027 decía
hasta el 10-10 y el límite es el 30-09. No llegó a producción. Lo detectó el usuario al comparar con su Excel, que era correcto.

## Qué cambia

- **Periodo (`periodoRepse`):** del día 1 del tercer mes anterior al último día del mes anterior al vencimiento. Verde, amarillo y rojo por mes.
- **«Periodo cerrado» (rojo):** del fin del periodo al día del vencimiento. Cuenta en «Requieren atención» como un vencido. El detalle pide volver a
  consultar si ya se renovó.
- **e.firma:** el aviso se compara con el fin del periodo: «Vence antes de que termine el periodo».

## Fuentes

- Calendario reproducido por Santamarina y Steta (feb 2024), registros de 2021 a 2023. El DOF no se pudo abrir (certificado). Para 2024 en adelante se
  aplica el mismo patrón.
- El periodo coincide con el Excel del despacho para un registro real que vence el 10-10-2027.
- **Confirmado en el portal** (30-12-2026, sesión abierta por el usuario con su e.firma, solo lectura): para ese mismo registro muestra «Periodo de
  renovación: 2027-07-01 al 2027-09-30», igual que la vista. La misma pantalla tiene «Cancelar registro» y «Actualizar datos».

## Verificación

Pruebas en rojo antes (6 de `satRepse`), con filas del calendario oficial. Frontend completo, lint, prettier y build. Navegador como contador con datos
`zz_test_` (borrados): 1440, 1280, 1024, 768, 375 y 320 px, sin desborde ni errores de consola, y el detalle.

Revisión independiente (Opus): APROBADO. Se agregó la prueba que sugirió para las tarjetas.
