# Rebanada 174 — Ordenar la descarga del SAT desde producción

Riesgo: medio (programa que corre en vivo en la PC del motor, concurrencia). Revisión: `reviewer`.
Aprobada por el usuario el 2026-12-24 («Botón y automático»). Sin despliegue: se publica solo cuando se pida.

## Problema

Producción (Docker) no puede ejecutar el motor. La PC del motor ya consulta el buzón cada 5 minutos: se usa esa
consulta para recoger una **orden de descarga**. La orden la crea un botón o, sola, el registro de una e.firma.

## Datos

Sin tablas ni columnas nuevas. Una sola orden en `sat_ajustes`, clave `orden_descarga`, valor JSON:
`{ id, estado, origen, usuario_id, pedida_en, iniciada_en, terminada_en, mensaje }`.

- `id`: identificador aleatorio de la orden (`crypto.randomUUID()`), para que un resultado viejo no toque una orden nueva.
- `estado`: `pendiente` → `en_curso` → `terminada`, o `error`. `origen`: `manual` o `efirma`.
- Fechas en ISO. Una `en_curso` de más de 60 minutos se informa como `sin_respuesta` (se calcula, no se guarda) y no bloquea.
- Todo cambio de estado va en transacción con `SELECT … FOR UPDATE` (o bajo `GET_LOCK`), sin perder cambios simultáneos.

## Servidor (`Backend/`)

1. `POST /sat/descarga/orden` (sesión, `monitoreo` edición): crea la orden manual, 201 con la orden pública.
   409 si hay una `pendiente` o una `en_curso` vigente. Se anota en la bitácora.
2. `GET /sat/descarga/orden` (sesión, `monitoreo` edición): `{ orden: null | { estado, origen, pedida_en, iniciada_en, terminada_en, mensaje } }`. Sin `id` ni `usuario_id`.
3. `GET /sat/buzon/orden` (solo clave del programa): `{ orden: null | { id } }`; solo devuelve una `pendiente`.
4. `POST /sat/buzon/orden/resultado` (solo clave) `{ id, ok, mensaje }`: `ok` pasa `pendiente` → `en_curso`; si no, → `error` con el mensaje. 400 con datos inválidos (mensaje de hasta 500 caracteres), 409 si el `id` no es el de la orden pendiente.
5. `recibirResultado` del buzón con `ok: true`: crea la orden con origen `efirma`. Si ya hay una `pendiente`, no hace nada. Si hay una `en_curso`, la reemplaza por una `pendiente` (la corrida actual pudo leer la lista de clientes antes del registro). Un fallo al crear la orden se registra con `registrarError` y no hace fallar el resultado de la e.firma.
6. `POST /sat/revisiones` (la ruta con clave, no la importación con sesión): tras guardar, pasa una `en_curso` a `terminada`. No toca una `pendiente`. Un fallo aquí tampoco hace fallar el envío.
7. Las cuatro rutas nuevas van en `autorizacionMatriz.test.js` y las pruebas en `test/satOrdenDescarga.test.js` con su `MINIMOS`.

## Programa de la PC (`herramientas/sat/recoger_buzon.py`)

8. Después de procesar las solicitudes, pide `GET /sat/buzon/orden`. **Un 404 (servidor sin esta versión) se ignora en silencio** y la corrida termina en 0: el archivo corre en vivo contra producción antes de publicar.
9. Con orden: si hay una corrida en marcha (candado vigente del motor, `rutas.candado_activo`, o tarea «reintentos» o «diario» en estado `Running`), no lanza ni reporta: la orden queda pendiente para la siguiente vuelta.
10. Si no, lanza la tarea «DelGrow - Monitoreo SAT reintentos» (PowerShell `Start-ScheduledTask`; el estado con `(Get-ScheduledTask …).State`, porque `schtasks` responde traducido) y reporta `ok`. Si no se pudo lanzar, reporta `ok: false` con un mensaje para la persona. Nada de lo recibido del servidor entra en la línea de comandos.
11. No se modifica `motor/` ni las tareas programadas. La corrida solo descarga lo que falta de hoy y envía lo del día.

## Pantalla (`MonitoreoSatPage.vue`)

12. Botón «Descargar del SAT ahora» solo con `monitoreo` edición, estado del motor ya consultado y sin motor en el servidor. Es el principal; «Elegir carpeta» pasa a contorno. En localhost (con motor) nada cambia.
13. Confirma con diálogo: descarga solo lo que falta de hoy de los clientes con e.firma registrada y activa; la PC recoge la orden en unos 5 minutos, de lunes a viernes de 7:00 a 19:00, y debe estar encendida con la sesión iniciada.
14. El texto de estado de la tarjeta (ya es `role="status"`) dice en qué va: en espera, descargando, terminada con hora, error con motivo, sin respuesta. Con `pendiente` o `en_curso` el botón queda deshabilitado y la pantalla consulta cada 15 s; al terminar recarga la tabla en silencio. El temporizador se limpia al salir. Un fallo al consultar no borra lo que se ve.
15. El texto de «Solicitudes de e.firma» dice que, al registrarse, se descarga sola.
16. Las reglas (cuándo se ve el botón y qué texto toca) van en `modulos/sat/logica/ordenDescarga.js`, sin Vue, con pruebas.

