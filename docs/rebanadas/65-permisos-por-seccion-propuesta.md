# 65 — Permisos por sección desde el directorio de Usuarios (propuesta)

- **Riesgo:** alto (tabla nueva, cambia cómo se autoriza cada ruta de los dos módulos y retira la pestaña «Acceso a módulos»)
- **Implementa:** Claude (Sonnet, `implementer`), una sub-rebanada a la vez
- **Revisa:** Claude (`reviewer` con Opus) en 65a, 65c y 65d; `reviewer` en 65b
- **Estado:** propuesta aprobada (2026-11-30). 65a implementada y aprobada por el reviewer (Opus) el 2026-12-01. 65b implementada; la revisión (Opus) pidió 3 cambios (rol de Documentos sin recalcular secciones, diálogo con datos de la cuenta anterior, formato de `ajustes.test.js`), corregidos y verificados por el orquestador (41/41 en sus pruebas, Prettier verde). Todo sin commit.

## Léelo primero

`AGENTS.md`, `MEMORY.md`, `docs/flujo-agentes.md` y las rebanadas `52`/`52b` (Ajustes) y `56c` (pestaña Clientes).

## Historia

Como administrador, quiero decidir desde el directorio de Usuarios a qué módulos y a qué secciones entra cada persona, y si en cada sección solo consulta o también edita, para dar o quitar accesos sin depender únicamente del rol.

## Por qué existe

- Hoy el acceso a Documentos se da en una pestaña aparte («Acceso a módulos», `AccesoDocumentosPage.vue`) y solo con un **rol** (Administrador, Contador, Recepcionista, Practicante, Sistemas). Los permisos de cada rol están fijos en código y repetidos en `Backend/src/modulos/documentos/logica/errores.mjs` y `Seguimiento-proyectos/src/utils/modulos.js`.
- En Seguimiento no se administra ningún acceso: todo lo decide `usuarios.rol` (`meta.perfil` de las rutas y los `require*` del backend).
- `usuario_modulos (usuario_id, modulo, rol)` no tiene niveles de lectura o edición.

## Decisiones tomadas con el usuario (2026-11-30)

1. **Ubicación:** se administra en Ajustes → **Usuarios** (el directorio). Cada persona tiene la acción **«Permisos»**.
2. **Se quita la pestaña «Acceso a módulos».** `/ajustes?tab=accesos` y `/documentos/accesos` redirigen a `?tab=usuarios`. `AccesoDocumentosPage.vue` se borra cuando el diálogo cubra todo (65b).
3. **Niveles:** `sin_acceso`, `lectura`, `edicion`.
4. **Alcance por sección** dentro de cada módulo (no un solo nivel por módulo).
5. **El rol es la plantilla:** el rol general y el rol en Documentos siguen existiendo; dan el nivel por omisión de cada sección. Por persona solo se guardan **excepciones**.
6. **Las excepciones pueden bajar y también subir** el nivel que da el rol.

## Diseño

### Datos (65a)

Tabla nueva, creada de forma idempotente en `seed.js` (sin tocar las existentes):

```sql
CREATE TABLE IF NOT EXISTS usuario_permisos (
  usuario_id INT NOT NULL,
  modulo VARCHAR(30) NOT NULL,
  seccion VARCHAR(40) NOT NULL,
  nivel ENUM('sin_acceso','lectura','edicion') NOT NULL,
  actualizado_por INT NULL,
  actualizado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (usuario_id, modulo, seccion),
  CONSTRAINT fk_usuario_permisos_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
)
```

- **Nivel efectivo** = excepción guardada ?? nivel por omisión del rol (tabla de abajo).
- Sin excepciones, todo funciona exactamente como hoy: la migración no cambia ningún acceso.
- `modulo` y `seccion` se validan contra un catálogo en código (`config/permisos.js`, compartido por backend y una copia en el frontend con prueba de igualdad, como `normalizar.js`).
- Cada cambio se registra en la bitácora (`registrar` de `utils/bitacoraSeguridad.js`).

### Catálogo de secciones y niveles por omisión

**Seguimiento** (por `usuarios.rol`):

| Sección | Vista | administrador | contador | auxiliar | recepcionista | sistema |
|---|---|---|---|---|---|---|
| `resumen_equipo` | Resumen del equipo (`admin-dashboard`) | edición | — | — | — | — |
| `mi_resumen` | Mi resumen (`contador-dashboard`) | — | edición | edición | — | — |
| `mi_trabajo` | Mi trabajo (`contador-casos`) | — | edición | edición | — | — |
| `auditorias` | Auditorías | edición | edición | — | — | — |
| `calendario` | Mi Calendario (`juntas`) | edición | edición | edición | edición | — |
| `directorio` | Directorio (recepcionista) | — | — | — | lectura | — |

**Documentos** (por rol en el módulo):

| Sección | Vista | Administrador | Contador | Recepcionista | Practicante | Sistemas |
|---|---|---|---|---|---|---|
| `recepcion` | Nueva recepción | edición | — | edición | — | edición |
| `direccionamiento` | Direccionamiento | edición | — | edición | — | edición |
| `dashboard` | Documentos (cambiar estado) | edición | edición | — | lectura | edición |
| `clientes` | Clientes (hoy solo consulta) | lectura | lectura | — | lectura | lectura |
| `seguimiento` | Seguimiento por folio o RFC | lectura | lectura | — | lectura | lectura |

«—» = `sin_acceso`. Estas tablas reproducen los permisos actuales; si una no coincide con el código, gana el código y se corrige la tabla en la 65a.

