# 68 — Estilo del modal «Acuse de recepción»

- **Riesgo:** bajo (solo plantilla y estilos del diálogo; sin lógica, datos ni PDF)
- **Implementa:** Claude (`implementer`, sonnet)
- **Revisa:** Claude (`reviewer-ligero`)
- **Estado:** aprobada y probada en navegador (2026-12-03, sin commit; usuario aprobó las 8 propuestas y el ajuste de `IndexPage.textos.test.js:24`)

## Historia

Como recepcionista, al registrar una entrega quiero un acuse en pantalla ordenado y legible, con el mismo estilo que las demás fichas de la app, para revisar los datos de un vistazo y saber si quedó guardado en la carpeta del cliente.

## Alcance

Solo el `q-dialog` con `v-model="mostrarAcuse"` de `Seguimiento-proyectos/src/modulos/documentos/pages/IndexPage.vue` (líneas ~726-924) y sus estilos (`.dialogo-acuse`, `.banda-acuse`, `.borde-firma`, `.sin-firma`, `.pie-firma`, `.nota-acuse`, `.aviso-pendientes`, al final del mismo archivo). Referencia visual: `src/components/CasoDetalleDialog.vue`.

## Criterios de aceptación

1. **Encabezado claro:** sin la barra `bg-primary` redondeada. Fondo de superficie, icono `verified` dentro de un círculo `dg-fondo-seleccion` con color `dg-acento`, título «Acuse de recepción» y subtítulo «Grupo DCA — Recepción de Documentación» en `dg-texto-tenue`, botón cerrar como hoy (tooltip y `aria-label` intactos) y separador inferior `dg-borde`. La tarjeta lleva `border-radius: 12px`.
2. **Banda del folio:** fondo `dg-fondo-seleccion`, borde 1 px `dg-acento`, radio 8 px. Etiquetas «Folio» y «Fecha y hora» en `dg-texto-tenue`; folio grande en `dg-acento` con `tabular-nums`; la fecha del mismo tamaño que los demás valores (no `text-caption`) y con `tabular-nums`. Se quitan `text-black`/`text-secondary-black`.
3. **Datos en dos secciones** con título pequeño en `dg-texto-tenue` y separador `dg-borde` entre secciones, cada campo con icono (`q-icon`, `aria-hidden`), etiqueta arriba en `dg-texto-tenue` y valor debajo en `dg-texto`:
   - «Documento»: Asunto, Periodo, Departamento, Prioridad, Archivos, Fecha límite de atención.
   - «Entrega»: Cliente, Empresa, Vía de entrega.
   - Rejilla de dos columnas en escritorio y una en celular (≤599 px). Valores largos con `overflow-wrap: anywhere` (sin desborde a 320 px).
   - Las etiquetas visibles no cambian de texto (las pruebas fijan `>Vía de entrega<`, `>Fecha límite de atención<`, etc.). Los valores siguen saliendo de `acuseData` con las mismas funciones (`etiquetaDePrioridad`, `formatearFecha`, `acuseData.archivos + ' archivo(s)'`). El periodo se muestra igual que hoy (no se cambia el formato en esta rebanada).
4. **Prioridad como chip:** `q-chip` con las clases de `estiloDePrioridadDocumento(acuseData.prioridad).chip` (`composables/prioridadVista.js`, ya existe) y el texto de `etiquetaDePrioridad(acuseData.prioridad)`.
5. **Firmas:** título «Firmas de conformidad» al tamaño de los otros títulos de sección (no `text-h6`). Cada firma sobre una línea (borde inferior 1 px `dg-borde-fuerte`, sin el recuadro gris `$secondary-white`); la imagen y el «Sin firma dibujada» (en `dg-texto-tenue`) igual que hoy, con `width`/`height` en el marcado. «Entregó»/«Recibió» y el nombre debajo, en `dg-texto` y `dg-texto-tenue`. Siguen en dos columnas también en celular.
6. **Nota:** mismo texto, con icono `info` (`aria-hidden`), en `dg-texto-tenue`, sin fondo.
7. **Estado del guardado en el encabezado:** el bloque `aria-live="polite"` pasa al encabezado (debajo del título en celular si no cabe) como chip: «Guardando…» con `q-spinner` mientras `subiendoArchivos`; «Guardado en la carpeta del cliente» con icono `check_circle` en `dg-exito` sobre `dg-exito-fondo` si `archivosGuardados`. El aviso de `archivosPendientes` (texto completo y botón «Reintentar» con su tooltip) se queda como banner, pero justo bajo el encabezado, antes de la banda del folio, con colores de la paleta (`dg-importante-fondo` / `dg-importante-texto`) en lugar de `$warning`/`$primary`. Las condiciones (`v-if`) y las funciones no cambian. Los textos largos actuales del guardado pueden quedar como `q-tooltip` del chip o `aria-label` para no perder información.
8. **Encabezado y botones fijos:** la tarjeta es columna flex con `max-height: 85vh`; encabezado y `q-card-actions` no se desplazan y solo el cuerpo hace scroll (`overflow-y: auto`, `overscroll-behavior: contain`). Acciones con separador superior `dg-borde`. `AcuseImprimir` y «Cerrar» siguen igual.
9. **Paleta:** en el diálogo ya no quedan `text-black`, `text-secondary-black`, `text-grey-8`, `bg-primary`, `$secondary`, `$secondary-white`, `$secondary-white-alternative` ni `$warning`. Solo `var(--dg-*)`, clases `text-dg-*`/`bg-dg-*` o `color="dg-*"`. `.fondo-prioridad-baja` y demás estilos del formulario no se tocan.
10. **Sin cambios de lógica:** `@show="guardarAcuseEnCarpeta"`, las transiciones, `acuseData.firmaClienteUrl`/`firmaRecepcionUrl`, `ref="acuseComp"` y el `<script>` quedan iguales. Todas las pruebas actuales de `IndexPage*.test.js` siguen en verde sin editarlas para esquivarlas.

