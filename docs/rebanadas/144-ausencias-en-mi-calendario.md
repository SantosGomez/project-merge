# Rebanada 144 — Ausencias de RH en «Mi Calendario»

Riesgo: medio-alto (privacidad: datos de otras personas y de salud). Revisión: `reviewer`.
Aprobada por el usuario el 2026-12-21 (visible para quien usa «Mi Calendario»: mis ausencias y las del equipo; las incapacidades no se muestran
a quien no tenga permiso). **Sin tablas ni cambios de estructura**: solo lectura de `rh_solicitudes` y `rh_incapacidades`.

## Reglas de privacidad (el servidor decide; el frontend nunca)

1. Solo solicitudes `aprobada`. Nunca el motivo.
2. Ausencias **propias**: siempre con detalle («Vacaciones» o «Permiso» y el horario si es por horas).
3. Ausencias de **otras personas**: con detalle (tipo y horario) solo si quien consulta tiene lectura efectiva (con excepciones, `detalleDeCuenta`) en
   `calendario_ausencias` de RH. Si no, llegan como `tipo: 'ausente'`, sin horas: la respuesta no contiene tipo ni horario.
4. **Incapacidades**: solo las recibe quien tiene lectura efectiva en `incapacidades` de RH, como «incapacidad» sin tipo, folio ni observaciones. Quien
   no la tiene no recibe ni el hecho de que existen (ni como «ausente»); la consulta a `rh_incapacidades` ni se ejecuta. La propia incapacidad de un
   empleado tampoco la recibe (no tiene el permiso).
5. Alcance de personas: las que aparecen en las tablas; una persona sin módulo RH no puede pedir ausencias.

## Criterios

1. `GET /juntas/ausencias?desde=AAAA-MM-DD&hasta=AAAA-MM-DD` en `juntaRoutes.js` (no bajo `/rh`), con los mismos middlewares que `GET /juntas`
   (`verCalendario`), declarada antes de `/:id`. Rango inválido (formato, fecha inexistente, desde > hasta, más de 400 días, años fuera de 2000 a 2100,
   parámetro repetido o ausente): 400 con mensaje de tres partes.
2. Respuesta `{ ausencias: [{ persona: { id, nombre }, propia, tipo: 'permiso'|'vacaciones'|'incapacidad'|'ausente', fecha_inicio, fecha_fin, hora_inicio, hora_fin }] }`.
   Reutiliza `RhCalendarioModel.ausenciasEntre` sin cambiarlo; `GET /rh/calendario` queda igual.
3. Frontend: `listarAusencias(desde, hasta)` en `juntaService.js`; lógica pura en `utils/ausenciasEnCalendario.js` (agrupar por día, límite de 3, etiquetas
   «Ausente: Ana», «Vacaciones: Ana», «Permiso 09:00 a 11:00: Ana»); `AusenciaFranja.vue`.
4. Se pintan como franjas de día completo en Mes (3 por día y «+N ausencias más»), Semana (3 por día), Día (todas, también en celular) y Año
   (marca punteada en el día y texto en su nombre accesible). Colores de la paleta: vacaciones éxito, permiso info, incapacidad aviso, «ausente» neutro.
   Texto visible y `aria-label`, sin tooltips, sin hexadecimales. No chocan con las juntas (van arriba, en su propio bloque).
5. Se piden al cambiar de rango y al volver a la pestaña (en silencio). Un fallo se ignora: las juntas se ven igual. Solo en tu agenda, no en la de otra persona.
6. Creación, edición y respuesta a juntas, intactas.

## Reporte del implementer

Hecha el 2026-12-21, sin commit.

Rojo: `Backend/test/juntasAusencias.test.js` daba error en 14 de 15 pruebas (`GET /juntas/ausencias` la capturaba `/:id`); `test/ausenciasEnCalendario.test.js` fallaba por módulos inexistentes y luego por la estructura de las vistas.

Puertas: backend `juntasAusencias` 15, `rhCalendario` 12, `juntas` 17, `accesoJuntas`, `agendaJuntas`, `estadoJunta`, `recepcionistaJuntas`, `respuestasJuntas`, `validacionJuntas`, `clienteIdCasosAuditoriasJuntas`, `autorizacionMatriz` 40 y `verificarPruebas.js` OK (2051 pruebas, 0 fallidas). Frontend `node --test` 3694 en verde, eslint, prettier de lo tocado y `lint:check` limpios, `npm run build` OK. Navegador real: contador sin RH ve solo «Ausente» y no ve la incapacidad; RH ve vacación, permiso por horas e incapacidad y no la pendiente; semana, mes y año; sin desborde a 375 y 320 px; sin tooltips. 0 filas `zz_test_%` al final.

