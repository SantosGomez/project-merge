# 63 — `cliente_id` en casos, auditorías y juntas (antes «rebanada 57» del traspaso)

- **Riesgo:** alto (cambia la estructura de datos de tres tablas con información real, toca los formularios de casos, auditorías y juntas y las cifras de «Mi perfil», del dashboard y de los informes)
- **Implementa:** Claude (Sonnet, `implementer`), una sub-rebanada a la vez
- **Revisa:** Claude (`reviewer` con Opus; no hay Fable) en cada sub-rebanada
- **Estado:** 63a (commit 91a2ad6), 63b-1, 63b-2, 63c y 63d implementadas y aprobadas por el reviewer (Opus). 63b a 63d sin commit hasta que el usuario lo indique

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

### 63b — Formularios con selector de cliente (se divide en 63b-1 y 63b-2)

Se divide para que la app nunca quede rota entre commits: los formularios de hoy mandan texto, así que el backend no puede exigir `cliente_id` hasta que el frontend lo mande.

#### 63b-1 — Backend: aceptar y validar `cliente_id` (todavía opcional)

1. **Regla de elegibilidad, en un solo lugar** (función compartida en `ClienteModel.js`, usada por los tres controladores; no repetir la regla). Un `cliente_id` es elegible si es entero positivo, el cliente existe, está **activo** y, según el rol de quien hace la petición (`req.user`):
   - **administrador** y **recepcionista**: cualquier cliente activo del catálogo;
   - **contador**: solo los de **su cartera** (`cliente_contador` con su `usuario_id`);
   - **auxiliar**: los de su cartera **o** la del contador al que apoya (`contador_auxiliar`).
   Otros roles no llegan a estas rutas (los middlewares ya lo impiden).
2. **Rutas que aceptan `cliente_id` opcional** (si llega, se valida con la regla; si no llega, todo sigue como hoy con el texto):
   - casos: `POST /casos`, `POST /casos/para-auxiliar`, `POST /casos/para-mi-auxiliar` y `PATCH /casos/:id`;
   - auditorías: `POST /auditorias` y `PATCH /auditorias/:id`;
   - juntas: `POST /juntas` y `PATCH /juntas/:id` (el cliente de la junta sigue siendo opcional; también se acepta `cliente_id: null` para quitarlo).
   Con `cliente_id` válido, el modelo (63a) guarda el id y copia el nombre del catálogo al texto: el texto que mande el cliente HTTP se ignora.
3. **Errores en tres partes** (formato de `buildError`; la parte «sobre X» es `cliente`, para que el frontend marque el campo): no es entero positivo → 400 «Dato inválido»; no existe o está inactivo → 400 «El cliente no está disponible… Elige un cliente activo del catálogo»; no está en la cartera que le toca → 400 «Ese cliente no está en tu cartera… Vincúlalo en Mi perfil o elige otro». Documentos (`/doc`) no se toca.
4. **Respuestas:** casos ya devuelve `cliente_id`; agregarlo a las respuestas de auditorías y de juntas (en juntas solo en la vista completa: la vista de «Ocupado» para terceros no lo lleva, igual que hoy no lleva el texto).
5. **Sin cambios** en rutas nuevas, permisos de ruta, middlewares ni frontend. `autorizacionMatriz.test.js` no cambia (no hay rutas nuevas).
6. **Pruebas** (archivo nuevo en `Backend/test/`, más su `MINIMOS`): por cada ruta del punto 2 y por rol, un `cliente_id` válido se guarda y copia el nombre; uno inexistente, inactivo o fuera de la cartera da 400 con `campo` `cliente`; el auxiliar puede usar los de su contador y no los de otro contador; administrador y recepcionista usan cualquiera activo; las peticiones sin `cliente_id` siguen funcionando igual (las pruebas existentes no se tocan). Auditorías y juntas devuelven `cliente_id`; un tercero que ve «Ocupado» no lo recibe. Cada prueba nueva debe fallar sin el cambio.

#### 63b-2 — Frontend con selector y `cliente_id` obligatorio

