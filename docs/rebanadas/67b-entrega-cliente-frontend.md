# 67b — Entrega del trabajo al cliente: frontend

- **Riesgo:** medio-alto (firmas, PDF a la carpeta del cliente, estado nuevo en varias vistas)
- **Implementa:** Claude (`implementer`, sonnet)
- **Revisa:** Claude (`reviewer`, opus)
- **Estado:** aprobada y probada en navegador (2026-12-03, sin commit)

Propuesta y decisiones: `67-entrega-al-cliente-propuesta.md`. Backend listo en `67a-entrega-cliente-backend.md` (aprobada): `GET /doc/documentos/por-entregar-cliente[?mes=AAAA-MM]` y `POST /doc/documentos/:id/entrega-cliente` `{ recibe, firmaCliente, firmaRecepcion }` → datos del acuse (`id, folio, cliente, clave, asunto, periodo, contador, fechaRecepcion, fechaEntrega, recibe, entregadoPor`).

## Historia

Como recepcionista, cuando el cliente viene por su trabajo terminado, quiero encontrarlo en Direccionamiento, registrar quién lo recoge con su firma y la mía, y obtener un acuse de entrega que quede guardado en la carpeta del cliente.

## Criterios de aceptación

1. **Servicio** (`servicios/api.js`): `obtenerPorEntregarCliente(mes)` y `entregarAlCliente(id, datos)`, mismo estilo que `obtenerEntregados`/`entregarDocumento`; y `subirAcuseEntrega(documentoId, blob, folio)` que sube `acuse-entrega-{folio}.pdf` por la ruta de archivos existente (como `subirAcuse`; el backend ya antepone el folio y lo guarda en `{clave} {razón social}/{MM MES}/`).
2. **Direccionamiento** (`pages/DireccionamientoPage.vue`): dos pestañas (`q-tabs` + `q-tab-panels`, sin `sticky`): «Por entregar al contador» (todo lo que hay hoy, sin cambios de comportamiento) y «Por entregar al cliente». La pestaña se refleja en la URL (`?tab=cliente`) para poder recargar. El encabezado y sus botones («Actualizar», «Imprimir Relación») siguen funcionando para la pestaña del contador; en la del cliente, «Actualizar» recarga su lista y «Imprimir Relación» no se muestra.
3. **Pestaña «Por entregar al cliente»** (componente nuevo `components/EntregasClientePanel.vue`): selector de mes (por fecha en que se completó; por omisión el actual, con opción «Todos los meses» que no manda `mes`), buscador por folio/cliente/RFC, `q-table` con folio, cliente (con RFC), asunto, contador, fecha completado y acción «Entregar al cliente» (botón con texto en escritorio, tooltip y `aria-label`). Regla de tablas de AGENTS.md: sin desborde a 1440/1024/768/375/320 (columnas ocultas en móvil, `scrollWidth - clientWidth` = 0). Vacío con `no-data-label` y `no-results-label`. Solo lectura (`nivelEn(...,'direccionamiento') === 'lectura'`): se ve la lista, sin la acción.
4. **Diálogo de entrega** (componente nuevo `components/EntregaClienteDialog.vue`): resumen del documento (folio, cliente, asunto, contador), `q-input` «Nombre de quien recoge» (obligatorio, 2-150, `label for`, asterisco `aria-hidden`), lienzo «Firma de quien recoge» y lienzo «Firma de recepción» con `crearLienzoFirma` y botón «Limpiar» en cada uno. Reglas del proyecto: `hayDatosSinGuardar` + `:persistent` + `@shake` → «¿Descartar los cambios?»; `erroresCampo` + `enfocarPrimerError`; leer los lienzos (`toDataURL()`) antes de armar los datos; bandera de reentrada en «Confirmar entrega»; errores del servidor con `mensajeParaUsuario`; animación `dialogo-entra`/`dialogo-sale`. En celular, a pantalla completa y lienzos usables al ancho.
5. **Acuse de entrega** (componente nuevo `components/AcuseEntregaCliente.vue`, mismo diseño y método `generarPdf()` que `AcuseImprimir.vue`, `html2pdf.js` con import estático): título «Acuse de entrega al cliente», folio, fecha de entrega, cliente, asunto, periodo, contador que hizo el trabajo, fecha de recepción, entregó (recepción), firmas con «{recibe}» bajo la del cliente y el nombre de quien entregó bajo la de recepción, y nota «Este acuse confirma que el cliente recibió el trabajo terminado…». Se pinta desde los datos que devuelve el POST más las firmas que se acaban de dibujar, nunca desde el formulario.
6. **Flujo tras confirmar:** el POST tiene éxito → se cierra el diálogo, se abre el acuse en un `q-dialog` (como en Recepción) y al mostrarse se genera el PDF y se sube con `subirAcuseEntrega`; aviso «El acuse quedó guardado en la carpeta del cliente.»; si la subida falla, aviso con «Reintentar» que no vuelve a hacer el POST. Botón «Descargar acuse» (descarga el mismo PDF) y «Cerrar». La fila sale de la lista al cerrar.
7. **Estado en otras vistas:** `composables/estadoDocumentoVista.js` con `ENTREGADO_CLIENTE` → «Entregado al cliente», icono y clase de chip nuevos (color de la paleta `$dg-colores`; si hace falta uno nuevo, a la paleta y a `test/paletaColores.test.js`). Dashboard (`DashboardPage.vue`, filtro de estados), `composables/resumenDocumentos.js` y `composables/resumenSeguimiento.js` lo reconocen (cuenta como terminado). En el Dashboard, «Completado» lleva tooltip «Terminado: está en recepción, por entregar al cliente». La etiqueta «Completado» no cambia.
8. Textos en español y en tú, sin ambigüedad; tooltips en botones; Quasar en todo; colores solo de la paleta; `.boton-presionable` y `.control-touch`.

