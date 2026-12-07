# Rebanada 74 — El rol Sistemas sin acceso a Recepción de documentos

Riesgo: medio (permisos). Revisión: `reviewer` (junto con la 75).

## Decisión del usuario (2026-12-07)

El rol de sistemas no tiene nada que hacer en Recepción de documentos: **sin acceso a ninguna sección**. Al elegir el
módulo en `/modulos` ve el aviso de «sin permiso» y no entra. Sigue administrando usuarios y clientes en Ajustes.

## Diseño

- `Backend/src/config/permisos.js` y su copia `Seguimiento-proyectos/src/utils/permisosCatalogo.js`: quitar
  `sistemas` de todas las secciones de `documentos` (recepcion, direccionamiento, dashboard, clientes, seguimiento).
  El rol `sistemas` sigue en `roles` del módulo (cuentas que ya lo tienen en `usuario_modulos` no fallan), pero su
  plantilla queda en `sin_acceso`.
- `Backend/src/modulos/documentos/logica/errores.mjs`: el oráculo `PERMISOS` debe seguir coincidiendo con el catálogo
  (regla de AGENTS.md: «nadie gana ni pierde acceso frente a esa tabla»): quitar `Sistemas` de las acciones y su
  comentario. Hacer la copia del frontend igual si existe.
- Comprobar que una cuenta `usuarios_de_sistema` con documentos/rol `sistemas` vea la tarjeta de documentos con el
  aviso de sin permiso (`src/utils/modulos.js`) y que las rutas `/doc/*` le den 403.
- Revisar la etiqueta y textos de ayuda del diálogo «Permisos» que digan que Sistemas puede lo mismo que el
  Administrador en documentos.
- No se borran filas de `usuario_modulos` ni se cambia el esquema.

## Criterios de aceptación

1. Una cuenta con rol `sistemas` en documentos: 403 en todas las rutas `/doc/*` de las cinco secciones.
2. En `/modulos` ve el aviso de sin permiso en Recepción de documentos y no entra.
3. Administrador, recepcionista, contador y practicante: sin cambios.
4. Las pruebas que daban acceso a sistemas se actualizan con el comportamiento nuevo (no se borran sin reemplazo).
5. Puertas completas de backend y frontend; navegador con una cuenta `zz_test_` de sistemas.

## Reporte

- Hecho: `sistemas` sin nivel en las cinco secciones de `documentos` (catálogo backend y copia del frontend) y fuera de las seis acciones de `PERMISOS` (`errores.mjs`). El rol sigue en `roles` del módulo. El backend ya derivaba el 403 del catálogo: no hubo que tocar rutas.
- Frontend: `tieneAccesoDocumentos(sesion)` en `utils/modulos.js` (módulo + alguna sección con acceso; sesión sin permisos de documentos cae al rol). `ModulosPage.vue` la usa: la tarjeta de Documentos queda apagada con el aviso de sin permiso.
- Pruebas: `errores.test.mjs` (Sistemas sin acceso a ninguna acción), `permisosCatalogo.test.js`, `permisosDocumentosRutas.test.js` (oráculo ajustado + prueba explícita de 403 en todas las rutas), `modulosUnion.test.js`, `selectorModulos.test.js`. Rojo: el catálogo daba `edicion` a sistemas y `tieneAccesoDocumentos` no existía.
- Navegador (escritorio y 375/533 px): cuenta `zz_test_` de sistemas con documentos/sistemas: tarjeta apagada, `/documentos` redirige a `/modulos`, Ajustes con Clientes y Usuarios completas.
- Sin cambios: `ROLES_SIN_ASIGNACION` de `estadosDocumento.mjs` (lógica de documentos, la rebanada no la menciona).