1. `CaseFormDialog.vue`, `AuditoriaFormDialog.vue` y `JuntaFormDialog.vue` cambian el campo de texto por un `q-select` con búsqueda (sin acentos ni mayúsculas, `use-input`, `emit-value`/`map-options`, `jump-down` 180 ms sin `cover`), con estado vacío que explica cómo conseguir el cliente («Pídele a administración que lo dé de alta en Ajustes» o enlace a «Vincular clientes»). Reutilizar `carteraService.js` y `textoDeBusqueda`. Textos en tú, tooltips, `label for` + `for`, patrón de diálogos de AGENTS.md. Mandan siempre `cliente_id`.
2. Al **editar** un caso o auditoría antiguos sin `cliente_id`, el selector arranca vacío con el texto anterior visible («Antes: …») y obliga a elegir uno del catálogo al guardar.
3. **Obligatoriedad (decisión 1):** en ese mismo paso, el backend exige `cliente_id` al crear casos y auditorías y al cambiar su cliente (mandar solo texto da 400); se ajustan las pruebas existentes que crean casos y auditorías por la API solo con texto, sin relajar otros asertos. Juntas sigue opcional.
4. Pruebas de frontend (estructura y servicio con api inyectada) y navegador: contador, auxiliar, administrador y recepcionista (la recepcionista crea juntas por un administrador); 375 y 320 px sin desborde.
5. **Lista del selector** (agregado tras la revisión de 63b-1): ruta nueva `GET /clientes/elegibles?q=&limite=` (administrador, contador, auxiliar y recepcionista; va en `autorizacionMatriz.test.js`) que devuelve los clientes activos que la persona puede elegir, con **la misma regla** que `validarClienteElegible` (sin duplicarla: compartir el filtro SQL). Hoy el auxiliar no tiene cómo listar la cartera de su contador.
6. **Asignación del administrador:** `POST /contadores/:id/casos` también exige `cliente_id` (el administrador elige de todo el catálogo activo), y su formulario usa el mismo selector.
7. **Editar sin romper lo ligado:** si el `cliente_id` que llega es igual al que ya tiene el registro, no se revalida (así un cliente que se desactivó o salió de la cartera no impide editar otros campos). El selector muestra siempre la opción actual aunque no esté en la lista de elegibles.
8. **Pruebas que faltaban de 63b-1:** un contador con un cliente de la cartera propia de su auxiliar → 400; un id enorme (`1e20`) por la API → 400.
9. **Componente único:** un componente nuevo de selector reutilizado por los cuatro formularios (casos, asignar caso, auditorías y juntas), con su servicio en `src/services/` (api inyectable, sin Vue ni Quasar).

### 63c — Mapeo asistido (backend + frontend; cada quien liga lo suyo)

1. Rutas nuevas (van en `autorizacionMatriz.test.js`): lista de **mis** casos con `cliente_id` NULL (contador y auxiliar; el auxiliar ve los suyos) y de **mis** auditorías sin `cliente_id` (quien las creó), con su texto actual; sugerencia por similitud (misma normalización que `claveDeCliente`, y búsqueda por palabras) entre los clientes que la persona puede elegir (decisión 2); `PUT` que liga **uno** (o varios elegidos) validando que existe, está activo y está en su cartera. Nadie puede ligar el caso o la auditoría de otra persona (403), salvo el respaldo de administrador y sistemas si el usuario lo aprueba.
2. **Crear cliente solo para quien ya puede** (decisión 5): el mapeo no agrega permisos de alta. La pantalla del contador, sin cliente que coincida, muestra el texto «Pídele a administración que lo dé de alta en Ajustes…» y un enlace a «Vincular clientes».
3. Frontend: aviso en «Mis casos» con el número de casos sin cliente del catálogo y un diálogo o sección «Ligar con un cliente» (selector con sugerencia, confirmación por fila, y la aclaración de que **no cambia el texto**, solo lo liga); lo mismo para auditorías en su pantalla. Responsivo, tooltips, sin colores sueltos.
4. Cada mapeo queda en la bitácora (`registrar`), con quién lo hizo.
5. Pruebas de rutas (permisos por rol, solo clientes existentes, activos y de su cartera; no sobrescribir un `cliente_id` ya puesto sin confirmación; nadie liga lo ajeno) y de las pantallas.
6. **Precisiones al implementar (2026-11-30):** ligar **solo** pone `cliente_id` y **no** reescribe el texto (método de modelo aparte, porque los de la 63a copian el nombre). Solo casos y auditorías (decisión 4); juntas queda fuera porque su cliente es opcional. Casos: los de la propia cuenta (`contador_id`), para contador y auxiliar. Auditorías: las que creó la cuenta (`CreadoPor`), para administrador y contador. Un registro que ya tiene `cliente_id` no se cambia por esta vía (409). El respaldo de administrador y sistemas para cuentas que ya no entran **no** se implementa hasta que el usuario lo apruebe.
7. **Limpiezas de la revisión de 63b-2:** mover `requireElegirCliente` a `middlewares/roleMiddleware.js`; `limite` mayor que 200 en `GET /clientes/elegibles` da 400 (como dice su mensaje); prueba de que `q=%` y `q=_` se buscan como texto literal; en `JuntaFormDialog.vue`, poder quitar el texto antiguo de una junta sin `cliente_id`.

