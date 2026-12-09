# Rebanada 99 — Resumen del administrador, segunda versión

Riesgo: medio (consultas de agregación nuevas sobre el historial). Sin cambios de estructura de datos ni de permisos: sigue la sección `resumen` (solo administrador, lectura). Continúa la rebanada 97.

## Decisiones del usuario (2026-12-09)

- **Tiempos:** las tres etapas, en días promedio: recepción → entrega al contador (`RECEPCIONADO` → `EN_PROCESO`), entrega al contador → completado (`EN_PROCESO` → `COMPLETADO`) y completado → entrega al cliente (`COMPLETADO` → `ENTREGADO_CLIENTE`), con el desglose por contador.
- **Clientes:** top de clientes con más documentos del mes y con más documentos vencidos. No se usa `cliente_doc_requeridos` (está vacía hoy).
- **Volumen:** por tipo de documento y por vía de entrega (`via_entrega`).
- **Dónde:** misma pantalla `/documentos/resumen`, como tarjetas debajo de «Carga por contador» y «Requieren atención»; un solo selector de mes.

## Alcance

Se amplía `GET /doc/resumen?periodo=AAAA-MM` con los campos nuevos (`tiempos`, `topClientes`, `volumen`) en la misma respuesta, y la vista agrega tres tarjetas con el mismo estilo del Dashboard de control (rebanada anterior). Sin ruta nueva, así que no cambia `autorizacionMatriz`.

- **Tiempos:** se calculan con `documento_historial` (primera vez que el documento pasó al estado; si una etapa aún no ocurrió, el documento no cuenta en ella). Solo documentos recibidos en el mes elegido. Días con un decimal. Sin datos → «Sin datos aún» en la etapa (nunca 0 ni NaN). Desglose por contador con el mismo criterio de contador de la rebanada 97.
- **Top de clientes:** hasta 5 por «más documentos del mes» y hasta 5 por «más vencidos» (mismas definiciones de vencido que la rebanada 97). Con empate, orden por nombre.
- **Volumen:** por tipo (barras, orden descendente) y por vía (barras con los tres valores PRESENCIAL, CORREO, DIGITAL aunque alguno sea 0). Recibidos del mes elegido.

## Pasos con TDD

1. Lógica pura en `logica/resumen.mjs` (o un archivo hermano) con pruebas: promedios de días, etapas sin datos, empates del top, vías en 0.
2. Consulta/ruta: ampliar `rutas/resumen.mjs` con pruebas (pool simulado) y una prueba contra la base en `test/documentosResumen.test.js` (cubrir también el respaldo a `cliente_contador` que quedó pendiente en la 97: documento sin `contador_id` y cliente con dos contadores sin duplicar).
3. Vista: tarjetas «Tiempos de atención», «Clientes con más movimiento» y «Volumen por tipo y vía» en `ResumenPage.vue` + `resumenAdministrador.js`, con estados vacíos y sin desborde (1440, 1024, 768, 375, 320).
4. Puertas: lint, prettier, build, `node --test`, `verificarPruebas.js` y navegador con administrador (ve) y contador («Acceso denegado»).

## Hecho

- `logica/resumen.mjs`: `armarResumen` suma `tiempos` (tres etapas con promedio de días a un decimal, `null` si no hay datos y desglose por contador), `topClientes` (`masDocumentos` y `masVencidos`, hasta 5, empate por nombre) y `volumen` (`porTipo` descendente y `porVia` con PRESENCIAL, CORREO y DIGITAL siempre; OTRO solo si tiene documentos). Todo sobre lo recibido en el mes; un historial anterior a la recepción cuenta 0 días.
- `rutas/resumen.mjs`: la misma consulta trae además tipo, vía y la primera vez en el historial de EN_PROCESO, COMPLETADO y ENTREGADO_CLIENTE (subconsultas `MIN(created_at)`), con fechas formateadas en la base (hora local, sin `new Date('AAAA-MM-DD')`). Sin ruta ni tabla nueva.
- `test/documentosResumen.test.js`: cubre contra la base el respaldo a `cliente_contador` (documento sin `contador_id`, cliente con dos contadores, sin duplicar) y los campos nuevos; `MINIMOS` sube a 5.
- Vista: tarjetas «Tiempos de atención» (filas desplegables por contador), «Clientes con más movimiento» y «Volumen por tipo y vía» en `ResumenPage.vue`; textos y nombres en `resumenAdministrador.js`.

## Puertas

- Backend: pruebas del resumen (lógica 22, ruta 6, base 5) y `autorizacionMatriz` en verde; los 100+ archivos de `Backend/test` pasan uno por uno. `verificarPruebas.js` NO terminó (corte de 120 s) en 4 corridas, también sin el archivo nuevo: ver el reporte del implementador.
- Frontend: lint, prettier, build y `node --test` (3021) en verde.
- Navegador (localhost:9000/3000): administrador ve las tres tarjetas con datos `zz_test_` y sin desborde a 320, 375, 768 y 1440; contador ve «Acceso denegado». Datos de prueba borrados (0 filas `zz_test_`).
