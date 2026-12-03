# 66 — Tabla de honorarios por mes (propuesta)

- **Riesgo:** medio-alto (rol nuevo en `usuarios.rol`, tabla nueva, rutas nuevas con permiso de sección y vista nueva en el menú)
- **Implementa:** Claude (Sonnet, `implementer`), una sub-rebanada a la vez
- **Revisa:** Claude (`reviewer` con Opus) en 66a, 66b y 66d; `reviewer-ligero` en 66c y 66e
- **Estado:** propuesta aprobada por el usuario (2026-12-02). 66a y 66b hechas y aprobadas; sigue 66c.

## Léelo primero

`AGENTS.md`, `MEMORY.md`, `docs/flujo-agentes.md`, la rebanada `65` (permisos por sección: catálogo, `requierePermiso`, `alcanceDe`, `meta.seccion`) y `63` (`cliente_id` ligado al catálogo `clientes`).

## Historia

Como persona del despacho que lleva los honorarios, quiero registrar por mes los honorarios de cada trabajo, cómo se reparten entre el CP encargado, su equipo y Alex, cuánto tiempo llevó y cuándo se cobró, para dejar de llevarlo en Excel. Como contador encargado de un trabajo, quiero ver mis filas y capturar el tiempo que me llevó.

## De dónde sale

Pedido del jefe (2026-12-01). El ejemplo es el Excel `Para Santos.xlsx` (no se versiona): una hoja con el título «Mes de JUNIO 2026» y una fila por trabajo: persona (encargado), trabajo («MYFB----Regularizacion -2014-2018 EFOS»), Honorarios total (80 000), participación CP Encargado (15 000), Participación Equipo (vacío), Participación Alex (65 000), Tiempo de Trabajo («8h») y Cobrado (✅).

## Decisiones tomadas con el usuario (2026-12-02)

1. **Módulo:** la vista va dentro de **Seguimiento**. En el menú se llama **«Honorarios»** (tooltip: «Honorarios por mes y su reparto»).
2. **Acceso total** (ver, dar de alta, editar todo, borrar): los **administradores** (por su rol; el contador Alejandro es administrador), las cuentas con el **rol nuevo «administrativo»** (por su rol) y quien reciba la excepción desde Ajustes → Usuarios → «Permisos» (así entra la contadora Brenda).
3. **Rol nuevo `administrativo`** en `usuarios.rol`: por ahora solo entra a **Honorarios** y a **Mi Calendario**.
4. **Los demás contadores** solo entran a la vista si son el **encargado de al menos una fila** (el contador que elige quien registra la fila). Ven **toda la fila** (total y las tres participaciones), pero **solo pueden cambiar el tiempo de trabajo**. No dan de alta ni borran.
5. **«Lo propio»** = las filas donde la persona es el encargado. Los auxiliares no entran.
6. **Participación Alex:** se **escribe a mano** (no se calcula).
7. **Participación equipo:** **un solo monto** por fila.
8. **Cliente:** del **catálogo de clientes** (clave o razón social) más un **concepto** escrito.
9. **Tiempo de trabajo:** en **horas y minutos**.
10. **Cobrado:** se guarda la **fecha de cobro**; «Cobrado» = tiene fecha.
11. **Caso:** cada fila se puede ligar **opcionalmente** a un caso de Seguimiento del mismo cliente.
12. **Borrar:** sí, con confirmación, solo con acceso total; queda en la bitácora.

## Diseño

### Rol nuevo `administrativo` (66a)

- Se agrega al ENUM de `usuarios.rol` en `seed.js`, en el `CREATE` y en el `ALTER` (trampa de `AGENTS.md`: si falta en uno, el rol queda en `''` sin error).
- Se agrega a `roles` del catálogo de Seguimiento (`config/permisos.js` y la copia `utils/permisosCatalogo.js`), con `calendario: 'edicion'` y `honorarios: 'edicion'`.
- Se puede elegir al crear o editar una cuenta en Ajustes → Usuarios, con su etiqueta visible «Administrativo».
- «Mi Calendario»: revisar `utils/accesoJuntas.js` para que el administrativo funcione como un contador (sus juntas e invitaciones), sin los privilegios de la recepcionista.
- Revisar cada lugar donde se listan los roles (selector `/modulos`, menú, directorio, etiquetas, pruebas que comparan la lista exacta).

### Datos (66b)

Tabla nueva, creada de forma idempotente en `seed.js` (sin tocar las existentes):

