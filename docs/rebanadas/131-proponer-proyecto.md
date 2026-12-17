# 131 — El contador propone un proyecto y gerencia lo aprueba

- **Riesgo:** medio (estados nuevos en `proyectos`, avisos y una ruta abierta a contador y auxiliar)
- **Implementa:** Claude (`implementer`, sonnet)
- **Revisa:** Claude (`reviewer`, opus)
- **Estado:** aprobada por el usuario (2026-12-16: «la opción 2, que el contador proponga y Brenda apruebe»); sin commit hasta que lo pida

## Historia

Como contador o auxiliar, quiero proponer un proyecto especial, para que gerencia lo apruebe y yo pueda registrar horas en él. Como gerencia, quiero aprobar o rechazar las propuestas, para controlar el catálogo.

## Criterios de aceptación

1. **Estados nuevos en `proyectos`:** `propuesto` y `rechazado` (el ENUM `estado` se amplía de forma repetible y sin borrar datos) y columnas `propuesto_por` (FK a `usuarios`, NULL = creado por gerencia), `resuelto_por`, `resuelto_en` y `motivo_rechazo` (TEXT, opcional, máx. 500). Los proyectos existentes quedan intactos.
2. **Proponer:** `POST /proyectos/propuestas` `{ nombre, descripcion?, cliente_id?, fecha_inicio? }`, solo `contador` y `auxiliar`, sin necesitar la sección `proyectos`. Crea el proyecto en estado `propuesto` con `propuesto_por` y `responsable_id` = quien propone, y `fecha_inicio` por omisión hoy. Mismas validaciones de nombre (único sin importar mayúsculas, 409) y cliente (activo) que la 128. Límite de propuestas pendientes por persona: 10 (400 en tres partes y en tú si lo supera).
3. **Mis propuestas:** `GET /proyectos/mis-propuestas` (contador y auxiliar) → sus propuestas con estado, y el motivo si fue rechazada. En «Mis actividades», la tarjeta «Proyectos especiales» gana el botón «Proponer proyecto» (diálogo con las convenciones: `hayDatosSinGuardar`, `:persistent`, `erroresCampo`, `SelectorClienteDialogo` para el cliente opcional) y la lista «Mis propuestas» con chip de estado («En revisión», «Rechazada» con su motivo). Los `propuesto` no aparecen en la lista para iniciar cronómetro.
4. **Aprobar y rechazar:** `POST /proyectos/:id/aprobar` y `POST /proyectos/:id/rechazar` `{ motivo? }`, con `requierePermiso('seguimiento','proyectos','edicion')`. Solo desde `propuesto` (UPDATE condicional; si ya se resolvió, 409 en tres partes). Aprobar pasa a `activo`; rechazar pasa a `rechazado`. Ni el cronómetro ni el tiempo a mano aceptan un proyecto `propuesto` o `rechazado` (400, ya lo exige la 129 por no estar `activo`; añadir prueba).
5. **Gerencia en `/proyectos`:** la lista incluye el filtro de estado con «En revisión» y «Rechazado», el chip «Propuesto por {persona}» y, con nivel `edicion`, las acciones «Aprobar» y «Rechazar» (diálogo con motivo opcional). Con `lectura` se ven pero sin acciones. Gerencia también puede editar una propuesta antes de aprobarla (la edición de la 128 ya lo permite; `PATCH` no puede cambiar a `propuesto` ni a `rechazado`: esos estados solo los fijan proponer y rechazar).
6. **Avisos:** al proponer, `NotificacionModel.crear` avisa a cada persona con nivel `edicion` en `proyectos` (administradores y quienes tengan la excepción): «{Persona} propuso el proyecto «{nombre}»», con enlace a `/proyectos`. Al aprobar o rechazar, aviso a quien propuso (con el motivo si lo hay). Mismo canal que usa el proyecto para el resto de avisos (campana, correo y push según existan); un fallo de aviso nunca rompe la operación.
7. **Bitácora de seguridad:** `proyecto_propuesto`, `proyecto_aprobado` y `proyecto_rechazado` (ids; nunca nombre, descripción ni motivo).
8. **Privacidad:** un contador solo ve sus propias propuestas; nunca las de otros ni la lista completa de proyectos por esta vía.
9. Rutas nuevas en `autorizacionMatriz.test.js`; pruebas nuevas en `MINIMOS`; `verificarPruebas.js` en verde; responsivo 1440/1024/768/375/320 sin desborde; textos en español y en tú.

## Archivos autorizados

