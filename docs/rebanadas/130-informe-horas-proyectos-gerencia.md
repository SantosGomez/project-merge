# 130 — Informe de horas por proyecto (gerencia)

- **Riesgo:** medio (consultas de agregación y exportación; sin tablas nuevas)
- **Implementa:** Claude (`implementer`, sonnet)
- **Revisa:** Claude (`reviewer`, opus)
- **Estado:** propuesta; el usuario pidió seguir con las demás rebanadas tras la 128 (2026-12-16), sin commit ni push

## Historia

Como gerencia (Brenda), quiero ver cuántas horas trabajó cada persona en cada proyecto especial, por periodo, y descargarlo, para saber cuánto cuesta en tiempo cada proyecto.

## Criterios de aceptación

1. **Dónde:** pestaña «Horas» dentro de la vista «Proyectos especiales» (`/proyectos?tab=horas`), junto a la pestaña «Proyectos» (que es la lista de la 128). Misma sección de permisos `proyectos`: se ve con nivel `lectura` o `edicion`; sin la sección, 403 y la pestaña no existe.
2. **Filtros:** «Desde» y «Hasta» (por omisión el mes actual; botón «Este mes»), proyecto y persona. «Desde» no puede ser posterior a «Hasta»; periodo máximo 366 días (400 en tres partes y en tú si no).
3. **Resumen:** horas totales, proyectos con horas, personas con horas y días con tiempo. El cronómetro en marcha no cuenta hasta detenerse (igual que la 16).
4. **Horas por proyecto:** lista de mayor a menor con barra (`q-linear-progress`), horas, porcentaje en texto, estado del proyecto y número de personas. Al elegir un proyecto se ve el desglose por persona.
5. **Horas por persona** y **por mes** (con periodos de varios meses): listas ordenadas con barra y valor en texto.
6. **Detalle:** tabla de bloques (fecha, proyecto, persona, inicio, fin, duración, «a mano»), más recientes primero, paginada; en móvil, tarjetas.
7. **CSV:** «Descargar CSV» con el detalle del periodo filtrado (Fecha, Proyecto, Persona, Inicio, Fin, Minutos, Horas, A mano), BOM UTF-8, coma, comillas escapadas, neutralizando `=`, `+`, `-`, `@`, tabulador y retorno de carro, nombre `proyectos_AAAA-MM-DD_a_AAAA-MM-DD.csv`. Se arma en el navegador reutilizando `utils/informes.js`.
8. **Endpoint** `GET /informes/proyectos?desde=&hasta=&proyecto_id=&usuario_id=` → `{ resumen, por_proyecto, por_persona, por_mes, bloques }`, con `requierePermiso('seguimiento', 'proyectos', 'lectura')`; agregación en el servidor; ve **todos** los bloques de proyecto (no solo los propios); los bloques de renglón (cliente y tipo) no entran. Bitácora de seguridad `informe_proyectos_consultado` (periodo y conteo; sin nombres).
9. Estados de carga, vacío («No hay horas registradas en proyectos en este periodo.») y error con «Reintentar». Convenciones del proyecto (español, en tú, Quasar, paleta `dg-*`, accesibilidad con valores en texto, responsivo 1440/1024/768/375/320 sin desborde).
10. Ruta nueva en `autorizacionMatriz.test.js`; pruebas nuevas en `MINIMOS`; `verificarPruebas.js` en verde. Los totales se comprueban contra una consulta SQL independiente.

## Archivos autorizados

Backend (`Backend/`):
- `src/models/InformeProyectosModel.js`, `src/controllers/InformeProyectosController.js` (nuevos)
- `src/routes/informeRoutes.js` (solo agregar la ruta)
- `test/informesProyectos.test.js` (nuevo), `test/autorizacionMatriz.test.js`
- `soporte-pruebas/verificarPruebas.js` (solo `MINIMOS`)

Frontend (`Seguimiento-proyectos/`):
- `src/pages/ProyectosPage.vue` (pestañas)
- `src/components/InformeHorasProyectos.vue` (nuevo)
- `src/services/informeService.js`, `src/utils/informes.js`
- `test/informesProyectos.test.js` (nuevo) y ajustes mínimos a `test/proyectos.test.js`

Fuera de esta lista, el implementer para y pregunta.

## Notas del orquestador

- **No entra:** costos o tarifas, informe por cliente, gráficas, exportar a Excel o PDF, línea de tiempo de hitos, filtrar por estado del proyecto.
- Reusar lo posible de la 16 (`InformesActividades.vue`, `utils/informes.js`) sin cambiar su comportamiento ni sus pruebas.
- Para que Brenda lo vea: el usuario le pone la excepción `edicion` (o `lectura`) en «Permisos».
- Dejado como opcional por el reviewer de la 129 (no se hace aquí): corregir en `RenglonActividad.vue` la adaptación de `detenido`; ocultar las dos líneas «—» en la tarjeta móvil de Informes; revalidar el estado del proyecto dentro de la transacción de `iniciar`.
- PROHIBIDO en pruebas el DDL destructivo; cuentas `zz_test_`; 0 filas `zz_test_%` al terminar (incluidas `proyectos` y bloques de proyecto); pruebas con el directorio de trabajo en `Backend/` (base `delgrow_merge`).

---

## Reporte del implementer