```sql
CREATE TABLE IF NOT EXISTS honorarios (
  id INT AUTO_INCREMENT PRIMARY KEY,
  periodo DATE NOT NULL,                       -- primer día del mes (2026-06-01)
  encargado_id INT NOT NULL,                   -- CP encargado (usuarios, rol contador)
  cliente_id INT NOT NULL,                     -- catálogo único de clientes
  caso_id INT NULL,                            -- caso de Seguimiento, opcional
  concepto VARCHAR(255) NOT NULL,              -- p. ej. «Regularización 2014-2018 EFOS»
  honorarios_total DECIMAL(12,2) NOT NULL,
  participacion_encargado DECIMAL(12,2) NOT NULL DEFAULT 0,
  participacion_equipo DECIMAL(12,2) NOT NULL DEFAULT 0,
  participacion_alex DECIMAL(12,2) NOT NULL DEFAULT 0,
  minutos_trabajo INT NULL,                    -- se captura en horas y minutos
  fecha_cobro DATE NULL,                       -- NULL = por cobrar
  creado_por INT NOT NULL,
  creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_honorarios_periodo (periodo),
  KEY idx_honorarios_encargado (encargado_id),
  CONSTRAINT fk_honorarios_encargado FOREIGN KEY (encargado_id) REFERENCES usuarios(id),
  CONSTRAINT fk_honorarios_cliente FOREIGN KEY (cliente_id) REFERENCES clientes(id),
  CONSTRAINT fk_honorarios_caso FOREIGN KEY (caso_id) REFERENCES casos(id) ON DELETE SET NULL
)
```

- Montos en `DECIMAL`, nunca `FLOAT`; la API los devuelve como texto con dos decimales y el frontend los formatea en pesos (`Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' })`).
- Validaciones del backend (400, mensaje en tres partes): montos ≥ 0; la suma de las tres participaciones no pasa del total; minutos ≥ 0; el encargado es una cuenta activa con rol contador; el caso, si viene, es del mismo cliente; la fecha de cobro sigue el contrato de fechas (`AAAA-MM-DD`).
- El tiempo se guarda en minutos y se muestra como «7 h 30 min»; los totales del mes suman minutos.

### Permiso y alcance

- Sección nueva `honorarios` en el catálogo de Seguimiento: `administrador: 'edicion'`, `administrativo: 'edicion'`, `contador: 'lectura'`; auxiliar, recepcionista y sistemas sin acceso. `ROLES_QUE_PUEDEN_RECIBIR.seguimiento.honorarios = ['administrador', 'administrativo', 'contador']`.
- **Ojo con `alcanceDe` de la 65:** ahí, «nivel del rol distinto de `sin_acceso`» da alcance `todo`, y el contador tiene `lectura` por su rol. En Honorarios el alcance **no** sale de `req.alcance`, sino del nivel: **`edicion` = todo; `lectura` = solo filas donde es el encargado** (y solo puede cambiar `minutos_trabajo`). La regla vive en el modelo/controlador de honorarios y tiene sus pruebas.
- Brenda recibe `honorarios: edicion` por excepción desde «Permisos» y con eso tiene acceso total.
- **Entrada a la vista del contador con `lectura`:** solo si es encargado de al menos una fila (de cualquier mes). Si no, el menú no muestra «Honorarios» y la ruta da el aviso de acceso denegado. El dato llega en login y `/auth/perfil` (`honorarios_propios: true/false`) o en una consulta ligera; se decide en 66b.

### API (66b)

Archivos nuevos según `AGENTS.md`: `routes/honorarioRoutes.js`, `controllers/honorarioController.js`, `models/HonorarioModel.js`, montados en `app.js` en `/honorarios`.

| Método y ruta | Nivel | Qué hace |
|---|---|---|
| `GET /honorarios?periodo=AAAA-MM` | lectura | Filas del mes (todas con edición; solo las propias con lectura) con encargado, clave y razón social del cliente, caso ligado y totales del mes |
| `POST /honorarios` | edición | Alta |
| `PATCH /honorarios/:id` | lectura (propia) / edición | Con lectura, solo `minutos_trabajo` de una fila propia (cualquier otro campo → 403); con edición, todo |
| `DELETE /honorarios/:id` | edición | Borrado |

Cada ruta va en `autorizacionMatriz.test.js`, en el inventario de secciones y en la bitácora (`registrar`).

### Vista (66c-66e)

