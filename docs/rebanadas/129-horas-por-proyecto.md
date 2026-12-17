# 129 — Horas por proyecto especial

- **Riesgo:** alto (cambia `registros_tiempo`, que usan el cronómetro y los informes personales)
- **Implementa:** Claude (`implementer`, sonnet)
- **Revisa:** Claude (`reviewer`, opus)
- **Estado:** propuesta; el usuario pidió seguir con las demás rebanadas tras la 128 (2026-12-16), sin commit ni push

## Historia

Como contador o auxiliar, quiero iniciar el cronómetro (o agregar tiempo a mano) en un proyecto especial, para que mis horas queden ligadas a ese proyecto.

## Criterios de aceptación

1. **Esquema (repetible, sin borrar datos):** `registros_tiempo` gana `proyecto_id INT NULL` (FK a `proyectos`, `ON DELETE RESTRICT`, índice por `(proyecto_id, mes)`), y `cliente_id` y `tipo_id` pasan a aceptar `NULL`. Un bloque es **de un renglón** (cliente y tipo, `proyecto_id` NULL) **o de un proyecto** (`proyecto_id` puesto, cliente y tipo NULL). Nunca mezcla: el modelo lo exige (400) y las filas existentes quedan intactas.
2. **Cronómetro:** `POST /tiempo/iniciar` y `POST /tiempo/manual` aceptan `{ proyecto_id, mes }` en lugar de `{ cliente_id, tipo_id, mes }`. Solo proyectos `activo`; uno `en_pausa` o `terminado` da 400 en tres partes. Se conserva «un cronómetro a la vez por usuario»: iniciar uno de proyecto detiene el que estuviera en marcha (de renglón o de proyecto) y avisa cuál. `cobrable` de un bloque de proyecto es 0.
3. **Lectura:** `GET /tiempo/activo` y `GET /tiempo` devuelven también `proyecto_id` y `proyecto_nombre`; `GET /tiempo?proyecto_id=&mes=` lista los bloques propios de ese proyecto. Nuevo `GET /tiempo/proyectos?mes=` (solo `contador` y `auxiliar`) → proyectos activos `{ id, nombre, cliente_nombre, minutos }` con los minutos propios del mes. No requiere la sección `proyectos`: un contador o auxiliar puede registrar horas aunque no vea la pantalla de proyectos.
4. **Borrar y detener** siguen siendo solo de lo propio (lo ajeno, 404). Un proyecto con bloques no se puede borrar (ya no existe `DELETE`).
5. **Pantalla:** en «Mis actividades» (vista de lista del mes) una tarjeta «Proyectos especiales» con los proyectos activos, el tiempo propio del mes y «Iniciar»/«Detener»; el diálogo «Tiempo registrado» sirve también para proyectos (bloques, agregar a mano, borrar con confirmación). El aviso fijo del cronómetro en marcha muestra el nombre del proyecto en lugar de cliente y tipo. Sin proyectos activos, la tarjeta no se muestra.
6. **Informes personales (rebanada 16):** `GET /informes/tiempo` sigue funcionando con bloques de proyecto (LEFT JOIN): en «Horas por cliente» salen como «Proyectos especiales (sin cliente)» y en «Horas por tipo» como «Proyecto: {nombre}»; el detalle y el CSV muestran el proyecto y dejan cliente y tipo en «—». Los totales cuadran con la suma de bloques (prueba contra SQL independiente).
7. Convenciones del proyecto (español, en tú, Quasar, paleta `dg-*`, responsivo 375/320, accesibilidad, recarga silenciosa).
8. Pruebas nuevas en `MINIMOS`; `verificarPruebas.js` en verde; las pruebas existentes de tiempo e informes siguen verdes sin relajar ningún aserto.

## Archivos autorizados

