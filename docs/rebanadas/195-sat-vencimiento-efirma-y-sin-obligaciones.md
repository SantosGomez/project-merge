# Rebanada 195 — Monitoreo SAT: vencimiento de la e.firma, errores y opinión «Sin obligaciones»

Riesgo: medio (columna de la base y script que corre en vivo). Aprobada por el usuario el 2026-12-30.

## Causa

`enviar_resultados.py` y «Elegir carpeta» leen `Historial de revisiones.csv`, que no trae el vencimiento de la e.firma ni los errores. El motor sí
los guarda en `_Sistema/Estado/ultimo_estado.json`. Además, la 32-D puede decir «INSCRITO SIN OBLIGACIONES» o «NO INSCRITO»: se guardaba vacía y
salía «Pendiente».

## Qué cambia

- **Vencimiento y errores:** los dos caminos los toman del estado, solo para la última corrida de cada RFC (el estado no describe las anteriores).
  Un estado ausente o dañado no detiene el envío.
- **Base:** `sat_revisiones.opinion` acepta además `sin_obligaciones` y `no_inscrito` (`MODIFY` en `migrarSat`, sin borrar datos).
- **Envío:** el texto del SAT va en `sentido_32d`, aparte de `opinion`. Un backend anterior ignora el campo; con un valor nuevo en `opinion`
  rechazaría el lote completo.
- **Pantalla:** etiqueta azul «Sin obligaciones» o «No inscrito», filtro, historial del visor y explicación al inicio de Observaciones. Por decisión
  del usuario es informativo: no suma a «Con alerta», aunque el SAT la considere negativa para contratar con el gobierno.

## Verificación

Pruebas en rojo antes: `sat.test.js` (2), `satLeerCarpeta`, `satUrgencia`, `satFiltros` y `herramientas/sat/test_enviar_resultados.py` (3). Backend
completo (`verificarPruebas.js`), frontend completo, lint, prettier y build. Navegador como administrador con lo del 30 dic en la base local: 1440,
1280 y 375 px, y el visor. «Elegir carpeta» solo con pruebas, no en navegador.

## Agregado: PDFs rechazados por el límite

El servidor acepta 60 escrituras por minuto. Con 32 clientes el envío hace 65 (1 lote y 64 PDFs): los últimos PDFs se rechazaban con 429 en cada
corrida, también en producción (29 y 30 dic). Ahora `llamar` espera lo que indica `Retry-After` (o un minuto) y continúa, hasta 5 veces por
petición. El límite del servidor no cambia. Comprobado en producción el 30 dic, 09:13: 36 clientes y 72 PDFs, con una
pausa.

«Elegir carpeta» hace lo mismo desde el navegador (`logica/reintentarPorLimite.js`, con `satReintentarPorLimite.test.js`): pausa 61 segundos,
avisa en pantalla y continúa. Comprobado en navegador, en local, con 35 clientes ficticios y 70 PDFs (una pausa).
