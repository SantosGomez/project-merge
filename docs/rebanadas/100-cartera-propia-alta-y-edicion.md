# Rebanada 100 — Alta y edición de clientes desde «Mi perfil» (cartera propia)

Riesgo: alto (escritura sobre el catálogo compartido con Documentos, permisos nuevos). Revisión: `reviewer`.
Estado: **aprobada e implementada (2026-12-09); falta la revisión y la prueba en navegador.**

## Punto de partida (lo que ya existe)

- «Mi perfil» ya tiene la cartera propia (`MisClientes.vue`, `VincularClientesDialog.vue`): el contador o auxiliar **vincula**
  clientes del catálogo y **quita su propio vínculo** (`GET /clientes/mi-cartera`, `GET /clientes/catalogo`,
  `POST /clientes/vinculos`, `DELETE /clientes/vinculos/:id`; middleware `requireLlevaClientes`). Rebanadas 08, 56b y 56d.
- La 56b/56d **decidió que el contador no crea ni modifica clientes**; esta rebanada cambia esa decisión a petición del
  usuario (2026-12-09) y la acota.
- Hoy un contador o auxiliar solo puede crear un cliente **provisional** (solo nombre, sin clave) desde los formularios de
  casos, auditorías y juntas (`POST /clientes/provisional`); administración lo completa después.
- `clientes_ajustes` (rebanada 75) edita los datos de **todos** los clientes desde Ajustes, sin alcance propio. No se
  toca: esta rebanada es otra sección, con alcance a la cartera.
- Duplicados: hoy el catálogo rechaza **nombre** repetido (`NOMBRE_REPETIDO`) y **clave** repetida (`CLAVE_REPETIDA`).
  **No hay validación de RFC repetido.**

## Decisiones del usuario (2026-12-09)

- **Clave:** la captura el contador al dar de alta; el sistema valida que no se repita. Una vez creada, solo la cambia el
  administrador (las carpetas de adjuntos usan `{clave} {razón social}`).
- **Auxiliar:** solo edita; no da de alta. Edita la cartera del contador al que apoya.
- **Campos editables:** nombre (razón social), RFC, correo y teléfono. No se tocan clave, estado ni contador asignado.
- **Acceso:** permiso por persona, apagado por omisión; lo activa el administrador en Ajustes → Usuarios → «Permisos».
- **Duplicados:** RFC repetido se rechaza con mensaje de tres partes que contiene «ya existe».

## Diseño

- Sección nueva `cartera_clientes` en el catálogo `seguimiento` (etiqueta visible «Modificar mi cartera de clientes»).
  Plantilla de rol: sin nivel para todos. `ROLES_QUE_PUEDEN_RECIBIR.seguimiento.cartera_clientes = ['contador', 'auxiliar']`.
  Cambiar `Backend/src/config/permisos.js` y su copia `permisosCatalogo.js` (prueba de igualdad) y la etiqueta en
  `middlewares/permisos.js`. La única excepción útil es `edicion`.
- Reglas de rol detrás del permiso (no lo sustituyen):
  - **Contador con `edicion`:** da de alta y edita clientes de su cartera (`cliente_contador`).
  - **Auxiliar con `edicion`:** solo edita los de la cartera del contador al que apoya (`contador_auxiliar`) o la suya;
    `POST` → 403.
- Backend (`clienteRoutes.js`, `ClienteController.js`, `ClienteModel.js`):
  - `POST /clientes/propio`: `{ clave, nombre, rfc?, email?, telefono? }`. Reutiliza `crearEnCatalogo` con
    `contadores = [quien crea]` (queda en su cartera). Valida formato como el alta de Ajustes y RFC repetido.
  - `PATCH /clientes/propio/:id`: solo `nombre`, `rfc`, `email`, `telefono`. Si el cuerpo trae `clave`, `activo` o
    `contadores` → 400 con `buildError`. 404 si el cliente no está en la cartera alcanzable (no se revela si existe).
  - Validación de RFC repetido **en código** (consulta), ignorando vacíos y excluyendo el propio cliente. **No** se crea
    índice único: hay datos existentes por consolidar (56e).
  - Bitácora: `cliente_creado_propio` y `cliente_editado_propio` (ids, nunca datos del cliente).
  - Rutas nuevas en `autorizacionMatriz.test.js`.
- Frontend:
  - `MisClientes.vue`: botón «Nuevo cliente» (solo contador con `edicion`) y «Editar» por fila (contador y auxiliar con
    `edicion`), con diálogo nuevo `ClienteCarteraDialog.vue` que sigue las convenciones de formularios en diálogo
    (`hayDatosSinGuardar`, `:persistent`, `@shake`, `erroresCampo` + `enfocarPrimerError`, `label for`).
    Clave solo se captura al crear; al editar se muestra de solo lectura. Sin tooltips en botones con etiqueta.
  - `nivelEn(session, 'seguimiento', 'cartera_clientes')`; `PermisosUsuarioDialog.vue` muestra la sección con su ayuda
    y solo la deja subir a contador y auxiliar.
  - Vista responsiva (375 px).
- Lo que no cambia: vincular/quitar, clientes provisionales, `clientes_ajustes`, Ajustes, Documentos.

## Puntos por decidir al aprobar (hallazgos de la revisión)

1. **Provisionales:** si un contador crea un cliente con clave desde aquí, ¿nace completo (`provisional = 0`)? Propuesta: sí.
   Y si edita uno provisional de su cartera y le pone clave, ¿deja de ser provisional? Propuesta: no se mezcla; el
   provisional lo sigue completando administración.