- Página nueva `pages/HonorariosPage.vue`, ruta `/honorarios` con `meta.seccion: 'honorarios'`; ítem nuevo en el menú de Seguimiento (dock con tooltip y `aria-label`, y menú lateral del celular).
- Selector de mes arriba (por omisión, el mes actual) y `q-table` con: encargado, cliente y concepto, total, participación encargado, equipo, Alex, tiempo y cobro; fila de totales del mes. El contador dueño se muestra como «Tú».
- «Cobrado el 12-06-2026» / «Por cobrar» como chip con texto, nunca solo color.
- En celular: tarjetas por fila; comprobar `scrollWidth - clientWidth` = 0 en 1440, 1024, 768, 375 y 320.

## Sub-rebanadas

| | Qué entrega | Riesgo |
|---|---|---|
| **66a** | Rol `administrativo`: ENUM en el seed, catálogo de permisos (backend y copia), alta/edición de cuentas en Ajustes, etiquetas, acceso a «Mi Calendario» y pruebas | alto |
| **66b** | Tabla `honorarios`, sección `honorarios`, modelo, controlador y rutas con sus pruebas (acceso total vs. propio, solo minutos con lectura, validaciones, filtro por mes, totales, borrado) | alto |
| **66c** | Vista de consulta: ruta, menú (solo si hay acceso o filas propias), selector de mes, tabla con totales, versión móvil, estados vacío/carga/error | bajo |
| **66d** | Alta y edición en diálogo (`HonorarioFormDialog.vue`): cliente del catálogo, encargado, caso opcional del cliente, montos en pesos, horas y minutos, fecha de cobro; para el contador, solo el tiempo | medio |
| **66e** | Marcar cobrado con fecha desde la fila, filtros por encargado y por cobro, y borrado con confirmación | bajo |
| *Opcional* | Exportar el mes a Excel (dependencia nueva: preguntar) | — |

Estimado: 4 a 6 días de trabajo con pruebas y revisión (el rol nuevo añade uno respecto al primer cálculo).

## Criterios de aceptación (generales)

- Administrador, administrativo y una cuenta con la excepción `edicion` ven todas las filas y pueden dar de alta, editar y borrar.
- Un contador encargado de una fila ve la vista solo con sus filas (todas las columnas) y solo puede cambiar el tiempo; el backend responde 403 si intenta cambiar otro campo, dar de alta o borrar.
- Un contador sin filas, un auxiliar, la recepcionista y sistemas no ven «Honorarios» en el menú y el backend les responde 403.
- El administrativo solo ve «Honorarios» y «Mi Calendario».
- Los montos se guardan exactos y la suma de participaciones nunca pasa del total.
- Puertas de `AGENTS.md` en verde, navegador real con cada rol (escritorio y celular) y 0 filas `zz_test_%` al terminar.

## Preguntas abiertas

Ninguna. Antes de 66a: confirmar con el usuario que la propuesta queda aprobada.

## Reporte

### 66a (implementada y aprobada por el reviewer con Opus, 2026-12-02; sin commit)

- **Backend:** `administrativo` en el ENUM de `seed.js` (CREATE y ALTER), `ROLES_VALIDOS` (`validationUtils.js`), mensajes de rol inválido (`UserController.js`), `JuntaModel.ROLES_CALENDARIO` (invitable y organizador) y catálogo `permisos.js` (solo `calendario: edicion`). `accesoJuntas.js` sin cambios: la secretaria sigue siendo solo `recepcionista`.
- **Frontend:** `PROFILES` y ruta principal `/juntas` (`constants.js`), etiqueta «Administrativo» (`formateadores.js`), copia `permisosCatalogo.js`, `session.js` (`esAdministrativo`, campana), guardia de `juntas`, menú lateral «Agenda → Mi Calendario» y dock con solo el calendario (`MaquetaLayout.vue`), `avisos.js`, `juntas.js`, filtro del directorio y ayuda del alta (`NewUserDialog.vue`).
- **Pruebas nuevas:** `Backend/test/rolAdministrativo.test.js` (10, en `MINIMOS`) y `Seguimiento-proyectos/test/rolAdministrativo.test.js` (10). Actualizadas las que comparaban listas exactas de roles (`autorizacionMatriz`, `permisosCatalogo`, `seed`, `validationUtils`, `editarUsuario` y siete del frontend).
- **Puertas:** backend 126 archivos sin fallos (1596 pruebas), `verificarPruebas` OK (109 archivos, 1280/1183); frontend 2610/2611 (el fallo conocido de `selectorModulos`), lint y build verdes; Prettier: ningún archivo tocado empeoró frente a HEAD. Navegador (implementer): login → `/modulos` → solo «Mi Calendario» a 1440 y 375, junta creada, otras rutas con «Acceso denegado». 0 filas `zz_test_%`.
- **Revisión (Opus):** aprobada. El orquestador corrigió dos hallazgos menores: `juntasRespuestas.test.js` ahora recorre también `administrativo` y la prueba de edición del rol relee el rol guardado.
- **Pendientes para el usuario (66a):** el administrativo no puede ligar clientes a sus juntas (`condicionDeElegibles` le da ninguno; el campo es opcional); un administrador podría subirle por excepción `mi_trabajo`, `mi_resumen` o `directorio` (si «solo calendario» debe ser estricto, va en `ROLES_QUE_PUEDEN_RECIBIR`); `importarCuentas.js` no conoce el rol.

### 66b (implementada y aprobada por el reviewer con Opus, 2026-12-02; sin commit)

- **Backend nuevo:** `routes/honorarioRoutes.js`, `controllers/honorarioController.js`, `models/HonorarioModel.js`, montados en `/honorarios`; tabla `honorarios` (`migrarHonorarios()` en `seed.js`, idempotente, más FK `fk_honorarios_creado_por` que no estaba en la propuesta).
- **Permisos:** sección `honorarios` (administrador y administrativo `edicion`, contador `lectura`) en `permisos.js` y la copia del frontend, `ROLES_QUE_PUEDEN_RECIBIR`, nombre y ayuda en `permisosUsuario.js`. El nivel efectivo sale de `req.detallePermisos`, no de `req.alcance`: `edicion` = todo; `lectura` = solo filas como encargado y solo `minutos_trabajo` (otro campo → 403 antes de buscar la fila; fila ajena = inexistente, 404 con el mismo cuerpo); contador sin filas → 403 en GET.
- **`honorarios_propios`** en login y `/auth/perfil` (una consulta `LIMIT 1`).
- **Validaciones:** montos `^\d{1,10}(\.\d{1,2})?$` sumados en centavos; participaciones ≤ total también al editar; encargado con rol `contador` (`usuarios` no tiene `activo`); caso del mismo cliente; fechas sin `new Date('AAAA-MM-DD')`. Bitácora `honorario_creado/_editado/_borrado`.
- **Pruebas:** `honorarios.test.js` (31, en `MINIMOS` con 25); actualizadas `authRoutes`, `miPerfil`, `autorizacionMatriz`, `permisosSeguimiento`, `permisosCatalogo`, `rolAdministrativo`; `limpiarDatosDePrueba` borra honorarios de prueba antes que usuarios y clientes. El orquestador agregó `administrativo` a `juntas.test.js:129` (fallaba desde que existe una cuenta real con ese rol).
- **Puertas:** backend sin fallos por archivo; `verificarPruebas` OK (110 archivos, 1311/1208); frontend 2613/2614 (fallo conocido), lint y build verdes. 0 filas `zz_test_%`.
- **Ajustes aprobados por el usuario tras la revisión (2026-12-02, hechos por el orquestador):** `consolidarClientesRepetidos.js` mueve también `honorarios.cliente_id` (prueba nueva, en rojo sin el cambio); la FK `fk_honorarios_creado_por` se queda; **el encargado puede ser contador o administrador** (`HonorarioModel.puedeSerEncargado`, prueba nueva en rojo sin el cambio); pruebas de punta a punta de `sin_acceso` a administrador y administrativo y de la excepción ignorada a un auxiliar. `verificarPruebas` OK (110 archivos, 1316/1208), 0 filas de prueba.
- **Nits sin hacer:** POST ignora campos desconocidos y PATCH da 400; PATCH sin `FOR UPDATE`.

### 66c (implementada y aprobada por el reviewer-ligero, 2026-12-02; sin commit)

