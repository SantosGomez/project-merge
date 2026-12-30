# Rebanada 194 — Filtros en Documentos › Clientes, Aprobaciones y Proyectos especiales

Riesgo: bajo (solo frontend). Aprobada por el usuario el 2026-12-30 (puntos A, B y C de la propuesta de la 193).

## Qué cambia

- **A. Documentos › Clientes:** selector «Semáforo» (Rojo, Ámbar, Verde, Neutro) junto al periodo y «Mostrando X de Y clientes». Filtra lo ya
  cargado, sin volver a pedirlo.
- **B. Aprobaciones:** persona, tipo (permiso o vacaciones) y mes, en Pendientes y en Historial. Una solicitud entre dos meses sale en los dos.
  Aparecen con dos solicitudes o más. Se quitan al cambiar de pestaña y al tocar un aviso de la campana, para que la solicitud quede a la vista.
- **C. Proyectos especiales:** «Responsable». Se suma a nombre y estado, que filtra el servidor; por eso las opciones recuerdan a los responsables
  ya vistos (`utils/responsablesDeProyectos.js`).

La píldora de filtro pasa a `components/FiltroPildora.vue` (la usan Ajustes › Clientes y Aprobaciones) y las piezas comunes a `utils/filtrosLista.js`.

## En espera

Contador en REPSE y «sin fecha de ingreso» en Ajustes de vacaciones › Personas.

## Verificación

`test/filtrosListas194.test.js` (en rojo antes). Frontend completo: pruebas, lint, prettier y build. Navegador como administrador, con datos
ficticios ya borrados: los filtros de las tres pantallas a 1440 px, y su diseño a 375 px; Documentos › Clientes también a 1024 px. No se aprobó ni
rechazó ninguna solicitud con filtros puestos.

Revisión independiente: un hallazgo medio, corregido con prueba y sin repetir en navegador (con «Tipo» puesto, al resolver la última de ese tipo la
pantalla podía quedar en blanco).