**Fuera de alcance:** las pestañas de Ajustes (Usuarios, Clientes) y «Mi perfil» siguen gobernadas por el rol general, para que nadie pueda quitarse a sí mismo el acceso a los permisos. «Mis actividades» sigue con `USUARIOS_CON_ACTIVIDADES`.

### Qué datos ve alguien al que se le **sube** una sección

Como las excepciones pueden subir el nivel, cada sección necesita una regla para quien entra sin tener el rol habitual. Regla por omisión (se confirma sección por sección en la 65c y la 65d):

- **Ve lo mismo que el rol habitual de esa sección, limitado a sus propios registros.** Por ejemplo, una recepcionista con `mi_trabajo` en edición ve y registra **sus** casos, como un contador sin auxiliares. Con `auditorias` ve las que creó.
- Las secciones de supervisión (`resumen_equipo`) muestran todo, igual que al administrador, porque no tienen «registros propios». **Pendiente de confirmar** por el usuario antes de la 65d.
- En Documentos, el contador que se usa en Direccionamiento y Dashboard sigue saliendo de quien tiene **rol Contador** en el módulo; subirle una sección a alguien no lo vuelve contador asignable.
- Lectura en una sección que normalmente es de edición: la vista se muestra sin botones de guardar, registrar, editar ni borrar, y el backend rechaza esas escrituras (403).

### API (65a)

- `GET /ajustes/usuarios/:id/permisos` → `{ modulos: [{ modulo, rol, secciones: [{ seccion, nivel, nivelDelRol, personalizado }] }] }`.
- `PUT /ajustes/usuarios/:id/permisos` → recibe los módulos (con su rol en Documentos, que sustituye a `PUT /doc/usuarios/:id/rol`) y las secciones. Guarda solo lo que difiere del rol; mandar el nivel del rol borra la excepción. En transacción.
- Solo **administrador y sistemas** (el `requireAdminOrSistema` que ya usa `ajustesRoutes.js`). Nadie cambia sus propios permisos (403), para no quedarse fuera por error.
- Login y `/auth/perfil` devuelven `permisos: { [modulo]: { [seccion]: nivel } }` ya calculados.
- Las rutas nuevas entran en `autorizacionMatriz.test.js`. `GET /doc/usuarios` y `PUT /doc/usuarios/:id/rol` se retiran en la 65b, cuando el frontend ya no los use.

### Aplicación de los niveles

- **Backend:** middleware `requierePermiso(modulo, seccion, nivel)` (`middlewares/permisos.js`). Las rutas `GET` piden `lectura`; las escrituras, `edicion`. En Documentos sustituye a `hayAcceso(rol, accion)` en `rutas/*.mjs`. En Seguimiento se suma a los `require*` por rol que hoy limitan las rutas, y esos se relajan donde la regla de «subir» lo permita.
- **Frontend:** `utils/permisos.js` con `nivelEn(session, modulo, seccion)`. Las rutas declaran `meta.seccion`; el guardia, el dock (`opcionesDock`) y el menú lateral (`MaquetaLayout.vue`) ocultan lo que esté en `sin_acceso`, y cada vista revisa `edicion` antes de mostrar acciones de escritura. `hayAccesoDocumentos` y `PERMISOS_DOCUMENTOS` se retiran cuando ya nada los use.

### Interfaz (65b)

- **Directorio de Usuarios:** junto a cada persona, chips de sus módulos («Seguimiento», «Documentos · Contador») y la etiqueta «Permisos personalizados» si tiene excepciones. Filtro por módulo. Acción «Permisos» (icono `admin_panel_settings`, con `q-tooltip` y `aria-label`).
- **Diálogo «Permisos de {nombre}»** (patrón de formularios en diálogo: `hayDatosSinGuardar`, `:persistent`, `@shake` → «¿Descartar los cambios?»; `dialogo-entra`/`dialogo-sale`):
  - Por módulo: interruptor «Tiene acceso» y, en Documentos, el selector de rol (lo que hoy hace «Acceso a módulos»).
  - Por sección: selector o botones de opción **Sin acceso / Solo lectura / Puede editar**, con la nota «Según su rol: …» y un punto cuando difiere del rol.
  - Botón «Restablecer según el rol».
  - Responsive: en móvil, una tarjeta por módulo con las secciones en lista.
- Se quita la pestaña «Acceso a módulos» y se redirigen sus direcciones.

## Sub-rebanadas

| # | Qué entrega | Riesgo | Revisa |
|---|---|---|---|
| 65a | Tabla, catálogo de secciones y niveles por rol, modelo, cálculo del nivel efectivo, API `GET/PUT /ajustes/usuarios/:id/permisos`, `permisos` en login/perfil. Sin cambios de comportamiento. | Alto | `reviewer` (Opus) |
| 65b | Chips y diálogo «Permisos» en Usuarios; quitar la pestaña «Acceso a módulos», redirigir y retirar `GET /doc/usuarios`, `PUT /doc/usuarios/:id/rol` y `AccesoDocumentosPage.vue`. | Medio | `reviewer` |
| 65c | Documentos: `requierePermiso` en el backend, menú/guardia/acciones en el frontend, regla de «subir» para Recepción, Direccionamiento y Dashboard. Navegador con cada rol del módulo. | Alto | `reviewer` (Opus) |
| 65d | Seguimiento: igual que 65c para sus seis secciones, con la regla de «subir» confirmada por el usuario. Navegador con cada rol general. | Alto | `reviewer` (Opus) |

## Criterios de aceptación (generales)