### 63d — Lecturas por `cliente_id` y retiro del texto (solo con permiso explícito)

1. Cambiar a `cliente_id` las lecturas que hoy comparan por nombre: `combinarCarteraConCasos` y «Mi perfil», el dashboard y el detalle del administrador, `resumenPorContador`, informes y avisos. La normalización por nombre (`claveDeCliente`) queda solo como respaldo mientras haya filas sin mapear.
2. La consolidación de la 56e (`consolidarClientesRepetidos.js`) pasa a **mover `cliente_id`** en `casos`, `auditorias` y `juntas` en lugar de reescribir texto (más simple y sin los límites actuales). Ajustar sus pruebas sin relajarlas.
3. **Contract:** cuando no queden filas con `cliente_id` NULL (o el usuario decida qué hacer con las que queden), agregar la llave foránea (`ON DELETE RESTRICT`) y evaluar retirar el texto o dejarlo como copia de lectura. **Retirar columnas es destructivo: solo con permiso explícito y respaldo**; hasta entonces el texto se queda.
4. Todas las cifras por cliente salen exactas; la sección de «Mi perfil» ya no dice que son aproximadas.
5. **Precisiones al implementar (2026-11-30):** el punto 3 (llave foránea y retiro del texto) **no** se hace en esta pasada: la llave exige que no quede ninguna fila sin ligar (hoy quedan casos y auditorías antiguos) y retirar el texto es destructivo y necesita permiso explícito del usuario. Lo que sí entra: las lecturas por `cliente_id` con **respaldo por nombre** solo para las filas que siguen sin ligar, y la consolidación de la 56e moviendo `cliente_id` (sin dejar de actualizar el texto de las filas sin ligar). El texto de «Mi perfil» dice que solo los casos sin ligar se cuentan por nombre.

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

## Reporte del implementer (63b-1)

1. **Rebanada completada:** `cliente_id` opcional y validado en las 8 rutas de crear y editar casos, auditorías y juntas (juntas acepta `null` para quitarlo). Regla única `ClienteModel.validarClienteElegible(valor, usuario)`; errores en tres partes «sobre cliente». Auditorías y juntas (vista completa) devuelven `cliente_id`; la vista «Ocupado» o de solo título no.
2. **Archivos:** `ClienteModel.js`, `CaseController.js`, `AuditoriaController.js`, `JuntaController.js`, `validacionJuntas.js`, `JuntaModel.js`; prueba nueva `test/clienteIdEnRutas.test.js` (19) y `MINIMOS`; ajustes puntuales (más estrictos) en `juntas.test.js`, `agendaJuntas.test.js` y `clienteIdCasosAuditoriasJuntas.test.js`.
3. **Rojo:** las 19 pruebas nuevas fallan con el código anterior.
4. **Puertas:** `verificarPruebas.js` OK (97 archivos, 1059 pruebas); base con 156 clientes y 0 datos de prueba.
5. **Decisiones no cubiertas (resueltas para la 63b-2):** `POST /contadores/:id/casos` (asignar del administrador) no aceptaba `cliente_id`; `cliente_id: null` da 400 en casos y auditorías (correcto, es obligatorio); un cliente ya ligado e inactivo no se revalida si no se manda.

## Veredicto del reviewer (63b-1, vuelta 1)