2. **Auxiliar:** ¿«edita la cartera del contador» incluye clientes que el contador tiene vinculados aunque el auxiliar no?
   Propuesta: sí, es la misma regla que ya usa para elegir clientes (`condicionDeElegibles`).
3. **Clientes con varios contadores:** editar el nombre/RFC afecta a todos los contadores del cliente y a Documentos.
   Propuesta: permitirlo y avisarlo en el diálogo («Este cliente lo llevan otros contadores»).

## Criterios de aceptación

1. Contador con la excepción: `POST /clientes/propio` crea el cliente con clave, queda en su cartera y aparece en «Mi
   perfil» (201). Sin la excepción: 403.
2. Clave o RFC repetidos → 400 con «ya existe»; nombre repetido igual que hoy.
3. Contador con la excepción edita nombre, RFC, correo y teléfono de un cliente de su cartera (200); de uno ajeno → 404.
4. `PATCH` con `clave`, `activo` o `contadores` → 400; la clave no cambia.
5. Auxiliar con la excepción: ve en «Mi cartera de clientes» (`mi-cartera?detalle=1`, marca `es_de_mi_contador`) los clientes de la cartera de su contador solo con «Editar» (sin «Quitar»), los edita (200), `POST` → 403, ajenos → 404.
6. Auxiliar o contador sin la excepción: 403 en ambas rutas y sin botones en pantalla.
7. Administrador y sistemas conservan Ajustes como hoy; la sección no se les puede guardar (400).
8. Documentos ve el cliente creado/editado (mismo catálogo).
9. Puertas: backend `node --test --test-concurrency=1` por archivo + `verificarPruebas.js` (datos `zz_test_`, 0 filas
   al terminar); frontend `lint:check`, `prettier --check`, `build`, `node --test`; navegador con contador con y sin la
   excepción y auxiliar (escritorio y 375 px).

## Archivos que se tocarían (a confirmar)

Backend: `config/permisos.js`, `middlewares/permisos.js`, `routes/clienteRoutes.js`, `controllers/ClienteController.js`,
`models/ClienteModel.js`, pruebas nuevas en `Backend/test` (+ `MINIMOS`) y `autorizacionMatriz.test.js`.
Frontend: `utils/permisosCatalogo.js`, `components/MisClientes.vue`, `components/ClienteCarteraDialog.vue` (nuevo),
`components/PermisosUsuarioDialog.vue` / `utils/permisosUsuario.js`, `services/carteraService.js`.

## Reporte

Implementada (pendiente de revisión y de la comprobación en navegador). Decisiones aprobadas: (1) el cliente creado desde
aquí nace completo y editar un provisional no lo deja de ser; (2) el auxiliar edita la cartera de su contador o la suya
(`condicionDeElegibles`); (3) se permite editar clientes con varios contadores y el diálogo avisa.

**Backend:** sección `cartera_clientes` (`config/permisos.js`, etiqueta en `middlewares/permisos.js`);
`POST /clientes/propio` y `PATCH /clientes/propio/:id` (`requierePermiso('seguimiento','cartera_clientes','edicion')`, rol
en el controlador: alta solo contador, edición contador y auxiliar); `ClienteModel.crearEnCartera`, `actualizarDeCartera` y
`exigirRfcLibre` (RFC repetido validado en código, sin índice); `GET /clientes/mi-cartera?detalle=1` agrega `rfc`, `email`,
`telefono`, `provisional` y `otros_contadores` (sin `detalle` el contrato no cambia). Clave y RFC repetidos → 400 «ya
existe»; nombre repetido → 409. Bitácora `cliente_creado_propio` / `cliente_editado_propio` (solo ids y nombres de campo).
Pruebas: `Backend/test/carteraPropiaClientes.test.js` (29, en `MINIMOS`); filas nuevas en `autorizacionMatriz.test.js`
(roles `[]`: nadie la tiene por omisión); se completaron `permisosCatalogo.test.js` (tabla esperada + prueba nueva) y
`rolAdministrativo.test.js` (nivel de la sección nueva), sin relajar ningún aserto.

**Frontend:** copia del catálogo y `permisosUsuario.js`; `puedeDarDeAltaClientesPropios` / `puedeEditarClientesPropios`
(`utils/modulos.js`); `carteraService` (`crearClientePropio`, `editarClientePropio`, `listarMiCartera({ detalle })`);
`ClienteCarteraDialog.vue` (nuevo); botones «Nuevo cliente» y «Editar» en «Mi cartera de clientes» de
`pages/ContadorAuxiliaresPage.vue` (Mi perfil). Pruebas: `test/carteraAltaEdicion100.test.js` (13).

**Desviación del diseño:** el documento y el encargo nombran `MisClientes.vue`, pero esa tarjeta es «Mis clientes» de «Mis
actividades» (lista `GET /clientes`, tras `requireModuloActividades`, cerrada en producción) y dice que los datos los cambia
administración; la cartera de «Mi perfil» vive en `ContadorAuxiliaresPage.vue`. Los botones se pusieron ahí.

**Corrección del reviewer:** con `?detalle=1` y solo para el auxiliar con `edicion`, `listarCartera` suma los clientes
del contador al que apoya (`condicionDeElegibles`) con `es_de_mi_contador` (true si el vínculo no es suyo); la pantalla les
pone «Cliente de tu contador» y solo «Editar». Sin `detalle`, sin permiso o para el contador nada cambia.

**Pendientes / límites:** Los RFC genéricos (`XAXX010101000`, `XEXX010101000`) se rechazan
como repetidos igual que cualquier otro. La comprobación en navegador queda para el reviewer.
