# 56e — Consolidar clientes repetidos y orden con el importador (producción)

- **Riesgo:** alto (toca datos reales de producción, índice único y el importador)
- **Implementa:** un agente de código (Sonnet o equivalente) con TDD; **revisa** otra instancia con un modelo grande (Opus o equivalente) que **no modifica nada**.
- **Estado:** aprobada por el usuario el 2026-11-27. Implementada; correcciones de la revisión del 2026-11-30 aplicadas (renombrado de casos y auditorías, orden rename/fusión, aprobación aparte para desactivar, herencia de clave/correo/teléfono y `COALESCE` de `usuario_id`). Pendiente: revisión independiente final. Depende de la fase 5 (publicación); producción sigue con status-conta.

## Historia

Como administrador del despacho, quiero que el catálogo de clientes no tenga nombres repetidos y que el importador de documentos no falle por eso, para poder publicar la unión sin perder datos ni bloquear la migración.

## Por qué existe

Tras las rebanadas 53–56d existe un catálogo único de clientes con `cliente_contador` y un índice único `uq_clientes_nombre`. En la base de **pruebas** (`delgrow_merge`) no hay repetidos y el índice se creó sin problema. En **producción** (`dca_documentos` + la base de status-conta) es probable que haya razones sociales repetidas (el importador de documentos las trae tal cual). Si el seed intenta crear `uq_clientes_nombre` con repetidos, falla; y si el importador inserta un nombre ya existente, da `ER_DUP_ENTRY` y cancela la importación entera.

## Criterios de aceptación

### A. Medir antes de tocar nada (solo lectura, con permiso del usuario)

1. Contar en producción (base real, con `DOCS_DB_*` apuntando a `dca_documentos`) cuántos grupos de nombres repetidos existen y cuántas filas por grupo, sin modificar datos.
2. Reportar el resultado al usuario antes de cualquier cambio. Si no hay repetidos, esta rebanada se reduce a verificar el orden del índice y el importador.

### B. Script de consolidación (vista previa, aprobación por grupo)

3. Crear un script (por ejemplo `Backend/src/utils/consolidarClientesRepetidos.js`) que:
   - detecte grupos de clientes con el mismo nombre normalizado (sin acentos ni mayúsculas, misma regla que `carteraClientes.js`),
   - proponga cuál se queda: el que tenga documentos, o clave, o sea el más antiguo (en ese orden),
   - mueva sus referencias (`cliente_contador`, casos por texto, auditorías, juntas, documentos) al cliente que se queda,
   - **no borre nada por sí solo**: muestre la propuesta y pida aprobación por grupo (o por lote con confirmación explícita).
4. Vista previa (por defecto, sin bandera) que solo imprime la propuesta sin escribir. Modo `--aplicar` que ejecuta con confirmación.
5. Idempotente: correrlo dos veces no cambia nada tras la primera.

### C. Orden entre el índice único y el importador

6. Resolver en `importarDocumentos.js` y/o en el seed (`migrarUnificacion`, `asegurarIndiceUnicoNombre`) el orden. **Decisión del usuario (2026-11-27): opción B** — ligar y consolidar dentro del importador; si el nombre normalizado ya existe, reutilizar ese `id` en vez de insertar. No se depende del orden en que el seed cree `uq_clientes_nombre`.
7. Tras la consolidación, `asegurarIndiceUnicoNombre` debe poder crear el índice sin error. Si aún hay repetidos, el seed debe avisar y no crear el índice (no fallar silenciosamente).

### D. Respaldo y verificación

8. Antes de aplicar en producción: respaldo de `db_datos` y del volumen `adjuntos` (fuera del proyecto, según `docs/seguridad-despliegue.md`).
9. Tras aplicar: `clientes` sin nombres repetidos, `uq_clientes_nombre` creado, importador idempotente (correr `importarDocumentos.js` dos veces no duplica ni falla), y las pruebas del backend siguen en verde en la base de prueba.
10. Verificar en navegador (producción o copia real) que Recepción, Clientes, Ajustes y «Mi perfil» siguen funcionando con los clientes consolidados.

## Archivos autorizados (tentativos)

- Backend: `src/utils/importarDocumentos.js`, `src/utils/seed.js` (`asegurarIndiceUnicoNombre`, `migrarUnificacion`), nuevo `src/utils/consolidarClientesRepetidos.js`, `src/models/ClienteModel.js` y `ClienteContadorModel.js` (solo lectura/movimiento de referencias si hace falta), `src/modulos/documentos/rutas/clientes.mjs` (sin cambios de lógica, solo si el importador lo requiere).
- Pruebas: nuevas en `Backend/test/` para el script de consolidación (vista previa, idempotencia, movimiento de referencias), y actualizar `unificacion.test.js` si cambia el importador.
- Documentación: `PLAN.md` (fase 5), `MEMORY.md` (solo el orquestador).

Fuera de esta lista, el implementer para y pregunta.

## Notas del orquestador

- **Fuente de verdad decidida por el usuario (2026-11-27):** la carpeta `##RECEPCION DE PAPELERIA_CLIENTES/` (raíz del proyecto). Contiene los únicos clientes que la empresa maneja hasta la fecha: `0001 ACME TRANSLOGISTICS SA DE CV`, `0019 BURGOS PLUS GASOLINERAS SA DE CV` y `0131 STAY FIT SA DE CV`. El prefijo numérico es de la carpeta, no parte del nombre.
- El usuario confirmó que son **los únicos clientes válidos**: las variantes repetidas se consolidan en esos nombres y el resto del catálogo se **desactiva** (`activo = 0`), sin borrar filas (no se pierden referencias).
- El prefijo de la carpeta se usa solo como pista; el nombre canónico es el texto sin el prefijo `NNNN `.
- Respaldos previos: `~/respaldos-seguimiento-proyectos/56e-2026-11-27.sql` (base de prueba `delgrow_merge`, fecha de hoy, antes de tocar código).
- Esta rebanada es de **producción** (fase 5 en pausa). La implementación queda en local; la ejecución sobre datos reales sigue pendiente de permiso para publicar.
- Requiere datos reales y permiso del usuario para contar repetidos y para aplicar la consolidación.
- Independiente de la 57 (`cliente_id` en casos/auditorías/juntas) y la 58 (firmas a disco). Si se hace la 57 después, el mapeo asistido de casos se simplifica porque ya habrá `cliente_id`.
- Trampas: el importador usa `createRequire`/ESM; `db.js` solo acepta parámetros primitivos (para `IN`/`VALUES` armar los `?` a mano); no usar heredocs para texto con barras invertidas; varios `.vue` en CRLF.
- Decisión pendiente con el usuario: opción A vs B del criterio 6, y si la consolidación se hace antes o después de importar en producción.

## Por confirmar con el usuario al aprobar

1. Que se cuente repetidos en producción en solo lectura antes de cualquier cambio.
2. Que el script pida aprobación por grupo (no automático).
3. Que se decida la opción A o B para el orden del índice/importador.
4. Que se respalde `db_datos` y el volumen `adjuntos` antes de aplicar.

---

## Reporte del implementer