Backend (`Backend/`):
- `src/utils/seed.js` (solo la migración de `proyectos`)
- `src/models/ProyectoModel.js`, `src/controllers/ProyectoController.js`, `src/routes/proyectoRoutes.js`
- `src/models/NotificacionModel.js` (solo si hace falta un tipo de aviso nuevo; avísame antes de tocarlo si el cambio es mayor a unas líneas)
- `test/proyectos.test.js`, `test/propuestasProyecto.test.js` (nuevo), `test/autorizacionMatriz.test.js`, `test/permisosSeguimiento.test.js` (solo si el inventario lo exige)
- `soporte-pruebas/verificarPruebas.js` (solo `MINIMOS`), `soporte-pruebas/bd.js` (limpiar `proyectos` de prueba si hace falta)

Frontend (`Seguimiento-proyectos/`):
- `src/pages/ProyectosPage.vue`, `src/components/ProyectoFormDialog.vue`
- `src/components/ProyectosTiempo.vue`, `src/components/ProponerProyectoDialog.vue` (nuevo), `src/components/RechazarProyectoDialog.vue` (nuevo, o un diálogo dentro de la página si es más simple)
- `src/services/proyectoService.js`
- `test/proyectos.test.js`, `test/proyectosTiempo.test.js`, `test/propuestasProyecto.test.js` (nuevo)

Fuera de esta lista, el implementer para y pregunta.

## Notas del orquestador

- **No entra:** que el contador edite o cancele su propuesta ya enviada, avisos por correo nuevos si el canal de la campana no existe para proyectos, cambiar el responsable al aprobar (gerencia puede editarlo antes con el `PATCH` de la 128).
- Un proyecto `rechazado` no se reabre ni se borra: queda como historial.
- No cambiar quién ve el informe de la 130: los `propuesto` y `rechazado` no tienen horas.
- Reusar el estilo de «Mis actividades» (tarjetas Quasar, paleta `dg-*`).
- PROHIBIDO en pruebas el DDL destructivo; cuentas `zz_test_`; 0 filas `zz_test_%` al terminar (incluidas `proyectos` y notificaciones); pruebas con el directorio de trabajo en `Backend/` (base `delgrow_merge`).

---

## Reporte del implementer

1. Rebanada completada: sí, criterios 1 a 9.
2. Archivos modificados:
   - Backend: `src/utils/seed.js` (`migrarProyectos`: ENUM ampliado solo si falta, 4 columnas, índice y 2 FK, todo repetible), `src/models/ProyectoModel.js`, `src/controllers/ProyectoController.js`, `src/routes/proyectoRoutes.js`, `test/propuestasProyecto.test.js` (nuevo, 30 pruebas), `test/proyectos.test.js` (solo el ENUM esperado), `test/autorizacionMatriz.test.js` (4 rutas), `soporte-pruebas/verificarPruebas.js` (`MINIMOS`). `NotificacionModel.js` no se tocó: ya acepta `ruta` y `casoId: null`.
   - Frontend: `src/services/proyectoService.js`, `src/pages/ProyectosPage.vue`, `src/components/ProyectosTiempo.vue`, `src/components/ProponerProyectoDialog.vue` y `RechazarProyectoDialog.vue` (nuevos), `test/propuestasProyecto.test.js` (nuevo, 18), `test/proyectosTiempo.test.js` (una aserción: la tarjeta ya no se oculta sin proyectos).
3. Prueba en rojo: backend `propuestasProyecto.test.js` falló 30/30 antes del código (el aserto del ENUM/columnas y 404 en las rutas nuevas). Frontend: 15 de 18 en rojo (servicio sin `proponer`/`aprobar`/..., archivos de diálogo inexistentes, aserciones de texto de la página y la tarjeta).
4. Puertas: backend `propuestasProyecto` 30/30, `proyectos` 30/30, `autorizacionMatriz` 40/40, `permisosSeguimiento` 30/30, `tiempoProyectos` 13/13: verde. `verificarPruebas.js`: 1746 pruebas, 2 fallidas, ambas en `informesProyectos.test.js` (rebanada 130): ROJO PREEXISTENTE ajeno a esta rebanada, porque hay datos reales de otra persona en 2026-12 (proyecto «Prueba», `contador_seed`, 55 min) que la prueba de «varios meses» no espera; no se tocó. Frontend: eslint, prettier (`--end-of-line auto`), `node --test` 3458/3458 y build: verde. Navegador (3000/9000 del usuario, cuentas `zz_test_`): contador propone (error de nombre vacío y de nombre repetido, éxito), administrador ve «En revisión» y «Propuesto por», aprueba una y rechaza otra con motivo, el contador ve «Activa» (con «Iniciar») y «Rechazada» con motivo, y las «En revisión» no tienen cronómetro. Sin desborde a 1440, 1024, 768, 375 y 320. Al terminar: 0 filas `zz_test_%` en usuarios, clientes, proyectos, permisos y notificaciones.
5. Decisiones no cubiertas:
   - `PATCH` con `estado` sobre un proyecto `propuesto` o `rechazado` da 400 (usa Aprobar/Rechazar; un rechazado no se reabre), además de no aceptar `propuesto`/`rechazado` como valor.
   - Proponer solo acepta `nombre`, `descripcion`, `cliente_id` y `fecha_inicio`; cualquier otro campo (estado, responsable_id...) da 400. El diálogo no pide fecha (queda hoy).
   - Tope de 10 propuestas atómico en el mismo INSERT (INSERT...SELECT con el conteo). Cuenta solo las que siguen en `propuesto`.
   - Aviso de gerencia: se calcula con `detalleDeCuenta` (permisos reales) sobre cuentas administrador/administrativo/contador; no se avisa a quien propone. Rutas de los avisos: `/proyectos` y `/contador/casos`. Un fallo de aviso se registra con `registrarError` y no rompe.
   - El contador elige cliente con `SelectorClienteCartera` (su cartera; `/proyectos/opciones/clientes` pide edición), no con `SelectorClienteDialogo` directo. El backend acepta cualquier cliente activo.
   - La tarjeta «Proyectos especiales» ahora se ve siempre (sin proyectos activos explica por qué está vacía). Las rutas de propuestas no exigen `requireModuloActividades`.
   - Tabla de `/proyectos`: columnas recortadas a 170 px, y la columna «Fin» se oculta bajo 1200 px (con 3 iconos de acción no cabía a 1024); la fecha final se ve en «Editar» o en tarjetas.
   - El orden de la lista pone `propuesto` primero y `rechazado` al final.
6. Para la memoria: Rebanada 131 hecha (sin commit): estados `propuesto`/`rechazado` en `proyectos`, `POST /proyectos/propuestas`, `GET /proyectos/mis-propuestas`, `POST /proyectos/:id/aprobar|rechazar` (UPDATE condicional, 409); avisos a quien tenga `edicion` en `proyectos` y a quien propuso; tope 10 en revisión. Pendiente: `informesProyectos.test.js` falla con datos reales de 2026-12 (usar un año sin uso).

### Corrección de la vuelta 1

- Interbloqueo: `crearPropuesta` ahora es una transacción (`conTransaccion`) que bloquea `usuarios.id` de quien propone (`FOR UPDATE`), cuenta e inserta. Pruebas nuevas «propuestas simultáneas» (dos personas distintas, dos de la misma, 15 de la misma: exactamente 10 con 201 y 5 con 400, sin 5xx), repetidas 6/6/3 veces por prueba; en rojo antes del arreglo (503 en una de cada par; 9 en lugar de 10). Verdes en 3 corridas seguidas.
- `ProyectoFormDialog.vue`: al editar una propuesta, el estado se ve como «En revisión» o «Rechazado», de solo lectura con ayuda que remite a «Aprobar»/«Rechazar». Solo se envían los campos cambiados, así que no se manda estado. Regla del backend sin cambios. Prueba de texto en rojo contra la versión anterior (0 coincidencias).
- Aviso de rechazo: el motivo se recorta a 200 caracteres con «…» (`recortarMotivo`); el mensaje máximo (nombre 150 + motivo 200) mide menos de 500. Prueba nueva: nombre de 150 y motivo de 500 → aviso con ≤ 500 y terminado en «…».
- Opcional del 409 en `RechazarProyectoDialog.vue`: no se hizo; `ErrorState` siempre muestra «Reintentar» y cambiarlo exige tocar otro archivo.
- Puertas: backend `propuestasProyecto` 34/34, `proyectos` 30/30, `autorizacionMatriz` 40/40, `verificarPruebas.js` OK (1767, 0 fallidas); frontend eslint, prettier, `node --test` 3459/3459 y build verdes. 0 filas `zz_test_%` en `delgrow_merge`. `prettier --check` del backend ya fallaba en el HEAD (no hay formato en el backend). Sin navegador en esta vuelta.

## Veredicto del reviewer (vuelta 1)

VEREDICTO:
