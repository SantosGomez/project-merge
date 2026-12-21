# Rebanada 142 — Incapacidades: alta, edición y listado por RH

Riesgo: medio (tabla nueva, traslape bajo concurrencia, datos de salud). Revisión: `reviewer`.
Aprobada por el usuario el 2026-12-21 (4 de 5 del módulo de Recursos Humanos), incluida la tabla nueva `rh_incapacidades`.
Quedan fuera: calendario de ausencias (143), borrar incapacidades y cualquier flujo de aprobación.

## Alcance

Solo RH (rol `rh` del módulo y administrador) registra, edita y consulta incapacidades. Es un **registro**, sin aprobación. El empleado no ve la sección
(`incapacidades` es solo del rol `rh`). No toca vacaciones ni permisos y no crea avisos. Los días de una incapacidad son **naturales** (inicio a fin, ambos
incluidos) y se calculan, no se guardan. El tipo y las observaciones son datos de salud: nunca van a avisos, bitácora ni logs.

## Criterios

1. **Estructura** (`migrarRh()`, repetible, sin DROP/ALTER destructivo): `rh_incapacidades` (id, usuario_id FK CASCADE, tipo ENUM
   `enfermedad_general`/`riesgo_trabajo`/`maternidad`, fecha_inicio, fecha_fin, folio VARCHAR(30) NULL, observaciones VARCHAR(500) NULL,
   registrado_por FK SET NULL, creado_en, actualizado_en; índices `(usuario_id, fecha_inicio)` y `(fecha_inicio)`).
2. **Lógica pura** `Backend/src/utils/rhIncapacidades.js` (validación y días naturales) con `Backend/test/rhIncapacidadesLogica.test.js`: tipo válido, fechas
   reales con fin ≥ inicio, máximo 365 días, inicio no más de 1 año atrás y fin no más de 1 año adelante, folio opcional (letras, números y guiones, hasta 30),
   observaciones hasta 500.
3. **API** (`/rh/incapacidades`, sección `incapacidades`):
   - `GET /` (lectura): lista con persona, tipo, fechas, días, folio, observaciones y quién registró; más recientes primero; filtros `usuario_id` y `anio`.
   - `GET /personas` (lectura): cuentas con acceso al módulo y administradores (misma consulta que `GET /rh/vacaciones/empleados`).
   - `POST /` (edición): valida persona con acceso al módulo; 409 si se traslapa con otra incapacidad de la misma persona (transacción con `FOR UPDATE` de la
     cuenta; dos POST iguales simultáneos: uno 201 y otro 409).
   - `PATCH /:id` (edición): corrige tipo, fechas, folio y observaciones (no la persona); mismas validaciones y traslape sin contar la propia; 404 si no existe.
   - Sin DELETE. Bitácora `rh_incapacidad_registrada` / `rh_incapacidad_actualizada` sin tipo ni observaciones.
   - Rutas en `autorizacionMatriz.test.js`; los archivos de prueba nuevos en `MINIMOS`.
4. **Frontend**: `src/modulos/rh/logica/incapacidades.js` (con prueba), servicio en `rhService.js`, `IncapacidadesPage.vue` real (tabla con filtros por persona y
   año, «Registrar incapacidad» solo con edición, editar con icono) y `IncapacidadDialog.vue` (alta y edición, «Son N días» en vivo). Aviso visible: «Las
   incapacidades son datos de salud: solo las ve el personal de RH.». Recarga en silencio en `visibilitychange`. Calendario sigue «pronto».
5. **Pruebas del frontend**: `test/rhIncapacidades142.test.js`; `rhModulo.test.js`, `rhSolicitudes140.test.js` y `rhVacaciones141.test.js` ya no exigen
   `SeccionPronto` en Incapacidades (siguen exigiéndolo en Calendario).

## Reporte del implementer

Hecha el 2026-12-21, sin commit.

Rojo: `rhIncapacidadesLogica.test.js` no cargaba (`utils/rhIncapacidades` no existía); `rhIncapacidades.test.js` fallaba por la tabla y rutas inexistentes;
`rhIncapacidades142.test.js` por `logica/incapacidades.js`, el servicio y los componentes inexistentes.

Puertas: backend `rhIncapacidadesLogica` 11, `rhIncapacidades` 24, `rhSolicitudes` 29, `rhVacaciones` 24, `autorizacionMatriz` 40 en verde; `verificarPruebas.js` OK
(2024 pruebas, 0 fallidas). Frontend `node --test` 3659 en verde, eslint, prettier y `lint:check` limpios, `npm run build` OK. Navegador real: RH `zz_test_` registra,
edita (cambia el tipo) y filtra por año; un empleado `zz_test_` ve «Acceso denegado» y sin la opción en el menú; sin desborde a 1440, 1024, 768, 375 y 320 px
(se corrigió un desborde de 34 px a 375 moviendo el tipo bajo el nombre y de 1 px a 320). 0 filas `zz_test_%` al final.

Decisiones: `CONDICION_ACCESO_RH` se extrajo en `RhModel.js` y la usan vacaciones e incapacidades; modelo y controlador nuevos (`RhIncapacidadModel.js`,
`rhIncapacidadesController.js`). El filtro por año trae las que tocan ese año aunque crucen de uno a otro.

## Cierre (orquestador)

Revisión (reviewer): APROBADO, sin hallazgos. Puertas: backend rhIncapacidadesLogica 11, rhIncapacidades 24, rhVacaciones 24, rhSolicitudes 29, autorizacionMatriz 40 y verificarPruebas OK (2024 pruebas); frontend `node --test` 3659, eslint y prettier limpios; build y navegador (1440 a 320 px) por el implementer; 0 filas `zz_test_%`.

Observación (sin bloquear): el límite de ±1 año de hoy también se aplica al PATCH, así que una incapacidad de hace más de un año ya no se puede corregir (por ejemplo, para agregar el folio). Si se quiere permitir, acotar el límite solo al alta; decidirlo con el usuario.
