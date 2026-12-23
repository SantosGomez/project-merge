# Rebanada 157 — Permisos y vacaciones: visto bueno del encargado antes de RH

Riesgo: medio-alto (permisos, privacidad, estados y columnas nuevas). Revisión: `reviewer`.
Aprobada por el usuario el 2026-12-22, con las columnas nuevas.

## Decisiones del usuario (2026-12-22)

- Autorizan el encargado y RH, en ese orden. Cambia lo decidido en la 140 («solo RH»).
- RH asigna el encargado de cada persona.
- Aplica a permisos y también a vacaciones.
- Supuesto avisado: si el encargado también aprueba en RH, basta con una sola autorización.

## Columnas (`migrarRh()`, repetibles, sin borrar datos)

- `usuarios.encargado_id` INT NULL (FK a `usuarios`, SET NULL).
- `rh_solicitudes.encargado_id` INT NULL (FK, SET NULL): copia del encargado al pedir. `rh_solicitudes.encargado_resuelto_en` DATETIME NULL.
- El ENUM `estado` no cambia. Las solicitudes anteriores quedan sin encargado, o sea, directo con RH.

## Contrato

**Solicitud** (todas las respuestas) agrega: `nombre_solicitante`, `area`, `encargado_id`, `nombre_encargado`, `encargado_resuelto_en`
(`YYYY-MM-DD HH:mm:ss`) y `paso`: `'encargado'` (pendiente, con encargado y sin su respuesta), `'rh'` (pendiente en RH) o `null` (terminada).

1. `POST /rh/solicitudes` (permiso y vacaciones): copia el encargado de la persona si sigue activo y con acceso al módulo; si no, NULL y va
   directo a RH. Avisa al encargado.
2. `GET /rh/solicitudes/mi-equipo?estado=pendiente|historial` (`mis_solicitudes`, lectura) → `{ solicitudes, es_encargado }`. Solo donde quien
   consulta es el encargado guardado. `pendiente`: las que esperan su respuesta, las más antiguas primero; `historial`: las demás, las más
   recientes primero. `es_encargado`: tiene personas asignadas o alguna solicitud a su cargo. Sin estado válido, 400.
3. `PATCH /rh/solicitudes/:id/visto-bueno` (`mis_solicitudes`, edición), `{ decision: 'aprobar'|'rechazar', motivo_rechazo }`: solo el encargado
   guardado; si no lo es o no existe, 404 con el mismo mensaje. UPDATE condicional; si ya no espera su respuesta, 409.
   - Aprobar: guarda `encargado_resuelto_en` y sigue pendiente en RH. Si quien aprueba tiene edición en `aprobaciones`, queda aprobada
     de una vez (`resuelto_por`, `resuelto_en`), con la misma revisión de saldo que RH.
   - Rechazar: motivo obligatorio (≤ 500); queda rechazada con `resuelto_por` = encargado.
4. `PATCH /rh/solicitudes/:id/resolver` (RH): si `paso` es `'encargado'` y quien llama no es ese encargado, 409 para aprobar y para rechazar,
   también dentro del UPDATE condicional. Si sí es el encargado, vale por las dos autorizaciones. Nadie resuelve la propia.
5. `PATCH /rh/solicitudes/:id/encargado` (`aprobaciones`, edición), `{ encargado_id: number|null }`: solo con `paso` `'encargado'` (409 si no);
   null la pasa directo a RH. Nunca sobre la propia (403) ni hacia quien la pidió (400). El nuevo debe estar activo y con acceso al
   módulo (400). Avisa al nuevo.
6. `GET /rh/vacaciones/empleados`: cada persona agrega `area`, `encargado_id`, `nombre_encargado` y `encargado_sugerido`
   (`{ id, nombre }` del contador al que apoya, solo si no tiene encargado y ese contador es válido; si no, null).
7. `PATCH /rh/vacaciones/empleados/:id/datos` (`vacaciones_ajustes`, edición), `{ area, encargado_id }` → `{ mensaje }`: 400 si es su propio encargado
   o no es válido; 404 si la persona no existe en el módulo. Cambiarlo no toca las solicitudes ya hechas.
8. **Avisos** (campana y push; un fallo se registra y no deshace nada), nunca con el tipo de motivo ni la descripción: al encargado
   cuando le llega (ruta `/rh/mis-solicitudes?tab=autorizar`); a las cuentas activas con rol `rh` del módulo, menos quien la pidió y quien
   la acaba de autorizar, cuando llega a RH (`/rh/aprobaciones`); al solicitante cuando el encargado autoriza («Falta la aprobación de
   Recursos Humanos») y en la resolución final.
9. **Bitácora**: `rh_visto_bueno`, `rh_encargado_cambiado` y `rh_datos_persona`, solo con ids y decisión.
10. Vacaciones: los días siguen reservados mientras esperan; el saldo se revisa de nuevo solo en la aprobación final.
11. El calendario y las ausencias de juntas no cambian: solo lo aprobado, sin datos nuevos.

## Pantallas

- **Mis solicitudes**: si `es_encargado`, pestañas «Mis solicitudes» y «Por autorizar» (`?tab=autorizar`) con el número de pendientes. Por
  autorizar: pendientes con «Autorizar» (confirmación) y «Rechazar» (motivo), e historial debajo. Quien no es encargado no ve pestañas.
- **Ficha**: en las pendientes dice «Espera a {encargado}» o «Espera a Recursos Humanos»; con visto bueno, «Autorizada por {encargado} el…».
- **Aprobaciones**: las que esperan al encargado no muestran «Aprobar» ni «Rechazar» (salvo que sea quien consulta), sino a quién esperan y
  «Cambiar encargado» (elegir persona o «Pasar directo a Recursos Humanos»), menos en la propia.
- **Personas** (Ajustes de vacaciones): diálogo con ingreso, área y encargado (con buscador). Si hay `encargado_sugerido`, botón «Usar a
  {nombre}»; nunca se guarda solo. La tabla marca «Sin encargado».
- Los textos que decían que solo Recursos Humanos aprueba se ajustan.

## Reporte del backend (2026-12-22)

- Hecho: columnas y llaves en `migrarRh()`, contrato completo de la 157 y `area` / `datos` de la 156. Sin cambios al contrato.
- Rojo: `test/rhEncargado.test.js` con la migración puesta y sin el código, 20 de 22 fallando por el aserto (sin `paso`, RH aprobaba con
  200 lo que debía ser 409, rutas nuevas en 404).
- Verde (por archivo): rhEncargado 22, rhSolicitudes 36, rhVacaciones 32, rhVacacionesLogica 49, rhIncapacidades 24,
  rhIncapacidadesLogica 11, rhCalendario 12, juntasAusencias 21, autorizacionMatriz 40. `verificarPruebas.js`: 149 archivos,
  2168 pruebas, 0 fallidas, RESULTADO OK. Base `delgrow_merge`; 0 filas `zz_test_` al final. El backend no usa prettier.
- A tener presente: las cuentas no se desactivan (no existe esa columna), así que «encargado activo» es «existe y tiene acceso al
  módulo»; si se borra, su solicitud pasa a RH. Si pierde el acceso después de pedida, se queda esperando hasta que RH use
  «Cambiar encargado». `datos` exige los dos campos (`null` borra). Ahora RH también recibe aviso de las solicitudes sin encargado.

## Cierre (orquestador, 155 a 157)

Revisión (reviewer): APROBADO, sin fallos que bloqueen. Se corrigieron sus cuatro observaciones: proporción del logo en el PDF, aviso
cuando el encargado guardado ya no tiene acceso al módulo, texto de Aprobaciones y prueba propia del UPDATE de `resolverPendiente`.
Puertas: `verificarPruebas.js` OK (2169 pruebas), frontend 3803, lint y build en verde. Navegador con empleado, encargado y RH: pedir con
reposición, autorizar, cambiar encargado, aprobar y descargar el pase; sin desborde a 1440, 1024, 768, 375 y 320 px. 0 filas `zz_test_`.
Sin probar en navegador: rechazar como encargado, el encargado que también es RH (ambos con prueba automática) y teléfono real.
Los avisos de RH en la campana se resolvieron en la rebanada 158.