## Pruebas

Agregar a `pages/IndexPage.test.js` (o un `IndexPage.acuseEstilo.test.js` nuevo) pruebas de texto sobre el bloque del diálogo (`dialogoDelAcuse()` o equivalente) que fallen hoy: secciones «Documento» y «Entrega», chip de prioridad con `estiloDePrioridadDocumento`, ausencia de `bg-primary`/`text-black`/`text-grey-8` en el diálogo, estado del guardado antes de la banda del folio, cuerpo con scroll propio.

## Archivos autorizados

- `Seguimiento-proyectos/src/modulos/documentos/pages/IndexPage.vue` (solo el diálogo del acuse y sus estilos; en el `<script>` solo el import de `estiloDePrioridadDocumento`)
- `Seguimiento-proyectos/src/modulos/documentos/pages/IndexPage.test.js` o el nuevo `IndexPage.acuseEstilo.test.js`

Fuera de esta lista, el implementer para y pregunta.

## Notas del orquestador

- No entra: el PDF (`AcuseImprimir.vue`), el formato del periodo, textos nuevos o cambiados, el acuse de entrega al cliente (`AcuseEntregaCliente.vue`).
- Puertas: `npm run lint:check`, `npx prettier --check` del archivo, `npm run build`, `node --test` en `Seguimiento-proyectos/`. La prueba en navegador la hace el orquestador.
- No dejar procesos en segundo plano, no tocar `MEMORY.md`, solo cuentas `zz_test_`.

## Reporte del implementer

- **Archivos:** `IndexPage.vue` (diálogo del acuse, sus estilos y el import de `estiloDePrioridadDocumento`) y `IndexPage.acuseEstilo.test.js` (nuevo, 8 pruebas).
- **Rojo visto:** las 8 pruebas nuevas fallaron por el aserto antes del cambio (sin secciones, con `bg-primary`, etc.); ahora pasan.
- **Puertas:** `lint:check` verde; `prettier --check` de ambos archivos verde; `npm run build` verde; `node --test` 2763 pasan y 2 fallan:
  1. `IndexPage.textos.test.js` «título, subtítulo y línea discreta del folio» (BLOQUEO, ver abajo).
  2. `test/selectorModulos.test.js` «el CSS usa solo variables de la paleta que existen…» (`--dg-primary|--dg-texto-oscuro` en el selector de módulos; archivo no tocado por esta rebanada, parece previo).
- **Conflicto sin resolver:** `IndexPage.textos.test.js:24` exige `doesNotMatch(SOLO_PLANTILLA, /<q-chip/)` en toda la plantilla. Los criterios 4 y 7 piden `q-chip` (prioridad y estado del guardado), y `.chip-doc` solo estiliza `.q-chip`. Un `q-badge` no recibe los estilos. Opciones: (a) autorizar un cambio mínimo a esa prueba para que excluya el diálogo del acuse (su intención era solo el chip del folio del formulario); (b) usar `q-badge` con estilos propios. No edité la prueba.
- **Decisiones no cubiertas:** `.aviso-pendientes` se conserva porque el banner de la línea ~46 (fuera del diálogo) lo usa; el banner del diálogo usa `bg-dg-importante-fondo text-dg-importante-texto`. El título del encabezado mantiene `text-h6` (el criterio solo lo quita del título de firmas). Rejilla y chips son clases propias (`rejilla-acuse`, `chip-guardado`, `cuerpo-acuse`).

## Ajuste aprobado por el usuario

`IndexPage.textos.test.js:24` (rebanada 50) prohibía `<q-chip` en toda la plantilla; ahora excluye solo el diálogo del acuse (lo editó el orquestador con aprobación del usuario).

## Veredicto del reviewer-ligero (vuelta 1)

VEREDICTO: APROBADO. Lint, prettier y `node --test` en verde salvo `test/selectorModulos.test.js` (falla previa, archivo no tocado). Las 8 pruebas nuevas fallan contra el `IndexPage.vue` de HEAD.

Opcionales (no bloquean):
- A. ~~El banner de archivos pendientes quedó fuera del `aria-live`~~ → hecho a pedido del usuario: `role="alert"` en el banner, con prueba (vista en rojo).
- B. La prueba del estado del guardado no comprueba que el `aria-live` esté dentro de `.encabezado-acuse`.
- C. `.aviso-pendientes` sigue con `$warning`/`$primary`: lo usa el banner fuera del diálogo (correcto no tocarlo aquí).

## Prueba en navegador (orquestador)

Recepcionista `zz_test_` en el frontend de 9000; el diálogo se abrió fijando el estado desde la consola (sin registrar documento, `porGuardar` nulo: no sube nada). 1280×800: encabezado y botones fijos, solo el cuerpo se desplaza, desborde 0, chip «Guardado en la carpeta del cliente». 320×700: una columna, desborde 0 en cuerpo y tarjeta, banner de pendientes con «Reintentar» legible. Sin errores en consola. Cuenta borrada: 0 filas `zz_test_%`.
