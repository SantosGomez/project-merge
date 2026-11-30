# 63 — `cliente_id` en casos, auditorías y juntas (antes «rebanada 57» del traspaso)

- **Riesgo:** alto (cambia la estructura de datos de tres tablas con información real, toca los formularios de casos, auditorías y juntas y las cifras de «Mi perfil», del dashboard y de los informes)
- **Implementa:** Claude (Sonnet, `implementer`), una sub-rebanada a la vez
- **Revisa:** Claude (`reviewer` con Opus; no hay Fable) en cada sub-rebanada
- **Estado:** 63a implementada y aprobada por el reviewer (Opus) el 2026-11-30; sin commit. 63b, 63c y 63d pendientes de aprobación

> **Número:** el traspaso (`docs/traspaso-pendientes-2026-11-26.md`, 2.4) la llamaba «57», pero la rama `revision-ui` ya usó 57 a 62 para la revisión de UI. Esta pasa a **63**, y la de firmas a archivos («58» del traspaso) pasaría a **64**. Si prefieres otra numeración, solo se renombra este archivo.

## Léelo primero

`AGENTS.md`, `MEMORY.md`, `docs/traspaso-pendientes-2026-11-26.md`, `docs/flujo-agentes.md` y las rebanadas `54`, `55a`, `55b`, `56a` a `56e` (el catálogo único, `cliente_contador`, la cartera propia y la consolidación). Esta rebanada sigue sus decisiones.

## Historia

Como despacho, quiero que cada caso, auditoría y junta apunte a un cliente del catálogo (y no solo a un texto escrito a mano), para que las cifras por cliente sean exactas, un cambio de nombre no deje casos huérfanos y el catálogo sea de verdad la fuente única.

## Por qué existe

- `casos.cliente` (VARCHAR 200; el backend limita a 80), `auditorias.Cliente` (VARCHAR 100) y `juntas.cliente` (VARCHAR 150) guardan el cliente como **texto libre**. Nada los liga a `clientes`.
- Consecuencias que ya vimos: las cifras de la cartera en «Mi perfil» se calculan por **coincidencia de nombre** (`utils/carteraClientes.js`, `claveDeCliente`) y son aproximadas; los casos cuyo texto no coincide **no aparecen** en la cartera; y la consolidación de la 56e tiene que reescribir el texto en tres tablas (`UPDATE … WHERE LOWER(cliente) = LOWER(?)`), y aun así un caso con un nombre que no coincida exactamente no se actualiza.
- En la base de pruebas: **30 de 33 casos y 9 de 11 auditorías** no coinciden con el catálogo, así que el mapeo no es trivial.
- Patrón elegido: *expand and contract*. Primero se agrega la columna y se llena sin romper nada (el texto se conserva); después el código empieza a usar el id; solo al final, y con permiso, se retira el texto.

## Decisiones tomadas con el usuario (2026-11-30)

1. **Cliente obligatorio y del catálogo.** Nadie escribe clientes a mano en casos, auditorías ni juntas. Si el cliente no existe, administración lo da de alta en Ajustes.
2. **Lista del selector = la cartera de quien registra.** El contador elige de su cartera (`GET /clientes/mi-cartera`); el auxiliar, de la de su contador y la propia; administrador y sistemas, de todo el catálogo activo. Si falta uno, el selector explica cómo conseguirlo (pedirlo a administración o «Vincular clientes»).
3. **Juntas:** el cliente sigue **opcional**, pero si se pone se elige del catálogo y se guarda `cliente_id`.
4. **Mapeo de lo ya registrado: cada quien liga lo suyo.** Cada contador (y auxiliar) liga sus propios casos antiguos desde «Mis casos»; las auditorías las liga **quien las creó** (`CreadoPor`) al abrirlas o editarlas. Nunca automático: el sistema sugiere y la persona confirma.
5. **Cliente inexistente al mapear:** **solo quien hoy da de alta** (administrador, sistemas y recepcionista, desde Ajustes) crea clientes. Al contador no se le da permiso de crear (respeta la 56d): si no encuentra el cliente, la pantalla le dice «Pídele a administración que lo dé de alta en Ajustes; luego vincúlalo y vuelve aquí». Un administrador, sistemas o recepcionista que esté mapeando sí ve «Crear cliente» en esa misma pantalla.