Backend (`Backend/`):
- `src/utils/seed.js` (solo la migración de `registros_tiempo`), `src/middlewares/permisos.js` ya tiene la etiqueta; no tocar más
- `src/models/RegistroTiempoModel.js`, `src/controllers/RegistroTiempoController.js`, `src/routes/tiempoRoutes.js`
- `src/models/InformeTiempoModel.js` (y su controlador solo si hace falta)
- `test/registrosTiempo.test.js`, `test/informesTiempo.test.js`, `test/tiempoProyectos.test.js` (nuevo), `test/autorizacionMatriz.test.js` (rutas nuevas)
- `soporte-pruebas/verificarPruebas.js` (solo `MINIMOS`), `soporte-pruebas/bd.js` (limpiar `proyectos` y bloques de prueba si hace falta)

Frontend (`Seguimiento-proyectos/`):
- `src/components/MisActividades.vue`, `CronometroActivo.vue`, `TiempoRegistradoDialog.vue`, `InformesActividades.vue`, `ListaDelMes.vue`
- `src/components/ProyectosTiempo.vue` (nuevo, la tarjeta)
- `src/services/tiempoService.js`, `src/stores/cronometro.js`, `src/utils/informes.js`, `src/utils/actividades.js`
- `test/` de tiempo, cronómetro e informes, y `test/proyectosTiempo.test.js` (nuevo)

Fuera de esta lista, el implementer para y pregunta.

## Notas del orquestador

- **No entra:** informe de gerencia (130), cambiar el proyecto de un bloque ya guardado, tarifas e importes, editar la hora de un bloque.
- La 128 cerró con un fallo de margen (`padding: 16px` en `ProyectosPage.vue`) y la etiqueta del 403 de `proyectos`; ya están corregidos (sin commit).
- Trampa: `registros_tiempo` se comparte con el cronómetro real; el `ALTER` debe ser repetible (`MODIFY ... NULL` es idempotente) y nunca destructivo. Respaldar antes de publicar en producción.
- PROHIBIDO en pruebas el DDL destructivo; cuentas `zz_test_`; 0 filas `zz_test_%` al terminar; pruebas con el directorio de trabajo en `Backend/` (base `delgrow_merge`).

---

## Reporte del implementer

1. Rebanada completada: sí, completa (criterios 1 a 8).
2. Archivos modificados:
   - Backend: `src/utils/seed.js` (`migrarProyectoEnRegistrosTiempo` + su llamada tras `migrarProyectos`), `src/models/RegistroTiempoModel.js`, `src/controllers/RegistroTiempoController.js`, `src/routes/tiempoRoutes.js` (`GET /tiempo/proyectos`), `src/models/InformeTiempoModel.js`, `src/controllers/InformeTiempoController.js`, `test/tiempoProyectos.test.js` (nuevo, 13), `test/registrosTiempo.test.js`, `test/informesTiempo.test.js` (+1), `test/autorizacionMatriz.test.js`, `soporte-pruebas/verificarPruebas.js` (`MINIMOS`). `bd.js` no se tocó.
   - Frontend: `src/components/ProyectosTiempo.vue` (nuevo), `ListaDelMes.vue`, `CronometroActivo.vue`, `TiempoRegistradoDialog.vue`, `InformesActividades.vue`, `src/services/tiempoService.js`, `src/stores/cronometro.js`, `src/utils/actividades.js`, `src/utils/informes.js`, `test/proyectosTiempo.test.js` (nuevo, 24), `test/informesActividades.test.js`. `MisActividades.vue` no hizo falta tocarlo.
