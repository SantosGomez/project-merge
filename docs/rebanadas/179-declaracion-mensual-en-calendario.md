# Rebanada 179 — «Declaración mensual» en «Mi Calendario» (aprobada)

> Desde la 184 (29 dic) ya no hay interruptor ni menú «Vencimientos»: los tres impuestos salen siempre juntos.

Riesgo: bajo (solo lectura; sin cambios en la base ni en permisos). Pedida por el usuario el 2026-12-28 como **propuesta funcional** y aprobada
ese mismo día. El interruptor empieza apagado: quien no lo encienda sigue viendo cada impuesto por separado, como en la 178.

## De dónde sale

Una contadora observó que ISR, IVA y retenciones se presentan en una sola declaración, pero el calendario los marca como tres
vencimientos por empresa, y que no se ve de qué clientes son. **Duda abierta:** no se sabe si todos los contadores trabajan así.

## Qué cambia

- Interruptor «Juntar ISR, IVA y retenciones», junto a «Mostrar vencimientos»: en computadora, los dos en el menú «Vencimientos» para que la
  cabecera quede en un renglón; en celular, dentro de «Opciones de la vista». Quien no ve cumplimientos conserva su interruptor suelto. Empieza **apagado**
  (cada impuesto en su etiqueta, como en la 178) y se recuerda por cuenta en ese equipo. Solo sale con los cumplimientos a la vista. Agregado
  para comparar las dos vistas; separa en la interfaz (`vencimientosDeCumplimientos`, `juntar`), sin otra petición al servidor.
- Encendido: Pago provisional de ISR, IVA mensual y Retenciones de ISR/IVA del mismo día y periodo salen en una etiqueta: «Declaración mensual» y debajo
  «5 clientes» (cada cliente se cuenta una vez) o el nombre si es uno solo.
- Las demás obligaciones (DIOT, Cuotas IMSS, Balanza, ISN, transporte) siguen cada una en su etiqueta.
- Al pulsar cualquier cumplimiento se abre una lista con el nombre y el RFC de cada cliente y, en la declaración, los impuestos que le
  faltan. «Abrir Cumplimientos» lleva al mes, como antes hacía el clic directo.
- Un cliente sale de la declaración cuando ninguno de sus impuestos de ese día queda pendiente o en proceso.
- Si una fecha se cambió a mano, ese impuesto sale en su propio día, también como «Declaración mensual».

«Cumplimientos» no cambia: ahí cada impuesto conserva su estado, pago e historial.

## Servidor

`GET /cumplimientos/calendario` devuelve `{ vencimientos: [{ fecha, periodo, obligacion, clientes: [{ id, nombre, rfc, obligaciones }] }] }`.
Antes traía `obligacion_id`, el conteo en `clientes` y `cliente`; solo lo usa «Mi Calendario». Mismo permiso y mismo alcance por cartera.
Qué obligaciones van en la declaración se dice en `config/obligaciones.js` (`declaracion`).

## Fuera de esta rebanada

**Fecha de la DIOT.** La contadora dice que vence a fin de mes; la 146 dejó confirmado que lleva el día 17 más los días por RFC. No se toca
hasta confirmar la regla.

## Preguntas abiertas

1. ¿ISR, IVA y retenciones siempre se presentan juntos? ¿En qué clientes no?
2. ¿Sirve ver «Declaración mensual · 5 clientes» y pulsar para saber quiénes son?
3. ¿Cuándo vence la DIOT? ¿Lleva días por RFC? ¿Y si cae en fin de semana?

## Presentación (mejora visual aprobada el 2026-12-28)

- **Etiquetas:** los cumplimientos van en fondo suave, sin borde ni píldora; el tipo en azul y los clientes debajo, en texto oscuro. Las juntas
  no cambian.
- **Tipos distinguibles:** un caso dice «Caso: cliente» (antes «Vence:») y conserva el color de su prioridad; una auditoría va en morado
  (`auditoria`, `auditoria-fondo` y `auditoria-borde` en la paleta); un cumplimiento, en azul y con su icono también en el Mes. Antes
  auditorías y cumplimientos compartían el mismo azul de fondo.
- **Lista:** primero cuándo vence, luego cuántos clientes; «ISR», «IVA» y «Retenciones» van en columnas a la derecha del cliente (el que no le
  falta deja su hueco). En celular bajan a su propia línea.
- **Menú «Vencimientos»:** un separador y la ayuda alineada con «Juntar…», que es lo que explica.
- **Vencidos:** un cumplimiento cuyo día ya pasó dice «Vencido · 11 clientes», con solo «Vencido» en rojo
  (toda la etiqueta en rojo parecía un caso de prioridad alta); la lista dice «Venció el…». El de hoy todavía no
  (misma regla que el tablero). Los casos y las auditorías no cambian.
- **Nombre completo en el Mes:** el de una obligación sigue debajo del icono y la etiqueta crece; el de una auditoría usa hasta dos líneas.
  El de un caso y el del cliente de un cumplimiento sí se recortan a una línea.
- **Aviso «No tienes juntas en este periodo»:** se quita con una X y ya no vuelve a salir para esa cuenta en ese equipo, en ningún periodo ni
  agenda. No depende de juntar la declaración: va en su propio commit (`272938a`). Los avisos de error no cambian.

Comprobado a 1440, 1024, 375 y 320 px, sin desborde ni errores de consola.

## Verificación

Pruebas en rojo antes del cambio. Navegador con una cuenta de contador y 18 clientes ficticios (ya borrados): Mes en computadora, celular
(375 y 320 px), interruptor apagado, encendido y recordado al recargar, lista de la declaración y de la DIOT, Esc con regreso del foco y «Abrir Cumplimientos». Después (28 dic), con cuentas
ficticias ya borradas: administrador (todos los clientes), auxiliar con permiso de Cumplimientos (su cartera y la de su contador, no la ajena) y
auxiliar sin él (sin menú, sin etiquetas y sin petición al servidor).

Cabecera en un renglón comprobada a 1366 y 1440 px con «septiembre de 2027»; entre 600 y 1439 px el título y
el selector de vista van más compactos (`BarraPeriodo.vue`). A 1280 px o menos pasa a dos renglones.

Con una junta en las próximas 24 h, su tarjeta (mínimo 430 px) no cabe junto a los controles: dos renglones a 1366 y 1440 px, tres a 1024 y uno
a 1920. En celular va en su propio renglón. Nada se corta. La tarjeta no cambió en esta rebanada.