VEREDICTO: APROBADA (Opus, solo lectura). Regla de elegibilidad en un solo lugar y sin rodeos (probó textos, decimales, booleanos, números enormes y roles ajenos); sin cambios de comportamiento sin `cliente_id`; la recepcionista se valida después del acceso; sin fuga en la vista «Ocupado». Recomendaciones llevadas a la 63b-2: incluir la asignación del administrador, no revalidar un `cliente_id` igual al que ya tiene el registro, y dos pruebas más (cliente de la cartera del auxiliar usado por su contador; id enorme). Pendiente menor: `auditorias.Cliente` es VARCHAR(100) y `clientes.nombre` VARCHAR(150): un nombre de más de 100 caracteres se cortaría (hoy el más largo tiene 59).

## Reporte del implementer (63b-2)

1. **Rebanada completada:** `GET /clientes/elegibles` (condición SQL única `condicionDeElegibles`, compartida con `validarClienteElegible`); `cliente_id` obligatorio al crear casos (incluida la asignación del administrador) y auditorías, y texto solo en `PATCH` da 400; un `cliente_id` igual al guardado no se revalida. Frontend: `SelectorCliente.vue` y `clienteElegibleService.js` en los formularios de casos (registro, edición, asignación), auditorías y juntas (en juntas, opcional; sustituye a «Elegir de mis clientes»), con «Antes: …» y la opción actual siempre visible.
2. **Archivos:** backend `ClienteModel.js`, `ClienteController.js`, `clienteRoutes.js`, `CaseController.js`, `AuditoriaController.js`, `JuntaController.js`, `soporte-pruebas/bd.js` (`crearClienteDePrueba`), `verificarPruebas.js`, prueba nueva `clienteIdObligatorio.test.js` (17) y 17 pruebas existentes ajustadas para mandar `cliente_id`. Frontend: `SelectorCliente.vue` y `clienteElegibleService.js` (nuevos), los tres formularios, `caseService.js`, `auditoriaService.js`, `juntaService.js`, `caseRules.js`, pruebas nuevas (4 y 19) y 8 pruebas existentes con su equivalente para el selector.
3. **Rojo:** 14 de 17 pruebas de backend fallaban antes; 3 cubren comportamiento que ya existía (juntas opcional; dos de 63b-1). Las de frontend fallaban por módulo inexistente.
4. **Puertas:** `verificarPruebas.js` OK (98 archivos, 1076 pruebas); frontend `lint:check` y `build` verdes, `node --test` 2383/2384 (solo `selectorModulos`); Prettier verde en lo nuevo (lo tocado ya estaba en rojo en HEAD). Navegador con contador, auxiliar, administrador y recepcionista a 1024, 375 y 320 px sin desborde.
5. **Encontrado y corregido:** la asignación del administrador pasaba los datos en lista y armaba mal el cuerpo.

## Veredicto del reviewer (63b-2, vuelta 1)

VEREDICTO: APROBADA (Opus, solo lectura). Regla única para listar y validar; el «mismo id» no se puede usar para colar otro cliente; no quedan vías de alta sin cliente del catálogo; ninguna prueba pierde asertos de comportamiento. Opcionales llevados a la 63c: mover `requireElegirCliente` a `middlewares/`, `limite > 200` debe dar 400, prueba de `q=%` literal, y poder quitar el texto antiguo de una junta.

## Reporte del implementer (63c, vueltas 1 y 2)

1. **Rebanada completada:** `GET /casos/sin-cliente` (contador y auxiliar; los suyos) y `GET /auditorias/sin-cliente` (administrador y contador; las que creó), con hasta 3 sugerencias entre sus clientes elegibles; `PUT /casos/:id/cliente` y `PUT /auditorias/:id/cliente` (400, 404, 403 si no es del dueño, 409 si ya tenía cliente, 400 de elegibilidad) que solo ponen `cliente_id` con UPDATE condicional (`AND cliente_id IS NULL`), sin tocar el texto ni `actualizado_en`, y dejan registro en la bitácora. Frontend: `LigarClientesDialog.vue` y `mapeoClientesService.js`; aviso con el número de pendientes en «Mis casos» y Auditorías, que se relee al guardar, registrar y volver a la ventana; confirmación por fila con foco en «Cancelar»; aviso ante 409. Limpiezas de 63b-2: `requireElegirCliente` en `roleMiddleware.js`, `limite > 200` da 400, `q=%`/`q=_` literales, «Quitar el texto anterior» en juntas.
2. **Archivos:** backend `ClienteModel.js`, `CaseModel.js`, `AuditoriaModel.js`, `CaseController.js`, `AuditoriaController.js`, `ClienteController.js`, `caseRoutes.js`, `auditoriaRoutes.js`, `clienteRoutes.js`, `roleMiddleware.js`; pruebas `mapeoClientes.test.js` (26), `autorizacionMatriz.test.js` (4 rutas), `MINIMOS`. Frontend: `LigarClientesDialog.vue`, `mapeoClientesService.js` (nuevos), `MyCasesPage.vue`, `AuditoriasPage.vue`, `JuntaFormDialog.vue`; pruebas `mapeoClientesService.test.js` (6), `ligarClientesDialog.test.js` (19) y un ajuste en `selectorClienteFormularios.test.js`.
3. **Puertas:** `verificarPruebas.js` OK (99 archivos, 1102 pruebas); frontend `lint:check` y `build` verdes, `node --test` con solo `selectorModulos` en rojo. Navegador (vuelta 1): contador ligó un caso (texto intacto en la base), administrador vio el aviso de auditorías; 375 y 320 px sin desborde.
4. **No implementado (pendiente de aprobación):** respaldo de administrador y sistemas para ligar lo ajeno; juntas en el mapeo; crear clientes desde el mapeo.

