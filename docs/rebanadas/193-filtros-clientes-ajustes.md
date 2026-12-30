# Rebanada 193 — Filtros en Ajustes → Clientes

Riesgo: bajo (solo frontend). Aprobada por el usuario el 2026-12-30: cinco de los seis filtros propuestos.

## Qué cambia

Junto al buscador hay cinco filtros que se suman entre sí y con el texto:

- **Contador:** todos, sin contador o una persona. Cuenta a los adicionales, no solo al principal.
- **Estado:** activos o inactivos.
- **Datos faltantes:** sin RFC, sin clave, sin tipo de persona, sin correo o sin teléfono.
- **Tipo de persona:** física, moral o sin definir.
- **Grupo:** todos, sin grupo o uno.

Debajo dice «Mostrando X de Y clientes» y «Limpiar filtros» (antes «Limpiar búsqueda») quita también el texto. En celular van tras el botón
«Filtros (n)». Contadores y grupos salen de los clientes cargados: no se ofrece ninguno sin clientes, y si el elegido se queda sin ellos al
recargar, ese filtro se quita. Lógica en `utils/filtrosClientes.js`. Los filtros no se recuerdan al salir.

## Fuera, por decisión del usuario

Filtro por características (dictaminada, transporte, provisional).

## Propuesto y en espera

Semáforo en Documentos → Clientes; persona, tipo y mes en Aprobaciones; responsable en Proyectos especiales; contador en REPSE; «sin fecha de
ingreso» en Ajustes de vacaciones → Personas.

## Límite conocido

A 1024 px la tabla desborda 76 px. Las columnas no cambiaron en esta rebanada.

## Verificación

`test/filtrosClientes193.test.js` y ajuste del nombre del botón en `estiloModernoAjustesCalendario`. Frontend completo: pruebas, lint, prettier y
build. Navegador con cuentas ficticias (ya borradas): administrador a 1440, 768 y 375 px, cada filtro por separado y combinado; recepcionista solo
la carga de la pantalla.

Revisión independiente: un hallazgo medio, corregido con prueba (guardar un cliente devolvía la lista a la página 1). No se repitió en navegador.