- Sin excepciones guardadas, ninguna cuenta gana ni pierde accesos (prueba que recorre todos los roles y secciones contra la tabla por omisión).
- Una sección en `sin_acceso` no aparece en dock ni menú, su ruta muestra el aviso de acceso denegado y el backend responde 403.
- Una sección en `lectura` muestra datos sin acciones de escritura, y cualquier escritura directa a la API responde 403.
- Una sección subida a `edicion` funciona con la regla de datos propios y no expone registros ajenos.
- Nadie modifica sus propios permisos; solo administrador y sistemas modifican los de otros.
- Puertas de `AGENTS.md` en verde; 0 filas `zz_test_%` al terminar.

## Preguntas abiertas

1. ¿`resumen_equipo` subido a alguien muestra todo el despacho, o se limita de algún modo?
2. ¿Sistemas también puede cambiar permisos de un administrador, o solo un administrador los de otro administrador?
3. ¿Un cambio de permisos cierra o actualiza las sesiones abiertas de esa persona, o aplica en su próximo inicio de sesión? (Propuesta: el backend lo aplica en la siguiente petición; el menú se actualiza al recargar el perfil).

## Reporte

### 65a (implementada, sin commit)

**Archivos**
- Nuevos: `Backend/src/config/permisos.js` (catálogo, niveles y niveles por omisión), `Backend/src/models/PermisoModel.js`, `Backend/src/controllers/PermisosController.js`, `Backend/test/permisosCatalogo.test.js` (4 pruebas) y `Backend/test/permisosPorSeccion.test.js` (21).
- Modificados: `Backend/src/utils/seed.js` (tabla `usuario_permisos`, idempotente, junto a `usuario_modulos`), `Backend/src/routes/ajustesRoutes.js` (las dos rutas), `Backend/src/controllers/AuthController.js` (`permisos` en login y perfil), `Backend/src/models/UsuarioModuloModel.js` (`modulosDeUsuario` acepta un ejecutor opcional y se agrega `fijarRolDeModulo`), `Backend/src/routes/documentoRoutes.js` (el `PUT /doc/usuarios/:id/rol` ahora llama a `fijarRolDeModulo`; mismo comportamiento), `Backend/test/autorizacionMatriz.test.js` (las dos rutas nuevas), `Backend/soporte-pruebas/verificarPruebas.js` (`MINIMOS`: 4 y 21), y las listas exactas de campos de `authRoutes.test.js` y `miPerfil.test.js` (ahora incluyen `permisos`, el campo nuevo que pide la rebanada).

**Tabla de la propuesta contra el código**: coincide sin diferencias. Seguimiento contra `meta.perfil` del router y las rutas del backend (matriz de autorización); Documentos contra `PERMISOS` de `errores.mjs` (la prueba `permisosCatalogo` lo compara con `hayAcceso`, no con una copia de la tabla). `cliente` (portal apagado) no está en el catálogo.

**Decisiones que la propuesta no cubría**
- El `GET` agrega `tieneAcceso` por módulo (además de `modulo`, `rol`, `secciones`); `rol` de Seguimiento es `usuarios.rol`.
- Sin el módulo, todas sus secciones son `sin_acceso` aunque haya excepciones guardadas; quitar Documentos (`rol: null`) borra también sus excepciones.
- `PUT` recibe `{ modulos: [{ modulo, rol?, secciones?: [{ seccion, nivel }] }] }` y responde con el mismo cuerpo del `GET`. `rol` solo se interpreta en Documentos (en Seguimiento se ignora). Una sección de un módulo sin acceso da 400 y se deshace todo.
- Orden de comprobaciones: 403 propio, 404, 400. Sistemas puede cambiar a administradores (pregunta abierta 2 sin resolver).
- Bitácora: un evento por cambio (`permiso_rol_modulo_cambiado`, `permiso_seccion_cambiado`).
- Prettier: el Backend no tiene configuración; los archivos nuevos se formatearon con `--single-quote --print-width 120` y los archivos existentes no se reformatearon (ya incumplían el formato por omisión).

**Puertas (Backend)**: `node --test --test-concurrency=1` por archivo: 102 archivos, 0 fallos; `verificarPruebas.js`: OK, 1141 pruebas (mínimo 1042); pruebas de documentos `.test.mjs`: 316 pasan, 0 fallan; `zz_test_%`: 0 cuentas y 0 filas en `usuario_permisos`. No se tocó el frontend (no aplican sus puertas).

**Pendiente**: 65b retira `GET /doc/usuarios` y `PUT /doc/usuarios/:id/rol` (hoy siguen igual); ninguna ruta aplica todavía los niveles.

**Revisión 65a (reviewer, Opus, 2026-12-01): aprobada con observaciones.** Puertas repetidas por el revisor: 102 archivos sin fallos, `verificarPruebas` 1141/1141, documentos 316/316, 0 `zz_test_%`. Niveles por omisión verificados contra `meta.perfil` y `PERMISOS`; `PUT /doc/usuarios/:id/rol` con el mismo comportamiento.

Observaciones (no bloquean):

1. La ruta vieja `PUT /doc/usuarios/:id/rol` permite cambiar el rol propio y con `rol: null` no borra las excepciones de `usuario_permisos`. Retirarla en la 65b, antes de la 65c.
2. Sistemas puede bajar permisos de un administrador (pregunta abierta 2, pendiente del usuario).
3. La API no da ni quita el módulo Seguimiento (su `rol` se ignora); las 10 cuentas auxiliar con solo Documentos no pueden recibir excepciones de Seguimiento. La 65b lo necesita para el interruptor «Tiene acceso».
4. Al cambiar el rol de Documentos quedan excepciones viejas; si coinciden con el nuevo rol se ven como `personalizado: false` (sin efecto funcional).

Opcionales: prueba de administrador con fila `documentos` distinta; la prueba «es atómico…» no ejercita la transacción (se rechaza antes); límite de secciones/duplicados en `validarCuerpo`; texto del 403 propio menciona solo «administradora»; la bitácora no guarda el rol anterior.

### 65b (implementada, sin commit)

**Archivos**
- Frontend nuevos: `src/components/PermisosUsuarioDialog.vue` (diálogo «Permisos de {nombre}»), `src/components/ModulosDeCuenta.vue` (chips de módulos y «Permisos personalizados»), `src/utils/permisosCatalogo.js` (copia del catálogo del backend), `src/utils/permisosUsuario.js` (formulario, restablecer, cuerpo del PUT, chips y filtro), `test/permisosUsuario.test.js` (19 pruebas, entre ellas la de igualdad con `Backend/src/config/permisos.js`).
- Frontend modificados: `src/pages/CountersDirectoryPage.vue` (columna «Módulos», filtro «Módulo», acción «Permisos»), `src/pages/AjustesPage.vue` (sin pestaña «Acceso a módulos»), `src/router/index.js` (`documentos/accesos` redirige a `?tab=usuarios`), `src/services/ajustesService.js` (3 funciones nuevas y el texto del aviso de principal sin rol: ahora remite a «Permisos»), `src/modulos/documentos/servicios/api.js` (se quitan las dos funciones de `/doc/usuarios`), `test/ajustes.test.js`, `test/revisionConjunto.test.js`, `test/directorioUsuarios.test.js` y `test/revisionDirectorio.test.js` (texto «los filtros elegidos»).
- Frontend borrado: `src/modulos/documentos/pages/AccesoDocumentosPage.vue`.
- Backend: `GET /ajustes/usuarios/permisos` (resumen para el directorio: `{ usuarios: [{ id, modulos: [{ modulo, rol }], personalizado }] }`, 3 consultas, solo administrador y sistemas; `PermisoModel.resumenDeCuentas`, `PermisosController.resumenPermisos`, `ajustesRoutes.js`); se retiran `GET /doc/usuarios` y `PUT /doc/usuarios/:id/rol` de `documentoRoutes.js`; `autorizacionMatriz.test.js` (ruta nueva, rutas viejas fuera); `documentosModulo.test.js` (las pruebas de acceso pasan por la API de permisos y las rutas viejas dan 404); `permisosPorSeccion.test.js` (+4 pruebas del resumen); `verificarPruebas.js` (`permisosPorSeccion` 25).

**Decisiones**
- El resumen es un endpoint nuevo (no N peticiones): una sola llamada llena chips y etiqueta; si falla, el directorio sigue y avisa con «Reintentar».
- Seguimiento sin interruptor (la API de 65a no lo da ni quita): texto «lo da su rol general»; si la cuenta no lo tiene, sus secciones salen deshabilitadas con aviso.
- El diálogo recalcula «Según su rol» al cambiar el rol de Documentos con la copia del catálogo; al dar acceso propone el rol Practicante (el de menos permisos) y cada sección toma su nivel.
- Cuerpo del PUT: solo las secciones que cambiaron; si cambia el rol de Documentos, todas las del módulo (para que el servidor borre excepciones que ya coinciden). Seguimiento nunca manda rol.
- Errores: se usa `fallo?.mensaje` del `api.js` de la app (ya trae las tres partes y `X-Requested-With`); `mensajeParaUsuario` es del cliente HTTP de documentos y aquí no aplica.
- Bajo 1024 px la columna «Módulos» se oculta (a 768 px desbordaba 143 px y sacaba «Acciones» de la pantalla) y los chips bajan a la celda del rol.
- Administrador: interruptor «Tiene acceso» deshabilitado con nota (el backend ya lo rechaza).
- Pregunta abierta 2 (sistemas sobre administrador) se deja como está; «Permisos» sale también en filas de administradores para sistemas y administrador.

**Prueba que estuvo en rojo**: `permisosPorSeccion` (resumen) respondía 404 en las 4 pruebas nuevas; `documentosModulo` esperaba 404 en las rutas viejas; `permisosUsuario.test.js` falló al importar `permisosCatalogo.js`/`permisosUsuario.js` y, ya con la lógica, por la ausencia del diálogo, la columna, el filtro, la pestaña aún presente y la pantalla vieja.

**Puertas**
- Backend: `node --test --test-concurrency=1` por archivo: 102 archivos, 0 fallos; `verificarPruebas.js`: OK, 1146 pruebas (mínimo 1046); documentos `.test.mjs`: 316/316; 0 filas `zz_test_%`.
- Frontend: `node --test`: 2443 de 2444 (la que falla, `selectorModulos.test.js` «el CSS usa solo variables de la paleta…», ya fallaba antes: `ModulosPage.vue` usa `--dg-texto-oscuro`; no se tocó); eslint sin avisos; `prettier --check` en los archivos nuevos y en `AjustesPage.vue`/`ajustesService.js` limpio (`CountersDirectoryPage.vue`, `router/index.js`, `api.js` y las pruebas viejas ya incumplían el formato y no se reformatearon); `npm run build`: OK.
- Navegador real (backend 3000 y frontend 9000, que ya estaban en marcha; el servidor extra que se abrió en 3001 se cerró): administrador con cuentas `zz_test_` (contador, recepcionista, auxiliar, sistemas, objetivo): chips «Seguimiento» y «Documentos · Practicante», etiqueta «Permisos personalizados» al guardar una excepción y su desaparición al «Restablecer según el rol» + Guardar (verificado en `usuario_permisos`: 0 filas), indicador «Distinto del rol» con icono, «¿Descartar los cambios?» con «Seguir editando», dar acceso a Documentos y fijar Practicante (verificado en `usuario_modulos`), fila propia sin acción «Permisos», diálogo de otra cuenta administradora con el interruptor deshabilitado, filtro «Módulo» (44 de 51), `?tab=accesos` y `/documentos/accesos` caen en Usuarios, recepcionista sin «Módulos», sin filtro y sin «Permisos». Sin desborde de la tabla a 1440, 1024, 768 (tras el ajuste), 375 y 320 (tarjetas); el diálogo a 375 y 320: `scrollWidth - clientWidth` = 0. No se probó con la cuenta de sistemas en el navegador (misma bandera `puedeGestionarPermisos`; cubierta por la prueba de texto y la API).