**Punto abierto menor (se resuelve en 63c, no bloquea 63a ni 63b):** casos o auditorías de cuentas que ya no pueden entrar (contador dado de baja o sin acceso) no tendrían quien los ligue. Propuesta: que administrador y sistemas puedan ligar cualquier caso o auditoría sin cliente como respaldo. Se confirma con el usuario al llegar a 63c.

## Sub-rebanadas (en este orden; cada una se aprueba y se revisa antes de la siguiente)

### 63a — Esquema y rellenado seguro (backend, sin cambios visibles)

1. `seed.js`: `ALTER TABLE casos ADD COLUMN IF NOT EXISTS cliente_id INT NULL`, igual en `auditorias` y `juntas`, cada una con `KEY` por `cliente_id`. **La llave foránea no va todavía**: se agrega en 63d, cuando no queden filas por mapear. Idempotente, sin borrar ni cambiar nada. Cuidado: el seed corre en cada arranque y el ENUM de `usuarios.rol` ya se fija ahí; no tocarlo.
2. **Rellenado automático solo de coincidencias exactas e inequívocas:** una sola vez y repetible, se llena `cliente_id` cuando el texto coincide, sin mayúsculas, acentos ni espacios finales (misma colación del índice `uq_clientes_nombre`), con **exactamente un** cliente del catálogo. Si coincide con ninguno o con más de uno, queda NULL. No se toca el texto. Reporta cuántos se ligaron y cuántos quedaron pendientes por tabla.
3. Modelos (`CaseModel`, `AuditoriaModel`, `JuntaModel`) aceptan y devuelven `cliente_id` y, por ahora, **siguen escribiendo el texto** (copia del `nombre` del cliente cuando hay `cliente_id`). Las lecturas existentes no cambian.
4. Sin cambios en rutas ni permisos.
5. Pruebas: el seed es repetible; el rellenado liga lo exacto, deja NULL lo ambiguo o sin coincidencia y no cambia el texto; los modelos guardan y devuelven `cliente_id`. `autorizacionMatriz.test.js` y `MINIMOS` al día. Datos `zz_test_`, 0 filas al terminar y `clientes` en 156.
6. **Respaldo previo** de `delgrow_merge` fuera del proyecto (`mysqldump` desde Git Bash, comprobando que termina en «Dump completed»).

### 63b — Formularios con selector de cliente (backend + frontend)

1. API: crear y editar caso, auditoría y junta reciben `cliente_id` (validado: existe, está activo y, para contador y auxiliar, está en su cartera o la de su contador según la decisión 2). Si llega `cliente_id`, el backend guarda también el `nombre` en el texto (para que lo antiguo siga funcionando); si no llega y el cliente es obligatorio (decisión 1), responde 400 con mensaje en tres partes.
2. Frontend: `CaseFormDialog.vue`, `AuditoriaFormDialog.vue` y `JuntaFormDialog.vue` cambian el campo de texto por un `q-select` con búsqueda (sin acentos ni mayúsculas, `use-input`, `emit-value`/`map-options`, `jump-down` 180 ms sin `cover`), con estado vacío que explica cómo conseguir el cliente («Pídele a administración que lo dé de alta en Ajustes» o enlace a «Vincular clientes»). Reutilizar `carteraService.js` y `textoDeBusqueda`. Textos en tú, tooltips, `label for` + `for`, patrón de diálogos de AGENTS.md.
3. Al **editar** un caso o auditoría antiguos sin `cliente_id`, el selector arranca vacío con el texto anterior visible («Antes: …») y obliga a elegir uno del catálogo al guardar.
4. Pruebas de backend (validación, permisos por rol, el texto se copia) y de frontend (estructura y servicio con api inyectada). Navegador: contador, auxiliar, administrador y recepcionista (la recepcionista crea juntas por un administrador); 375 y 320 px sin desborde.

### 63c — Mapeo asistido (backend + frontend; cada quien liga lo suyo)

