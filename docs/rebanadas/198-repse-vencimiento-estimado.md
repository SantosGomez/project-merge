# Rebanada 198 — REPSE: vencimiento estimado cuando el padrón no lo trae

Riesgo: bajo (solo interfaz). Aprobada por el usuario el 2026-12-30 («Mostrar estimada»). Sin cambios de base ni de servidor.

## Causa

El padrón da por vigentes algunos registros con el vencimiento vacío. Salían «Vigente» y «Sin fecha», y nunca avisaban de la renovación. El único caso
visto se había registrado dos meses antes; el motivo no está confirmado.

## Qué cambia

- **Cálculo (`vencimientoRepse`):** sin fecha oficial se suman tres años a la fecha de registro. El estado, el semáforo, el periodo y el aviso de la
  e.firma la usan. No se guarda: al volver a consultar, la fecha oficial la sustituye si el padrón ya la trae.
- **Pantalla:** «Estimada» bajo el periodo y «(estimada)» en el detalle, que explica cómo se calculó y pide confirmarla en el aviso de registro.
- **Sin estimar:** si la suma ya había pasado el día de la consulta, el registro se renovó y la cuenta no sirve; sigue «Vigente» y «Sin fecha».

No se usa la e.firma para obtener esta fecha: no se ha comprobado que el portal la muestre dentro de la cuenta.

## Verificación

Pruebas en rojo antes (`satRepse`). Frontend completo, lint, prettier y build. Navegador como contador con datos `zz_test_` (borrados): 1440, 1280,
1024, 768, 375 y 320 px, sin desborde ni errores de consola, y el detalle. Sin revisión independiente.