**Pendientes / observaciones**: el aviso de «Reintentar» del resumen no tiene prueba de navegador (no se forzó el fallo); el backend 3000 ya traía el código nuevo; `verificarPruebas` sigue contando `documentosModulo` con su mínimo anterior (16).

### Correcciones 65b (tras la revisión independiente)

1. `cambiarRolDocumentos` y dar acceso (`src/utils/permisosUsuario.js`): al cambiar el rol, cada sección que seguía al rol anterior (`nivel === nivelDelRol`) toma el nivel del rol nuevo y su `nivelDelRol` se recalcula; solo se conservan las excepciones. La prueba vieja se cambió para exigir esto y se agregaron dos: excepción conservada al cambiar de rol, y dar acceso → Contador sin excepciones en el cuerpo del PUT.
2. `PermisosUsuarioDialog.vue`: carga en `@before-show`, limpia `form`/`original`/error al cerrar (`@hide`, `limpiar`, que también invalida cargas en vuelo); «Guardar» sigue apagado mientras carga o si no hay formulario. Prueba de texto agregada.
3. `test/ajustes.test.js` formateado con prettier (limpio). `verificarPruebas.js`: mínimo de `documentosModulo` 16 a 20.

**Puertas**: frontend `node --test` 2446/2447 (la que falla es la preexistente de `selectorModulos`), eslint limpio, prettier limpio en los tocados, build OK; backend `verificarPruebas` OK, 1146 pruebas (mínimo 1050). Navegador: dar acceso (Practicante) → Contador → Guardar: sin «Permisos personalizados», 0 filas en `usuario_permisos`, rol `contador` en `usuario_modulos`; abrir una cuenta, cerrar y abrir otra: a los 0 ms el diálogo ya muestra el título nuevo, 0 secciones y «Guardar» apagado, nunca datos de la anterior. 0 cuentas `zz_test_`; servidores 3000/9000 sin tocar.

### 65c (implementada, sin commit; reporte copiado por el orquestador porque un hook impidió al implementer escribir en `docs/`)

**Qué hace:** `Backend/src/middlewares/permisos.js` (`requierePermiso`, lee la BD en cada petición y fija `req.alcance`) en todas las rutas de `/doc`; `logica/alcance.mjs` aplica «propio» (documentos que registró, donde es contador asignado o contador del cliente; clientes suyos o con documentos suyos). `req.alcance = 'propio'` solo si ninguna sección que abre la ruta la da su rol. Frontend: `utils/permisos.js` (`nivelEn`, `tieneNivel`), `session.permisos` (clave `delgrow_permisos`, se renueva con `/auth/perfil`), `meta.seccion` en las rutas, `opcionesDocumentos` compartido por dock y menú, `AvisoSoloLectura.vue` y acciones de escritura apagadas en Recepción, Direccionamiento y Dashboard. Se retiran `PERMISOS_DOCUMENTOS`, `hayAccesoDocumentos` y `modulos/documentos/permisos.js`; `hayAcceso`/`PERMISOS` del backend quedan como oráculo de prueba.

**Inventario de rutas de `/doc`:**

| Ruta | Antes | Ahora |
|---|---|---|
| `GET /catalogos` | cualquiera del módulo | lectura en cualquiera de las 5 secciones |
| `POST /documentos`, `POST /documentos/:id/archivos` | `registrar_recepcion` | `recepcion` edición (+ propio) |
| `GET /clientes/frecuentes` | `registrar_recepcion` | `recepcion` lectura |
| `POST /clientes/:id/requeridos` | `registrar_recepcion` o `administrar_usuarios` | `recepcion` edición (+ cliente propio) |
| `GET /documentos` | `ver_directorio` | `dashboard` lectura |
| `POST /documentos/:id/estado` | `cambiar_estado` | `dashboard` edición (`esResponsable` sin cambios) |
| `GET /documentos/direccionamiento`, `/entregados` | `registrar_recepcion` | `direccionamiento` lectura |
| `POST /documentos/:id/entrega` | `registrar_recepcion` | `direccionamiento` edición (+ propio) |
| `GET /clientes`, `GET /clientes/:id` | `ver_directorio` | `clientes` lectura |
| `GET /clientes/:id/requeridos` | `ver_directorio` o `ver_seguimiento` | `clientes` o `seguimiento` lectura (+ propio) |
| `GET /seguimiento`, descarga de archivo | `ver_seguimiento` | `seguimiento` lectura (+ propio en la descarga) |

**Preguntas abiertas:** (1) `GET /catalogos` da el catálogo completo de clientes aun con alcance propio (Recepción lo necesita). (2) `esResponsable` sigue decidiendo por rol: Recepcionista o Practicante con edición en `dashboard` no puede cambiar estados sin una regla nueva. (3) Direccionamiento propio: documento sin `contador_id` solo cuenta si es contador del cliente. (4) El rol `Cliente` (portal apagado) ya no tiene secciones. (5) «Acceso denegado» conserva el texto genérico. (6) Para la 65d: `requierePermiso` responde con el formato de `/doc`.

