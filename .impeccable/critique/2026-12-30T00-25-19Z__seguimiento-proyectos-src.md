---
target: toda la app
total_score: 25
max_score: 40
na_heuristics: 
p0_count: 1
p1_count: 3
target_identity: "file:C:\\xampp\\htdocs\\Proyecto-Merge\\Seguimiento-proyectos\\src"
timestamp: 2026-12-30T00-25-19Z
slug: seguimiento-proyectos-src
---
# Crítica UI/UX: toda la app (2026-12-29)

Nielsen: 25/40 (Aceptable). Solo revisión; nada aplicado. Contador, administrador y recepcionista, a 1440 y 375-390 px. Rutas desde `Seguimiento-proyectos/src/`.

Notas: estado 2, mundo real 3, control 3, consistencia 2, prevención 3, reconocer 2, eficiencia 2, estética 3, recuperación 2, ayuda 3. Carga cognitiva: 4 de 8 fallos.

Veredicto: Seguimiento se ve hecho para el despacho; Documentos todavía parece otra app dentro del mismo marco.

## P0
1. Clientes confirma acciones que no ocurren. `modulos/documentos/pages/ClientesPage.vue:361,374`: «Exportar reporte» y «Enviar recordatorio» solo muestran un aviso verde de éxito. Ocultarlos o decir que no están disponibles.

## P1
2. «Nueva recepción» incompleta falla fuera de la vista. `modulos/documentos/pages/IndexPage.vue:90,1930`: `q-form` sin `greedy`; firmas en otra vuelta. Marcar todo, llevar la vista al primer error y resumen junto al botón.
3. Direccionamiento: «Fuera de plazo 8» sin decir cuáles (fecha límite oculta bajo 1920 px) y tipo de documento vacío al firmar la entrega. `modulos/documentos/pages/DireccionamientoPage.vue:511` (`tipoDocumento` → `tipo`), `:1218`.
4. «Mis casos» sin buscador por cliente; en celular la lista empieza en y=684 de 844; «Solo vencidos» y «Próximos» se contradicen. `components/FiltrosCasos.vue`, `pages/MyCasesPage.vue:43`.

## P2
5. REPSE pinta los 218 clientes de golpe (58,109 px en celular) y se edita de uno en uno. `modulos/sat/pages/RepsePage.vue:59`.
6. Documentos fuera del sistema visual: dos `h1` en 6 de 7 páginas (`layouts/MaquetaLayout.vue:46,221`), botones en MAYÚSCULAS, «NEUTRO» en oscuro (`composables/semaforoVista.js:29`, clase sin CSS).
7. Texto muy pequeño: píldoras de Documentos a 10 px (`size="sm"` gana a `css/documentos.scss:72`), barra inferior a 9.8 px (`layouts/MaquetaLayout.vue:1056`), calendario a 10.9 px (`components/CalendarioJuntas.vue:832`).
8. Dashboard del administrador: contadores bajo el pliegue y sin vencidos; «Vencidos» 23 y 15 con alcances distintos. `pages/AdminDashboardPage.vue`.
9. Accesibilidad: archivos de «Nueva recepción» sin nombre accesible (`IndexPage.vue:733`); botones de 34 px en Clientes, chips de 32 px en «Mis casos», número de día de 24 px en el calendario.
10. Aviso de agendas de recepción crece con cada administrador. `pages/JuntasPage.vue:8-37`.

## Menores
- «Acceso denegado» le dice a un administrador que pida permiso a un administrador (`components/AccessDenied.vue:55`).
- Resumen de documentos: «Vencidos» incluye completados sin explicarlo (`Backend/src/modulos/documentos/logica/resumen.mjs:11`).
- «DCA» y «Delgrow» mezclados (`DireccionamientoPage.vue:594`); «Diciembre De 2026».
- Icono blanco sobre amarillo, 1.70:1 (`DashboardPage.vue:127`, `DireccionamientoPage.vue:86`, `ResumenPage.vue:115`).
- Ajustes › Usuarios: correo en 3 líneas y acciones apiladas a 1440 px.
- La recepcionista no entra a Seguimiento de documentos, aunque `PRODUCT.md` dice que da seguimiento.

## Detector
28 hallazgos: 27 `side-tab` (casi todos convención de estado; discutibles `ResumenEquipo.vue:161` y `ProximaJunta.vue:128`) y 1 `bounce-easing` (deliberado). Sin desborde horizontal ni errores de consola.

## Sin revisar
Pantallas de gestión de RH, visor SAT con PDF, firma y entrega reales, 768/1024 px, auxiliar, administrativo, practicante, sistemas, lector de pantalla real.

## Preguntas
- ¿Y si el contador viera al llegar una sola lista de lo que vence esta semana?
- ¿Y si la recepción normal fuera confirmar la última y firmar?
- ¿Qué tarjetas en cero se ganan su lugar?
