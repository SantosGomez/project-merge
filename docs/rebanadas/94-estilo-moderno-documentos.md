# Rebanada 94 — Estilo moderno de Honorarios en Recepción de documentos

Riesgo: bajo (presentación; sin cambios de lógica ni datos). Revisión: `reviewer-ligero`.

## Pedido aprobado por el usuario (2026-12-07)

Llevar a Recepción de documentos tres cambios de Honorarios (rebanadas 90 y 91), con las clases globales que ya existen en `src/css/app.scss`:

1. **Botones principales y Cancelar**: `boton-moderno` en botones sólidos (guardar, agregar, confirmar) y `boton-tonal` en «Cancelar» y secundarios planos.
2. **Acciones de fila tonales**: `accion-tonal accion-tonal--info|--exito|--error` en las acciones de cada fila o tarjeta (editar/ver en info, confirmar/completar en éxito, borrar/quitar en error), sin `color` en el `q-btn`.
3. **Filtros en píldora**: los `q-select` que filtran listas pasan a `filtro-pildora` (etiqueta como `prefix`, `<label>` `.sr-only`, `--activo` con un filtro puesto, «×» `q-btn` con `aria-label` y tooltip que regresa al valor «todos», tooltip con `v-if` cerrado con el menú). Los selectores dentro de formularios no cambian. No se pidieron iconos nuevos en campos.

Archivos: src/modulos/documentos/** (IndexPage, DireccionamientoPage, DashboardPage, ClientesPage, SeguimientoPage y sus componentes).

## Reporte del implementer

Solo presentación (clases, `prefix`, slots de «×» y tooltips); sin cambios de lógica, textos, `aria-label` ni `v-if` existentes. Rojo inicial: `pages/estiloModerno.test.js` (13 de 14 pruebas fallaban por el aserto: sin las clases ni el marcado de píldora).

**Archivos** (`Seguimiento-proyectos/src/modulos/documentos/`): `pages/DashboardPage.vue`, `DireccionamientoPage.vue`, `IndexPage.vue`, `ClientesPage.vue`, `SeguimientoPage.vue`; `components/EntregaClienteDialog.vue`, `EntregasClientePanel.vue`, `AutollenadoDialogo.vue`, `ExpedienteClienteDialog.vue`. Prueba nueva: `pages/estiloModerno.test.js`.

**Filtros convertidos a `filtro-pildora`** (prefix, `<label class="sr-only">` + `for`, `--activo`, «×» con aria-label/tooltip, `:hide-dropdown-icon`, tooltip con `v-if` cerrado con el menú; sin `clearable`; ya no llevan `selector-moderno`; refs nuevas `menu…Abierto`):
- Dashboard: Estado (valor «Todos»), Tipo de documento (`null`, su opción «Todos los tipos» sigue).
- Direccionamiento: Cliente y Contador (valor `null`, sin opción «todos»: la «×» es la única forma de quitar, igual que el `clearable` anterior).

**Botones**
- `boton-moderno` (sólido): Dashboard «Nueva Recepción», «Cambiar estado», «Guardar estado»; Direccionamiento «Imprimir Relación», «Confirmar Entrega y Generar Constancia», «Descartar firmas» (conserva `negative`); Recepción «Registrar y generar acuse»; Seguimiento «Consultar»; Entrega al cliente «Confirmar entrega» y «Descartar» (conserva `negative`); panel «Cerrar» del acuse; Autollenado «Aplicar».
- `boton-tonal` (plano, sin color): «Actualizar» (Dashboard y Direccionamiento), «Cancelar»/«Cerrar»/«Seguir firmando»/«Seguir capturando»/«Limpiar» (Recepción), «Exportar Reporte», «Descargar acuse», «Cerrar» del expediente.
- `accion-tonal--info`: Dashboard ver y cambiar estado (tabla y tarjeta), Direccionamiento ver detalle, Clientes «Ver expediente» y «Enviar recordatorio», Seguimiento «Descargar archivo».
- `accion-tonal--exito`: Direccionamiento «Formalizar entrega» (icono draw) y panel «Entregar al cliente» (se quitó `unelevated`, se agregó `flat`).
- `accion-tonal--error`: ninguno (no hay acciones de borrar/quitar en documentos).
- Acciones de fila sin `control-touch` (Clientes, Seguimiento) no lo ganaron, para no ensanchar la columna de Acciones.

**Lo que dejé y por qué**
- Selectores de periodo (Dashboard «Mes de recepción», Clientes «Periodo», Direccionamiento «Mes de entrega», panel «Mes en que se completó»): eligen qué mes se carga, no hay valor «todos» ni «×» posible; siguen en `selector-moderno`.
- Selectores de formularios (Recepción, Autollenado, «Nuevo estado», contador que recibe) sin cambios.
- Firmas (`Limpiar`, `Borrar firma`), `AcuseImprimir.vue` (acuse PDF), lienzos, botones «×» de cerrar de los diálogos, el botón de buscar dentro del input de cliente, «Reintentar» (dentro de banners de color) y «Autollenar»/«Ir a Ajustes» (outline) sin tocar.

**Pruebas existentes ajustadas por cambio legítimo de marcado**: `DashboardPage.tarjetasEstado` (`:model-value` + `prefix="Estado:"` en vez de `v-model` + `label`), `DashboardPage.detalleEstilo` («Cerrar» tonal, «Cambiar estado» moderno), `DireccionamientoPage.rebanada5` (filtros con `filtro-pildora`), `DireccionamientoPage.test` (la «×» usa `@mousedown.stop`/`@touchstart.stop`; el lienzo sigue sin mousedown/touchstart), `ClientesPage.rebanada2` (recordatorio como acción tonal, sin `color="primary"`).

**Puertas** (`Seguimiento-proyectos/`): `npm run lint:check` verde (código 0); `prettier --check --end-of-line auto src/modulos/documentos` verde (sin esa opción marca todo archivo CRLF, también los no tocados); pruebas de `src/modulos/documentos` 410 pasan, 0 fallan. `node --test` completo: 15 fallos, todos en archivos de otras rebanadas en paralelo (directorio, «Mi perfil», CasoItem, juntas, movimiento/paleta), ninguno en documentos. `npm run build` y navegador: no corridos (indicación). Backend: no aplica.

**Cambio global sugerido**: ninguno.

**Vuelta 2**
- `DireccionamientoPage.test.js`: el guard del lienzo ya no admite `@mousedown.stop`/`@touchstart.stop` en general; se quitan del fuente los botones `filtro-pildora__quitar` y en el resto no puede haber ningun `@mousedown` ni `@touchstart`. Comprobado: con un `@mousedown.stop` temporal en el lienzo la prueba falla (11 pasan, 1 falla); retirado, pasa.
- Prefijo "Tipo:" del Dashboard se queda: en escritorio el filtro mide 225 px y con "Tipo de documento:" el valor quedaria recortado; solo cabria bien en movil (ancho 100%). Sin navegador no pude medirlo.
- Puertas: lint:check verde, prettier --check --end-of-line auto verde, pruebas de documentos 0 fallos.

## Revisión

`reviewer-ligero` (Haiku): CAMBIOS: la excepción del guard del lienzo en `DireccionamientoPage.test.js` admitía cualquier `@mousedown.stop`. Vuelta 2: la prueba quita los botones `filtro-pildora__quitar` y en el resto no admite ningún `@mousedown` ni `@touchstart`; se comprobó que falla con un `@mousedown.stop` en el lienzo. El prefijo «Tipo:» se conserva porque cabe mejor en escritorio.

## Cierre del orquestador

Comprobado en el navegador: los filtros Estado y Tipo del Dashboard y Cliente y Contador de Direccionamiento muestran el texto completo; sin desborde a 1440, 768 ni 375 px. La tabla de Clientes desborda a 768 px (304 px), pero la rebanada solo cambió clases, sin anchos: ya pasaba antes y queda como pendiente. Puertas finales con las cuatro juntas: lint 0, prettier (`--end-of-line auto`), build y `node --test` 2973/2973.