3. Prueba en rojo y por qué falló: `tiempoProyectos.test.js` antes del código: el `before` fallaba (no existía `proyecto_id`) y la corrida se colgaba; con solo el esquema, 10 de 13 fallaban por aserto (404 en `/tiempo/iniciar` con `proyecto_id`, `/tiempo/manual`, `/tiempo/proyectos`). `informesTiempo` (bloque de proyecto): el total daba 30 en lugar de 155 (el JOIN descartaba los bloques de proyecto). Frontend: 21 de 24 en rojo (`listarProyectos`, `esDeProyecto`, `datosDeBloque` y los textos de los componentes no existían).
4. Puertas: backend, por archivo con `--test-concurrency=1`: tiempoProyectos 13/13, registrosTiempo 13/13, informesTiempo 15/15, autorizacionMatriz 40/40, proyectos 30/30, permisosCatalogo 12/12, jornadas 14/14; `verificarPruebas.js` OK (132 archivos, 1707 pruebas, 0 fallidas). Frontend: `eslint` verde, `prettier --check --end-of-line auto` verde en lo tocado, `node --test` 3414/3414, `npm run build` verde. Navegador (1440, 375 y 320 px, sin desborde): iniciar y detener el cronómetro de un proyecto, iniciar otro proyecto (detiene el anterior y avisa), iniciar un renglón (detiene el proyecto y avisa), tiempo a mano, borrar con confirmación, aviso fijo y barra inferior con el nombre del proyecto, Informes con bloques de proyecto (cuadran 48 = 46 + 1 + 1). Al terminar: 0 filas `zz_test_%` en usuarios, clientes, proyectos y tipos, y 0 bloques de proyecto.
5. Decisiones no cubiertas:
   - `seed.js`: función nueva `migrarProyectoEnRegistrosTiempo` (la llave necesita `proyectos`, que se crea después de `migrarRegistrosTiempo`), con una restricción CHECK `chk_registros_destino` que impide mezclar renglón y proyecto en la base, además del 400 del controlador. `MODIFY ... NULL` solo corre si la columna aún es NOT NULL. Las filas existentes quedan intactas (hay prueba).
   - Cambios en aserciones existentes (solo ampliar, ninguna relajada): `registrosTiempo.test.js` (lista de columnas y de llaves del bloque ganan `proyecto_id` y `proyecto_nombre`), `informesTiempo.test.js` (llaves del bloque del informe ganan `proyecto_id` y `proyecto`), `informesActividades.test.js` (el CSV pasa de 9 a 10 columnas: «Proyecto» después de «Tipo»; las filas de renglón llevan «—» ahí).
   - Formas de la respuesta: `GET /tiempo*` devuelve `proyecto_id` y `proyecto_nombre`; `GET /informes/tiempo` devuelve en los bloques `proyecto_id` y `proyecto`; en `por_tipo` la fila de un proyecto trae `tipo_id: null`, `proyecto_id` y `tipo: «Proyecto: {nombre}»`; en `por_cliente` una sola fila `cliente_id: null`, «Proyectos especiales (sin cliente)».
   - Proyecto inexistente: 404 en tres partes; `en_pausa` o `terminado`: 400. `GET /tiempo?proyecto_id=` lista también los bloques de un proyecto ya no activo (solo los propios).
   - `RenglonActividad.vue` no está en la lista autorizada y su aviso «Se detuvo el cronómetro de «cliente», tipo» leería `null` si lo detenido es un proyecto. Para no tocarlo, el store (`cronometro.js`, autorizado) adapta solo el `detenido` devuelto por `iniciar`: `cliente` = nombre del proyecto y `tipo` = «Proyecto especial». El cronómetro activo no se adapta. Si prefieres editar `RenglonActividad.vue` con `descripcionDeBloque`, es un cambio de dos líneas y se puede quitar esa adaptación.
   - Textos de avisos: `descripcionDeBloque` da «Cliente», Tipo o «Nombre» (proyecto especial).
   - La tarjeta «Proyectos especiales» va dentro de `ListaDelMes.vue` (arriba de la lista del mes, usa su mes), no en `MisActividades.vue`; si falla la lectura muestra un `ErrorState` con «Reintentar» en lugar de ocultarse.
   - Los 3000 y 9000 del usuario ya servían el código nuevo; no se detuvieron.
6. Para la memoria: Rebanada 129: `registros_tiempo.proyecto_id` (RESTRICT, CHECK renglón-o-proyecto, cliente_id y tipo_id NULL); `/tiempo` acepta `proyecto_id`; nuevo `GET /tiempo/proyectos?mes=`; tarjeta «Proyectos especiales» en la lista del mes; informes con «Proyectos especiales (sin cliente)» y «Proyecto: {nombre}»; CSV con columna «Proyecto». Trampa: el `detenido` de un proyecto se adapta en el store para los avisos de `RenglonActividad`. Pendiente: informe de gerencia (130).

## Veredicto del reviewer (vuelta 1)

VEREDICTO:
