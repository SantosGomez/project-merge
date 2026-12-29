# Rebanada 185 — Filtros en «Mi Calendario»

Riesgo: bajo (solo interfaz; sin cambios en el servidor, la base ni los permisos). Aprobada por el usuario el 2026-12-29: «Tipo y cliente».

## Qué cambia

- El botón «Filtros» reemplaza al interruptor «Mostrar vencimientos». Abre un panel (`FiltrosCalendario.vue`) con «Qué mostrar» (Juntas, Casos,
  Auditorías, Cumplimientos y Ausencias) y «Cliente». Indica cuántos hay puestos. En celular el panel va dentro de «Opciones de la vista».
- Cada persona ve solo los tipos que le tocan. En la vista de año y en la agenda de otra persona solo hay Juntas y Ausencias.
- Los tipos se recuerdan por cuenta y equipo; el cliente no. Quien tenía apagado «Mostrar vencimientos» empieza con esos tres tipos ocultos.
- Con un cliente elegido, un cumplimiento compartido muestra solo ese cliente, y las ausencias no salen. Se compara el id del catálogo; un registro
  antiguo sin id, por el nombre. Un «Ocupado» de otra agenda no se quita, porque no dice de quién es.
- Un aviso con «Quitar filtros» sale si las juntas están ocultas o si se ve un solo cliente. Al guardar una junta que los filtros esconden, se dice.
- El mini calendario de «Mi resumen» respeta los tipos ocultos y nombra cuáles.

Reglas en `utils/filtrosCalendario.js`. Fuera: filtros por prioridad y por impuesto.

## Verificación

Pruebas en rojo antes del cambio. Frontend 3966, lint, prettier y build bien. Navegador con un contador y tres clientes ficticios (ya borrados): tipos,
cliente, recarga, preferencia anterior, año, semana, día y «Mi resumen»; sin desborde a 1440, 1366, 1024, 375 y 320 px, y cabecera en un renglón a 1366 y
1440 px con «septiembre de 2027» y un filtro puesto. No probado en navegador: administrador, auxiliar, recepción, agenda de otra persona ni teléfono real.