1. Rebanada completada: el importador usa la opción B (si el nombre normalizado ya existe, liga las filas de origen al mismo id en vez de insertar) y hay un script `Backend/src/utils/consolidarClientesRepetidos.js` que hace vista previa por omisión, pide aprobación por grupo con `--aplicar`, fusiona variantes moviendo `cliente_contador`, `cartera_actividad`, `actividades_mes`, `registros_tiempo`, `documentos`, `cliente_doc_requeridos`, `casos.cliente` y `auditorias.Cliente`, y desactiva (sin borrar) los clientes ajenos. En `actividades_mes`, si choca la única `(cliente_id, tipo_id, mes)`, se colapsa el duplicado conservando el estado más avanzado (`hecha`). `limitarA` restringe el alcance a ids explícitos. No se ejecutó sobre datos reales.
2. Archivos modificados: `Backend/src/utils/importarDocumentos.js`, `Backend/soporte-pruebas/verificarPruebas.js` (mínimos: nuevo archivo 7, `unificacion.test.js` 20), `Backend/test/unificacion.test.js`; nuevos `Backend/src/utils/consolidarClientesRepetidos.js` y `Backend/test/consolidarClientesRepetidos.test.js`. `MEMORY.md` lo actualiza el orquestador.
3. Prueba en rojo y por qué falló: la prueba del importador falló con `2 !== 1` (insertaba dos veces el mismo nombre); la del script falló al cargar el módulo inexistente; la del choque de actividades falló con `pendiente !== hecha` (se perdía que la actividad ya estaba hecha). Las tres pasaron con el cambio.
4. Puertas (verde / rojo / no aplica): 13 archivos del backend tocados o relacionados corridos en serie con `--test-concurrency=1`, todos en verde; documentos `.mjs` 297/297; `verificarPruebas.js` 95 archivos, 1015 pruebas, 0 fallidas, RESULTADO OK. Base de prueba: `clientes` = 156, 156 activos, 0 filas `zz_test_%`. Navegador no aplica (no hay cambios de interfaz). `prettier --check` marca estos archivos backend, pero también los originales de `HEAD`; no se reformateó de golpe para no tocar código ajeno a la rebanada.
5. Decisiones no cubiertas: no se contaron repetidos en producción (el usuario dio la carpeta de papelería como fuente de verdad); la aplicación sobre datos reales y su comprobación en navegador quedan para la fase 5 con permiso explícito.
6. Para la memoria: opción B decidida; nombres canónicos de `##RECEPCION DE PAPELERIA_CLIENTES` (sin prefijo numérico) como únicos clientes válidos; variantes se fusionan y el resto se desactiva. Incidente: la primera versión de la prueba no limitó el alcance y desactivó los 156 clientes; se restauró `activo` desde el respaldo `56d-20261126.sql` (156/156 activos) y se agregó `limitarA` para que no vuelva a pasar.

## Veredicto del reviewer (vuelta 1)

VEREDICTO: PENDIENTE (rebanada de riesgo alto). Se lanzó el revisor independiente, pero el proveedor devolvió `Rate limit exceeded: free-models-per-day`; no es un hallazgo de código. Queda pendiente relanzarlo cuando haya crédito. La revisión local de lectura sí comprobó el alcance, la transacción, los mínimos y el no borrado de ajenos.
## Revisión del 2026-11-30 (dos pasadas de solo lectura) y correcciones

- **Corregido:** casos, auditorías y juntas del conservado al renombrarlo; orden rename tras fusionar; aprobación aparte (escribiendo el número) para desactivar; guarda `limitarA`/`--todo-el-catalogo` y `faltantes`/`--permitir-faltantes`; fusión de repetidos entre ajenos; choque de contadores en `cartera_actividad` (aborta); herencia de clave/correo/teléfono/RFC; `COALESCE` de `usuario_id`; `asignado_en` más antiguo; plan revalidado con `FOR UPDATE` dentro de la transacción; `unificacion_mapa` remapeado a `ligado`; bitácora (`consolidar_clientes_*`); una sola interfaz de lectura; el importador no copia una clave ya usada por otro cliente.
- **Verificado leyendo `almacenamiento.mjs`:** renombrar un cliente no rompe los adjuntos (la carpeta existente se reutiliza y la ruta se guarda en `documentos`).
- **Límites que se conservan:** los casos y auditorías se ligan por texto, así que un caso con un nombre que no sea exactamente el de alguna fila (salvo mayúsculas) no se actualiza; `normalizarRazonSocial` ignora el tipo de sociedad; la aserción de `auditorias` no tiene prueba propia.
- **Pendiente para producción (fase 5):** respaldo de `db_datos` y de `adjuntos` con prueba de restauración, vista previa guardada y revisada con los repetidos de todo el catálogo, ensayo en una copia restaurada, orden fijado entre consolidar e importar, y comprobación en navegador. Criterios A, C7 (índice) y D siguen sin cumplir hasta entonces.