Decisiones: `GET /juntas/ausencias` reutiliza `RhCalendarioModel.ausenciasEntre` sin cambiarlo; el controlador `listarParaMiCalendario` vive en `rhCalendarioController.js` (se generalizó `puedeVerIncapacidades` a `puedeVerSeccionDeRh`, mismo comportamiento) y la validación `limitesDeRango` en `utils/rhCalendario.js`. Quien lee `incapacidades` pero no `calendario_ausencias` ve las incapacidades como «incapacidad» y el resto como «ausente». El usuario de sistema SÍ usa el calendario desde la 73 (el middleware es el mismo de `GET /juntas`), así que recibe 200 y ve solo «Ausente». Las ausencias se piden y se muestran solo en tu agenda, no en la de otra persona. En el Año el día lleva una marca punteada (aria-hidden) y el texto «N personas ausentes» va en su nombre accesible.

## Cierre (orquestador)

Revisión (reviewer): APROBADO, sin fallos bloqueantes ni fugas de privacidad. Puertas: backend juntasAusencias 15, rhCalendario 12, juntas 17, accesoJuntas 18, agendaJuntas 11, estadoJunta 7, recepcionistaJuntas 31, respuestasJuntas 16, validacionJuntas 16, clienteIdCasosAuditoriasJuntas 12, autorizacionMatriz 40 y verificarPruebas OK (2051 pruebas); frontend `node --test` 3694, eslint y prettier limpios; build y navegador por el implementer; 0 filas `zz_test_%`.

Observaciones (sin bloquear):
- AGENTS.md dice que el usuario de sistema no usa «Mi Calendario», pero desde la rebanada 73 sí (`permisos.js` calendario `usuarios_de_sistema: edicion`, `juntas.test.js`). Por corregir con aprobación del usuario; agregar también una línea sobre `GET /juntas/ausencias`.
- Un `empleado` de RH tiene `calendario_ausencias: lectura` por omisión, así que ve tipo y horario de las ausencias de los demás (definido desde la 143). Quien no tiene RH ve solo «Ausente».
- Un permiso por horas ajeno sale como «Ausente» de día completo para quien no tiene RH.
- Año: sin texto visible por el tamaño de la celda; marca punteada y `aria-label` («N personas ausentes»).

## Ampliación: agenda de otra persona (2026-12-21)

Petición del usuario: al consultar la agenda de otra persona (`?agenda=`) también deben verse sus vacaciones e incapacidad, como en el calendario general. `GET /juntas/ausencias` acepta `usuario_id` opcional (entero positivo; inválido o repetido, 400) y devuelve solo las ausencias de esa persona; las reglas de privacidad son las mismas (propia con detalle; ajena con detalle solo con lectura en `calendario_ausencias`, si no «Ausente»; incapacidad solo con lectura en `incapacidades`). `JuntasPage.vue` ya no vacía las ausencias en `?agenda=` y pasa `agendaId` al servicio. Pruebas: 6 nuevas en `juntasAusencias.test.js` (21 en total; MINIMOS 21), 2 en `ausenciasEnCalendario.test.js`. Backend `verificarPruebas.js` OK (2057 pruebas), frontend `node --test` 3696, eslint y build OK. Sin probar en navegador.

## Corrección: «Mi agenda» mostraba a todo el despacho (2026-12-28)

Se aprobó «mis ausencias y las del equipo», pero sin `usuario_id` el servidor devolvía las de todas las personas. Lo detectó el usuario. Ahora `GET /juntas/ausencias` sin `usuario_id` devuelve solo las propias y las del equipo (`AuxiliarModel.equipoDe`: el contador con todos sus auxiliares; un auxiliar ve a su contador y a sus compañeros). Los demás roles, incluido el administrador, no tienen equipo y reciben solo las propias; ven las ajenas al abrir su agenda o en el calendario de «Solicitud de Permisos». Con `usuario_id` y en el nivel de detalle no cambia nada.

Pruebas: 3 nuevas en `juntasAusencias.test.js` (24; MINIMOS 24) y las de detalle ahora abren la agenda de cada persona. `verificarPruebas.js` OK (2336), frontend 3933, eslint, prettier y build en verde; probado en navegador (vista Mes) con un contador y una auxiliar temporal. 0 filas `zz_test_%`.