- **Nuevos:** `pages/HonorariosPage.vue`, `services/honorarioService.js`, `utils/honorarios.js` (`puedeVerHonorarios`, formatos de monto, tiempo, cobro y mes) y `test/honorariosVista.test.js` (30).
- **Sesión y acceso:** `honorariosPropios` en `authService.js` y `stores/session.js` (login y refresco desde `/auth/perfil`); ruta `/honorarios` con `meta.seccion` y guardia con `puedeVerHonorarios` (`edicion`, o `lectura` con filas propias); `/honorarios` en `DATO_POR_RUTA` de `api.js`.
- **Menú:** «Honorarios» (`payments`) en el menú lateral y en `opcionesDock` para administrador, contador y administrativo, filtrado por `veSeccion('honorarios')`; ayuda del rol en `NewUserDialog.vue`.
- **Página:** solo consulta; selector de mes propio (`q-menu` con año y 12 meses, flechas y «Este mes») porque `q-date` no cerraba al elegir mes; tabla desde 1340 px y tarjetas por debajo (la tabla de 8 columnas desbordaba 112 px a 1200); totales del servidor; «Tú»; chip de cobro con texto; estados de carga, vacío y error.
- **Puertas:** frontend 2643/2644 (fallo conocido), lint y build verdes, Prettier sin empeorar. Navegador (implementer) con administrador, administrativo, contador encargado y contador sin filas; sin desborde de 1440 a 320. 0 filas `zz_test_%`.
- **Tras la revisión (orquestador):** las tarjetas dicen «Participación del encargado/del equipo/de Alex» (la tabla conserva «Part.» para caber); la prueba de la guardia exige la condición completa. No verificado en navegador (texto que se parte dentro de una rejilla `minmax(0, 1fr)`).
- **Pendiente:** el error con reintento no se probó en navegador.

### 66d (implementada y aprobada por el reviewer con Opus, 2026-12-02)

- **Decisión del usuario (2026-12-02, opción A):** faltaban rutas para que el administrativo y quien tenga la excepción `edicion` llenen los selectores (`/contadores`, `/usuarios`, `/clientes/elegibles` y las rutas de casos dependen de otras secciones o de la cartera). Se agregan tres lecturas propias de Honorarios con nivel `edicion`: `GET /honorarios/opciones/encargados` (contador o administrador), `/opciones/clientes?q=` (activos) y `/opciones/casos?cliente_id=`.
- **Backend:** las tres rutas con `requierePermiso('seguimiento','honorarios','edicion')`, antes de `/:id`; encargados `{id, nombre, rol}`, clientes `{id, clave, nombre}` (LIKE con comodines escapados, máx. 50, `q` ≤ 100), casos `{id, descripcion, estado}` (máx. 200). En `autorizacionMatriz.test.js`; `honorarios.test.js` 41 pruebas (mínimo 30).
- **Frontend:** `components/HonorarioFormDialog.vue` para alta, edición y modo `soloTiempo` del contador (solo envía `minutos_trabajo`); reutiliza `SelectorCliente.vue` con el servicio inyectado; lógica pura en `utils/honorarios.js` (centavos, horas/minutos, cambios enviados, errores al campo, `conEncargadoActual`, `clienteCambio`); `honorarioService.js` con `crear`, `editar` y las tres listas; `HonorariosPage.vue` con «Agregar honorario» (solo `edicion`), columna de acciones («Editar» / «Capturar tiempo») y padding de celdas de 10 px acotado a la tabla. `test/honorariosFormulario.test.js`.
- **Puertas:** backend `verificarPruebas` OK (110 archivos, 1322/1213); frontend 2681/2682 (fallo conocido), lint, Prettier y build verdes. Navegador (implementer) con administrador, administrativo y contador encargado: alta completa, edición que envía solo lo cambiado, aviso de suma > total, error del backend al campo, «¿Descartar los cambios?», «Capturar tiempo»; sin desborde de 1440 a 320. 0 filas `zz_test_%`.
- **Tras la revisión:** prueba de mutación del escape de LIKE y del 400 de `q` largo; el aviso de reparto se enfoca como error; el encargado muestra su nombre al editar; volver a elegir el mismo cliente no borra el caso.
- **Aprobado por el usuario y hecho por el orquestador:** prop opcional `ayudaSinResultados` en `SelectorCliente.vue` (vacía = ayuda de siempre); Honorarios la usa con «Si el cliente no existe o está inactivo, dalo de alta o actívalo en Ajustes → Clientes.». Prueba nueva en rojo sin el cambio; `selectorClienteFormularios.test.js` ahora espera `v-else-if` para la ayuda de la cartera. Frontend 2682/2683 (fallo conocido), lint, Prettier y build verdes. No verificado en navegador.
- **Pendiente:** el mensaje de error muestra el nombre técnico del campo («cliente_id»).