## Archivos autorizados

- `Seguimiento-proyectos/src/modulos/documentos/servicios/api.js`
- `Seguimiento-proyectos/src/modulos/documentos/pages/DireccionamientoPage.vue` y sus `DireccionamientoPage.*.test.js` (se puede crear `DireccionamientoPage.entregaCliente.test.js`)
- Nuevos: `components/EntregasClientePanel.vue`, `components/EntregaClienteDialog.vue`, `components/AcuseEntregaCliente.vue` y sus `*.test.js` (en `src/modulos/documentos/`)
- `composables/estadoDocumentoVista.js`, `resumenDocumentos.js`, `resumenSeguimiento.js` y sus pruebas
- `pages/DashboardPage.vue` y sus pruebas
- `css/documentos.scss`; `src/css/quasar.variables.scss` y `test/paletaColores.test.js` solo si hace falta un color nuevo

Fuera de esta lista, el implementer para y pregunta.

## Notas del orquestador

- Respetar lo que ya funciona en Direccionamiento: la pestaña del contador no cambia de comportamiento. Muchas pruebas de texto fijan fragmentos literales de la página: no esquivarlas moviendo texto.
- El PDF se sube por `POST /doc/documentos/:id/archivos` (sección `recepcion`, `edicion`), que recepcionista, administrador y sistemas tienen por omisión. Si alguien con excepción no la tiene, el aviso de error con «Reintentar» lo cubre; no se cambia el backend en esta rebanada.
- No entra: reimprimir el acuse después, avisar al cliente por correo, firma del contador.
- El árbol tiene cambios de Honorarios (66f) y de 67a sin commit: no tocar los de Honorarios.
- Puertas: `npm run lint:check`, `npx prettier --check` de los archivos tocados, `npm run build`, `node --test` en `Seguimiento-proyectos/`. La prueba en navegador la hace el orquestador.

---

## Reporte del implementer

1. Rebanada completada: 67b. Quedó un test en rojo que contradecía el criterio 2: `DireccionamientoPage.entregados.test.js` «una sola tabla, sin pestañas» (rebanada 47) prohibía `q-tabs`/`useRoute`. Al implementer se le bloqueó editarlo; el usuario aprobó ajustarlo (2026-12-03) y el orquestador lo cambió a «una sola tabla en la pestaña del contador» (prohíbe `tabDeQuery`, `name="entregados"`, `label="Entregados"`; conserva una sola `<q-table`). 16/16.
2. Archivos: `servicios/api.js` (`obtenerPorEntregarCliente`, `entregarAlCliente`, `subirAcuseEntrega`), `DireccionamientoPage.vue` (pestañas con `?tab=cliente`, «Imprimir Relación» solo en la del contador, «Actualizar» según pestaña; el bloque del contador solo cambió de sangría), `estadoDocumentoVista.js` (`ENTREGADO_CLIENTE`, chip `chip-doc--entregado`, `task_alt`), `resumenDocumentos.js` (clave propia, fuera de trámite), `resumenSeguimiento.js` (suma en completados), `documentos.scss` (chip con colores `exito` existentes), `DashboardPage.vue` (filtro y tooltip de «Completado»). Nuevos: `EntregasClientePanel.vue`, `EntregaClienteDialog.vue`, `AcuseEntregaCliente.vue` y pruebas (`EntregasClientePanel`, `EntregaClienteDialog`, `AcuseEntregaCliente`, `DireccionamientoPage.entregaCliente`, `DashboardPage.entregadoCliente`); pruebas existentes actualizadas por especificación (`estadoDocumentoVista`, `resumenDocumentos`, `resumenSeguimiento`, `DashboardPage.tarjetasEstado`).
3. Rojo: conteos y estilos sin el estado nuevo (aserto); componentes/servicio inexistentes (14 fallaban al arrancar).
4. Puertas: eslint verde; `prettier --check` de lo tocado verde (excepto la copia `estadosDocumento.js`, que no se formatea); build verde; `node --test` 2757: 2755 pasan, fallan `selectorModulos` (conocido) y el test de pestañas (ya ajustado).
5. Decisiones no cubiertas: búsqueda por RFC dentro del panel; «Descargar acuse» reutiliza el Blob; acuse en pantalla en `q-list` + hoja teleportada fuera de pantalla para el PDF; `AcuseEntregaCliente` montado siempre en el panel para que `generarPdf()` exista en `@show`; `q-tab-panels` sin `keep-alive`, el panel recarga al entrar.
6. Para la memoria: chip «Entregado al cliente» con paleta `exito`, sin color nuevo.