## Límites para quien implementa

- Otra sesión edita a la vez clientes y cumplimientos en esta carpeta: no tocar ni formatear sus archivos, no usar `git stash`/`checkout`/`restore`. En `verificarPruebas.js` agregar solo la línea propia.
- **Nunca** hablar con producción (`localhost:8080`, `envio.local.cmd`), lanzar tareas programadas reales ni usar el registrador real. En las pruebas de Python, el lanzador va simulado.
- `recoger_buzon.py` se edita con un solo reemplazo completo y correcto, no a medias: Windows lo ejecuta cada 5 minutos.
- Las pruebas guardan y reponen el valor previo de `orden_descarga` en `delgrow_merge`.
- Los servidores de los puertos 3000 y 9000 son del usuario: no pararlos.

## Reporte del implementer

### Cambios
- Servidor: `models/SatOrdenModel.js` (orden en `sat_ajustes` bajo `GET_LOCK`, que también sirve sin fila previa) y `controllers/satOrdenController.js` (nuevos); cuatro rutas en `satRoutes.js`; `satBuzonController.recibirResultado` pide la orden con `ok`; `satController.recibirRevisiones` la termina solo sin sesión (envío con clave).
- Pruebas: `test/satOrdenDescarga.test.js` (22) y su `MINIMOS`; rutas en `autorizacionMatriz.test.js`; la matriz y `satBuzon.test.js` reponen `orden_descarga`.
- PC: `recoger_buzon.py` atiende la orden después de las solicitudes (reemplazo atómico). Opción `--lanzador` para pruebas, que sustituye a PowerShell; las pruebas de flujo la usan siempre, con `DELGROWSAT_SALIDA` temporal.
- Pantalla: botón, diálogo, texto de estado y consulta cada 15 s; `logica/ordenDescarga.js`; dos funciones en `satService.js`.

### Rojo a verde
- Servidor: 18 de 22 en rojo por el aserto (404, las rutas no existían) → 22 verdes.
- Python: 8 en rojo (`atender_orden` no existía) → 27 verdes.
- Frontend: en rojo porque no existía `ordenDescarga.js` (módulo no encontrado) → verde.

### Puertas
- Backend (base `delgrow_merge`, por archivo): satOrdenDescarga 22/22, satBuzon 58/58, sat 30/30, autorizacionMatriz 40/40, permisosPorSeccion 41/41, permisosCatalogo 16/16. `verificarPruebas.js` no se corrió (indicado).
- Python: 27/27.
- Frontend: `lint:check` salida 0; `node --test` de los archivos que leen `modulos/sat`, `satService` o el router, 631/631; `prettier --check` de los archivos propios limpio; `build` salida 0.
- Navegador: pendiente (orquestador).
- Datos de prueba: 0 cuentas `zz_test_`, 0 solicitudes y revisiones `ZZT`, sin fila `orden_descarga` (no había antes).

### Decisiones y pendientes
- La tarjeta sigue oculta en celular, así que el botón tampoco sale ahí.
- Si el historial del motor no tiene nada de hoy, `enviar_resultados.py` no envía y la orden pasa a «sin respuesta» a los 60 minutos.
- El texto de estado muestra la última orden (terminada o error) en lugar de la ayuda de «Elegir carpeta».
- Al registrar una e.firma, la orden aparece cuando la PC la registra; la pantalla la ve al volver a la pestaña o recargar.
- La otra sesión cambió `SatBuzonModel.js` y `satMotorController.js` durante el trabajo; no se tocaron y las pruebas SAT del buzón se repitieron después.

## Revisión y correcciones

`reviewer` (opus): CAMBIOS NECESARIOS.

- **Bloqueante, resuelto** (el usuario eligió «Quitarla en reintentos», 24-12-2026): `motor/ejecutar_reintento.bat` lleva `--sin-ventana`; la corrida de las 7:00 conserva su aviso. Es la única excepción al criterio 11 y ya vale en la PC. El problema era: la tarea de reintentos corre sin `--sin-ventana`. Con una alerta real (opinión negativa, e.firma por vencer, estatus no activo) abre una ventana en la PC y no envía hasta que alguien la cierre. Los reintentos programados ya lo tenían.
- Corregido por el orquestador, con prueba en rojo antes: la PC reporta la orden antes de lanzarla y, si el servidor no la acepta, no lanza (`en_curso` → `error` con el mismo `id` si falla el lanzamiento); el botón solo sale si se conoce el estado del motor; el error lleva fecha.
- También: 20 s de límite por llamada a PowerShell y texto inicial de la tarjeta que menciona la descarga.
- `autorizacionMatriz.test.js` arrancaba el motor real (era anterior a la 174): ahora fija `SAT_HERRAMIENTAS_DIR` a una carpeta inexistente.

Puertas: satOrdenDescarga 23, satBuzon 58, sat 30, autorizacionMatriz 40, Python 29, frontend 3912, lint, prettier y build en verde. `verificarPruebas.js` completo: OK (157 archivos, 2315 pruebas, 0 fallidas).
Navegador (motor ausente y estados simulados; el pedido, real contra el servidor local): botón, confirmación, espera, descargando, terminada con recarga y error; sin desborde de 320 a 1440 px. En celular la tarjeta sigue oculta. Sin probar de punta a punta con la tarea real.
