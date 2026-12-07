# MEMORY.md — Delgrow Flow (Seguimiento de Proyectos + Recepción de documentos)

Memoria entre sesiones (máx. ~50 líneas). Las reglas fijas están en `AGENTS.md`; el plan de la unión, en `PLAN.md`; el detalle de cada cambio, en los commits y en `docs/rebanadas/`.

## Estado (2026-12-07)

- **Publicada en producción (2026-12-04, 18:50).** `main` = `unificacion/fase-0` (`2b885b8`, push hecho). Docker se levanta ahora desde `Proyecto-Merge` (mismo proyecto `seguimiento-proyectos` y volumen `db_datos`; `.env` copiado de `status-conta`; volumen `adjuntos` nuevo). Respaldo previo: `~/respaldos-seguimiento-proyectos/respaldo-prod-antes-union-20261204-1848.sql` (sin cifrar) e imágenes `:status-conta-20261204-1848` para regresar. Importación de `dca_documentos` hecha una vez desde el host (`DB_PORT=3307`; la base de producción también se llama `delgrow_contadores`, igual que la de XAMPP: comprobar `@@version` 11.4): 31+3 cuentas, 5+145 clientes. Pendiente: prueba por rol del usuario en producción; el compose no pasa `SMTP_*` (en producción no salen correos); Prettier pendiente (el árbol es CRLF por `autocrlf`: usar `prettier --check --end-of-line auto`).
- Módulos: seguimiento (casos, auditorías, actividades, Mi Calendario), documentos (recepción, direccionamiento, dashboard, clientes, seguimiento) y honorarios (66a-66f). Permisos por sección (65a-65e): rol general + rol por módulo + excepciones en `usuario_permisos`; el backend aplica `requierePermiso` y fija `req.alcance`.
- Base de prueba `delgrow_merge` rehecha el 2026-11-24 sin datos de producción; respaldos fuera del proyecto en `~/respaldos-seguimiento-proyectos/` (último `64-20261130-1557`). Cuentas: `admin_seed@prueba.local` y `contador_seed@prueba.local` (documentos como contador dado a mano; se pierde si se rehace la base; no ve Direccionamiento); no hay de recepcionista/practicante/sistemas: crear `zz_test_` y borrarlas al terminar.
- Adjuntos y firmas: carpeta real `Y:\##RECEPCION DE PAPELERIA_CLIENTES` (`Y:` = `\\192.168.1.150\mis archivos`) en `Backend/.env`, probada en local el 2026-12-07 (escribe, usa la carpeta existente por clave, no pisa; 149 de 150 claves con carpeta). Producción: `docker-compose.yml` la monta por CIFS (volumen `compartida` en `/app/compartida`, variables `SMB_*` obligatorias); al publicar, poner la cuenta SMB en el `.env` del servidor y copiar lo del volumen `adjuntos` a la compartida. No probar recepciones completas en Y: (dejaría acuses en carpetas de clientes reales). Tras cambiar el `.env` hay que reiniciar el backend. Estructura `{clave} {razón social}/{MM MES}/{folio} {archivo}`; las rutas guardadas usan `\` en Windows.
- Correo: `utils/correo.js` (`avisarPorCorreo`, `enviarCorreoExterno`); sin `SMTP_*` no envía. `Backend/.env` envía hoy con el Gmail de pruebas (Mailpit comentado); Mailpit se probó con el contenedor Docker `mailpit` (web 8025) porque el `.exe` de winget lo bloquea el Control de aplicaciones. **Pendiente (usuario):** cuenta @delgrow.mx para envíos reales (remitente, «Responder a», SPF/DKIM). **Futuro:** volver a notificar al cliente a mano.

## Nombre, sistemas y «Modificar clientes» (2026-12-07, sin commit)

- La app se llama «Delgrow Flow» (pestaña, push, notificaciones, correos); «Seguimiento de Proyectos» sigue siendo el nombre del módulo. Paleta: `texto-oscuro` (#000, el negro que ya se veía); el botón «Ajustes» de `/modulos` es transparente a propósito (antes `var(--q-error)`, que no existe).
- 74: el rol `sistemas` de documentos sin ninguna sección; tarjeta apagada con `tieneAccesoDocumentos`. 75: sección `clientes_ajustes` (por excepción `edicion` a contador y administrativo): Ajustes solo Clientes, edita datos de todos los clientes. Reviewer (opus): aprobado. Duda abierta: ¿se puede bajar `clientes_ajustes` a un administrador o sistemas? (hoy sí; perdería el PATCH y la pantalla no lo refleja). `contador_seed` (id 2) quedó con esa excepción de la prueba.
- 3 pruebas rojas previas en documentos: `IndexPage.textos` («SLA») y `DireccionamientoPage.entregados` (2).

## Honorarios (66)

- Vista como el Excel `Para Santos.xlsx` (propuesta en `docs/rebanadas/66-honorarios-propuesta.md`). 66a-66f con commit; 66f (vista por año, `GET /honorarios?anio=AAAA`) la probó el usuario antes del commit (`db8f39a`).
- Acceso total = administrador, rol nuevo `administrativo` (solo Honorarios y Mi Calendario) y excepción `edicion` desde «Permisos»; el contador entra solo si es encargado de alguna fila, ve toda la fila y solo cambia el tiempo. El alcance sale del nivel (`edicion` = todo, `lectura` = propio), no de `alcanceDe`. Trampas: Quasar deshabilita `.q-item` con opacidad 0.6; `limpiarDatosDePrueba` borra honorarios antes que usuarios y clientes; `vue/no-side-effects-in-computed-properties`.

## Entrega al cliente y correo en documentos (67, 71-72)

- 67: `ENTREGADO_CLIENTE` (final) y regreso automático a recepción al marcar «Completado» (sin firma del contador); pestaña «Por entregar al cliente» en Direccionamiento, nombre obligatorio de quien recoge, firmas de cliente y recepción y acuse PDF en la carpeta del cliente. 67a backend y 67b frontend con commit (`6ea3575`). **Decisión del usuario (2026-12-04):** no se probará en navegador con admin/sistemas ni el botón «Reintentar» (no lo considera prudente).
- 71 avisa al contador al recibir y al entregar (armado en `logica/avisosCorreo.mjs`, tras el `commit` con `avisarSinEsperar`; sin campana). Commit `e2afc60` con push; probado con Mailpit (folio DCA-2026-0642).
- 72 avisa a `clientes.email` si `notificar_correo`, en recepción, completado (una sola vez, por historial) y entrega; sin enlace a la app ni observaciones, y con el acuse PDF adjunto (se aprobó después de la propuesta). «Sin correo» va a la bitácora, no a `documento_historial`. Commit `6311314` con push; probada por el usuario (2026-12-04) y funcionó; el reporte y el veredicto del archivo siguen sin transcribir. `28a7272` (2026-12-04): estilo claro en los PDF de acuse de recepción y entrega.

## Pendientes de la unión

- Probar la ubicación y escritura de los acuses en la carpeta compartida real (`CARPETA_ADJUNTOS`), y en navegador las rebanadas 59-61 y un registro completo de documentos con cada rol.
- 63: respaldo para que admin/sistemas liguen casos ajenos; FK de `cliente_id` y retiro de la columna de texto (requieren permiso). 51: guarda de `fechaRecepcion` null en la ficha y la «X» de 34 px.
- 56d: error 400 de vincular dentro del diálogo (hoy es aviso), reentrada de «Quitar de mi cartera» y `text-grey-8` en `ExpedienteClienteDialog.vue`. 56e: `INSERT IGNORE` de `cartera_actividad`; para producción, respaldo, vista previa revisada, ensayo en copia y orden consolidar → importar.
- 65: preguntas abiertas 1-3 y que la API dé/quite Seguimiento.
- Deuda: color por prioridad duplicado en `IndexPage`/`DireccionamientoPage`; `SeccionAnimada` de 1 s; `CambiarContrasenaPage` sin `AvisoSesionCaducada`; el límite de intentos del login cuenta por separado correo y alias; etiqueta de rol cortada a ~800 px y «Guardar» suelto a 375; copiar una cifra del odómetro copia dígitos ocultos; Prettier pendiente en ~180 archivos (commit aparte).
- Documentos (en espera de definición): tabla real de «tipos de recepción» con plantilla por cliente (el autollenado es maqueta) y documentos requeridos por cliente. Requieren aprobación: índice único en `contador_auxiliar(auxiliar_id)` y campos del boceto de auditorías. Dudoso: `usuarios_de_sistema` puede crear/promover administradores; `GET /eventos` no revisa la sesión al canjear el pase.

## Producción

- Docker de status-conta corre `main` `c4e9377` (despliegue 2026-11-24), sin la unión; `USUARIOS_CON_ACTIVIDADES=7917`. Para regresar: imágenes `:antes-calendario-2026-11-24` + respaldo cifrado del mismo día. Pendiente: restablecer contraseñas reales (≥12), corregir auditorías migradas con «Periodo por confirmar» y validar la regla fiscal con los contadores.

## Pendientes de seguimiento (status-conta)

- Avisos por correo y Web Push llegaron de status-conta (2026-12-02); falta probarlos en la unión (Mailpit, llaves VAPID locales). «Mis actividades»: los «para decidir» de `17-revision-ui-actividades.md`.
- Recargas en silencio no limpian el error tras un fallo inicial (`cases.refrescarEnSilencio`, auditorías, «Mi perfil»); opcionales de las rebanadas 29 a 33. «Mi perfil»: revocar sesiones al cambiar la contraseña, límite de intentos y recortar espacios en el servidor.

## Decisiones y trampas

- El estilo del botón «Ajustes» de `ModulosPage.vue` (transparente, texto `--dg-texto-oscuro`) es decisión del usuario: no cambiarlo sin preguntar. Editar y dar de alta clientes es exclusivo de Ajustes; solo administrador y sistemas renombran y desactivan.
- `limpiarDatosDePrueba` solo borra lo registrado en su proceso: tras una corrida interrumpida, borrar con `registrarUsuarioCreado(correo)` + `limpiarDatosDePrueba`. Nunca correr pruebas nuevas contra un script sin sus guardas (una prueba desactivó los 156 clientes).
- En MariaDB cambiar una FK pide dos ALTER; una FK repetible es `ADD CONSTRAINT n FOREIGN KEY IF NOT EXISTS (…)`. `clientes → usuarios` sigue en `CASCADE` (las pruebas dependen de ello).
- Revisar cifras, diffs y codificación del trabajo de otro agente (un `.vue` en Windows-1252 compila con texto roto; cargar SQL con `--default-character-set=utf8mb4`); heredoc de bash rompe `\b`, usar Write/Edit. Todo script o prueba que toque la BD se corre con el directorio de trabajo en `Backend/` (si no, dotenv usa `delgrow_contadores`); comprobar que la base sea `delgrow_merge` antes de escribir.
- Un oráculo sobre la plantilla no prueba un permiso: comprobar en navegador con cada rol. Guardia de rutas: sin `useQuasar()`, `return` en cada redirección y permiso en cada ruta hija.
- `--dg-anillo-foco` es sombra; para `outline` usar `--dg-foco`. `Backend/.env` repite `DB_HOST`. Muchas pruebas de texto fijan `v-if` literales (lo nuevo va con `v-show`); `authRoutes.test.js`/`miPerfil.test.js` comparan la lista exacta de campos.
- Con el panel del navegador oculto, las animaciones de Quasar no corren: terminar con `document.getAnimations().forEach(a=>a.finish())` y verificar por DOM. `launch.json` cae en 3001/9001 si el usuario ocupa 3000/9000, y CORS no admite 9001. El acuse se abre fijando `mostrarAcuse`/`acuseData` en la consola; con `porGuardar` nulo no sube nada.
- Columna «Módulos» oculta bajo 1024 px. En `/modulos`, bajo 600 px, «Ajustes» y «Cerrar sesión» suben a las esquinas como círculos de 45 px solo con icono (en el DOM antes del encabezado); en ≥600 px `order: 1` + `row-reverse` los dejan abajo. La skill `ui` vive en `.agents/skills/UI/SKILL.md` y su copia en `.claude/skills/ui/SKILL.md`: cambiar las dos; `q-icon` fija `height: 1em` (poner `auto` para estirarlo).
- Si el reviewer independiente no arranca (límite del proveedor), revisa el orquestador y se anota. **Decisión del usuario (2026-12-04):** no se vaciará el Base64 viejo de las firmas de la 64 porque en producción no hay firmas.

Nada sensible en esta memoria.
