# Rebanada 92 — Estilo moderno de Honorarios en Seguimiento: casos

Riesgo: bajo (presentación; sin cambios de lógica ni datos). Revisión: `reviewer-ligero`.

## Pedido aprobado por el usuario (2026-12-07)

Llevar a Seguimiento: casos tres cambios de Honorarios (rebanadas 90 y 91), con las clases globales que ya existen en `src/css/app.scss`:

1. **Botones principales y Cancelar**: `boton-moderno` en botones sólidos (guardar, agregar, confirmar) y `boton-tonal` en «Cancelar» y secundarios planos.
2. **Acciones de fila tonales**: `accion-tonal accion-tonal--info|--exito|--error` en las acciones de cada fila o tarjeta (editar/ver en info, confirmar/completar en éxito, borrar/quitar en error), sin `color` en el `q-btn`.
3. **Filtros en píldora**: los `q-select` que filtran listas pasan a `filtro-pildora` (etiqueta como `prefix`, `<label>` `.sr-only`, `--activo` con un filtro puesto, «×» `q-btn` con `aria-label` y tooltip que regresa al valor «todos», tooltip con `v-if` cerrado con el menú). Los selectores dentro de formularios no cambian. No se pidieron iconos nuevos en campos.

Archivos: pages/MyCasesPage.vue, pages/ContadorDashboardPage.vue, pages/AdminDashboardPage.vue, pages/CountersDirectoryPage.vue, pages/ContadorAuxiliaresPage.vue y sus componentes (CasoItem.vue, CaseFormDialog.vue, CasoDetalleDialog.vue, DetalleContador.vue, MiEquipo.vue, CasosDeAuxiliarDialog.vue, NewUserDialog.vue y diálogos de esas vistas).

## Reporte del implementer

Solo presentación: clases y quitar `color`/`outline` de los botones; en los filtros, marcado nuevo. Sin cambios de lógica, textos, `aria-label`, tooltips ni `v-if`.

**Archivos de la rebanada** (`Seguimiento-proyectos/`):
- `src/pages/MyCasesPage.vue`, `ContadorDashboardPage.vue`, `AdminDashboardPage.vue`, `CountersDirectoryPage.vue`, `ContadorAuxiliaresPage.vue`
- `src/components/CasoItem.vue`, `CaseFormDialog.vue`, `CasoDetalleDialog.vue`, `MiEquipo.vue`, `NewUserDialog.vue`, `FiltrosCasos.vue` (el botón «Limpiar filtros» de la barra; no estaba en la lista pero es de «Mis casos» y del detalle)
- Prueba nueva: `test/estiloModernoSeguimiento.test.js` (16 pruebas de texto).
- `DetalleContador.vue` y `CasosDeAuxiliarDialog.vue`: sin cambios (su único botón es el icono «Cerrar» del encabezado, ni sólido ni de fila).

**Clases por botón**
- `boton-moderno` (sólidos): «Registrar caso», «Ver mis casos/auxiliares/auditorías», «Asignar caso», «Asignar auditoría», «Nuevo usuario», «Vincular clientes» del vacío de la cartera, guardar del formulario del caso y alta de usuario (`type="submit"`), «Descartar».
- `boton-tonal` (secundarios planos, sin `color`): «Cancelar» (formulario del caso y alta de usuario), «Seguir editando», «Cerrar» de la ficha del caso, «Ligar con un cliente», «Limpiar filtros» (Mis casos, FiltrosCasos, directorio), «Reintentar» (dashboard del administrador y directorio), «Ver directorio» (pasó de `outline` a `flat`).
- `accion-tonal--info` (sin `color`; `outline` pasó a `flat`): `CasoItem` «Ver», «Pasar a…» y «Editar»; Mi equipo «Registrar caso»; directorio (tabla y tarjeta): «Ver casos importantes» (x4), «Contador que apoya», «Agendar junta», «Permisos», «Editar», «Restablecer contraseña».
- `accion-tonal--error` (sin `color`): «Quitar» de cada auxiliar y «Quitar» de cada cliente de la cartera (Mis auxiliares).
- En los botones con clase propia de página (`my-cases-page__register-btn`, `dashboard-page__*-btn`, `sin-resultados__limpiar`, `filtros-casos__limpiar`) la clase nueva va al final (como en Auditorías) para no romper las pruebas que buscan `class="clase-de-pagina…`; en los demás va al principio (como en Honorarios).

**Filtros convertidos** (directorio, `CountersDirectoryPage.vue`): «Rol» y «Módulo». Pasaron a `filtro-pildora` con `prefix` («Rol:», «Módulo:»), `<label class="sr-only">` + `for`, `filtro-pildora--activo`, `:hide-dropdown-icon` y «×» (`filtro-pildora__quitar`, `aria-label` «Quitar el filtro de rol/módulo», tooltip «Quita este filtro y muestra todos», `@click.stop.prevent`, `@mousedown.stop`, `@touchstart.stop`) que regresa a `TODOS_LOS_ROLES`/`TODOS_LOS_MODULOS` (ya existían con valor `'todos'`). El tooltip del select conserva su `v-if="!selectorAbierto"` (ya era el patrón; el `selectorAbierto` es compartido). Se conservó `v-model` (no `:model-value` + `@update`) porque `directorioUsuarios.test.js` fija `v-model="filtros.rol"` y los selects no son `clearable`, así que nunca emiten `null`. Conservan su slot `option` con palomita y su ícono `prepend`. No agregué iconos nuevos.

**Lo que dejé y por qué**
- Selectores de formularios y de cambio de estado/prioridad (`caso-item__estado`, `caso-item__prioridad`, «Registrar caso para», «Por página») no son filtros: sin cambio.
- Estrella de «Importante», verde de Finalizado, botones de icono (cerrar diálogo, ver/copiar contraseña, calendario `event`, «Listo» del `q-date`) y los de Mi equipo `mi-equipo__nombre-boton` y `mi-equipo__conteo` (tienen CSS propio y `aria-pressed`): sin cambio.
- Encabezado de las tarjetas del perfil en `ContadorAuxiliaresPage.vue` («Agregar auxiliar», «Vincular clientes» con contorno y «Cambiar contraseña», este oculto): los dejé en `outline color="primary"`, porque la rebanada que los diseñó fijó «con borde y color primary» (`carteraPerfil.test.js`) y tienen CSS propio de hover (`.perfil-seccion__cabecera > .q-btn`). Si se quiere llevarlos a `boton-tonal`, decisión del usuario.
- `ResetPasswordDialog.vue` (diálogo de Ajustes → Usuarios, fuera de mi lista): sin cambio; lo cubre la rebanada de Ajustes.
- Sin cambios globales necesarios en `app.scss`. Observación: el filtro tiene `class="directory-filtros__rol …"` con `max-width: 260px`; con el prefijo «Módulo:» + «Todos los módulos» puede quedar justo, comprobar en navegador.

**Pruebas**
- Rojo: `test/estiloModernoSeguimiento.test.js` falló antes del cambio (las aserciones de clases y de `<label class="sr-only">` del directorio no existían).
- Pruebas existentes ajustadas por cambio legítimo de marcado (solo el literal esperado): `carteraPerfil.test.js` («Quitar» ahora es `accion-tonal--error`, no `color="dg-error"`), `editarUsuario.test.js` (sin `color="primary"` en «Editar»), `permisosSeguimientoVistas.test.js` («Editar» de CasoItem `flat` en vez de `outline`; ese archivo también lo tocan las otras rebanadas), `revisionDashboardAdmin.test.js` («Ver directorio» es `boton-tonal`; clases exactas con la clase nueva al final), `revisionDirectorio.test.js` (el «×» `dense` del filtro queda fuera de la regla «sin dense»; las clases de los botones admiten antepuestas), `revisionMisCasos.test.js` (clases exactas con la clase nueva).

**Puertas** (`Seguimiento-proyectos/`):
- `npm run lint:check`: verde (código 0).
- `npx prettier --check` de todos mis archivos y pruebas tocadas: verde.
- `node --test`: 2973 pruebas, 2973 verdes, 0 fallos (incluye lo de las otras tres rebanadas en curso al momento de correrla).
- `npm run build` y navegador: no corridos, por instrucción del orquestador (queda pendiente comprobar la vista en 375/1440 y el ancho de los dos filtros).
- Nota de entorno: `npx prettier --write` convirtió algunos `.vue` de CRLF a LF; `git diff` no muestra cambio de línea final y `prettier --check` queda verde.

## Revisión

`reviewer-ligero` (Haiku): CAMBIOS solo por formato: `permisosSeguimientoVistas.test.js` quedó en CRLF y `prettier --check` sin `--end-of-line auto` avisa. El proyecto revisa con `--end-of-line auto` (árbol CRLF por `autocrlf`), y así pasa: no es un fallo. Lo demás, aprobado: tono, filtros Rol y Módulo, sin lógica cambiada y ajustes de pruebas legítimos.

## Cierre del orquestador

Comprobado en el navegador: los filtros Rol y Módulo de Ajustes → Usuarios muestran el texto completo («Todos los roles», «Todos los módulos») a 1440 px; la tabla no desborda a 1440 ni a 768 px; a 375 px la página no desborda. Opcionales anotados: los botones con contorno del perfil (Mis auxiliares) quedan fuera a propósito; `ResetPasswordDialog.vue` sin tocar. Puertas finales con las cuatro juntas: lint 0, prettier (`--end-of-line auto`), build y `node --test` 2973/2973.
