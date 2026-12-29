# Rebanada 181 — Mini calendario en «Mi resumen»

Riesgo: bajo (solo interfaz; sin cambios en el servidor, la base ni los permisos). Aprobada por el usuario el 2026-12-28, en la versión
«con lista del día». Segunda de las tres pedidas con la 178; sigue la de notas personales.

## Qué cambia

- Pestaña «Casos» de «Mi resumen» (contador y auxiliar): tarjeta «Tu calendario» con **el mismo calendario del dashboard del administrador**
  (`CalendarioAdministrador.vue`, pedido por el usuario el 2026-12-28; antes tenía un diseño propio con una marca por tipo). A la izquierda
  desde 1280 px; en pantallas menores, arriba de «Tus próximos vencimientos», con la tira de la semana y «Ver mes».
- Cada día lleva un punto por lo más urgente: vencido, vence pronto o a tiempo, con la regla del administrador. Azul, «Solo juntas»: ese día no vence nada
  pero hay juntas. Si hay las dos cosas gana el vencimiento, y la junta se ve en la lista.
- Al elegir un día sale su lista: juntas por hora, casos, auditorías y cumplimientos. «Abrir en Mi Calendario» lleva a ese día.
- Al cambiar de mes se conserva el número del día elegido.

El componente común recibe opciones nuevas (`titulo`, `nombreDelMes`, `conFiltro`, `leyenda`, evento `cambiar-mes` y espacio final); sin ellas,
el del administrador queda como estaba.

## Reglas

- Sin acceso a «Mi Calendario» no aparece. Auditorías: contador con la sección. Cumplimientos: quien tenga la sección (el auxiliar, por excepción).
- Si se apagó «Mostrar vencimientos» en «Mi Calendario», aquí salen solo las juntas y se dice por qué.
- Si algo no carga (también los casos), avisa con «Reintentar» y un día vacío dice que no se pudo comprobar, no que no hay nada. Al volver a la
  ventana se relee en silencio; si esa relectura falla, se conserva lo que ya se veía.
- Las ausencias quedan fuera de esta versión, a propósito.

## Relación con la 179

Respeta «Juntar ISR, IVA y retenciones»: apagado, cada impuesto en su renglón; encendido, «Declaración mensual». Desde la 184 no hay interruptor: siempre «Declaración mensual».

## Verificación

Pruebas en rojo antes del cambio. Frontend 3939, lint, prettier y build bien. Navegador con cuentas ficticias (ya borradas): contador, auxiliar y
auxiliar con permiso de Cumplimientos; 1440, 1024, 375 y 320 px sin desborde; teclado, cambio de mes, fallo de cumplimientos y de casos con «Reintentar»,
interruptor apagado (antes de agregar el texto que lo explica) y enlace a «Mi Calendario». Revisión independiente: dos hallazgos medios (fallo de casos sin aviso; día vacío que afirmaba «nada» con error),
corregidos con prueba. Falta: teléfono real.

Tras adaptarlo al del administrador (28 dic): frontend 3942, lint, prettier y build bien. Navegador con cuentas ficticias (ya borradas): contador a 1440,
1024, 375 y 320 px sin desborde ni errores; interruptor encendido y apagado, cambio de mes y «Hoy»; administrador con su título, filtro, leyenda y modo día
iguales. Después: auxiliar con y sin permiso de Cumplimientos, y fallo de carga con «Reintentar». No repetida con esta versión: la revisión
independiente. Falta: teléfono real.
