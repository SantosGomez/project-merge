# Rebanada 93 — Estilo moderno de Honorarios en Auditorías

Riesgo: bajo (presentación; sin cambios de lógica ni datos). Revisión: `reviewer-ligero`.

## Pedido aprobado por el usuario (2026-12-07)

Llevar a Auditorías tres cambios de Honorarios (rebanadas 90 y 91), con las clases globales que ya existen en `src/css/app.scss`:

1. **Botones principales y Cancelar**: `boton-moderno` en botones sólidos (guardar, agregar, confirmar) y `boton-tonal` en «Cancelar» y secundarios planos.
2. **Acciones de fila tonales**: `accion-tonal accion-tonal--info|--exito|--error` en las acciones de cada fila o tarjeta (editar/ver en info, confirmar/completar en éxito, borrar/quitar en error), sin `color` en el `q-btn`.
3. **Filtros en píldora**: los `q-select` que filtran listas pasan a `filtro-pildora` (etiqueta como `prefix`, `<label>` `.sr-only`, `--activo` con un filtro puesto, «×» `q-btn` con `aria-label` y tooltip que regresa al valor «todos», tooltip con `v-if` cerrado con el menú). Los selectores dentro de formularios no cambian. No se pidieron iconos nuevos en campos.

Archivos: pages/AuditoriasPage.vue, pages/AuditoriaFichaPage.vue, components/AuditoriasTabla.vue, BitacoraAuditoria.vue, AuditoriaFormDialog.vue y demás componentes Auditoria*.

## Reporte del implementer

Solo presentación: se cambiaron clases y atributos de estilo (`color`, `outline`, `unelevated`) de los `q-btn`; sin cambios de lógica, textos, `aria-label`, tooltips ni `v-if`.

Archivos: `pages/AuditoriasPage.vue`, `pages/AuditoriaFichaPage.vue`, `components/AuditoriasTabla.vue`, `AuditoriaItem.vue`, `BitacoraAuditoria.vue`, `AuditoriaFormDialog.vue`, `ChatAuditoria.vue`, `TableroAuditorias.vue`. Prueba nueva: `test/estiloModernoAuditorias.test.js` (26 pruebas).

Botones:
- `boton-moderno`: «Registrar auditoría» (página), «Agregar evento», «Guardar cambios»/«Agregar» (bitácora), botón principal del formulario, «Descartar» (conserva `color="dg-error"`), «Enviar» (chat).
- `boton-tonal` (sin `color`): «Ligar con un cliente», «Limpiar filtros», «Volver» y «Mensajes» e «Imprimir ficha» de la ficha, «Cancelar» (bitácora y formulario), «Seguir editando», «Imprimir reporte» (Kanban).
- `accion-tonal--info` (flat, sin `color`/`outline`): «Editar» de la ficha; mensajes/ver ficha/editar en `AuditoriasTabla` y `AuditoriaItem`; «Editar» de cada evento de la bitácora.
- `accion-tonal--exito`: «Registrar entrega» (antes sólido `dg-exito`, ahora flat). `accion-tonal--error`: «Borrar» evento.

Filtros convertidos: ninguno. «Ordenar por» ordena, no filtra; el filtro «Estado» son `q-chip` (no `q-select`) y los `q-select` de bitácora y formulario son de formularios.

Dejado a propósito:
- `q-btn-toggle` «Cómo ver la bitácora» (toggle propio, no pedido).
- FAB (`fab`) de «Registrar auditoría» y de mensajes (celular).
- «×» cerrar del chat, botón del calendario en los campos de fecha de la bitácora y «Listo» del `q-date` (controles internos de campo/popup).
- Chips de estado y tarjetas de semáforo (no son botones de acción).

Pruebas existentes ajustadas por cambio legítimo de marcado: `chatAuditoria.test.js` y `revisionFichaBitacora.test.js` (clase `boton-moderno` en «Enviar»; `boton-tonal` en «Mensajes»), `revisionAuditorias.test.js` (`boton-moderno` en registrar) y `permisosSeguimientoVistas.test.js` (líneas de Auditorías: `outline` pasa a `flat` en ficha e ítem).

Rojo: la prueba nueva falló por el aserto (las clases no existían: 26 pruebas, la mayoría en rojo). Verde tras los cambios.

Puertas: `npm run lint:check` verde (salida 0); `prettier` verde en los archivos tocados al normalizar CRLF (el árbol de trabajo está en CRLF y `--check` directo avisa en todo archivo, ya pasaba antes); pruebas de Auditorías verdes. `node --test` completo: quedan fallos en archivos de otras rebanadas (`estiloModernoSeguimiento`, documentos `estiloModerno`, `estiloModernoAjustesCalendario`, `juntasLegibilidad`, `permisosSeguimientoVistas.test.js:376` de Calendario). `npm run build` no se corrió (indicado). Navegador no probado (sin servidores, indicado).

## Revisión

`reviewer-ligero` (Haiku): CAMBIOS por trazabilidad: la línea de «Nueva junta» de `permisosSeguimientoVistas.test.js:380` es de la 95, no de la 93. Se anota aquí; las cuatro rebanadas van en el mismo commit y el reviewer de la 95 la confirmó. Lo demás, aprobado.

## Cierre del orquestador

Sin filtros que convertir: «Ordenar por» ordena y «Estado» son chips. Opcional: «Registrar entrega» pasó de sólido verde a tonal verde y pierde un poco de jerarquía frente a Editar y Borrar; si el usuario lo prefiere sólido, es un cambio de una línea. En el navegador, /auditorias no desborda a 1440 ni a 375 px. Puertas finales con las cuatro juntas: lint 0, prettier (`--end-of-line auto`), build y `node --test` 2973/2973.
