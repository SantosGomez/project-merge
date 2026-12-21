# Rebanada 139 — Esqueleto del módulo Recursos Humanos (`rh`)

Riesgo: medio (catálogo de permisos, validación de roles por módulo y menú). Revisión: `reviewer`.
Aprobada por el usuario el 2026-12-21 (plan de RH: permisos, vacaciones, incapacidades y calendario de ausencias; esta es la 1 de 5).
Sin tablas nuevas, sin endpoints de negocio y sin despliegue.

## Criterios

1. **Catálogo** (`Backend/src/config/permisos.js` y su copia `Seguimiento-proyectos/src/utils/permisosCatalogo.js`, iguales): módulo
   `rh` con roles `rh` y `empleado` (rol propio en `usuario_modulos`, como documentos) y secciones con su nivel por omisión:
   `mis_solicitudes` {rh: edicion, empleado: edicion}, `aprobaciones` {rh: edicion}, `incapacidades` {rh: edicion},
   `calendario_ausencias` {rh: lectura, empleado: lectura}, `vacaciones_ajustes` {rh: edicion}.
2. **Quién recibe por excepción** (`ROLES_QUE_PUEDEN_RECIBIR`): `aprobaciones`, `incapacidades` y `vacaciones_ajustes` solo las puede
   recibir el rol `rh` (solo RH aprueba y gestiona; un empleado no las gana con una excepción). `mis_solicitudes` y
   `calendario_ausencias` no se restringen.
3. **El administrador** tiene `rh` siempre con rol `rh` (`MODULOS_POR_ROL`); si la tabla le da otro rol, gana la tabla. No se da
   `empleado` a las cuentas existentes: se asigna desde «Permisos» del directorio de Usuarios.
4. **Login y perfil** traen `rh` en `modulos` y `permisos`.
5. **`GET/PUT /ajustes/usuarios/:id/permisos`** aceptan `rh`: el PUT valida `rol` contra `['rh','empleado']` (o `null` para
   quitar el módulo; al administrador no se le quita) y las secciones contra el catálogo. Se generaliza `documentos` a
   `MODULOS_CON_ROL_PROPIO = ['documentos','rh']`.
6. **Frontend**: tarjeta «Recursos Humanos» en `/modulos` (icono `groups`, rol de la cuenta en la tarjeta), entrada `/rh` que
   redirige a la primera sección con acceso, una ruta por sección con `meta.seccion`, menú (dock y barra inferior del celular)
   con una opción por sección con acceso y «Cambiar de módulo» en el menú lateral del celular.
7. **Pantallas**: una página mínima por sección en `src/modulos/rh/pages/` (componente `SeccionPronto.vue`): `q-card` con
   «Esta sección estará disponible pronto.» y una frase de qué habrá ahí; colores de la paleta, responsiva (375).
8. **Diálogo «Permisos»**: pestaña de Recursos Humanos con «Tiene acceso» y «Rol en Recursos Humanos» (RH / Empleado); al dar acceso
   se propone `empleado`; chip «Recursos Humanos · Empleado» en el directorio.

## Reporte del implementer

Hecha el 2026-12-21, sin commit. Módulo `rh` con rol propio en `usuario_modulos` (`rh`, `empleado`); `MODULOS_CON_ROL_PROPIO` (`permisos.js`) generaliza la validación del rol en el PUT de permisos a documentos y rh. El administrador tiene `rh` por su rol. Sin tablas ni endpoints. Las secciones `aprobaciones`, `incapacidades` y `vacaciones_ajustes` solo las recibe el rol `rh` (un empleado no las gana ni con excepción guardada). Pantallas mínimas (`SeccionPronto.vue`) hasta las rebanadas 140 a 143.

Puertas: backend permisosCatalogo 16, permisosPorSeccion 41, loginUnico 8, unificacion 21 y `verificarPruebas.js` OK (1900 pruebas); frontend `node --test` 3595, lint y prettier limpios, build OK. Navegador con administrador y con contador `empleado` a ~833 px (375 px sin probar por limitación del panel). 0 filas `zz_test_%`.

Revisión (reviewer): APROBADO. Observación sin bloqueo: el PUT acepta guardar a un empleado una excepción en una sección de gestión; la lectura la ignora, así que no da acceso (mismo caso que `resumen` y `borradores` de documentos). Se puede rechazar con 400 en una rebanada posterior.

Pendiente: no hay alta masiva de `empleado`; se da acceso desde Ajustes → Usuarios → «Permisos» → Recursos Humanos.
