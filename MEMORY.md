# MEMORY.md — Seguimiento de Proyectos (unión con Recepción de documentos)

Memoria entre sesiones (máx. ~50 líneas). Las reglas fijas están en `AGENTS.md`; el plan de la unión, en `PLAN.md`; el detalle de cada cambio, en los commits y en `docs/rebanadas/`.

## Estado (2026-11-30)

- Repo `SantosGomez/project-merge`, rama `unificacion/fase-0` (último commit 58ba1d1, rebanada 64). Fases 0 a 4 hechas; la unión es una alpha local (XAMPP), sin Docker; la fase 5 (publicar) en pausa. `main` = status-conta sin la unión.
- Hecho y con commit: documentos (44-51), Ajustes (52), catálogo único de clientes con `cliente_contador` (53-56e), revisión de UI (57-62), `cliente_id` en casos/auditorías/juntas (63a-63d) y firmas como PNG en disco (64).
- Rebanada 65 (`docs/rebanadas/65-permisos-por-seccion-propuesta.md`, aprobada): permisos por sección desde Ajustes → Usuarios, excepciones por persona en `usuario_permisos` (suben y bajan), adiós a la pestaña «Acceso a módulos». 65a (2026-12-01, aprobada por Opus, sin commit): `config/permisos.js`, `PermisoModel.js`, `PermisosController.js`, `GET/PUT /ajustes/usuarios/:id/permisos`, `permisos` en login/perfil; ninguna ruta aplica niveles aún. 65b (2026-12-01, sin commit; revisión Opus con 3 cambios ya corregidos): acción «Permisos» + `PermisosUsuarioDialog.vue` en el directorio de Ajustes, chips `ModulosDeCuenta.vue`, `GET /ajustes/usuarios/permisos` (resumen), copia `utils/permisosCatalogo.js` con prueba de igualdad; adiós pestaña «Acceso a módulos», `AccesoDocumentosPage.vue`, `GET /doc/usuarios` y `PUT /doc/usuarios/:id/rol`. Al cambiar rol, las secciones que seguían al rol siguen al nuevo. 65c (2026-12-01, aprobada por Opus, sin commit): `requierePermiso` (lee BD en cada petición, fija `req.alcance` todo/propio) en todas las rutas `/doc`; `logica/alcance.mjs`; frontend `utils/permisos.js` (`nivelEn`), `session.permisos`, `meta.seccion`, `AvisoSoloLectura.vue`; adiós `hayAccesoDocumentos`; requeridos con alcance propio ocultan folio/id ajenos. Pendientes del usuario: aviso de solo lectura al Practicante, filtro «Solo mis documentos» ligado a `recepcion`, `/catalogos` completo, edición en dashboard sin `esResponsable`, texto de «Acceso denegado». Incidente: scripts corridos fuera de `Backend/` usaron `delgrow_contadores` (seed de la unión aplicado ahí; datos aparentemente intactos, sin respaldo de esa base): regla de correr scripts en `Backend/` ya está en `AGENTS.md` (Trampas del entorno). 65d (2026-12-01, revisión Opus con 2 fallos ya corregidos, sin commit): `requierePermiso('seguimiento', …)` en las rutas de las 6 secciones (errores con `buildError`; `rolesExentos`, `seccionesExtraPorRol`), reglas de negocio intactas, `listAuditorias` filtra a todo no admin; frontend `opcionesSeguimiento`/`rutaPrincipalSeguimiento`, lo subido bajo «Otras secciones»; `AvisoSoloLectura.vue` en `src/components/`. Trampa: muchas pruebas de texto fijan `v-if` literales, por eso lo nuevo va con `v-show`. 2026-12-02, **65e** (revisión Opus con un fallo ya corregido, sin commit): Resumen del equipo por equipo (`AuxiliarModel.equipoDe`; solo el admin ve todo; auxiliar sin auditorías; recepcionista/sistemas no reciben la sección: `ROLES_QUE_PUEDEN_RECIBIR`); filtro «Mis documentos» por rol Contador; Recepción por excepción solo con sus clientes (catálogo y alta, 403 con cliente ajeno); textos de lectura; «Acceso denegado» por sección. Decisión posterior (2026-12-02, sin commit): «Auditorías» solo la pueden tener administrador y contador (`ROLES_QUE_PUEDEN_RECIBIR.seguimiento.auditorias`; PUT da 400 a auxiliar/recepcionista/sistemas y una excepción vieja se ignora; diálogo con lectura/edición deshabilitadas y nota). Revisión de `delgrow_contadores` (solo lectura): 12 tablas de la unión de más, columnas nuevas en `clientes`/`usuarios`/`casos`/`auditorias`/`juntas`, `clientes.usuario_id` nulo y `uq_clientes_nombre` (choca con status-conta, que permite el mismo nombre para dos contadores); datos intactos, sin respaldo; no se tocó. Columna «Módulos» oculta bajo 1024 px (si no, desborda a 768). Pendiente: preguntas abiertas 1-3, que la API dé/quite Seguimiento, etiqueta de rol cortada a ~800 px y «Guardar» suelto a 375. Trampa: `authRoutes.test.js`/`miPerfil.test.js` comparan la lista exacta de campos.
- Base de prueba `delgrow_merge` (XAMPP 3306), rehecha el 2026-11-24 sin datos de producción. Respaldos fuera del proyecto en `~/respaldos-seguimiento-proyectos/` (último: `64-20261130-1557`).
- Cuentas de prueba: `admin_seed@prueba.local` y `contador_seed@prueba.local` (documentos como contador dado a mano; se pierde si se rehace la base; no ve Direccionamiento). No hay cuentas de recepcionista/practicante/sistemas: crear `zz_test_` y borrarlas al terminar.
- Adjuntos y firmas: `CARPETA_ADJUNTOS="../##RECEPCION DE PAPELERIA_CLIENTES"` en `Backend/.env`; falta la ruta del servidor real. Las rutas guardadas usan `\` en Windows: normalizar si pasan a Docker.
- 2026-12-02: se trajeron 9 commits de `status-conta/main` hasta c724fb2 (merge sin commit): franja «Volver a mi agenda», avisos por correo (`nodemailer`, `utils/correo.js`, sin `SMTP_*` no envía), Web Push (`web-push`, tabla `suscripciones_push` que crea el seed, `VAPID_*` en `.env.example` y `docker-compose.yml`; sin llaves `GET /push/clave` da 503) y contraseñas de 12 con `FuerzaContrasena.vue`. Conflictos: `.env.example`, `app.js`, `autorizacionMatriz.test.js` y `docker-compose.yml` (ambos), `CaseFormDialog.vue` (se queda `cliente_id`), tooltip de `ContadorAuxiliaresPage.vue` (el de status-conta) y `MEMORY.md` (el de la unión). Frontend 2579/2580 (el fallo de siempre), lint y build verdes; Prettier aplicado a lo traído salvo 5 archivos que ya estaban sin formato y cuyas pruebas de texto leen el código tal cual (`CambiarContrasenaDialog`, `NewUserDialog`, `ResetPasswordDialog`, `LoginPage`, `router/index.js`). status-conta anota que su base (`delgrow_contadores`) tiene columnas de la unión que le rompen 5 pruebas: efecto del seed corrido ahí en la 65b/65c.
- 2026-12-02, revisión UI de «Mi perfil» (`ContadorAuxiliaresPage.vue`, sin commit): arreglados la cartera en celular (la columna del nombre medía 0 px: `flex-wrap` + `.cartera-item__datos` al 100 %), las cifras pegadas («abiertos0»: una sola regla flex) y la confirmación de quitar cliente (nombra al cliente y usa `DIALOGO`). Probado a 1440/1024/375/320; pruebas en `carteraPerfil.test.js` (commit ca65df4). Segunda tanda (sin commit): «Quitar» de las filas en `dg-texto-secundario` (rojo solo en la confirmación), las dos confirmaciones no persistentes (Esc cierra), sin columna derecha vacía (`hayColumnaDerecha`; «Mi cuenta» a 560 px para admin/sistemas/recepcionista), prop `nivelTitulo` (por omisión 2) en `EmptyState`/`ErrorState` y 3 en el perfil, buscador con `name`/`autocomplete="off"`/`spellcheck="false"` y `overscroll-behavior: contain`. Menores sin tocar: subtítulo «Tus auxiliares actuales», avatar con `--q-secondary`, radio 10 px en tarjeta de 8, enlace a «Mis casos», negritas en «Sin casos abiertos».
- Últimas puertas (antes de traer status-conta): frontend 2358/2359 (solo falla `selectorModulos` por `--dg-texto-oscuro`), lint y build verdes; backend 95 archivos, ~1028 pruebas OK.

## Nueva feature pendiente: «Honorarios» (pedida por el jefe, 2026-12-01)

- Vista nueva en Seguimiento: tabla de honorarios por mes, como el Excel `Para Santos.xlsx` (Hoja1, «Mes de JUNIO 2026»). Columnas: encargado (persona), cliente/trabajo (ej. «MYFB — Regularización 2014-2018 EFOS»), honorarios total, participación CP encargado, participación equipo, participación Alex, tiempo de trabajo (ej. «8h») y cobrado (✅). En el ejemplo Alex = total − encargado − equipo (80 000 − 15 000 = 65 000), pero es dato capturado, no fórmula.
- Estimado: 3-4 rebanadas (tabla + API con permiso de sección → vista por mes con totales → alta/edición en diálogo → cobrado y filtros; exportar a Excel opcional). Aún sin propuesta en `docs/rebanadas/`.
- Por definir con el usuario antes de proponer: quién ve y quién captura, si encargado y cliente salen de `usuarios`/`clientes`, si «Alex» es fijo o una persona del catálogo, cómo se reparte «equipo», si se calcula la participación de Alex, formato del tiempo (horas) y si se liga a un caso.

## Pendientes de la unión

- Para otra sesión (ya platicados, no se hacen todavía): **probar Mailpit** (avisos por correo en local) y **probar la ubicación y escritura de los acuses** en la carpeta compartida del servidor (`CARPETA_ADJUNTOS` real).

- Navegador: rebanadas 59-61 y un registro completo de documentos de punta a punta, con cada rol.
- 63: respaldo para que admin/sistemas liguen casos ajenos; FK de `cliente_id` y retiro de la columna de texto (requieren permiso).
- 64: vaciar el Base64 viejo de las firmas (requiere permiso).
- 56d: error 400 de vincular dentro del diálogo (hoy es aviso), reentrada de «Quitar de mi cartera» (la transición ya está), `text-grey-8` en `ExpedienteClienteDialog.vue`.
- 56e: `INSERT IGNORE` de `cartera_actividad`. Para producción: respaldo y prueba de restauración, vista previa revisada, ensayo en copia, orden consolidar → importar.
- 51: `NuevoClienteDialog` ya no existe; queda la guarda de `fechaRecepcion` null en la ficha y la «X» de 34 px.
- Deuda: color por prioridad duplicado en `IndexPage`/`DireccionamientoPage`; `SeccionAnimada` de 1 s; `CambiarContrasenaPage` sin `AvisoSesionCaducada`.
- El límite de intentos del login cuenta por separado correo y alias de una misma persona (menor).
- `docs/constitution.md` describe solo status-conta (`PRODUCT.md` y `DESIGN.md` ya describen la app unida). Las propuestas para `AGENTS.md` de la 62 están en su reporte.
- Documentos (en espera de definición): tabla real de «tipos de recepción» con plantilla por cliente (el autollenado es maqueta) y documentos requeridos por cliente.

## Producción (Docker de status-conta)

- Corre `main` c4e9377 (despliegue 2026-11-24), sin la unión; `USUARIOS_CON_ACTIVIDADES=7917`. Para regresar: imágenes `:antes-calendario-2026-11-24` + respaldo cifrado del mismo día.
- Pendiente: restablecer las contraseñas de las cuentas reales (≥12), corregir auditorías migradas con «Periodo por confirmar» y validar la regla fiscal con los contadores.

## Pendientes de seguimiento (status-conta)

- Avisos por correo y Web Push ya llegaron de status-conta (2026-12-02); falta probarlos en la unión (Mailpit, llaves VAPID locales).
- «Mis actividades»: los «para decidir» de `17-revision-ui-actividades.md`.
- Recargas en silencio no limpian el error tras un fallo inicial (`cases.refrescarEnSilencio`, auditorías, «Mi perfil»). Opcionales de las rebanadas 29 a 33.
- «Mi perfil»: revocar sesiones al cambiar la contraseña, límite de intentos, recortar espacios en el servidor.
- Por decidir: copiar una cifra del odómetro (`ContadorRodante.vue`) copia dígitos ocultos; formatear con Prettier los ~180 archivos en un commit aparte.
- Requieren aprobación: índice único en `contador_auxiliar(auxiliar_id)`; campos del boceto de auditorías.
- Dudoso: `usuarios_de_sistema` puede crear/promover administradores; `GET /eventos` no revisa la sesión al canjear el pase.

## Decisiones y trampas

- `var(--dg-texto-oscuro)` en `ModulosPage.vue` es decisión del usuario: no tocar el CSS; preguntar antes de cambiar la prueba de `selectorModulos.test.js` que lo prohíbe.
- Editar y dar de alta clientes es exclusivo de Ajustes; solo administrador y sistemas renombran y desactivan.
- `limpiarDatosDePrueba` solo borra lo registrado en su proceso: tras una corrida interrumpida, borrar con `registrarUsuarioCreado(correo)` + `limpiarDatosDePrueba`. Nunca correr pruebas nuevas contra un script sin sus guardas (una prueba desactivó los 156 clientes).
- En MariaDB cambiar una FK pide dos ALTER. `clientes → usuarios` sigue en `CASCADE` (las pruebas dependen de ello).
- Revisar cifras, diffs y codificación del trabajo de otro agente (un `.vue` en Windows-1252 compila con texto roto; cargar SQL con `--default-character-set=utf8mb4`). Heredoc de bash rompe `\b`: usar Write/Edit.
- Un oráculo sobre la plantilla no prueba un permiso: comprobar en navegador con cada rol. Guardia de rutas: sin `useQuasar()`, `return` en cada redirección, permiso en cada ruta hija.
- `--dg-anillo-foco` es sombra; para `outline` usar `--dg-foco`. `Backend/.env` repite `DB_HOST`.
- Si el reviewer independiente no arranca (límite del proveedor), revisa el orquestador y se anota.

Nada sensible en esta memoria.
