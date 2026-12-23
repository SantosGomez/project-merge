# Rebanada 156 — Permisos: área de la persona e impresión del pase

Riesgo: medio (columna nueva). Revisión: `reviewer`, junto con la 155 y la 157.
Aprobada por el usuario el 2026-12-22 («adapta los pases y permisos al sistema»), con la columna nueva.

## Criterios

1. **Columna** `usuarios.area` VARCHAR(80) NULL (`migrarRh()`, repetible). La captura RH; no sale en el directorio ni en otros módulos.
2. **API**: se guarda con `PATCH /rh/vacaciones/empleados/:id/datos` (contrato en la 157). Texto recortado; vacío o null la borra; más de
   80 letras, 400. Todas las respuestas de solicitudes traen `area` (la actual de la persona) y `nombre_solicitante`.
3. **Pantalla**: en «Ajustes de vacaciones», la primera pestaña pasa a llamarse «Personas» y su diálogo captura fecha de ingreso, área y
   encargado. La tabla no se desborda de 1440 a 320 px.
4. **«Descargar pase»**: botón en la ficha de los permisos **aprobados** (no en vacaciones), en Mis solicitudes, en «Por autorizar» y en
   el historial de Aprobaciones. PDF carta con `html2pdf.js` (importación estática, patrón de `AcuseImprimir.vue`), pintado desde la
   solicitud y con el orden del papel: logo, «Pase de salida», nombre, fecha, área, hora de salida, hora de retorno, tiempo de
   ausencia, los cuatro motivos con el elegido marcado (no solo por color), descripción, reposición (fecha, horario y total; solo si
   la hay) y tres firmas: Empleado, Encargado de área y Encargado de RRHH.
   Cada firma lleva línea para firmar a mano y debajo lo que consta en el sistema: solicitada el…, autorizada por… el…. Sin
   encargado, su espacio queda solo con la línea. En día completo dice «Día completo» y el periodo. Los datos vacíos salen como «—».

## Reporte del frontend (156 y 157)

- Hecho: `logica/{encargado,pase}.js`; `PaseSalidaImprimir`, `PorAutorizar`, `CambiarEncargadoDialog` y `SelectorPersona`; área y
  encargado en el diálogo de la persona (sigue en `FechaIngresoDialog.vue`); pestaña «Por autorizar», «Cambiar encargado» y textos.
- Pruebas nuevas `rhPaseImprimible156` y `rhEncargado157` (en rojo por el aserto antes de implementar). En `rhVacaciones141` solo cambió
  el nombre de la pestaña («Personas»).
- Resultados: `node --test` 3802 de 3802; `lint:check` y `build` sin errores; `prettier --check` limpio en lo tocado. Sin probar en
  navegador (ni el PDF, ni los anchos de 1440 a 320 px).
- Límite del contrato: la lista de personas sale de `GET /rh/vacaciones/empleados`; quien tenga «Aprobaciones» sin «Ajustes de
  vacaciones» solo puede «Pasar directo a Recursos Humanos».
