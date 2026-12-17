# 121 — Ajustes: día límite de las obligaciones de Cumplimientos

- **Riesgo:** medio (sección de permisos nueva, endpoints nuevos y una pestaña nueva de Ajustes; no cambia la estructura de datos)
- **Implementa:** Claude
- **Estado:** implementada, aprobada por el `reviewer`, sin commit

## Historia

Como administrador, usuario de sistemas o contador autorizado, quiero cambiar desde Ajustes el día límite de cada obligación de Cumplimientos, para no pedir que se edite en la base cuando el despacho corrige un día.

## Decisiones (del usuario)

- Lo cambian administrador y usuarios de sistema (siempre, por su rol, sin excepciones guardadas) y **un contador en especial**, por excepción por persona.
- Sección de permisos nueva `obligaciones_ajustes` (módulo `seguimiento`), igual que `clientes_ajustes` (75): por omisión `{ administrador: 'edicion', usuarios_de_sistema: 'edicion' }`; en `ROLES_QUE_PUEDEN_RECIBIR` solo `['contador']`; etiqueta «Días límite de obligaciones (Ajustes)».
- Solo se edita el día: no se crean ni se borran obligaciones.
- Texto de ayuda visible: «Es el día del mes siguiente en que vence la obligación. Si cae en sábado o domingo se recorre al lunes. Vacío significa que la fecha se captura a mano. El cambio aplica a las celdas que se creen desde ahora; las que ya existen conservan su fecha.»

## Decisiones de la implementación

- `GET /ajustes/obligaciones` (`requierePermiso('seguimiento','obligaciones_ajustes','lectura')`) y `PATCH /ajustes/obligaciones/:id` con `{ dia_limite }` (`edicion`), en `routes/ajustesRoutes.js`. Los manejadores viven en `cumplimientoController.js` (`listarObligacionesConDia`, `cambiarDiaLimite`) y el SQL en `CumplimientoModel.js` (`listarObligacionesConDia`, `actualizarDiaLimite`): son lógica de obligaciones, aunque la ruta cuelga de `/ajustes`.
- El día es un entero JSON 1–31 o `null`; `'17'`, `1.5`, `true`, `0`, `32` o un cuerpo sin `dia_limite` dan 400 en tres partes. Id no numérico: 400. Obligación inexistente o inactiva: 404 (el `UPDATE` lleva `AND activo = 1`). Se registra `obligacion_dia_limite_cambiado` con `registrar`.
- Frontend: `components/AjustesObligaciones.vue` (`q-card` con `q-list`; por fila nombre, «Ahora: día N del mes siguiente» o «la fecha se captura a mano», `q-input` numérico «Día del mes siguiente» y «Guardar»). Bandera de reentrada `guardandoId`; el botón se deshabilita sin cambios; un día no válido muestra el error en el campo sin llamar al backend; errores del servidor, con `$q.notify` y el `mensaje` del backend. Servicio en `cumplimientosService.js` (`obtenerObligacionesConDia`, `cambiarDiaLimite`).
- `pestanasDeAjustes` devuelve ahora `{ clientes, usuarios, obligaciones }`; `obligaciones` es verdadero para administrador y sistemas (por su rol, aunque la sesión no traiga permisos) o con `edicion` en la sección. `puedeAbrirAjustes` también abre con ese permiso. Un contador con solo este permiso ve únicamente la pestaña «Obligaciones» (`?tab=obligaciones`); `AjustesPage.vue` elige la pestaña con la misma lógica de antes más la nueva. Con solo `lectura` la pestaña no se ofrece (no hay nada que hacer en ella), aunque el `GET` del backend sí la deja consultar.
- Catálogo duplicado en `Backend/src/config/permisos.js` y `Seguimiento-proyectos/src/utils/permisosCatalogo.js`; etiqueta en `middlewares/permisos.js` y nombre/ayuda en `permisosUsuario.js` (diálogo «Permisos»).
- Pruebas existentes actualizadas por la clave nueva: `permisosCatalogo.test.js` y `rolAdministrativo.test.js` (backend), `permisoModificarClientes.test.js` y `ajustes.test.js` (frontend; este último comprobaba el texto exacto del getter de la pestaña).

## Archivos

Backend: `src/config/permisos.js`, `src/middlewares/permisos.js`, `src/models/CumplimientoModel.js`, `src/controllers/cumplimientoController.js`, `src/routes/ajustesRoutes.js`, `soporte-pruebas/verificarPruebas.js` (mínimos). Pruebas: `test/ajustesObligaciones.test.js` (13, nuevo), `test/permisosCatalogo.test.js`, `test/autorizacionMatriz.test.js`, `test/rolAdministrativo.test.js`.

Frontend: `src/components/AjustesObligaciones.vue` (nuevo), `src/pages/AjustesPage.vue`, `src/utils/modulos.js`, `src/utils/permisosCatalogo.js`, `src/utils/permisosUsuario.js`, `src/services/cumplimientosService.js`. Pruebas: `test/obligacionesAjustes121.test.js` (nuevo), `test/permisoModificarClientes.test.js`, `test/ajustes.test.js`.

## Reporte de puertas

- Rojo inicial: backend, `ajustesObligaciones.test.js` fallaba por el aserto (la sección no existía: `perfil.permisos.seguimiento.obligaciones_ajustes` era `undefined`, y los demás casos no tenían ruta); frontend, 9 pruebas en rojo (catálogo, pestañas, servicio y componente inexistentes).
- Backend: `node soporte-pruebas/verificarPruebas.js` → 126 archivos, 1587 pruebas, 0 fallidas, RESULTADO: OK. Por archivo con `--test-concurrency=1`: `ajustesObligaciones` 13, `permisosCatalogo` 11, `autorizacionMatriz` 40, `rolAdministrativo` 10, `permisosSeguimiento` 30, `ajustesClientesPermiso` 18, todos en verde.
- Frontend: `node --test` 3294 pruebas, 0 fallidas; `npm run lint:check` y `npm run build` en verde; `npx prettier --check --end-of-line auto` en los archivos tocados, en verde.
- Navegador (3000/9000 en marcha, el backend ya servía la ruta nueva): con una cuenta `zz_test_` de administrador, la pestaña «Obligaciones» lista las 9 obligaciones; un 40 muestra el error del campo (con `novalidate` en el formulario, si no el navegador lo tapa con su propio aviso); 20 en DIOT se guardó (confirmado en la base) y se restauró a 17 por la misma pantalla; en 375 px no hay desborde horizontal. Con una cuenta `zz_test_` de contador con la excepción `edicion`, «Ajustes» se abre y solo aparece la pestaña «Obligaciones». No se probó con el dock de escritorio ni en tablet.
- 0 filas `zz_test_` al terminar; los días de las obligaciones quedaron como estaban.

## Revisión (`reviewer`)

Aprobada, sin bloqueantes. Menores: la prueba «no se guarda para un auxiliar…» acepta 200, 400 o 403 (la protección real es el aserto de 0 filas en `usuario_permisos`); falta un caso explícito para administrativo y recepcionista (los cubre `puedeRecibirSeccion`, genérico); el error del campo del día es una sola frase y no de tres partes.