## Veredicto del reviewer (63c)

- Vuelta 1: CAMBIOS NECESARIOS (foco en «Ligar», aviso con número viejo tras editar, concordancia «Lígalas», dos pruebas faltantes).
- Vuelta 2: APROBADA (Opus). El orquestador además ajustó el margen de una prueba de estructura que no detectaba quitar la recarga de `alRegistrar` (comprobado con mutación).

## Reporte del implementer (63d)

1. **Rebanada completada:** puntos 1, 2 y 4 (el 3 queda fuera según el punto 5). Inventario: la única lectura que relacionaba casos con clientes por nombre era `combinarCarteraConCasos` («Mi perfil»); ahora cuenta por `cliente_id` y solo usa el nombre si `cliente_id` es NULL, sin contar dos veces. La consolidación de la 56e mueve `cliente_id` (y la copia del nombre) en `casos`, `auditorias` y `juntas`, y ya no reescribe el texto de filas ligadas a otro cliente.
2. **Archivos:** `consolidarClientesRepetidos.js`, `carteraClientes.js`, `ContadorAuxiliaresPage.vue`; pruebas: 3 nuevas en `consolidarClientesRepetidos.test.js` (22), 5 en `carteraClientes.test.js`, ajuste del texto en `carteraPerfil.test.js`, `MINIMOS`.
3. **Rojo:** con una mutación que devolvía el comportamiento anterior fallaron las 3 nuevas del backend; las del frontend fallaban antes de implementar.
4. **Sin cambios de esquema:** ningún `ALTER`, `DROP`, `MODIFY` ni llave foránea; el texto se conserva.

## Veredicto del reviewer (63d)

VEREDICTO: APROBADA (Opus). Inventario completo, sin doble conteo, consolidación sin choques ni borrados. El orquestador aplicó el opcional del texto de ayuda de «Mi perfil» (ya no promete «cifras exactas»). Queda opcional: una prueba que detecte quitar `cliente_id IS NULL` en el renombrado del conservado.

## Cierre de la 63 (2026-11-30, sin commit)

- Puertas finales: `verificarPruebas.js` OK (99 archivos, 1105 pruebas); frontend `lint:check` y `build` verdes, `node --test` 2413/2414 (solo `selectorModulos`, decisión pendiente del usuario).
- Base `delgrow_merge`: 156 clientes, 6 en `cliente_contador`, 0 datos de prueba; 3 de 33 casos y 2 de 11 auditorías ligados (los demás, por ligar desde los avisos de la 63c).
- Pendiente con el usuario: respaldo de administrador y sistemas para ligar lo ajeno; llave foránea y retiro del texto (cuando no queden filas sin ligar, con respaldo y permiso); `auditorias.Cliente` VARCHAR(100) frente a `clientes.nombre` VARCHAR(150); `carteraDeClientes` sin uso.

## Reporte del implementer (plantilla para 63b a 63d)

1. Rebanada completada:
2. Archivos modificados:
3. Prueba en rojo y por qué falló:
4. Puertas (verde / rojo / no aplica):
5. Decisiones no cubiertas:
6. Para la memoria:

## Veredicto del reviewer (vuelta 1)

VEREDICTO:
