# 107 — Honorarios: sin acceso para contadores por omisión

- **Riesgo:** medio (cambia un permiso por rol y retira un modo de la API y de la vista)
- **Implementa:** Claude (Sonnet, `implementer`)
- **Estado:** hecha, pendiente de revisión y de comprobación en navegador.

## Historia

Como administrador, quiero que los contadores ya no vean la vista «Honorarios» por omisión, y dársela solo a la persona que yo decida (la contadora Brenda), para que el reparto de honorarios solo lo vean quienes lo llevan.

## Decisión del usuario

- Entran a Honorarios: administrador y administrativo **por su rol**, y cualquier contador al que se le dé la excepción `edicion` desde Ajustes → Usuarios → «Permisos» (esa excepción es un dato en `usuario_permisos`; no se creó en esta rebanada).
- El nivel `lectura` deja de tener efecto en Honorarios: el modo «solo tiempo» (el contador encargado de una fila la veía y solo capturaba `minutos_trabajo`) se retiró por completo.
- `honorarios` sigue en `ROLES_QUE_PUEDEN_RECIBIR` con `administrador`, `administrativo` y `contador`.

## Cambios

- Catálogo (`Backend/src/config/permisos.js` y su copia `Seguimiento-proyectos/src/utils/permisosCatalogo.js`): `honorarios: { administrador: 'edicion', administrativo: 'edicion' }`; el contador ya no tiene nivel por omisión.
- `honorarioRoutes.js`: todas las rutas piden `requierePermiso('seguimiento', 'honorarios', 'edicion')`. Un contador con una excepción `lectura` guardada recibe 403 (no se rechaza al guardarla: así funciona `clientes_ajustes` y ninguna ruta la usa).
- `honorarioController.js`: alcance siempre total; se quitaron `nivelEnHonorarios`, `esEdicion`, `ERROR_SIN_ACCESO`, `ERROR_SOLO_TIEMPO` y la rama de PATCH solo-minutos. Se conserva la columna y el campo `minutos_trabajo` (alta y edición del administrador).
- `HonorarioModel.js`: se quitó `esEncargadoDeAlguna` y la opción `encargadoId` de `listarDelMes` y `listarDelAnio`.
- `AuthController.js`: login y `/auth/perfil` ya no devuelven `honorarios_propios`.
- Frontend: se quitaron `honorariosPropios` (store, `authService`, `CLAVES_SESION`), `accionDeFila`, la opción `soloTiempo` de `cambiosDeHonorario`/`erroresDeHonorario`, el modo contador de `HonorarioFormDialog.vue` (prop, bloque de lectura, textos y CSS) y el botón «Capturar tiempo» de `HonorariosMes.vue`. `puedeVerHonorarios` ahora es «nivel edicion». El menú y la guardia de ruta no cambian de lugar.
- `verificarPruebas.js`: el mínimo de `honorarios.test.js` baja de 44 a 39 porque se retiraron pruebas del modo contador.

## Archivos tocados

Backend: `src/config/permisos.js`, `src/routes/honorarioRoutes.js`, `src/controllers/honorarioController.js`, `src/controllers/AuthController.js`, `src/models/HonorarioModel.js`, `soporte-pruebas/verificarPruebas.js`; pruebas `test/honorarios.test.js`, `autorizacionMatriz.test.js`, `permisosCatalogo.test.js`, `authRoutes.test.js`, `miPerfil.test.js`.

Frontend: `src/utils/permisosCatalogo.js`, `utils/honorarios.js`, `utils/modulos.js` (comentario), `router/index.js` (comentarios), `components/HonorarioFormDialog.vue`, `components/HonorariosMes.vue`, `pages/HonorariosPage.vue`, `services/api.js`, `services/authService.js`, `stores/session.js`; pruebas `honorariosVista`, `honorariosFormulario`, `honorariosAnio`, `authService`.

## Pruebas

Rojas primero (fallaban por el aserto antes del cambio): contador por omisión con 403 en GET (mes y año), listas del formulario, PATCH, POST y DELETE aunque sea encargado de una fila; excepción `lectura` sin acceso; contador con excepción `edicion` ve las filas de todos; `honorarios_propios` ausente en login y perfil; catálogo (`contador` sin acceso). Retiradas: las del modo contador (solo minutos, 404 de fila ajena, `honorarios_propios` true/false, alcance propio del año) y las de `accionDeFila`/`soloTiempo`/`honorariosPropios` del frontend, sustituidas por pruebas de que ya no existen.

## Reporte de puertas

Ver el resumen de la entrega del implementador.