**Puertas (implementer):** backend 103 archivos sin fallos, `verificarPruebas` 1178 (mínimo 1082), documentos 316/316; frontend 2464/2465 (la ajena de `selectorModulos`), ESLint y build verdes, Prettier verde en lo nuevo y en lo que estaba limpio. Rojo visto: 14/32 de `permisosDocumentosRutas.test.js`. Navegador con los 5 roles sin excepciones y con excepciones (bajada a lectura, sin acceso, subida), 375 sin desborde.

**Incidente:** scripts de apoyo corridos fuera de `Backend/` usaron `delgrow_contadores` (base de prueba de status-conta): se crearon y borraron 5 cuentas `zz_test_` y el seed de la unión se ejecutó ahí (tablas de la unión agregadas desde las 09:09, `clientes`/`usuarios` reconstruidas a las 09:56). Conteos tras el incidente: 35 usuarios, 33 casos, 11 auditorías, 5 clientes. Los scripts deben correr siempre con `cd Backend`.

**Revisión 65c (reviewer, Opus, 2026-12-01): aprobada con observaciones.** Puertas repetidas: backend 103 archivos, `verificarPruebas` 1178, documentos 316/316; frontend 2464/2465 (la ajena), ESLint y build verdes; Prettier sin formato nuevo roto. Navegador: Contador con `direccionamiento` subido ve solo lo suyo y la entrega ajena da 403; Recepcionista con `recepcion` en lectura sin escrituras; dock y menú coinciden a 375.

Opcionales: (1) `GET /clientes/:id/requeridos` con alcance propio devuelve folio/id de documentos ajenos (no descargables); (2) faltan pruebas de alcance propio para entregados, frecuentes, requeridos, expediente/semáforo y el camino `cliente_contador`, y el nombre de la prueba de la línea 318 dice «contador» pero usa practicante; (3) el Practicante sin excepciones ahora ve el aviso de solo lectura en el Dashboard (confirmar con el usuario); (4) `esContador` del Dashboard depende de `recepcion`, así que el filtro «Solo mis documentos» cambia al subir/bajar esa sección.

**Opcionales 1 y 2 atendidos (2026-12-01, verificados por el orquestador):** `GET /doc/clientes/:id/requeridos` con alcance propio devuelve `documentoId`/`folioDocumento` en `null` si el documento no es propio (el requerido sigue cubierto); `requeridos.mjs` recibe `soloPropiosDe` y `documentoRoutes.js` pasa `propiosDe(req)`. `permisosDocumentosRutas.test.js` sube a 38 pruebas (bloque «alcance propio»: entregados, frecuentes, requeridos GET/POST, expediente y semáforo, contador vía `cliente_contador`; comprueba que la base sea `delgrow_merge`); solo la de requeridos estuvo en rojo, el resto es cobertura. `verificarPruebas` 1184 (mínimo 1088), documentos 316/316, 0 `zz_test_%`.

### 65d (implementada, sin commit; reporte copiado por el orquestador porque un hook impidió al implementer escribir en `docs/`)

**Qué hace:** `requierePermiso('seguimiento', secciones, nivel)` en las rutas de las seis secciones, con errores en formato `buildError` (el de `/doc` no cambia); opciones `rolesExentos` (administrador y sistemas siguen usando `GET /usuarios` desde Ajustes) y `seccionesExtraPorRol` (el administrador elige contadores en Auditorías con `GET /contadores` aunque pierda «Resumen del equipo»). Único cambio de lógica interna: `listAuditorias` filtra por asignación a todo el que no sea administrador (antes solo al rol `contador`). Frontend: `SECCIONES_SEGUIMIENTO`, `opcionesSeguimiento`, `rutaPrincipalSeguimiento`, `seccionDeRuta` en `utils/modulos.js`; `meta.seccion` en 7 vistas y guardia con `nivelEn`; lo subido sale al final del dock y en el menú lateral bajo «Otras secciones»; `AvisoSoloLectura.vue` pasa a `src/components/`; vistas en solo lectura en «Mis casos», «Mi resumen», «Resumen del equipo», Auditorías (lista, ficha, bitácora, chat), «Mi Calendario» y la pestaña Usuarios de Ajustes. Varias acciones se ocultan con `v-show` para no reescribir pruebas de texto que fijan el `v-if` literal.

**Inventario:** casos (`mi_trabajo`; pasar casos además con `requireContador`; `GET /casos/mis-casos` con `mi_trabajo`, `mi_resumen` o `calendario`), prioridad y asignación del admin y `/contadores*` + `GET /auditorias/calendario` (`resumen_equipo`), auditorías y sus eventos/mensajes (`auditorias`), juntas (`calendario`; `accesoJuntas.js` intacto), `GET /clientes/elegibles` (`mi_trabajo`, `auditorias` o `calendario` edición), `GET /usuarios` (`directorio`, admin y sistemas exentos). Sin sección: auth, avisos, eventos, Ajustes, alta/edición de usuarios, «Mis actividades» (conserva `requireModuloActividades`) y auxiliares de «Mi perfil». Una prueba de inventario falla si una ruta nueva no declara sección.

**Alcance al subir:** `resumen_equipo` todo el despacho (decisión del usuario); `mi_trabajo`/`mi_resumen` solo casos propios (las consultas ya van por id); `auditorias` solo asignadas; `calendario` con `accesoJuntas.js`; `directorio` lectura.

**Oráculo:** `autorizacionMatriz.test.js` (39) pasa sin cambios salvo `GET /casos/mis-casos` (de todos los roles a los cuatro del calendario). Rojo visto en `permisosSeguimiento.test.js` (25); las 28 de `permisosSeguimientoVistas.test.js` se escribieron después de implementar.

**Puertas (implementer):** backend 104 archivos sin fallos, `verificarPruebas` 1209 (mínimo 1113), documentos 336/336; frontend 2492/2493 (la ajena), lint y build verdes. Navegador con los 5 roles (escritorio y 375), bajadas y subidas; 0 `zz_test_%` en `delgrow_merge` y `delgrow_contadores`.

**Preguntas abiertas:** (1) `GET /casos/mis-casos` ya no responde a sistemas. (2) Cuentas sin fila `seguimiento` ahora reciben 403 en la API de las secciones. (3) En «Resumen del equipo», un no administrador ve en Auditorías solo las suyas. (4) «Mis actividades» sigue visible para una recepcionista con `mi_trabajo` y fallaría al abrirla. (5) Con `mi_trabajo` sin acceso pero `mi_resumen`/`calendario` con acceso, `mis-casos` responde. (6) El encabezado de «Mis casos» habla de «Editar» aun en lectura.

**Revisión 65d (reviewer, Opus, 2026-12-01): cambios necesarios, corregidos.** Sin excepciones nadie gana ni pierde acceso (las 10 cuentas auxiliares sin fila `seguimiento` no tienen casos); reglas de negocio conservadas; `v-show` aceptado (la condición `v-if` sigue real y los nodos ocultos no son alcanzables). Puertas del revisor: backend 104 archivos, `verificarPruebas` 1209, documentos 316/316; frontend 2492/2493 (la ajena). Fallos: (1) contador con `resumen_equipo` en edición veía «Asignar auditoría» y el backend se la asignaba a él; (2) recepcionista con `mi_trabajo` veía «Mis actividades» y fallaba.

**Correcciones (frontend, verificadas por el orquestador, 33/33 en `permisosSeguimientoVistas.test.js`, rojo visto en las 5 nuevas):** «Asignar auditoría» y `es-admin` solo para el administrador (`AdminDashboardPage.vue`); «Mis actividades» además pide `session.trabajaCasos` (`MyCasesPage.vue`); «Mi resumen» y «Mi equipo» en solo consulta si `mi_trabajo` o `mi_resumen` no están en edición; «Mi perfil» no pide casos sin lectura en `mi_trabajo`/`mi_resumen`/`calendario`; sin barra de acciones vacía en el directorio móvil. Frontend 2497/2498, lint y build verdes. Navegador: los tres escenarios principales; «Mi perfil» sin casos y la barra vacía solo con pruebas de texto.

**Pendiente del usuario:** contador con `resumen_equipo` en edición cambia prioridades y asigna casos a cualquiera; «Requiere atención» cuenta entregas de todo el despacho y la pestaña muestra solo las suyas; textos «Editar» en lectura (Mis casos, Auditorías); sistemas sin `mis-casos`.

## 65e — Ajustes tras las decisiones pendientes (propuesta, 2026-12-02)

Decisiones del usuario sobre las preguntas abiertas de la 65c y la 65d.

**Cambia la regla de «Resumen del equipo» (sustituye la decisión de la 65d «ve todo el despacho»):** solo el administrador ve todo el despacho. Si se le da la sección a un **contador**, ve los casos de su equipo (él y sus auxiliares) y solo sus auditorías; a un **auxiliar**, los casos de su equipo (su contador y los demás auxiliares) y ninguna auditoría. No se le puede dar a recepcionista ni a sistemas (el diálogo «Permisos» no lo ofrece y la API responde 400). Con edición, el contador cambia prioridades solo de casos de su equipo y asigna casos solo a él o a sus auxiliares; el auxiliar no asigna ni cambia prioridades (las reglas de pasar casos siguen).

**Se queda como está:** contador con «Resumen del equipo» en edición puede escribir ahí (ahora limitado a su equipo); «Puede editar» en el Dashboard de Documentos no deja cambiar estados a Recepcionista ni Practicante (lo decide `esResponsable`; el diálogo lo explica con una nota); el Practicante conserva el aviso de solo lectura; Sistemas sin `GET /casos/mis-casos`.

**Cambios:**

1. **Resumen del equipo por equipo** (backend y frontend): cifras, detalle de contadores, casos importantes, «Requiere atención» y pestaña de auditorías limitadas al equipo según la regla anterior; asignar y cambiar prioridad solo dentro del equipo (403 si no); validación en `PUT /ajustes/usuarios/:id/permisos` y en el diálogo.
2. **Filtro «Solo mis documentos»** del Dashboard de Documentos: aparece a quien tiene rol Contador en Documentos, sin depender de los permisos de Recepción.
3. **Clientes en Recepción con alcance propio:** `GET /doc/catalogos` y el selector de Recepción solo ofrecen sus clientes (los que lleva vía `cliente_contador` o con documentos suyos); con alcance `todo` no cambia.
4. **Textos en solo lectura:** el encabezado de «Mis casos» y el de Auditorías dicen que solo puedes consultar; con edición, el texto de siempre.
5. **«Acceso denegado» por sección:** si la causa es un permiso, el aviso nombra la sección («No tienes acceso a Direccionamiento. Tu cuenta no tiene permiso para esta sección: pide a un administrador que te lo dé.»); el resto de casos conserva su texto.

**Pregunta abierta:** «las auditorías solo le saldrán al contador», ¿aplica también a la sección «Auditorías» del menú (no se le podría dar a auxiliar, recepcionista ni sistemas) o solo dentro del Resumen del equipo? Mientras no se decida, solo aplica dentro del Resumen.

**Riesgo:** medio-alto (cambia alcance de datos en el Resumen y en Recepción). Implementa `implementer` (Sonnet) con TDD; revisa `reviewer` (Opus).

