# 81 — Pendientes pequeños de Clientes, expediente y «Permisos»

- **Estado:** aprobada por el usuario (2026-12-07: «arregla los pequeños pendientes»).
- **Riesgo:** bajo (frontend; sin cambios en backend, BD ni permisos). Revisión: `reviewer-ligero`.

## Contexto

Pendientes que quedaron anotados en `MEMORY.md` («Pendientes de la unión», 51 y 56d, y el opcional de la 75/77). Lee `AGENTS.md` (convenciones, colores de la paleta, diálogos, `control-touch`, trampas de Quasar) antes de tocar código.

## Criterios de aceptación

### A. «Vincular clientes» (`src/components/VincularClientesDialog.vue`)

1. Si `vincularClientes` falla (400 u otro error), el mensaje se muestra **dentro del diálogo**, no en un `$q.notify` suelto: un aviso con `role="alert"` bajo la lista (o encima del pie), con el `mensaje` de tres partes del backend o, sin él, «No se pudieron vincular los clientes. Revisa tu conexión y vuelve a intentarlo.». El diálogo queda abierto con la selección intacta para reintentar.
2. El aviso se limpia al volver a pulsar «Vincular», al cambiar la selección y al reabrir el diálogo (`alAbrir`).
3. Se conserva todo lo demás (bandera `guardando`, `persistent`, `@shake`, cierre y `emit('vinculados')` al acertar).

### B. «Quitar de mi cartera» (`src/pages/ContadorAuxiliaresPage.vue`, `confirmarQuitarDeCartera`)

4. Bandera de reentrada: mientras se quita un cliente, otra pulsación de «Quitar» (del mismo u otro cliente) o un segundo OK no abre otra confirmación ni manda otra petición. La bandera se libera en `finally` (también si el usuario cancela el diálogo de confirmación).
5. El botón «Quitar» del cliente en curso muestra `:loading` (o queda deshabilitado) mientras dura la petición. El «Reintentar» del aviso de error sigue funcionando.

### C. Expediente del cliente (`src/modulos/documentos/components/ExpedienteClienteDialog.vue`)

6. Guarda de fecha: una recepción con `fechaRecepcion` `null`/vacía no rompe la ficha; muestra «Sin fecha» en lugar de la fecha.
7. La «X» de cerrar mide al menos 44 × 44 px (hoy 34 px por `dense round`): que `control-touch` gane (p. ej. quitar `dense` o `!important` local, como dice la trampa de Quasar en `AGENTS.md`).
8. Sin `grey-8` de Quasar: los textos `text-grey-8` pasan a la paleta (`text-dg-texto-secundario` o `text-dg-texto-tenue`, según contraste) y el badge de «Inactivo» (`color="grey-8"`) a un color de la paleta (p. ej. `dg-neutro-borde` o `dg-texto-tenue`), manteniendo el contraste AA del texto blanco del badge (si el par es nuevo, agrégalo a `test/paletaColores.test.js`).
9. El texto de la cabecera ya no dice «para corregir datos usa «Editar»» (ese botón se retiró en la 56d). Nuevo texto: «Datos del cliente y sus recepciones más recientes. Es solo de consulta: los datos se corrigen en Ajustes.».

### D. Nota de «Permisos» (`src/utils/permisosUsuario.js`, `notaDeSeccion`)

10. Hoy, para administrador o sistemas en «Modificar clientes (Ajustes)», la nota dice «Esta sección solo la pueden tener contadores y administrativos.» mientras el selector muestra «Puede editar»: se lee contradictorio. Cuando el rol **no** puede recibir la sección **y** su nivel por omisión no es `sin_acceso`, la nota dice: «Su rol ya le da «{etiqueta del nivel}» en esta sección; no se cambia aquí.» (p. ej. «Su rol ya le da «Puede editar» en esta sección; no se cambia aquí.»). Con nivel por omisión `sin_acceso` se queda la nota actual.

## Pruebas (TDD)

- Pruebas de texto/lógica con `node --test` en `Seguimiento-proyectos/test/` (archivo nuevo `test/pendientesPequenos81.test.js` o en las pruebas existentes de cada archivo), normalizando `\r\n`. Cada prueba debe fallar sin el cambio.
- `notaDeSeccion`: casos administrador y sistemas en `clientes_ajustes` (nota nueva), recepcionista en `auditorias` (nota actual), contador en `clientes_ajustes` (sin nota).
- Puertas: `npm run lint:check`, `npx prettier --check --end-of-line auto` de los archivos tocados, `npm run build`, `node --test`.
- Navegador (lo hace el orquestador): no hace falta que el implementer abra servidores.

## Fuera de alcance

- Backend, BD y reglas de permisos. «Mi perfil»: revocar sesiones al cambiar la contraseña ya está hecho; límite de intentos y recorte de espacios quedan fuera (función oculta).

## Reporte

**Cambios por criterio**
- A (1-3): `VincularClientesDialog.vue` guarda el fallo en `errorVincular` y lo pinta bajo la lista con `error-banner` + `role="alert"` (mensaje del backend o «No se pudieron vincular los clientes. Revisa tu conexión y vuelve a intentarlo.»). Se limpia en `vincular`, `alternar` y `alAbrir`. Se quitó el `$q.notify`; el diálogo sigue abierto con la selección intacta.
- B (4-5): `ContadorAuxiliaresPage.vue`: `quitandoClienteId` (ref) y `confirmandoQuitar` (bandera local). `confirmarQuitarDeCartera` sale si hay confirmación abierta o petición en curso; `confirmandoQuitar` se libera en `onDismiss` (cubre OK, cancelar y cierre) y `quitandoClienteId` en `finally` de `onOk`. El botón «Quitar» lleva `:loading="quitandoClienteId === cliente.id"` y `:disable="quitandoClienteId !== null"`. El «Reintentar» llama de nuevo a la función ya con las banderas liberadas.
- C (6-9): `ExpedienteClienteDialog.vue`: `fechaTexto` da «Sin fecha» si `fechaRecepcion` es nula/vacía; se quitó `dense` de la «X» (queda `round` + `control-touch`, 44 px); todos los `grey-8/9` pasaron a `text-dg-texto-secundario` (y `text-dg-texto` en el subtítulo «Recepciones»); badge «Inactivo» con `dg-texto-tenue`; texto de cabecera nuevo.
- D (10): `notaDeSeccion` en `permisosUsuario.js`: si el rol no puede recibir la sección y su nivel por omisión no es `sin_acceso`, devuelve «Su rol ya le da «{etiquetaNivel}» en esta sección; no se cambia aquí.». Con `sin_acceso` queda la nota anterior.

**Pruebas en rojo** (`test/pendientesPequenos81.test.js`, 14 pruebas; 12 fallaban antes del cambio por su aserto): A y B y C fallaban porque el código viejo no tenía `errorVincular`, aún usaba `$q.notify`, no tenía banderas/`loading`, usaba `dense`/`grey-*`/`grey-8` y el texto «usa «Editar»»; D fallaba porque la nota de administrador/sistemas decía «solo la pueden tener contadores y administrativos». Las 2 de D restantes (recepcionista en `auditorias`, contador sin nota) pasaban ya: fijan el comportamiento que no debe cambiar.

**Pruebas existentes ajustadas**: `test/permisoModificarClientes.test.js` («para administrador y sistemas…») esperaba `/contadores y administrativos/` y ahora espera `/Su rol ya le da «Puede editar»/` (comportamiento nuevo del criterio 10). `test/paletaColores.test.js`: se agregó el par `['texto-claro', 'texto-tenue']`.

**Puertas** (Seguimiento-proyectos/): `npm run lint:check` verde (exit 0); `npx prettier --check --end-of-line auto` de los 7 archivos tocados verde; `npm run build` verde; `node --test` 2833 pruebas, 2833 pasan, 0 fallan. Navegador: no corrido (lo hace el orquestador). Backend, BD y MEMORY.md sin tocar.

**Decisiones**: badge «Inactivo» en `dg-texto-tenue` (#486581) con texto blanco, contraste cercano a 6:1 (AA) y verificado por el nuevo par en `paletaColores.test.js`; elegido sobre `dg-neutro-borde` (#6b7a8d, margen de contraste justo). Con «Sin fecha» el renglón queda «Recibido el Sin fecha» (la spec pide solo sustituir la fecha; si se quiere, cambiar el «el» es un ajuste aparte). La bandera `confirmandoQuitar` es una variable local (no reactiva) porque solo evita reentrada; el estado visible usa la ref.

## Revisión y prueba del orquestador (2026-12-07)

- `reviewer-ligero`: **aprobado**, sin hallazgos bloqueantes (rojo comprobado con las fuentes de HEAD: 12 fallan y 2 fijan lo que no cambia).
- Cambios del orquestador:
  - **Fecha:** `fechaTexto` lleva la frase completa («Recibido el …» o «Sin fecha de recepción»), para que no salga «Recibido el Sin fecha».
  - **Doble envío:** en el navegador, un doble clic rápido en el «Quitar» de la confirmación mandaba **dos** `DELETE`, porque Quasar vuelve a disparar `onOk` mientras el diálogo se cierra. Se agregó una guarda al inicio de `onOk` y su prueba.
- **Navegador** (`localhost:9000`, cuentas `zz_test_` de contador y administrador, ya borradas):
  - **Vincular con fallo simulado:** el aviso sale dentro del diálogo, sin notificación suelta, y conserva la selección (2 marcados). Se limpia al cambiar la selección. Al reintentar sin el fallo: «Se vincularon 3 clientes.».
  - **Quitar:**
    - tres clics seguidos abren una sola confirmación;
    - Cancelar y Esc liberan los botones;
    - el doble OK manda un solo `DELETE`;
    - el error de red muestra «Reintentar» y reabre la confirmación;
    - el éxito actualiza la lista.
  - **Expediente:**
    - el texto de la cabecera es el nuevo;
    - no queda ningún `grey-8`;
    - la «X» mide 44×44 px (`offsetWidth`; el rectángulo da 41.8 por la escala del panel).
  - **Permisos de un administrador:** «Modificar clientes (Ajustes)» muestra «Según su rol: Puede editar» y la nota «Su rol ya le da «Puede editar» en esta sección; no se cambia aquí.».
- **Puertas finales:** `lint:check` 0, Prettier de los 7 archivos en verde, `npm run build` 0, `node --test` 2834/2834.
