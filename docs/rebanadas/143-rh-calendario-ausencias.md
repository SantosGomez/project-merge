# Rebanada 143 — Calendario de ausencias

Riesgo: medio (muestra datos de otras personas; las incapacidades son datos de salud). Revisión: `reviewer`.
Aprobada por el usuario el 2026-12-21 (5 de 5 y última del módulo de Recursos Humanos). **Sin tablas ni cambios de estructura**: solo lectura de
`rh_solicitudes` y `rh_incapacidades`.

## Reglas de privacidad (decididas por el orquestador; el usuario debe confirmarlas)

1. Todos los de la sección `calendario_ausencias` (rol `rh` y `empleado`, en lectura) ven: nombre de la persona, «Vacaciones» o «Permiso» y, si el
   permiso es por horas, el horario. **Nunca** el motivo, observaciones ni datos de salud.
2. Las incapacidades solo las recibe quien también tiene al menos lectura en la sección `incapacidades` (hoy solo RH y administrador), como
   «Incapacidad» **sin** tipo, folio ni observaciones. El filtro está en el backend: un empleado no recibe ni la existencia de una incapacidad en la
   respuesta, y la consulta a `rh_incapacidades` ni se ejecuta. El nivel se calcula con las excepciones por persona (`detalleDeCuenta`, igual que
   `requierePermiso`): un RH con `incapacidades` en «sin acceso» tampoco las ve.
3. Solo `aprobada` en las solicitudes: nunca pendientes, rechazadas ni canceladas.

## Criterios

1. **API** `GET /rh/calendario?mes=AAAA-MM` (sección `calendario_ausencias`, lectura): `{ ausencias: [{ persona: { id, nombre }, tipo:
   'permiso'|'vacaciones'|'incapacidad', fecha_inicio, fecha_fin, hora_inicio, hora_fin }] }`, de la de inicio más próximo a la más lejana. Incluye las
   que tocan el mes (una que cruza de abril a mayo sale en los dos). Mes inválido (ausente, formato, mes 13, año fuera de 2000 a 2100, repetido): 400
   con mensaje de tres partes. Sin el módulo: 403. Fechas con `DATE_FORMAT`; parámetros primitivos; sin `new Date('AAAA-MM-DD')`.
2. **Lógica** `src/modulos/rh/logica/calendario.js` (cuadrícula lunes primero, agrupar por día, textos) con prueba; servicio `listarAusencias`.
3. **Pantalla**: vista mensual con «Mes anterior», «Mes siguiente» (solo `aria-label`) y «Hoy». Escritorio y tableta: cuadrícula con máximo 3 personas
   por día y «+N más» que abre el detalle del día. Celular (< 600 px): resumen «Hoy faltan N personas» (solo en el mes actual) y agenda con solo los
   días con ausencias. Texto visible en cada bloque (nombre, tipo, horario) y `aria-label`; sin tooltips; colores de la paleta (vacaciones: éxito;
   permiso: info; incapacidad: aviso); día actual resaltado; estado vacío «Nadie falta en este mes»; recarga en silencio en `visibilitychange`.
4. `SeccionPronto.vue` se borró (nadie lo importaba) y las pruebas de 139 a 142 ya no lo exigen en Calendario.

## Reporte del implementer

Hecha el 2026-12-21, sin commit.

Rojo: `Backend/test/rhCalendario.test.js` daba 404 en la ruta inexistente (11 de 12 pruebas); `rhCalendario143.test.js` fallaba por `logica/calendario.js` inexistente y luego por la página y el diálogo.

Puertas: backend `rhCalendario` 12, `rhSolicitudes` 29, `rhVacaciones` 24, `rhIncapacidades` 24, `autorizacionMatriz` 40 y `verificarPruebas.js` OK (2036 pruebas, 0 fallidas). Frontend `node --test` 3681 en verde, eslint, prettier (de lo tocado) y `lint:check` limpios, `npm run build` OK. Navegador real (3000 y 9000 ya en marcha): RH ve vacación, permiso por horas e incapacidad y no la pendiente; empleado ve solo vacación y permiso (en la UI y por API: 5 ausencias, sin incapacidad ni pendiente); «+N más» abre el detalle; navegación de mes y estado vacío; sin desborde a 1440, 1024, 768, 375 y 320 px. 0 filas `zz_test_%` al final.

Decisiones: `RhCalendarioModel.js`, `rhCalendarioController.js` y `utils/rhCalendario.js` nuevos; el controlador calcula el nivel de `incapacidades` con `detalleDeCuenta` (reutiliza `req.detallePermisos`). Rango de año válido 2000 a 2100. Vacaciones y permisos no se pintan en sábado ni domingo (son días hábiles); la incapacidad sí (días naturales). En la matriz de autorización la ruta va sin `?mes` (da 400 tras pasar el permiso); el detalle lo prueba `rhCalendario.test.js`. `AusenciaBloque.vue` se agregó para no repetir el bloque en cuadrícula, agenda y detalle. Los nombres largos se recortan en la cuadrícula (el detalle del día y el `aria-label` los traen completos). Los festivos no se conocen, así que una vacación en día festivo sí se pinta.

## Cierre (orquestador)

Revisión (reviewer): APROBADO, sin fallos bloqueantes. Puertas: backend rhCalendario 12 y verificarPruebas OK (2036 pruebas); frontend `node --test` 3681, eslint y prettier limpios; build y navegador (1440 a 320 px) por el implementer; 0 filas `zz_test_%`.

Pendiente de confirmar por el usuario: las reglas de privacidad (todos ven nombre, Vacaciones/Permiso y horario, nunca el motivo; solo lo aprobado; las incapacidades solo para quien tiene lectura en `incapacidades`, como «Incapacidad» sin tipo, folio ni observaciones).

Observaciones (sin bloquear): vacaciones y permisos no se pintan en sábado ni domingo y los festivos no se conocen; la cuadrícula recorta nombres largos (el detalle del día trae el nombre completo); el resumen «Hoy faltan N personas» solo sale en celular. La interfaz la verificó solo el implementer en navegador.
