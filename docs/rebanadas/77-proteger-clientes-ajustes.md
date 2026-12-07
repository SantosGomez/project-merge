# Rebanada 77 — «Modificar clientes» no se le quita a administrador ni a sistemas

Riesgo: bajo-medio (permisos). Revisión: `reviewer` (junto con la 76).

## Problema (hallazgo del reviewer de la 75)

`ROLES_QUE_PUEDEN_RECIBIR.seguimiento.clientes_ajustes` incluye `administrador` y `usuarios_de_sistema`, así que desde
«Permisos» se les puede bajar la sección a `sin_acceso`. Pierden el `PATCH /ajustes/clientes/:id` (incluido
activar/desactivar) pero la pantalla les sigue mostrando «Editar» y «Activar/Desactivar» (van por rol) → 403.

## Decisión del usuario (2026-12-07)

La excepción de `clientes_ajustes` solo se puede guardar para **contador y administrativo**. A administrador y
sistemas nunca se les quita (siempre tienen el nivel de su rol, `edicion`).

## Diseño

- `ROLES_QUE_PUEDEN_RECIBIR.seguimiento.clientes_ajustes = ['contador', 'administrativo']` en el catálogo del backend
  y su copia del frontend. Verificar que con eso: guardar una excepción para administrador o sistemas da 400 (como las
  otras restringidas) y que una fila vieja guardada se ignora (`construirDetalle`), de modo que conservan `edicion`.
  Si el mecanismo actual no deja intacto el nivel por rol de quien no puede recibir, detenerse y avisar.
- `PermisosUsuarioDialog.vue`: para administrador y sistemas la sección se ve fija (sin poder cambiarla), con el
  texto de ayuda que ya usan las secciones restringidas.
- Mensaje de error con `quienesPuedenRecibir` («contadores y administrativos»).

## Criterios de aceptación

1. `PUT /ajustes/usuarios/:id/permisos` con `clientes_ajustes` para un administrador o sistemas → 400.
2. Una fila `sin_acceso` guardada a mano para un administrador no le quita el PATCH (sigue en 200).
3. Contador y administrativo: sin cambios respecto a la 75.
4. Puertas de backend y frontend; navegador con el diálogo «Permisos» de un administrador y de un contador.

## Reporte

- `ROLES_QUE_PUEDEN_RECIBIR.seguimiento.clientes_ajustes = ['contador', 'administrativo']` en `Backend/src/config/permisos.js` y en la copia `permisosCatalogo.js`. Con eso `construirDetalle` ya ignora una fila vieja (administrador y sistemas conservan `edicion`; probado con una fila `sin_acceso` insertada a mano: PATCH 200 y perfil en `edicion`).
- Desviación necesaria: `PermisosController.guardarPermisos` dejaba pasar `sin_acceso` para cualquier sección restringida (`nivel !== 'sin_acceso'`), así que seguía pudiendo guardarse la fila que quita el acceso. Ahora rechaza (400) todo nivel distinto del que da el rol a quien no puede recibir la sección; con las demás secciones restringidas no cambia nada (su nivel por rol ya era `sin_acceso`). Enviar `edicion` a un administrador se acepta como no-op (es su nivel; borra cualquier fila vieja).
- `opcionesDeNivel` (`permisosUsuario.js`): para quien no puede recibir la sección, la única opción activa es ahora el nivel de su rol (antes siempre «Sin acceso»; igual resultado en las secciones anteriores). `PermisosUsuarioDialog.vue` no cambió: usa ese helper y la nota existente «Esta sección solo la pueden tener contadores y administrativos.».
- Pruebas actualizadas/nuevas: `permisosCatalogo.test.js`, `ajustesClientesPermiso.test.js` (+2; `MINIMOS` 14 → 16) y `Seguimiento-proyectos/test/permisoModificarClientes.test.js`. En rojo antes del cambio (400 esperado y llegaba 200; PATCH 403 con la fila vieja).
- Navegador (9000/3000, cuentas `zz_test_` eliminadas después): diálogo «Permisos» de un administrador: sección fija en «Puede editar» (Sin acceso y Solo lectura deshabilitados) con la nota; de un contador: las tres opciones activas.
