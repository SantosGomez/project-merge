# Rebanada 192 — Revisión de interfaz: los menores

Riesgo: bajo (solo frontend). Aprobada por el usuario el 2026-12-29. Sale de la sección «Menores» de
`.impeccable/critique/2026-12-30T00-25-19Z__seguimiento-proyectos-src.md`.

## Qué cambia

- **Acceso denegado:** a un administrador o a sistemas les dice que nadie cambia sus propios permisos y que lo pidan a otra cuenta de administrador
  o de sistemas. Los demás roles ven el mismo texto de antes.
- **Resumen de documentos:** la tarjeta «Vencidos» dice «en trámite o completados sin entregar». El cálculo no cambia.
- **Nombre del despacho:** «Grupo DCA», «Recepción DCA» y «clientes DCA» pasan a «Delgrow» en pantallas y en los acuses impresos (interno, entrega al
  cliente y relación). Los folios siguen con `DCA-`.
- **Meses:** «Diciembre de 2026», no «Diciembre De 2026» (la mayúscula inicial la pone `ultimosPeriodos`).
- **Contraste:** icono oscuro sobre amarillo en Dashboard, Direccionamiento y Resumen.
- **Usuarios:** el correo va bajo el nombre en todos los anchos y los botones van de dos en dos desde 1280 px. A 1440 px cada cuenta mide 63 o 111 px
  de alto (antes 103 o 159). Se pierde ordenar por correo; el buscador sigue encontrándolo.

## Sin hacer: decisión del usuario

La recepcionista no entra a «Seguimiento» de documentos, aunque `PRODUCT.md` dice que da seguimiento. Es un permiso, no un ajuste visual: se puede
dar a una persona en Ajustes › Usuarios › Permisos, o al rol completo en otra rebanada.

## Límite conocido

A 768 px la tabla de Usuarios desborda de 7 a 9 px, igual que antes de este cambio.

## Verificación

`test/revisionMenores192.test.js` (6, en rojo antes) y ajustes en `t9Pages`, `detallesVisuales80` y `fechas`. Frontend completo: pruebas, lint, prettier
y build. Navegador con cuentas ficticias (ya borradas) de administrador, sistemas y recepcionista; Usuarios de 1440 a 375 px. No se imprimieron acuses.