1. Rebanada completada: 130, con UNA puerta en rojo que no puedo cerrar sin salir de la lista autorizada (ver 4 y 5).
2. Archivos modificados:
   - Backend nuevos: `src/models/InformeProyectosModel.js`, `src/controllers/InformeProyectosController.js`, `test/informesProyectos.test.js` (10 pruebas).
   - Backend editados: `src/routes/informeRoutes.js` (ruta `GET /proyectos`), `test/autorizacionMatriz.test.js` (fila de la ruta), `soporte-pruebas/verificarPruebas.js` (`informesProyectos.test.js: 10` en `MINIMOS`).
   - Frontend nuevos: `src/components/InformeHorasProyectos.vue`, `test/informesProyectos.test.js` (15 pruebas).
   - Frontend editados: `src/pages/ProyectosPage.vue` (pestañas «Proyectos» y «Horas», `?tab=horas`), `src/services/informeService.js` (`obtenerProyectos`), `src/utils/informes.js` (`COLUMNAS_CSV_PROYECTOS`, `armarCsvProyectos`, `nombreArchivoCsvProyectos`).
   - `test/proyectos.test.js` del frontend no necesitó cambios.
3. Prueba en rojo y por qué falló:
   - Backend: las 10 de `informesProyectos.test.js` fallaron por el aserto (la ruta no existía: 404 en lugar de 401/403/200, y `body` sin `por_proyecto`). Después del código quedaron en verde; el único ajuste fue corregir mi propio conteo esperado (7 bloques en octubre a diciembre, no 8).
   - Frontend: `test/informesProyectos.test.js` falló al importar (`COLUMNAS_CSV_PROYECTOS` no existía); tras agregar utilidades y servicio, las pruebas de pestañas y de patrón del componente fallaron por el aserto (sin `<q-tabs>`, sin componente) hasta crear el componente. No hice stubs previos para ver el aserto de las utilidades, así que esas cinco solo estuvieron rojas por el import. Tres pruebas de texto buscaban etiquetas en la plantilla cuando viven en el script (`etiqueta:`/`titulo:` de listas computadas): las pasé a buscar en el archivo completo, sin mover texto de archivo.
4. Puertas:
   - Backend por archivo (`--test-concurrency=1`): `informesProyectos` 10/10, `autorizacionMatriz` 40/40, `informesTiempo` 15/15, `proyectos` 30/30, `tiempoProyectos` 13/13, `registrosTiempo` 13/13, `permisosCatalogo` 12/12: verde.
   - `permisosSeguimiento.test.js`: ROJO (29/30). La prueba de inventario trae `'informeRoutes'` en `FUERA_DE_SECCION` (todo el router fuera de sección) y ahora `GET /informes/proyectos` lleva `permisoPorSeccion`: «declarada fuera de sección pero con permiso informeRoutes /proyectos». Se arregla cambiando en ese archivo (línea ~108) `'informeRoutes'` por `'informeRoutes:get:/tiempo'`. No está en la lista autorizada: lo intenté, lo bloqueó el modo automático y restauré el archivo con `git checkout` (sin cambios).
   - `node soporte-pruebas/verificarPruebas.js`: ROJO solo por lo anterior (133 archivos, 1716 pruebas, 2 fallidas = ese inventario).
   - Frontend: `node --test` 3429/3429 verde; `eslint` sobre todo `src` limpio; `prettier --check --end-of-line auto` sobre lo tocado limpio; `npm run build` verde.
   - Navegador real (cuentas `zz_test_`, servidores del usuario sin detenerlos): contador con `proyectos` en `lectura`: pestañas, resumen (25 h, 2 proyectos, 2 personas, 12 días, coincide con lo sembrado), listas con barras, desglose por persona al tocar un proyecto (aria-expanded), filtro por persona, detalle paginado y tarjetas en móvil, CSV (bytes `EF BB BF`, `text/csv;charset=utf-8`, coma y comillas escapadas, `proyectos_2026-12-01_a_2026-12-31.csv`), vacío («No hay horas registradas en proyectos en este periodo.», CSV deshabilitado), error con «Reintentar» (petición redirigida a 404), periodo inválido. Sin desborde horizontal a 1440, 1024, 768, 375 y 320. Contador sin la sección: pantalla «Acceso denegado», sin pestañas ni enlace de menú, y la API responde 403. Datos de prueba borrados: 0 filas `zz_test_%` (usuarios, clientes, proyectos, bloques de proyecto, tipos).
5. Decisiones no cubiertas:
   - Desviación de la lista autorizada: `Backend/test/permisosSeguimiento.test.js` necesita la línea indicada arriba (pendiente de que lo autorices).
   - `fechaReal`, `diasDelPeriodo` y `repartirPorcentajes` están copiadas en `InformeProyectosController.js` (no están exportadas en `InformeTiempoController.js` y no podía tocarlo): dejar para una refactorización posterior a un util compartido.
   - Gerencia (lectura) no puede listar personas (`/proyectos/opciones/responsables` pide `edicion`): la lista de «Persona» se arma con las personas con horas de los informes ya vistos en la sesión, y la de «Proyecto» con `GET /proyectos`. Si se quiere la lista completa de personas antes de elegir, falta un endpoint.
   - El `por_persona` de cada proyecto va dentro de `por_proyecto[]` (la forma `{ resumen, por_proyecto, por_persona, por_mes, bloques }` se respeta; el desglose es un campo extra de cada fila). `bloques` no repite el estado del proyecto.
   - «Por mes» solo se muestra con más de un mes; sin tooltips (las etiquetas visibles bastan, según AGENTS.md).
   - Los bloques por mes y por día se asignan al día de `inicio`, igual que la 16.
6. Para la memoria: `GET /informes/proyectos` (sección `proyectos`, lectura) ve todos los bloques de proyecto; al agregar una ruta con `requierePermiso` a un router listado en `FUERA_DE_SECCION` de `permisosSeguimiento.test.js` hay que cambiar su entrada por rutas concretas.

## Veredicto del reviewer (vuelta 1)

VEREDICTO:
