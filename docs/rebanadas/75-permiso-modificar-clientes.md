# Rebanada 75 — Permiso «Modificar clientes» por persona

Riesgo: medio (permisos y Ajustes). Revisión: `reviewer`.

## Decisiones del usuario (2026-12-07)

- **Por persona:** nadie lo tiene por omisión salvo quien ya edita hoy (administrador y sistemas). Se activa en
  Ajustes → Usuarios → «Permisos» a los **contadores y administrativos** que se elijan; otros roles no pueden recibirlo.
- **Dónde:** en Ajustes. Quien lo tenga ve el botón «Ajustes» en `/modulos` y dentro **solo la pestaña Clientes**
  (sin Usuarios ni nada más).
- **Qué:** solo los datos del cliente: razón social (`nombre`), clave, RFC, correo y teléfono. **Todos** los clientes
  del catálogo (no solo su cartera). Dar de alta, activar/desactivar y cambiar los contadores asignados sigue siendo
  de administrador y sistemas.

## Diseño

- Sección nueva en el catálogo `seguimiento` (rol general `usuarios.rol`): `clientes_ajustes`, etiqueta visible
  «Modificar clientes (Ajustes)». Plantilla: `administrador: 'edicion'`, `usuarios_de_sistema: 'edicion'`.
  `ROLES_QUE_PUEDEN_RECIBIR.seguimiento.clientes_ajustes = ['administrador', 'usuarios_de_sistema', 'contador',
  'administrativo']`. Cambiar el catálogo del backend y su copia del frontend (prueba de igualdad).
  La única excepción útil es `edicion` (no hay modo «solo lectura» de Ajustes para estos roles).
- Backend (`ajustesRoutes.js`):
  - `PATCH /ajustes/clientes/:id`: `requierePermiso('seguimiento', 'clientes_ajustes', 'edicion')` en lugar de
    `requireAdminOrSistema`. El alcance `propio` **no** se aplica aquí (decisión: todos los clientes). Si el cuerpo
    trae `activo` y la cuenta no es administrador ni `usuarios_de_sistema` → 403 con `buildError`.
  - `GET /ajustes/clientes` (y `GET /ajustes/contadores` si la vista los necesita para pintar la lista): abiertos a
    quien hoy pasa `requireAltaClientes` **o** tiene `edicion` en `clientes_ajustes`.
  - `POST /ajustes/clientes` y `PUT /ajustes/clientes/:id/contadores`: sin cambios.
  - Actualizar `autorizacionMatriz.test.js` con los roles nuevos de cada ruta.
- Frontend:
  - `utils/modulos.js`: `puedeAbrirAjustes` también es verdadero con `edicion` en `clientes_ajustes`
    (`nivelEn(session, 'seguimiento', 'clientes_ajustes')`); la ruta de Ajustes y su guardia lo respetan.
  - En Ajustes, para esa cuenta: solo la pestaña Clientes; botón «Editar» visible; ocultos «Nuevo cliente»,
    activar/desactivar y edición de contadores. El diálogo de edición no muestra controles de esos campos.
  - `PermisosUsuarioDialog.vue`: la sección nueva aparece con su etiqueta y solo se puede subir a contador y
    administrativo (igual que las otras secciones restringidas).
- Lo que no cambia: recepcionista (lista y alta como hoy), administrador y sistemas (todo como hoy).

## Criterios de aceptación

1. Contador sin la excepción: 403 en `PATCH /ajustes/clientes/:id` y no ve «Ajustes».
2. Contador y administrativo con la excepción: ven «Ajustes» → solo Clientes, editan los datos de cualquier cliente
   (200) y reciben 403 si envían `activo` o llaman a `PUT …/contadores` o `POST /ajustes/clientes`.
3. Un auxiliar o recepcionista no puede recibir la excepción (400 al guardar, como las demás restringidas).
4. Administrador y sistemas siguen editando todo; recepcionista sigue listando y dando de alta.
5. Puertas: backend `node --test --test-concurrency=1` por archivo + `verificarPruebas.js`; frontend `lint:check`,
   `prettier --check`, `build`, `node --test`; navegador con contador con y sin la excepción, administrativo y
   administrador (escritorio y 375 px).

## Reporte

- Hecho: sección `clientes_ajustes` («Modificar clientes (Ajustes)») en el catálogo `seguimiento` (backend y copia), con `ROLES_QUE_PUEDEN_RECIBIR`, nombre y plural «usuarios de sistema».
- Backend: `PATCH /ajustes/clientes/:id` usa `requierePermiso('seguimiento','clientes_ajustes','edicion')` (sin aplicar `req.alcance`: todos los clientes); `activo` de quien no es administrador/sistemas da 403. `GET /ajustes/clientes` y `/contadores` con `requireConsultaClientesAjustes` (alta o edición en la sección). `POST` y `PUT …/contadores` sin cambios. Etiqueta en `middlewares/permisos.js`.
- Frontend: `puedeAbrirAjustes(rol, sesion)`, `pestanasDeAjustes`, `puedeEditarDatosDeClientes` en `modulos.js`; `AjustesPage`, `AjustesClientes` (solo «Editar»), `ModulosPage`, guardia del router (`meta.ajustes`) y `permisosUsuario.js` (etiqueta y ayuda).
- Pruebas nuevas: `Backend/test/ajustesClientesPermiso.test.js` (14, en `MINIMOS`) y `test/permisoModificarClientes.test.js`. Se ajustaron pruebas de texto/inventario que fijaban el código anterior (`permisosSeguimiento`, `rolAdministrativo`, `ajustes`, `ajustesClientesCompleta`, `permisosSeguimientoVistas`, `selectorModulos`).
- Navegador: contador con la excepción (375/533 px y 1280 px): botón Ajustes, solo pestaña Clientes, solo «Editar»; contador sin ella: sin botón y `/ajustes` denegado; administrativo con ella: igual que el contador; sistemas: todo; diálogo «Permisos» muestra la sección.
