# Rebanada 178 — Cumplimientos pendientes en «Mi Calendario»

Riesgo: medio (ruta nueva de lectura con alcance por cartera). Pedida por el usuario el 2026-12-24. Primera de tres: siguen el mini calendario
en «Mi resumen» y las notas personales.

## Qué cambia

- Mes, Semana y Día marcan la fecha límite de los cumplimientos sin terminar (pendiente o en proceso), con el mismo interruptor «Mostrar vencimientos».
- Van agrupados por obligación y día: «IVA mensual» y debajo «12 clientes»; con uno solo, su nombre. Casi todo vence el 17: una etiqueta por
  cliente taparía el calendario.
- Al pulsar, abre «Cumplimientos» en ese mes, ordenado por fecha límite más cercana.
- Los ve quien tiene la sección «Cumplimientos» (administrador, contador y el auxiliar con la excepción), y solo de sus clientes. Nunca en la agenda
  de otra persona ni en Año.

## Servidor

`GET /cumplimientos/calendario?desde=&hasta=` (sección `cumplimientos`, lectura) devuelve
`{ vencimientos: [{ fecha, periodo, obligacion_id, obligacion, clientes, cliente }] }`; `cliente` solo viene si es uno.

- Celdas guardadas: valen con su `fecha_limite`, de cualquier mes.
- Celdas sin guardar, o guardadas sin fecha y sin terminar, del mes de trabajo en adelante: la fecha se calcula (`fechaLimiteDeCliente`) y **no se guarda**. De meses anteriores no se inventan.
- Una obligación sin día límite (ISN, Balanza) no sale hasta capturarlo en Ajustes → Obligaciones.

Sin cambios en la base ni en permisos.

## Límite conocido

«Cumplimientos» solo genera las fechas del mes de trabajo: al abrir desde el calendario un mes futuro, el tablero todavía las muestra sin fecha.

En celular, la cuadrícula del Mes no marca qué días tienen vencimientos (ya pasaba con los casos): salen al elegir el día.

## Cambio en lo que ya existía

El aviso flotante «No tienes juntas en este periodo» se oculta en computadora cuando hay vencimientos (de cualquier tipo) a la vista, porque los tapaba.

## Verificación

Pruebas en rojo antes del cambio. Frontend 3932, eslint, prettier y build bien; servidor completo 2331 antes de los dos últimos casos y sus 16
pruebas después. Navegador: contador en Mes, Semana, celular (375 px), clic, interruptor, fallo y «Reintentar»; auxiliar sin permiso.
Revisión independiente: un hallazgo medio (lo guardado sin fecha desaparecía), corregido con prueba.
