# 60 — Direccionamiento: firmas y guarda de cambios

- **Riesgo:** medio (cambia el diálogo de entrega, que hoy funciona)
- **Implementa:** opencode (DeepSeek V4.1 Flash Free), con TDD
- **Revisa:** orquestador (el reviewer independiente no arrancó por límite del proveedor)
- **Estado:** aprobada (revisión hecha por el orquestador; el reviewer independiente no arrancó por
  límite del proveedor). Comprobación en navegador pendiente (sin credenciales a mano)

## Historia

Como recepcionista que formaliza una entrega con firmas, quiero que los lienzos de firma se
comporten igual que en Recepción (nítidos en cualquier pantalla y sin perder el trazo al girar el
celular) y que el diálogo no me deje perder lo escrito por un clic fuera, para no repetir la
captura ni entregar con datos incompletos.

## Decisiones confirmadas con el usuario (2026-11-30)

1. «Hay datos sin guardar» = alguna firma dibujada **o** observaciones escritas **o** contador
   distinto (solo cuando se puede elegir). Al cerrar con datos (clic fuera, Escape o «Cancelar»)
   se pregunta «¿Descartar los cambios?».
2. Al confirmar sin firmas o sin contador, el error se muestra **bajo cada campo** y el foco va al
   primer error; se retiran los `$q.notify` de esas dos validaciones.

## Criterios de aceptación

1. Los dos lienzos de firma de `DireccionamientoPage.vue` usan la misma lógica que Recepción
   (`composables/lienzoFirma.js` + `ResizeObserver` + `devicePixelRatio` + eventos pointer): el
   trazo se guarda en coordenadas CSS y se repinta al cambiar de tamaño; un toque deja punto.
2. Las firmas se leen (`toDataURL()`) antes de armar los datos del `POST /doc/documentos/:id/entrega`,
   sin cambiar el contrato del backend.
3. `hayDatosSinGuardar` cubre firmas, observaciones y cambio de contador (cuando el documento no
   trae contador fijo); el `q-dialog` lleva `:persistent="guardando || hayDatosSinGuardar"` y
   `@shake="pedirDescartar"`, con el diálogo de confirmación ya existente. Tras guardar, los datos
   se limpian.
4. `erroresCampo` para el contador y las dos firmas: mensaje bajo el campo (`aria-invalid` /
   `aria-errormessage` en el lienzo), limpieza al corregir, y `enfocarPrimerError` al confirmar.
5. Sin cambios en backend, permisos, textos de negocio ni en `getPrioridadFondo`; no se relajan
   aserciones existentes ni se tocan los 5 fallos preexistentes.
6. Oráculos nuevos aditivos, en rojo antes de cada cambio. Se actualiza este documento con el
   reporte.

## Archivos autorizados

- `Seguimiento-proyectos/src/modulos/documentos/pages/DireccionamientoPage.vue`
- `Seguimiento-proyectos/src/modulos/documentos/pages/DireccionamientoPage.test.js`
- `Seguimiento-proyectos/test/revisionDireccionamientoFirmas.test.js` (nuevo, si hace falta)
- `docs/rebanadas/60-direccionamiento-firmas-guarda.md`
- `docs/rebanadas/pendientes-revision-ui.md` (marcar la 60 como hecha)
- `MEMORY.md` (solo el orquestador)

Fuera de esta lista, el implementer para y pregunta.

## Reporte

### Qué se hizo

- `DireccionamientoPage.vue` usa el mismo lienzo de firma que Recepción: `crearLienzo` con
  `medidasDelLienzo`/`posicionEnLienzo` de `composables/lienzoFirma.js`, `devicePixelRatio`,
  `ResizeObserver` y eventos pointer (`pointerdown`/`pointermove`/`pointerup`/`pointercancel`). Los
  trazos se guardan en coordenadas CSS y se repintan al cambiar de tamaño; un toque deja un punto.
  Se retiraron `getPos`, `prepararCanvas`, `isDrawing*` y los eventos `mouse*`/`touch*`.
- Los lienzos se inician al abrir el diálogo y otra vez en `@show` (el contenido del `q-dialog` se
  monta tarde); `onBeforeUnmount` suelta los `ResizeObserver`.
- El diálogo pasó de `persistent` fijo a `:persistent="guardando || hayDatosSinGuardar"` con
  `@shake="pedirDescartar"`. `hayDatosSinGuardar` cubre firmas, observaciones y contador cambiado
  (solo si el documento no trae contador fijo). Al descartar o guardar se limpian firmas,
  observaciones y errores; el aviso de confirmación ahora dice «firmas y observaciones».
- `erroresCampo` (`reactive`) valida contador y las dos firmas: `:error`/`:error-message` en el
  `q-select` (se quitó su `:rules`, que duplicaba el mensaje) y texto `role="alert"` con
  `aria-errormessage` bajo cada lienzo; dibujar o elegir contador limpia el error. `confirmarEntrega`
  valida, enfoca el primer error con `enfocarPrimerError` y ya no usa `$q.notify` para esas dos
  validaciones. Las firmas se leen con `toDataURL()` antes de armar el `POST`.
- `tintaInstitucional` se mantuvo: `--q-primary` con respaldo `--dg-texto` (lo dejó así la 59).

### Pruebas nuevas (rojo antes del cambio)

En `DireccionamientoPage.test.js` (+5 pruebas, de 7 a 12):

1. los lienzos se remiden, usan `devicePixelRatio`, `ResizeObserver`, `setPointerCapture` y eventos
   pointer (sin `mousedown`/`touchstart`);
2. el diálogo es persistente con `hayDatosSinGuardar` y `@shake`;
3. descartar limpia firmas, observaciones y errores;
4. contador y firmas muestran su error y `confirmarEntrega` valida y enfoca el primero;
5. ya no quedan los `$q.notify` de «Ambas firmas son obligatorias» ni del contador.

Las cinco fallaban contra el árbol anterior y pasan con el cambio.

### Puertas

- `node --test`: **2347 pruebas, 2342 pasan, 5 fallos** preexistentes (`perfilAuxiliar` ×2,
  `revisionUiConjunto2` ×2, `selectorModulos` ×1).
- `DireccionamientoPage.test.js`: 12/12.
- ESLint: verde en la página y su prueba. Prettier: verde en las dos (se formateó la prueba, que sí
  estaba verde en `HEAD`).
- `npm run build`: **Build succeeded** (exit 0).

### Pendiente

- Comprobación en navegador a 1440/1024/768/375/320 (firmar con ratón y con dedo, girar en móvil y
  no perder el trazo, cerrar con datos y descartar). No hay credenciales de prueba a mano.

## Veredicto de la revisión (orquestador, 2026-11-30)

**VEREDICTO: APROBADA CON OBSERVACIONES MENORES (ninguna bloqueante).** El reviewer independiente
no arrancó (`Rate limit exceeded: free-models-per-day`), así que la revisión la hizo el orquestador.
No se modificó código durante la revisión.

### Verificado

1. **TDD real:** con `git show HEAD:…/DireccionamientoPage.vue` en una carpeta temporal y la prueba
   actual, el archivo anterior deja **6 de 12 en rojo** (los 5 oráculos nuevos más «textos en tú»,
   que la 57 cambió). Con el árbol actual pasan 12/12. El diff de la prueba es **+83/−0**: solo
   añade, no relaja ninguna aserción existente.
2. **Alcance:** el diff de la página son 292 altas y 129 bajas, todas en el diálogo de entrega, el
   bloque de lienzos y estilos ya tocados por la 59; no hay cambios en backend, rutas ni permisos,
   ni en `getPrioridadFondo`. `git diff` de lo añadido no trae hexadecimales, `console.*`, `debugger`
   ni `TODO`.
3. **Lienzos:** la lógica es la de `IndexPage.vue` (`Compare-Object` línea a línea: mismas
   operaciones salvo el parámetro `alDibujar` y dos guardas defensivas `if (!ctx)`/`if (!canvas)`).
   `medidasDelLienzo`/`posicionEnLienzo` vienen de `composables/lienzoFirma.js`; `toDataURL()` se lee
   antes de armar el `POST`; `ResizeObserver` se suelta en `onBeforeUnmount` y se recrea en cada
   apertura.
4. **Guarda de cambios:** `:persistent="guardando || hayDatosSinGuardar"` + `@shake`. Repasé todos
   los caminos: «Cancelar» con datos abre la confirmación; clic fuera/Escape los bloquea y avisa;
   durante el guardado `pedirDescartar` no cierra; guardar y descartar limpian firmas,
   observaciones y errores. Un cierre sin datos no deja residuos (la apertura siguiente limpia).
5. **Errores:** `validarEntrega` cubre contador y las dos firmas; el mensaje va bajo cada campo
   (`role="alert"`, `aria-invalid`, `aria-errormessage` solo cuando existe el texto), se limpia al
   elegir contador o al empezar a dibujar, y `enfocarPrimerError` enfoca el primer campo con fallo.
   Ya no quedan los `$q.notify` de «Ambas firmas…» ni del contador.
6. **Puertas:** `node --test` **2347 / 2342 pasan / 5 fallos** (los preexistentes: `perfilAuxiliar`
   ×2, `revisionUiConjunto2` ×2, `selectorModulos` ×1; ningún fallo de Direccionamiento); ESLint y
   Prettier verdes en página y prueba; `npm run build` **Build succeeded**.

### Observaciones (para la 61, no bloquean)

- `crearLienzo` y `tintaInstitucional` quedan duplicados entre `IndexPage.vue` y
  `DireccionamientoPage.vue` (~100 líneas). Extraerlos a un composable compartido obliga a tocar
  Recepción, que no estaba en el alcance autorizado de esta rebanada.
- No se ignora el segundo dedo (`isPrimary`): mismo comportamiento que la 49, donde ya quedó como
  opcional.
- El oráculo de `hayDatosSinGuardar` fija el orden de las cuatro condiciones; un reordenamiento
  legítimo lo rompería. Es el estilo de pruebas de texto del proyecto.
- El lienzo enfocado usa el anillo por defecto del navegador (`app.scss` solo estiliza
  `q-item`/`q-btn`); el contexto ya lo da el mensaje rojo bajo el lienzo.
- Sigue pendiente la comprobación visual real por falta de credenciales.
