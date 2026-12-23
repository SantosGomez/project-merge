# Rebanada 155 — Permisos: tipo de motivo y reposición de horas

Riesgo: medio (columnas nuevas y contrato de `POST /rh/solicitudes`). Revisión: `reviewer`.
Aprobada por el usuario el 2026-12-22, incluidas las columnas nuevas. Primera de tres para llevar los pases de salida
en papel (sin y con reposición) a «Solicitud de Permisos».
Quedan fuera: área e impresión del pase (156) y visto bueno del encargado antes de RH (157; el usuario decidió que
autoricen el encargado y RH). Aquí sigue resolviendo solo RH. Las vacaciones no cambian.

## Criterios

1. **Columnas** en `rh_solicitudes` (`migrarRh()` en `seed.js`, con `columnaExiste`, repetible, sin borrar datos), todas NULL:
   `tipo_motivo` ENUM(`personal`,`salud`,`particular`,`comision`), `reposicion_fecha` DATE, `reposicion_hora_inicio` TIME,
   `reposicion_hora_fin` TIME. Las solicitudes anteriores y las vacaciones quedan en NULL.
2. **API**, `POST /rh/solicitudes` (permiso; reglas en `utils/rhSolicitudes.js`, errores con `buildError`):
   - `tipo_motivo` obligatorio y uno de los cuatro valores; si no, 400. El campo `motivo` conserva su nombre y sus reglas.
   - Reposición opcional: los tres campos juntos o ninguno (ausente, null y vacío cuentan como ninguno); incompletos, 400.
   - Solo en permisos por horas: en uno de día completo, 400. Un solo día, como en el papel.
   - Fecha real AAAA-MM-DD, horas HH:MM y fin posterior al inicio. Puede ser antes o después del permiso, pero no puede
     traslaparse con el propio horario del permiso (contiguas sí). No se exige que las horas repuestas igualen a las pedidas.
   - Los GET de solicitudes devuelven los cuatro campos (fechas AAAA-MM-DD, horas HH:MM).
3. **Privacidad**: «Salud» es un dato delicado. `tipo_motivo` y la reposición solo salen en las respuestas de solicitudes
   (dueño y Aprobaciones): nunca en la bitácora, los avisos, `GET /rh/calendario` ni `GET /juntas/ausencias`. Con prueba.
4. **Formulario** (`SolicitudPermisoDialog.vue`; lógica pura en `logica/solicitudes.js`):
   - Selector obligatorio «Motivo»: Personal, Salud, Particular, Comisión. El texto libre pasa a llamarse «Descripción».
   - Por horas: «Tiempo de ausencia» calculado, solo lectura (por ejemplo «2 h 30 min»).
   - Por horas: interruptor «Voy a reponer las horas»; al activarlo, fecha, hora de inicio y hora de fin obligatorias y
     «Tiempo a reponer» calculado. Al desactivarlo o pasar a «Día completo» no se envía la reposición.
   - Cuentan para `hayDatosSinGuardar`; errores por campo y foco al primero con error, como los campos actuales.
5. **Ficha** (`SolicitudRhItem.vue`, en Mis solicitudes y Aprobaciones): motivo, descripción, tiempo de ausencia junto al
   horario y reposición (fecha, horario y total). Una solicitud sin `tipo_motivo` no muestra huecos ni textos vacíos.
6. **Pruebas**: ampliar `Backend/test/rhSolicitudes.test.js` y `Seguimiento-proyectos/test/rhSolicitudes140.test.js` o un archivo
   nuevo del frontend. Los cuerpos de permiso de otras pruebas que ahora exigen `tipo_motivo` se completan porque cambió el
   contrato, sin debilitar ningún aserto. Actualizar `MINIMOS` si sube el número de pruebas.

## Supuestos por confirmar con recepción o RH

- Diferencia entre «Personal» y «Particular»: se conservan los cuatro motivos del papel.
- «Pase de entrada» (llegar tarde): se pide como permiso por horas.
- La reposición es en un solo día.

## Reporte

El implementer se interrumpió al cerrarse la sesión; el orquestador comprobó lo que dejó: backend `rhSolicitudes.test.js` 36 en verde,
frontend `node --test` 3777 en verde y prettier limpio. La revisión y el navegador van junto con la 156 y la 157.
