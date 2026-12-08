# Rebanada 95 — Estilo moderno de Honorarios en Ajustes y Mi Calendario

Riesgo: bajo (presentación; sin cambios de lógica ni datos). Revisión: `reviewer-ligero`.

## Pedido aprobado por el usuario (2026-12-07)

Llevar a Ajustes y Mi Calendario tres cambios de Honorarios (rebanadas 90 y 91), con las clases globales que ya existen en `src/css/app.scss`:

1. **Botones principales y Cancelar**: `boton-moderno` en botones sólidos (guardar, agregar, confirmar) y `boton-tonal` en «Cancelar» y secundarios planos.
2. **Acciones de fila tonales**: `accion-tonal accion-tonal--info|--exito|--error` en las acciones de cada fila o tarjeta (editar/ver en info, confirmar/completar en éxito, borrar/quitar en error), sin `color` en el `q-btn`.
3. **Filtros en píldora**: los `q-select` que filtran listas pasan a `filtro-pildora` (etiqueta como `prefix`, `<label>` `.sr-only`, `--activo` con un filtro puesto, «×» `q-btn` con `aria-label` y tooltip que regresa al valor «todos», tooltip con `v-if` cerrado con el menú). Los selectores dentro de formularios no cambian. No se pidieron iconos nuevos en campos.

Archivos: pages/AjustesPage.vue, layouts/AjustesLayout.vue, components/Ajustes*.vue, PermisosUsuarioDialog.vue, pages/JuntasPage.vue, JuntaFormDialog.vue, JornadaFormDialog.vue y componentes de Mi Calendario (sin tooltips dentro del calendario: CalendarioJuntas.vue, AnioJuntas.vue).

## Reporte del implementer

Archivos: `layouts/AjustesLayout.vue`, `components/AjustesClientes.vue`, `components/PermisosUsuarioDialog.vue`, `pages/JuntasPage.vue`, `components/JuntaFormDialog.vue`, `components/JornadaFormDialog.vue`, `components/JuntaDetalleDialog.vue`; prueba nueva `test/estiloModernoAjustesCalendario.test.js`; pruebas ajustadas por cambio legítimo de marcado: `test/juntasCabeceraMovilAnio.test.js` (la ranura `#option` ahora recibe también `selected`) y `test/permisosSeguimientoVistas.test.js` (la clase de «Nueva junta» empieza con `boton-moderno`).

Clases por botón:
- `boton-moderno`: «Nuevo cliente»; «Guardar» (Permisos); «Nueva junta»; guardar y «Descartar» del formulario de junta; «Guardar horas»; «Editar» y el «Borrar» de confirmar en la ficha de junta.
- `boton-tonal` (sin `color`): «Volver a módulos»; «Limpiar búsqueda»; «Cancelar», «Restablecer según el rol» y «Reintentar» de Permisos; «Volver a mi agenda» (x2), acciones de recepcionista y «Reintentar» (x2) de la página de calendario; «Cancelar», «Seguir editando», «Quitar el texto anterior» y «Reintentar la lista de personas» del formulario de junta; «Cancelar» de jornada; «Cerrar» y «Cancelar» de la ficha.
- `accion-tonal--info`: editar, contadores y menú «más» (móvil) de clientes, en tabla y en tarjeta. Estado del cliente: `--error` al desactivar y `--exito` al activar (clase según `activo`). «Borrar» de la ficha de junta: `--error` (conserva icono, `v-if` y aria-label).

Filtros convertidos: solo «Ver agenda de» (`JuntasPage.vue`): `filtro-pildora` con `prefix`, `<label for="juntas-agenda" class="sr-only">`, `--activo` con otra agenda elegida, «×» (`aria-label="Quitar la agenda elegida y volver a la mía"`, tooltip) que llama a `cambiarAgenda(null)` (vuelve a «Mi agenda», el valor por omisión; no existe «todos»), palomita y `opcion-seleccionada`. Se conservó el tooltip con `v-if="!selectorAbierto"`, `@update:model-value="cambiarAgenda"` y el slot `selected-item`. Se quitó la prop `label` (el nombre accesible lo da el `<label>` oculto).

Lo que dejé y por qué:
- Aceptar/Rechazar de la ficha de junta (propio y por administrador): estilo propio según la respuesta (`:color` dinámico, `aria-pressed`); decidido, no se toca.
- FAB «Nueva junta» (móvil), botón «Ajustes» de ModulosPage, botón de calendario (`event`) y «Listo» de `q-date`, `q-btn-toggle` del formulario: adornos de campo o controles distintos.
- Calendario (`CalendarioJuntas.vue`, `AnioJuntas.vue`) sin cambios ni tooltips: sus q-btn son celdas de día, etiquetas y «+N más», no acciones de fila.
- No tocados por estar fuera de la lista: `CountersDirectoryPage.vue` (pestaña Usuarios de Ajustes), `ClienteCatalogoDialog.vue`, `ContadoresClienteDialog.vue`, `JornadaDeHoy.vue`, `SemanaCalendario.vue`, `CalendarioActividades/Administrador.vue`. Si se quiere el estilo ahí, es otra rebanada.
- `AjustesClientes` no tiene filtros `q-select` (solo un `q-input` de búsqueda); los selectores de Permisos y de invitados/cliente del formulario de junta son de formulario y no cambian.
- Sin cambios globales requeridos en `app.scss`.

Pruebas: rojo primero (fallaba el aserto del botón/selector en el marcado), ahora verde (22 casos nuevos). Las dos pruebas existentes se ajustaron solo por el marcado nuevo.

Puertas (`Seguimiento-proyectos/`): `npm run lint:check` salida 0; `npx prettier --check` de mis archivos verde (con `--end-of-line auto`: en este checkout todos los `.vue` CRLF, incluso los no tocados, avisan sin esa opción); `node --test`: 2952 pasan y 21 fallan, todos en archivos ajenos (documentos, casos, directorio, cartera: `carteraPerfil`, `revisionDirectorio`, `estiloModernoSeguimiento`, `permisosSeguimientoVistas` «Mi trabajo», `ClientesPage`, `Dashboard/DireccionamientoPage`, etc., de los implementers en paralelo). `build` y navegador no corridos por instrucción.

## Revisión

`reviewer-ligero` (Haiku): APROBADO. El orquestador corrigió el opcional del punto final del tooltip «Vuelve a tu propia agenda.».

## Cierre del orquestador

Comprobado en el navegador: la píldora «Ver agenda de» recortaba «Mi agenda» (68 px de texto en 23 px), porque la etiqueta ahora va dentro. Se cambió `.juntas-page__selector` a `flex: 0 1 320px` y ya se ve completo (271 px). Sin desborde a 1440 ni a 375 px. Puertas finales con las cuatro juntas: lint 0, prettier (`--end-of-line auto`), build y `node --test` 2973/2973.