## Veredicto del reviewer (vuelta 1)

VEREDICTO: APROBADO (opus). eslint y prettier de 20 archivos verdes, `lint:check` 0, build verde, `node --test` 2757/2756 (solo `selectorModulos`, conocido). Criterios 1-8 y contrato con el backend correctos; el ajuste de `DireccionamientoPage.entregados.test.js` no esquiva nada más.

Opcionales:
1. `EntregasClientePanel.vue:201-211`: «Descargar acuse» no se desactiva mientras se genera el PDF de la subida (doble generación).
2. `EntregasClientePanel.vue:410`: si falla la subida, se cierra y se hace otra entrega antes de «Reintentar», el reintento usa el acuse nuevo.
3. `resumenDocumentos.test.js:100-104`: «cuenta como terminado» pasaría sin el cambio.
4. `DashboardPage.tarjetasEstado.test.js:177`: regex parcial de la lista de estados.
5. `AcuseEntregaCliente.vue:39`: periodo en crudo (`AAAA-MM`), como en `AcuseImprimir.vue`; `#ffffff` copiado.
6. `DireccionamientoPage.vue:22`: tooltip de «Actualizar» y subtítulo hablan solo de lo del contador.

## Prueba en navegador (orquestador, 2026-12-03)

Con el backend y frontend del usuario (3000/9000; los de `launch.json` cayeron en 3001/9001 y CORS no admite 9001). Cuentas `zz_test_recep67b` (recepcionista), `zz_test_conta67b` (contador) y dos documentos `COMPLETADO`.

- Recepcionista: `?tab=cliente` abre la pestaña; lista correcta; «Confirmar entrega» vacío marca los tres errores y enfoca el nombre; Esc con datos pregunta «¿Descartar los cambios?»; entrega con firmas al primer clic → acuse en pantalla y aviso «El acuse quedó guardado en la carpeta del cliente.». En la carpeta compartida (Y:) quedaron `acuse-entrega-ZZT-67B-1.pdf` y las dos firmas PNG en `{clave} {cliente}/12 DICIEMBRE/`; el PDF tiene datos, nombre de quien recoge y las dos firmas. Al cerrar, la fila sale de la lista.
- Desborde de la tabla 0 a 1440/1024/768/375/320. En 375 el diálogo va a pantalla completa con lienzos de 325 px.
- Contador: Direccionamiento → «Acceso denegado»; Dashboard muestra «Entregado al cliente» (sin botón de editar) y el otro «Completado» con editar.
- No probado: administrador y sistemas (sin contraseña de prueba; mismo permiso que recepcionista, cubierto por pruebas del backend), «Reintentar» con fallo forzado, pestaña del contador tras el cambio (solo cambió sangría; sus pruebas pasan).
- Detalles vistos: en 375 la pestaña «Por entregar al cliente» queda cortada con flechas de desplazamiento de `q-tabs`; la carpeta salió `ZZT6` porque la clave de prueba `ZZT67` no cabía en la columna (dato de prueba, no fallo); el PDF no lleva el folio al inicio porque su nombre ya lo contiene (`nombreConFolio`, como el acuse de recepción).
- Limpieza: 0 filas `zz_test_%` y carpeta de prueba borrada de Y:.