### 65e (implementada, sin commit; reporte copiado por el orquestador)

**Qué cambió:** (1) Resumen del equipo por equipo con `AuxiliarModel.equipoDe(cuenta)`: `GET /contadores` (solo su contador), `/contadores/resumen` (filas y total del equipo), `/contadores/casos-importantes` (miembros), `/contadores/:id/conteos` y `/contadores/:id/casos` (403 fuera del equipo); `GET /auditorias/calendario` solo sus auditorías al contador y `eventos: []` al auxiliar; `PATCH /casos/:id/prioridad` y `POST /contadores/:id/casos` con 403 fuera del equipo y siempre al auxiliar; sin aviso a uno mismo. `ROLES_QUE_PUEDEN_RECIBIR`/`puedeRecibirSeccion` en `config/permisos.js` (copia en el frontend): `PUT /ajustes/usuarios/:id/permisos` da 400 a recepcionista/sistemas y una excepción vieja se ignora. `AdminDashboardPage.vue` con textos «tu equipo»/«tus auditorías», auxiliar sin asignar ni pestaña de auditorías. Diálogo de Permisos con opciones deshabilitadas y nota; nota en Documentos → Dashboard sobre cambiar estados. (2) Filtro «Mis documentos»: `esContador = rolDocumentos === 'Contador'`. (3) `GET /doc/catalogos` filtra clientes con `clientePropio` solo si `recepcion` llegó por excepción (calculado sobre `req.detallePermisos`). (4) Textos de solo lectura en «Mis casos» y Auditorías (texto viejo literal en la rama de edición). (5) `AccessDenied.vue` nombra la sección con `nombreDeSeccion`.

**Rojo:** 11/13 de `resumenEquipoPorEquipo.test.js` (2 de cobertura), la de catálogos en `permisosDocumentosRutas`; frontend `resumenEquipo65e.test.js` (12). Tres pruebas de texto adaptadas a decisiones nuevas.

**Puertas (implementer):** `verificarPruebas` 1223 (105 archivos), documentos 336/336; frontend 2509/2510 (la ajena), lint y build verdes. Navegador: contador con edición (solo su equipo), auxiliar (sin asignar ni auditorías), contador de Documentos con Recepción subida (filtro visible, 1 cliente), «Acceso denegado» con sección, diálogo de recepcionista a 375. 0 `zz_test_%`; `delgrow_contadores` sin tocar.

**Preguntas:** (1) cifras del equipo = regla del admin por contador (propios + importantes escalados de sus auxiliares), no todos los casos de los auxiliares; (2) `POST /contadores/:id/casos` solo acepta contadores: asignar a un auxiliar propio da 404 (la propuesta decía «a él o a sus auxiliares»); (3) auxiliar con auditorías del resumen: 200 vacío; (4) sin aviso a uno mismo; (5) sección «Auditorías» del menú sigue abierta.

**Revisión 65e (reviewer, Opus, 2026-12-02): cambios necesarios, corregidos.** Sin fugas en «Resumen del equipo»; `equipoDe` correcto; 400 a recepcionista/sistemas comprobado; pruebas de texto adaptadas por decisión del usuario, no debilitadas. Respuestas: asignar a un auxiliar con `POST /contadores/:id/casos` no es incumplimiento (la ruta nunca aceptó auxiliares; el contador usa `POST /casos/para-mi-auxiliar`); las cifras del equipo siguen la regla del administrador limitada al equipo (pueden no coincidir con «Mi equipo», que cuenta todos los casos de los auxiliares). Fallo: `POST /doc/documentos` aceptaba clientes ajenos con Recepción subida (y el alta los volvía «propios»). Menor: texto de prioridad de `DetalleContador.vue` siempre visible.

**Correcciones (verificadas por el orquestador: `permisosDocumentosRutas.test.js` 40/40, 0 `zz_test_%` en ambas bases):** alta con Recepción por excepción → 403 si el cliente no es propio, antes de escribir; texto de prioridad solo con `puedeCambiarPrioridad` y sin «se le avisará» en el detalle propio (`esPropio`); texto del resumen por rol; auxiliar sin tarjeta «Entregas pendientes» ni auditorías en «Requiere atención» (`ResumenAtencion` con `sinAuditorias`); pruebas de `equipoDe` (contador sin auxiliares, auxiliar sin contador) y del tercer caso de catálogos corregido. Puertas: `verificarPruebas` 1226, documentos 336/336; frontend 2511/2512 (la ajena), lint y build verdes. `MyCasesPage.vue` sin formatear por partes (bloque ya sucio en HEAD).

### Ajuste posterior: «Auditorías» solo para administrador y contador (2026-12-02, sin commit)

- Decisión del usuario: la sección «Auditorías» no se le puede dar a auxiliar, recepcionista ni sistemas.
- `ROLES_QUE_PUEDEN_RECIBIR.seguimiento.auditorias = ['administrador', 'contador']` en `config/permisos.js` y su copia `utils/permisosCatalogo.js`. `quienesPuedenRecibir` arma el texto («administradores y contadores») para el 400 del PUT y para la nota del diálogo.
- Pruebas: `permisosSeguimiento.test.js` (30/30, `MINIMOS` = 30): PUT con lectura o edición da 400 sin guardar nada, y una excepción ya guardada no abre `GET`/`POST /auditorias` (403). `resumenEquipo65e.test.js`: opciones deshabilitadas y nota.
- Navegador: en el diálogo de un auxiliar, «Solo lectura» y «Puede editar» salen deshabilitadas con la nota «Esta sección solo la pueden tener administradores y contadores.» Cuentas `zz_test_` borradas (0 filas).