1. Rutas nuevas (van en `autorizacionMatriz.test.js`): lista de **mis** casos con `cliente_id` NULL (contador y auxiliar; el auxiliar ve los suyos) y de **mis** auditorías sin `cliente_id` (quien las creó), con su texto actual; sugerencia por similitud (misma normalización que `claveDeCliente`, y búsqueda por palabras) entre los clientes que la persona puede elegir (decisión 2); `PUT` que liga **uno** (o varios elegidos) validando que existe, está activo y está en su cartera. Nadie puede ligar el caso o la auditoría de otra persona (403), salvo el respaldo de administrador y sistemas si el usuario lo aprueba.
2. **Crear cliente solo para quien ya puede** (decisión 5): el mapeo no agrega permisos de alta. La pantalla del contador, sin cliente que coincida, muestra el texto «Pídele a administración que lo dé de alta en Ajustes…» y un enlace a «Vincular clientes».
3. Frontend: aviso en «Mis casos» con el número de casos sin cliente del catálogo y un diálogo o sección «Ligar con un cliente» (selector con sugerencia, confirmación por fila, y la aclaración de que **no cambia el texto**, solo lo liga); lo mismo para auditorías en su pantalla. Responsivo, tooltips, sin colores sueltos.
4. Cada mapeo queda en la bitácora (`registrar`), con quién lo hizo.
5. Pruebas de rutas (permisos por rol, solo clientes existentes, activos y de su cartera; no sobrescribir un `cliente_id` ya puesto sin confirmación; nadie liga lo ajeno) y de las pantallas.

### 63d — Lecturas por `cliente_id` y retiro del texto (solo con permiso explícito)

1. Cambiar a `cliente_id` las lecturas que hoy comparan por nombre: `combinarCarteraConCasos` y «Mi perfil», el dashboard y el detalle del administrador, `resumenPorContador`, informes y avisos. La normalización por nombre (`claveDeCliente`) queda solo como respaldo mientras haya filas sin mapear.
2. La consolidación de la 56e (`consolidarClientesRepetidos.js`) pasa a **mover `cliente_id`** en `casos`, `auditorias` y `juntas` en lugar de reescribir texto (más simple y sin los límites actuales). Ajustar sus pruebas sin relajarlas.
3. **Contract:** cuando no queden filas con `cliente_id` NULL (o el usuario decida qué hacer con las que queden), agregar la llave foránea (`ON DELETE RESTRICT`) y evaluar retirar el texto o dejarlo como copia de lectura. **Retirar columnas es destructivo: solo con permiso explícito y respaldo**; hasta entonces el texto se queda.
4. Todas las cifras por cliente salen exactas; la sección de «Mi perfil» ya no dice que son aproximadas.

## Archivos probablemente afectados (la lista autorizada exacta se fija al aprobar cada sub-rebanada)

- Backend: `src/utils/seed.js`, `src/models/CaseModel.js`, `AuditoriaModel.js`, `JuntaModel.js`, `ClienteModel.js` (búsqueda de pendientes), `src/controllers/CaseController.js`, `AuditoriaController.js`, controlador y rutas de Juntas, `AjustesController.js` y `ajustesRoutes.js` (63c), `src/utils/validationUtils.js`, `validacionJuntas.js`, `consolidarClientesRepetidos.js` (63d) y sus pruebas, más `soporte-pruebas/verificarPruebas.js` (`MINIMOS`) y `test/autorizacionMatriz.test.js`.
- Frontend (`Seguimiento-proyectos/src/`): `components/CaseFormDialog.vue`, `AuditoriaFormDialog.vue`, `JuntaFormDialog.vue`, `CasoDetalleDialog.vue`, `MyCasesPage.vue`, `AuditoriasPage.vue` y un componente nuevo de mapeo, `pages/ContadorAuxiliaresPage.vue`, `utils/carteraClientes.js`, `utils/caseRules.js`, `utils/formularioAuditoria.js`, `services/caseService.js`, `auditoriaService.js`, `juntaService.js`, `ajustesService.js` y las pruebas de `test/`.

## Qué NO entra

- Firmas a archivos (rebanada 64, independiente).
- Importar o consolidar datos reales de producción (fase 5): esta rebanada se prueba solo en `delgrow_merge`.
- Cambiar el esquema de `clientes`, `cliente_contador` o los permisos de la 56.
- Borrar el texto antiguo antes de 63d y sin permiso.

## Riesgos y trampas

