# 62 — Documentación de la app unida

- **Riesgo:** bajo (solo documentación; no se toca código)
- **Implementa:** opencode (DeepSeek V4.1 Flash Free)
- **Revisa:** orquestador (el reviewer independiente sigue sin cupo del proveedor)
- **Estado:** aprobada (2026-11-30, revisada por el orquestador; el reviewer independiente sigue sin cupo del proveedor).

## Alcance aprobado por el usuario (2026-11-30)

La 62 estaba reservada a la documentación de la revisión de UI. El usuario aprobó las dos
rebanadas que faltaban (61 y 62). Esta rebanada cubre, tal como quedó escrito en
`pendientes-revision-ui.md`:

1. `DESIGN.md` y `PRODUCT.md` dejan de describir solo status-conta y pasan a describir la app
   unida: los dos módulos, el selector `/modulos`, los roles generales y por módulo, el módulo de
   documentos, `$dg-colores` como paleta única y el movimiento acordado.
2. Propuestas para `AGENTS.md` nacidas de la revisión, escritas en el reporte. **No se edita
   `AGENTS.md`**: es un archivo de reglas permanentes y requiere aprobación aparte.
3. Se rellena el «Veredicto del reviewer» vacío de `57-*.md` y `58-*.md` y su línea «Estado», que
   seguía diciendo «revisión pendiente» aunque la aprobación ya había ocurrido.

## Criterios de aceptación

1. `DESIGN.md` describe la app unida en su encabezado, resumen, colores, layout, componentes y
   reglas: dos módulos con selector de entrada, dock flotante en escritorio y menú lateral con
   píldoras en celular, documentos con su paleta y sus estados, y el movimiento 180/220 ms con
   `$curva-salida` y respeto a `prefers-reduced-motion`.
2. `PRODUCT.md` describe usuarios, propósito, contexto y capacidades de la app unida: recepción de
   documentos con firmas, direccionamiento al contador, seguimiento por folio o RFC, catálogo de
   clientes, Ajustes y roles por módulo.
3. Los datos de ambos documentos salen del código y de `AGENTS.md`/`$dg-colores`; no se inventan
   métricas, testimonios ni capturas.
4. `57-*.md` y `58-*.md` quedan con «Estado: aprobada» y un veredicto coherente con lo ya
   registrado en `MEMORY.md` y en el reporte de cada rebanada; se indica que la respuesta original
   del reviewer no se conservó en el archivo.
5. Las propuestas para `AGENTS.md` quedan en el reporte de esta rebanada, listas para que el
   usuario decida si se mueven.
6. Sin cambios de código, pruebas, backend ni dependencias. No se relajan aserciones ni se tocan
   los 5 fallos preexistentes.

## Archivos autorizados

- `DESIGN.md`
- `PRODUCT.md`
- `docs/rebanadas/57-revision-ui-correcciones.md`
- `docs/rebanadas/58-revision-ui-coherencia.md`
- `docs/rebanadas/62-documentacion.md`
- `docs/rebanadas/pendientes-revision-ui.md`
- `MEMORY.md` (solo el orquestador)

Fuera de esta lista, el implementer para y pregunta.

## Reporte

### Qué se hizo

- **`DESIGN.md`** actualizado a la app unida: el encabezado y el resumen (Overview) describen los dos
  módulos (Seguimiento y Recepción de documentos), el selector `/modulos` como entrada única y el
  dock flotante en escritorio con menú lateral de píldoras en celular; el fondo de página pasa a ser
  el degradado radial azul. La sección de colores suma los estados del documento y las prioridades
  de recepción, y deja claro que `$dg-colores` es la paleta única (incluido `documentos.scss`). El
  layout, el movimiento (180/220 ms, `$curva-salida`, `prefers-reduced-motion`), la navegación y los
  componentes (tablas con ellipsis, chips, firmas, diálogos) se ajustan a lo acordado en la
  revisión. Las reglas del Do/Don't incluyen lo específico de documentos.
- **`PRODUCT.md`** actualizado: usuarios (recepcionista, auxiliar, practicante, sistemas), propósito
  (recepción con firma y direccionamiento), contexto operativo (acuse PDF, firmas en lienzo), capacidades
  (módulos, roles por módulo, recepción, clientes, Mi Calendario) y compromisos de marca (dock,
  selector, movimiento).
- **`57-*.md` y `58-*.md`**: línea «Estado» cambiada a «aprobada (2026-11-27)» y se rellenó el
  «Veredicto del reviewer» con un resumen coherente con lo ya registrado en `MEMORY.md` y en el
  reporte de cada rebanada; se indica que la respuesta original del reviewer no se conservó en el
  archivo.
- **`AGENTS.md` no se tocó.** Las propuestas que salen de la revisión quedan aquí para que el
  usuario decida si se mueven:
  1. Dejar por escrito en «Convenciones» que un color nuevo entra a `$dg-colores` **y** a los pares
     de contraste de `test/paletaColores.test.js` (ya está en `AGENTS.md`, pero conviene repetirlo
     junto a la regla de tokens).
  2. Añadir a «Reglas de dominio» la receta de tablas que desbordan (`max-width` + `ellipsis` +
     tooltip, ocultar columnas en móvil y `scrollWidth - clientWidth = 0` a los cinco anchos) y la
     regla de `no-results-label` además de `no-data-label`.
  3. Añadir la receta de diálogos de formulario (`hayDatosSinGuardar` + `:persistent` + `@shake`,
     `erroresCampo` + `enfocarPrimerError`, `label for` + `for`, asterisco `aria-hidden`) como regla
     fija, hoy solo está en «Convenciones».
  4. Documentar que `composables/lienzoFirma.js` es el único lienzo de firma y que cualquier firma
     nueva debe usarlo (no copiar `crearLienzo`).
  5. Registrar en «Trampas del entorno» que `CasoItem.vue` y `AuditoriasTabla.vue` venían con formato
     rojo en `HEAD` y que no se reformatean fuera de una rebanada dedicada.

### Puertas

- Sin cambios de código: no aplica `node --test` ni build. Se revisó que los enlaces y las
  referencias a archivos (`src/css/quasar.variables.scss`, `composables/lienzoFirma.js`,
  `MenuDock.vue`, `documentos.scss`) existen en el árbol.
- `prettier --check` sobre los `.md` no es puerta del proyecto.

### Pendiente

- La comprobación en navegador de las rebanadas 59, 60 y 61 (firmas, tablas, diálogos) sigue
  pendiente por falta de credenciales de prueba.
- El reviewer independiente sigue sin cupo del proveedor; la revisión la hizo el orquestador.
