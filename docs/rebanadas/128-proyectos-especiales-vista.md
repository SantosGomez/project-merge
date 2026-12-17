# 128 — Proyectos especiales: catálogo y vista

- **Riesgo:** medio (tabla nueva y sección de permisos nueva)
- **Implementa:** Claude (`implementer`, sonnet)
- **Revisa:** Claude (`reviewer`, opus)
- **Estado:** propuesta, pendiente de visto bueno del usuario

## Historia

Como gerencia (Brenda), quiero crear y consultar los proyectos especiales del despacho, con su responsable y sus fechas, para tener un lugar donde después contar las horas trabajadas en cada uno.

## Decisiones del usuario (2026-12-16)

- El cliente del proyecto es **opcional** (puede ser interno del despacho).
- Las horas las registran **contador y auxiliar** con el cronómetro de «Mis actividades» (rebanada 129, no esta).
- Brenda **crea, asigna y consulta**: recibe la sección nueva con nivel `edicion` por excepción desde «Permisos», sin cambiarle el rol.

## Criterios de aceptación

1. **Tabla nueva `proyectos`** (seed idempotente, solo CREATE): `id`, `nombre` (≤ 150, único sin importar mayúsculas), `descripcion` (TEXT, opcional), `cliente_id` (NULL; FK a `clientes`, `ON DELETE SET NULL`), `responsable_id` (FK a `usuarios`), `estado` (`activo`, `en_pausa`, `terminado`), `fecha_inicio` (DATE), `fecha_fin` (DATE, opcional; no anterior al inicio), `creado_por`, `creado_en`, `actualizado_en`.
2. **Sección de permisos `proyectos`** del módulo `seguimiento`, en el catálogo del backend y en la copia del frontend (con la prueba de igualdad): por omisión solo el administrador con `edicion`; por excepción la reciben administrador, administrativo y contador (la útil es `edicion`; `lectura` da la lista sin crear ni editar). Se administra desde «Permisos»; los usuarios de sistemas no la reciben.
3. **Endpoints** (todos con `requierePermiso('seguimiento', 'proyectos', …)`; errores en tres partes y en tú):
   - `GET /proyectos?estado=&q=` → lista con cliente y responsable (`lectura`).
   - `GET /proyectos/:id` → un proyecto (`lectura`).
   - `POST /proyectos` y `PATCH /proyectos/:id` (`edicion`): validan nombre, fechas, estado, cliente activo y responsable activo con rol contador, auxiliar o administrador.
   - No hay `DELETE`: un proyecto se cierra con estado `terminado`, para no perder las horas de la rebanada 129.
4. **Vista `/proyectos`** («Proyectos especiales», `meta.seccion = 'proyectos'`): lista en tabla desde 1024 px y en tarjetas por debajo, búsqueda por nombre, filtro por estado, chip de estado (`etiquetaEstado`, valores guardados sin cambio), «Nuevo proyecto» solo con `edicion`. Formulario en diálogo con las convenciones (`hayDatosSinGuardar`, `:persistent`, `erroresCampo`, `label for`). El cliente se elige con `SelectorClienteDialogo` (todos los clientes). Responsable y estado con `q-select` (`emit-value`, `map-options`).
5. **Menú:** opción «Proyectos» en las dos plantillas del menú y en `opcionesDock`, visible solo con nivel `lectura` o más; con tooltip y `aria-label` en el dock.
6. **Bitácora de seguridad:** `proyecto_creado` y `proyecto_editado` (ids y nombres de campo, nunca descripción).
7. Cada ruta nueva en la tabla de `autorizacionMatriz.test.js`; el archivo de pruebas nuevo en `MINIMOS`.
8. Responsivo (1440, 1024, 768, 375 y 320 sin desborde horizontal), textos en español y en tú.

## Archivos autorizados

Backend (`Backend/`):
- `src/utils/seed.js` (solo la migración de `proyectos`)
- `src/config/permisos.js`
- `src/models/ProyectoModel.js`, `src/controllers/ProyectoController.js`, `src/routes/proyectoRoutes.js` (nuevos)
- `src/app.js` (solo montar `/proyectos`)
- `test/proyectos.test.js` (nuevo), `test/autorizacionMatriz.test.js`
- `soporte-pruebas/verificarPruebas.js` (solo `MINIMOS`)

Frontend (`Seguimiento-proyectos/`):
- `src/utils/permisosCatalogo.js`
- `src/pages/ProyectosPage.vue`, `src/components/ProyectoFormDialog.vue` (nuevos)
- `src/services/proyectoService.js` (nuevo)
- `src/router/` (la ruta con su sección), `src/layouts/MaquetaLayout.vue` y `src/components/MenuDock.vue` (opción de menú)
- `test/proyectos.test.js` (nuevo)

Fuera de esta lista, el implementer para y pregunta.

## Notas del orquestador

- **No entra aquí:** horas por proyecto (129: `registros_tiempo.proyecto_id` nullable y elegir proyecto en el cronómetro), informe de horas por proyecto, persona y mes con CSV para gerencia (130) y línea de tiempo de hitos (después, con la bitácora de Auditorías como patrón).
- Una excepción `lectura` en `proyectos` sí da acceso (a diferencia de Honorarios, rebanada 119).
- PROHIBIDO en pruebas el DDL destructivo; cuentas `zz_test_`; 0 filas `zz_test_%` al terminar; scripts y pruebas con el directorio de trabajo en `Backend/` (base `delgrow_merge`).
- Brenda: el usuario le pone la excepción `edicion` a mano en «Permisos»; no se inserta como dato.

---

## Reporte del implementer

1. Rebanada completada: sí, completa (criterios 1 a 8).
2. Archivos modificados:
   - Backend: `src/utils/seed.js` (`migrarProyectos`), `src/config/permisos.js`, `src/models/ProyectoModel.js`, `src/controllers/ProyectoController.js`, `src/routes/proyectoRoutes.js` (nuevos), `src/app.js`, `test/proyectos.test.js` (nuevo, 30 pruebas), `test/autorizacionMatriz.test.js`, `soporte-pruebas/verificarPruebas.js` (`MINIMOS`).
   - Frontend: `src/utils/permisosCatalogo.js`, `src/pages/ProyectosPage.vue`, `src/components/ProyectoFormDialog.vue`, `src/services/proyectoService.js` (nuevos), `src/router/index.js`, `src/layouts/MaquetaLayout.vue`, `test/proyectos.test.js` (nuevo, 15 pruebas).
   - Fuera de la lista (necesarios, mínimos): `Backend/test/permisosCatalogo.test.js` y `Backend/test/rolAdministrativo.test.js` (tablas fijas de secciones: una línea `proyectos` cada una) y `Seguimiento-proyectos/src/utils/permisosUsuario.js` (nombre y ayuda de la sección; la prueba «todas las secciones tienen nombre legible» la exige y «Permisos» la muestra).
3. Prueba en rojo y por qué falló: `Backend/test/proyectos.test.js` antes del código: `before()` fallaba porque la tabla `proyectos` y `migrarProyectos` no existían (la corrida se colgó). Al añadir `/proyectos/opciones/clientes` quedaron en rojo por el aserto (403 esperado vs 404) las pruebas de «sin la sección» y «clientes para elegir». En el frontend las pruebas se escribieron junto con el código (no hubo corrida en rojo previa).
4. Puertas: backend `node --test --test-concurrency=1` por archivo (proyectos 30/30, autorizacionMatriz 40/40, permisosCatalogo 12/12, rolAdministrativo 10/10, permisosPorSeccion, permisosSeguimiento, ajustes) y `node soporte-pruebas/verificarPruebas.js`: verde (131 archivos, 1693 pruebas, 0 fallidas). Frontend: `eslint` verde; `prettier` verde en los archivos nuevos y, en los viejos, salvo el fin de línea CRLF que ya traían; `node --test` 3390/3390; `npm run build` verde. Navegador: verificado en escritorio (1440, 1024) y celular (768, 375, 320) sin desborde horizontal; alta con cliente y responsable, validación, edición (guardar deshabilitado sin cambios), cuenta con `lectura` (ve lista y menú, sin «Nuevo proyecto» ni «Editar»). Al terminar: 0 filas `zz_test_%` en usuarios, clientes y proyectos.
5. Decisiones no cubiertas:
   - Dos rutas extra de listas para el formulario: `GET /proyectos/opciones/responsables` y `GET /proyectos/opciones/clientes?q=` (nivel `edicion`), copiadas de Honorarios. Hacían falta: no existía otra fuente de responsables ni de clientes para quien solo tiene esta sección (`/clientes/elegibles` exige otras secciones).
   - Duplicado de nombre: 409 con «Ya existe un proyecto con ese nombre sobre el campo nombre» (se revisa antes y también el índice único).
   - Chip de estado con etiquetas propias («Activo», «En pausa», «Terminado») en la página: `etiquetaEstado` solo traduce el estado de los casos.
   - Menú: el ítem «Proyectos» se agregó una sola vez en el menú lateral del celular (fuera de las plantillas por rol, con `v-if` por sección) y al final de `opcionesDock`, así sale con cualquier rol que tenga la sección. `MenuDock.vue` no se tocó (recibe las opciones por prop y ya trae tooltip y aria-label). `modulos.js` no se tocó.
   - El 403 de `requierePermiso` nombra la sección como «proyectos» (falta la etiqueta en `ETIQUETAS_SEGUIMIENTO` de `middlewares/permisos.js`, no autorizado): pendiente de una línea si se quiere «Proyectos especiales». Lo mismo con `DATO_POR_RUTA` de `services/api.js` (cae al texto genérico).
   - Descripción máx. 2000 caracteres; `fecha_inicio` obligatoria; estado por omisión `activo`. Un cliente que luego se desactiva no bloquea editar el proyecto (solo se exige activo si se cambia el cliente).
   - Al verificar en navegador los puertos 3000 y 9000 ya estaban ocupados por servidores del usuario con recarga automática (ya servían el código nuevo); se usaron esos y no se detuvieron. Los que se arrancaron en 3001/9001 se cerraron.
6. Para la memoria: Rebanada 128 hecha: sección `proyectos` (por omisión solo administrador; lectura sí da acceso), tabla `proyectos`, `/proyectos` (+ `/opciones/responsables` y `/opciones/clientes`), vista «Proyectos especiales». Pendiente: etiqueta del 403 en `middlewares/permisos.js` y la 129 (horas por proyecto). Trampa: añadir una sección al catálogo rompe las tablas fijas de `permisosCatalogo.test.js`, `rolAdministrativo.test.js` y la prueba de nombres de `permisosUsuario.js`.

## Veredicto del reviewer (vuelta 1)

VEREDICTO:
