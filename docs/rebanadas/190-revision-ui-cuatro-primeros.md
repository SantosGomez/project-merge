# Rebanada 190 — Revisión de interfaz: los cuatro primeros

Riesgo: bajo (solo interfaz; sin cambios en el servidor, la base ni los permisos). Aprobada por el usuario el 2026-12-29. Sale de la revisión
`.impeccable/critique/2026-12-30T00-25-19Z__seguimiento-proyectos-src.md`.

## Qué cambia

- **Clientes (Documentos):** se quitan «Exportar reporte» y «Enviar recordatorio». Avisaban un éxito y no hacían nada.
- **Nueva recepción:** al registrar con datos incompletos se marcan todos los campos y las firmas a la vez, la vista y el foco van al primero, y junto al
  botón sale «Revisa N datos antes de registrar: …», que se acorta conforme se corrigen.
- **Direccionamiento:** «Venció hace N días» bajo el cliente en todos los anchos, y lo vencido primero, del más atrasado al menos (ordenar por una columna
  sigue mandando). El diálogo de entrega ya muestra el tipo de documento: leía `tipoDocumento` y el servidor manda `tipo`.
- **Mis casos:** buscador por cliente sin distinguir acentos ni mayúsculas; «Plazo» con una sola opción (Cualquiera, Vencidos, Próximos a vencer); en
  celular, lo demás se abre con «Filtros (n)». Los enlaces de «Mi resumen» (`?filtro=`) siguen igual. «Mi equipo» y el detalle del administrador no cambian.

Fuera: los seis hallazgos medios y los menores de la revisión.

## Verificación

Pruebas en rojo antes del cambio. Frontend 3998, lint, prettier y build bien. Navegador con cuentas ficticias (ya borradas): contador en Mis casos y
Clientes (Mis casos a 1440, 768, 390 y 320 px; Clientes a 1440) y recepcionista en Nueva recepción (1440 y 390 px) y Direccionamiento (1440, 1024, 768 y
375 px), sin desborde. No probado: guardar una recepción ni firmar una entrega completas, ni en un teléfono real.