- **Datos reales:** el rellenado automático solo liga coincidencias inequívocas; todo lo demás queda NULL. Nunca adivinar.
- **Compatibilidad hacia atrás:** mientras 63a–63c, el texto sigue escribiéndose (copia del nombre) para que reportes, avisos y la 56e sigan funcionando.
- **Cliente inactivo o consolidado:** un caso ligado a un cliente que luego se desactiva sigue mostrándose (no se rompe); la FK `RESTRICT` de 63d impide borrar un cliente con casos.
- **Contador sin cartera:** si el selector queda vacío por no tener clientes vinculados, el formulario debe explicar qué hacer; no dejar a nadie sin poder registrar un caso urgente (decisión 1 y 2 definen la salida).
- **Roles:** `recepcionista` solo toca juntas (a nombre de administradores); `usuarios_de_sistema` no usa casos. Probar cada rol.
- **Pruebas:** `limpiarDatosDePrueba` borra avisos con `zz_test_`; el backend en serie y por archivo; los `.vue` pueden estar en CRLF (usar la herramienta de edición, no `sed` multilínea); no usar `git stash`; `db.js` solo acepta parámetros primitivos; no correr pruebas nuevas contra el código viejo de un script con efectos amplios.
- **Fecha:** casos usan `DD-MM-AAAA` en formulario y `AAAA-MM-DD` en API; no mezclar con este cambio.

---

## Reporte del implementer (63a)

1. **Rebanada completada:** 63a. `cliente_id INT NULL` con índice (sin llave foránea) en `casos`, `auditorias` y `juntas` (`migrarClienteId` en `seed.js`); `rellenarClienteId` liga solo coincidencias exactas e inequívocas (colación `utf8mb4_general_ci`, sin pisar vínculos ni tocar el texto); los modelos aceptan `cliente_id` y copian el nombre del catálogo al texto (`ClienteModel.nombreDe`); si solo cambia el texto, el vínculo se quita (salvo mismas letras con otras mayúsculas).
2. **Archivos modificados:** `Backend/src/utils/seed.js`, `models/ClienteModel.js`, `CaseModel.js`, `AuditoriaModel.js`, `JuntaModel.js`; pruebas: `test/clienteIdCasosAuditoriasJuntas.test.js` (nuevo, 12), `test/juntas.test.js` (solo la lista de columnas esperadas, ahora con `cliente_id`) y `soporte-pruebas/verificarPruebas.js` (`MINIMOS`). Sin rutas, permisos ni controladores.
3. **Prueba en rojo y por qué falló:** con el código anterior fallan 9 de las 11 primeras pruebas (modelos y rellenado). Las 2 de esquema pasan porque las columnas ya existen en la base.
4. **Puertas:** `verificarPruebas.js` OK (96 archivos, 1039 pruebas antes de la prueba de `null`; el archivo nuevo ya da 12/12). Base: 156 clientes, 6 en `cliente_contador`, 0 filas `ZZ`/`zz_test_`.
5. **Resultado del rellenado en `delgrow_merge`:** casos 3 de 33 ligados, auditorías 2 de 11, juntas 0 de 14 (el resto queda NULL para la 63c).
6. **Respaldo previo:** `~/respaldos-seguimiento-proyectos/63a-20261130-1237.sql` (304 525 bytes, «Dump completed»), fuera del proyecto.
7. **Notas:** el rellenado corre en cada arranque: un caso nuevo escrito a mano con el nombre exacto de un cliente se liga solo en el siguiente reinicio. Casos ya expone `cliente_id` en la API de forma aditiva (por `SELECT *`); juntas y auditorías no. Pendientes menores: la bitácora del seed suma los pendientes de las tres tablas (el desglose lo devuelve `rellenarClienteId`), y el caso ambiguo (más de una coincidencia) no tiene prueba porque `uq_clientes_nombre` impide armarlo.

## Veredicto del reviewer (63a, vuelta 1)

VEREDICTO: APROBADA (Opus, solo lectura). Sin hallazgos de código; criterios 1 a 5 cumplidos (el 6, el respaldo, no pudo comprobarlo y el implementer lo documenta arriba). Opcionales atendidos: prueba de `cliente_id: null` explícito. Dejó 14 cuentas `zz_test_` de corridas interrumpidas anteriores, ya borradas.

## Reporte del implementer (plantilla para 63b a 63d)

1. Rebanada completada:
2. Archivos modificados:
3. Prueba en rojo y por qué falló:
4. Puertas (verde / rojo / no aplica):
5. Decisiones no cubiertas:
6. Para la memoria:

## Veredicto del reviewer (vuelta 1)

VEREDICTO:
