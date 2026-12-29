# Rebanada 184 — ISR, IVA y retenciones siempre juntos

Riesgo: bajo (solo interfaz; sin cambios en el servidor, la base ni los permisos). Decidida y aprobada por el usuario el 2026-12-29.

## Qué cambia

- «Mi Calendario» y el mini calendario de «Mi resumen» muestran siempre «Declaración mensual». Ya no existe el interruptor «Juntar ISR, IVA y
  retenciones» (179) y se ignora la preferencia guardada en cada equipo, también la de quien los tenía por separado.
- Como solo queda «Mostrar vencimientos», desaparece el menú «Vencimientos» de computadora y el interruptor va suelto para todos.
- El anuncio de la 2.6.0 ya no pide encender la opción. El número de versión no cambia.

«Cumplimientos» sigue con cada impuesto en su columna, y la lista del calendario sigue diciendo qué le falta a cada cliente.

## Verificación

Pruebas en rojo antes del cambio (3). Frontend 3955, lint, prettier y build bien. Navegador con un contador y tres clientes ficticios (ya borrados),
con «por separado» guardado de antes: Mes, lista de clientes, «Mostrar vencimientos» apagado y encendido, y «Mi resumen»; Mes sin desborde a 1440, 1366,
1024, 375 y 320 px; cabecera en un renglón a 1366 y 1440 px con «septiembre de 2027». No probado: administrador, auxiliar ni teléfono real.
