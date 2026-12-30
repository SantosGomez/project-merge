# Rebanada 202 — REPSE diario: periodo de renovación con la e.firma (PLAN)

- **Estado:** plan pedido por el usuario el 2026-12-30. El usuario aprobó la 202a, ya programada; primera lectura real correcta el 2026-12-30. 202b y 202c programadas en local. La tarea diaria **no está registrada ni encendida**.
- **Riesgo:** alto (e.firma de clientes y un portal donde se puede cancelar un registro).
- **Implementa / revisa:** `implementer` (Sonnet) / `reviewer` (Opus) con la skill `revision-seguridad`.
- Sustituye al plan 200: antes entraba una vez por registro; ahora corre a diario, como el Monitoreo SAT.

## Historia

Como contador, quiero que cada día se revise el REPSE de mis clientes y ver el periodo de renovación que da el portal, para no revisarlos uno por uno.

## Qué se sabe del portal (30-12-2026)

- El acceso pide `.cer`, `.key` y contraseña, y **los tres viajan al servidor de la STPS**; no se firma en el equipo. No se vio captcha.
- Con la sesión abierta, `/vista-registro` muestra «Periodo de renovación: 2027-07-01 al 2027-09-30» y el folio.
- La misma pantalla tiene **«Cancelar registro»** y **«Actualizar datos»**, y el mismo acceso sirve para registrarse.

**Sin comprobar:** si el portal acepta entradas automáticas y todos los días; cómo se ve durante la renovación o con un registro cancelado; cuánto tarda.

## Cómo funciona cada día

Una tarea nueva de Windows en la PC del motor, «DelGrow - Monitoreo REPSE diario», de lunes a viernes. Por cada cliente con «¿Requiere REPSE?» en **Sí**:

1. **Padrón público, sin e.firma.** El servidor lo consulta por RFC, como el botón «Consultar» de hoy. Si no aparece vigente, se detiene ahí: así nunca se
   entra al portal con un cliente sin registro.
2. **Portal, con e.firma.** El motor usa la del Monitoreo SAT; si falta o venció, la que se capturó en «Portales» (201). Entra, lee el periodo y el
   folio, y cierra la sesión.
3. **Envío.** Manda al servidor solo las fechas, el folio y si hubo error.

Va un cliente a la vez. Quien no tiene e.firma vigente se queda con el padrón y el periodo calculado, y la vista dice que le falta.

## Protecciones

- **Solo lectura, por bloqueo:** el navegador del motor rechaza toda petición que no sea entrar, abrir `/vista-registro` o salir. No pulsa ningún botón
  del registro. Prueba automática: un intento de cancelar o actualizar no sale.
- **Sin JavaScript con la sesión abierta:** tras entrar, la lectura pasa a una ventana sin JavaScript. Hay envíos (`sendBeacon`, `fetchLater`, `SharedWorker`,
  `WebSocket`) que el bloqueo de red no ve; se comprobó en la revisión.
- **Destino fijo:** solo `https://repse.stps.gob.mx` con certificado válido. Si redirige a otro sitio, se detiene antes de cargar la e.firma.
- **Contraseña rechazada:** un solo intento. No vuelve a entrar con ese cliente hasta que se cambie su e.firma, para no bloquearla.
- **Portal caído:** con dos fallas seguidas termina la corrida y sigue al día siguiente. Una falla no borra lo guardado ni cambia el semáforo.
- **Captcha o bloqueo:** se detiene y avisa. No se intenta resolver ni se disfraza el navegador.
- **Nada sensible fuera de la PC del motor:** ni en el servidor, ni en bitácoras, ni en capturas de diagnóstico.
- El Monitoreo SAT no se toca: archivos, tareas y horarios siguen igual.

## Etapas

**202a — Prueba con un cliente (decide si se sigue).** `leer_repse.py`, que se corre a mano con el navegador visible y solo muestra periodo, folio y tiempo.
No toca la base ni la app. **Lo ejecuta el usuario.** Se sigue si lee bien al menos dos clientes, en dos días distintos, sin captcha ni bloqueo.

**202b — Guardar y mostrar.** Columnas, rutas del motor y pantalla: «Confirmado en el portal» con su fecha, o el motivo por el que no se pudo.

**202c — Diario.** `repse_diario.bat` y su tarea. Primero corre `recoger_accesos.py`, con lo que también queda activada la recogida de la 201. Se activa después
de publicar el backend, empezando con pocos clientes.

## Cambios técnicos

**`repse_registros`, columnas nuevas (aceptan vacío; no se borra nada):** `portal_folio`, `portal_inicio`, `portal_fin`, `portal_vencimiento` (el del padrón
cuando se leyó, para saber si caducó), `portal_leido_en`, `portal_intento_en`, `portal_error`.

**Rutas, solo con `SAT_API_KEY`** (y en `autorizacionMatriz.test.js`):

| Ruta | Para qué |
|---|---|
| `GET /sat/buzon/repse` | Clientes activos con «Sí»: id, RFC y el id de su acceso «repse», si tiene |
| `POST /sat/buzon/repse/:clienteId/padron` | Consulta el padrón, lo guarda y responde si está vigente y su folio |
| `POST /sat/buzon/repse/:clienteId/resultado` | Recibe periodo y folio, o el error |

**Archivos nuevos:** `leer_repse.py`, `repse_diario.bat`, `programar_repse.ps1` y sus pruebas, en `herramientas/sat`. **Se modifican:** `seed.js`,
`RepseModel.js`, `repseController.js`, `satRoutes.js`, `estadoRepse.js`, `RepsePage.vue`, `RepseDetalleDialog.vue` y sus pruebas.

## Criterios de aceptación

1. Un cliente en «No» o «Por definir», inactivo o sin registro vigente nunca entra al portal.
2. El periodo del portal gana al calculado. Si no coinciden, el detalle muestra los dos.
3. Si el vencimiento o el folio del padrón cambian, el dato del portal deja de mostrarse hasta leerlo otra vez.
4. Un folio distinto al del padrón, fechas mal formadas o un periodo al revés no se guardan.
5. Ninguna petición fuera de las permitidas sale hacia el portal.
6. Una contraseña rechazada no se vuelve a intentar con la misma e.firma.
7. Ni la contraseña ni la llave aparecen en bitácoras, errores o respuestas.

## Verificación

Pruebas en rojo antes, con un portal simulado en la PC: ninguna prueba automática entra al portal real ni usa una e.firma real. Puertas completas,
navegador con los cuatro roles y datos `zz_test_`, y revisión de seguridad antes de cada etapa que use e.firma.

## Lo que NO entra

Renovar, actualizar o cancelar registros; avisos por correo; constancias u opiniones de IMSS, Infonavit y SAT; ICSOE y SISUB.

## Decisiones pendientes

1. **Horario.** Recomendación: 15:00, después de la descarga del SAT (07:00) y sus reintentos (10:30 y 13:30).
2. **Permiso de los clientes.** La e.firma se entregó para el SAT; usarla en la STPS es otro uso. Recomendación: por escrito, antes de marcar «Sí».
3. **Con qué dos clientes se prueba la 202a.** Recomendación: uno cuya sesión ya se haya abierto a mano y otro que esté en periodo de renovación.

## Reporte de la 202a

**Archivos:** `herramientas/sat/leer_repse.py` y `test_leer_repse.py`. No tocan la app, la base ni el Monitoreo SAT.

**Cómo se corre** (lo hace el usuario, en la PC del motor, desde la raíz del proyecto):

```powershell
herramientas\sat\motor\.venv\Scripts\python.exe herramientas\sat\leer_repse.py --lista
herramientas\sat\motor\.venv\Scripts\python.exe herramientas\sat\leer_repse.py RFC
herramientas\sat\motor\.venv\Scripts\python.exe herramientas\sat\leer_repse.py --archivos
```

Antes de entrar comprueba la e.firma en la PC, exige registro vigente en el padrón y pide escribir el RFC para confirmar. Hace un solo intento.

**Comprobado:** pruebas contra un portal simulado que ataca con la sesión abierta; la página pública real carga con el bloqueo puesto, sin captcha y sin
enviar nada; el padrón real responde a un RFC inventado.

**Confirmado con el primer cliente:** el portal acepta la entrada automática, el periodo y el folio vienen en el HTML, no hace falta pasar por `/inicio` y la
sesión se cerró sin aviso. Lo bloqueado fueron estilos, fuentes y programas de otros servidores, y `/inicio`.

**Falta para cerrar la 202a:** otro cliente, otro día; de preferencia uno en periodo de renovación o con vencimiento «estimado».

**Usa la e.firma del Monitoreo SAT o, con `--archivos`, el `.cer` y el `.key` que elija la persona** (no los copia ni los guarda). La capturada en «Portales» se agrega en la 202c.

| Fecha | Cliente (sin datos) | Periodo leído | Coincide con el calculado | Captcha o bloqueo | Tiempo |
|---|---|---|---|---|---|
| 30-12-2026 | Cliente 1 (su sesión ya se había abierto a mano) | Sí | Sí, y también el folio | No | 4 s |
| 30-12-2026 | Cliente 1, **sin ventana** y guardado en la app local | Sí | Sí, y también el folio | No | 4 s |
| 30-12-2026 | Corrida completa (`repse_diario.py`) con la e.firma capturada en «Portales» | Sí | Sí | No | — |
| 30-12-2026 | Cliente 2, en la misma corrida | No se entró | Sin registro vigente en el padrón | — | — |

## 202b (aprobada el 2026-12-30)

**Pantalla**, sin columnas ni botones nuevos:

- **Vista REPSE:** el semáforo usa el periodo del portal cuando lo hay; si no, el calculado, como hoy.
- **Detalle del cliente:** junto al periodo, «Confirmado en el portal el DD-MM-AAAA» o «Calculado». Si no coinciden, se ven los dos. Si la última lectura falló,
  el motivo en una frase y qué hacer.

**Servidor:** las columnas y las tres rutas de «Cambios técnicos».

**Motor:** `leer_repse.py --enviar`, a mano y con un cliente, manda periodo y folio a la app. Así la 202b se prueba completa sin la tarea diaria.

**Falta decidir con datos:** cómo se ve la pantalla del portal durante la renovación (de ahí el segundo cliente).

### Reporte de la 202b

- **Servidor:** siete columnas `portal_*` en `repse_registros` y tres rutas con `SAT_API_KEY`: `GET /sat/buzon/repse`, `POST …/:clienteId/padron` y
  `POST …/:clienteId/resultado`. La lista aún no manda el id del acceso de «Portales»: va en la 202c.
- **Cuándo vale lo leído:** mientras el padrón siga vigente con el mismo RFC, folio y vencimiento. `/resultado` recibe el vencimiento consultado antes de entrar, para
  no guardar un periodo viejo si cambió mientras tanto (409).
- **Vista:** el semáforo usa el periodo del portal; el detalle dice de dónde sale y por qué falló la última lectura. Sin dato del portal, todo sigue igual.
- **Programa:** `--enviar` pide el cliente y el padrón a la app en vez de usar Node. Si no se pudo guardar, avisa y muestra igual lo leído o la falla del portal.
- **Pruebas:** `repse.test.js` 33, `satRepse.test.js` 18, `test_leer_repse` 14. Navegador con administrador y contador en 1280, y 768, 375 y 320 sin desborde.

**Opcional, por confirmar con el segundo cliente:** si el padrón no trae vencimiento y al renovar conserva el folio, la app no nota la renovación hasta la siguiente
lectura. Y si el portal contestara 200 a una contraseña mala, el motivo guardado sería «no respondió» en vez de «rechazada»; hay que verlo antes de la 202c.

## 202c (aprobada el 2026-12-30)

### Reporte

- **`repse_diario.py`:** recoge los accesos de «Portales» y lee, uno a uno y con 20 s de pausa, a los clientes marcados «Sí». Corre sin ventana.
- **e.firma:** la del Monitoreo SAT; si falta, venció o está dañada, la de «Portales» (el servidor manda su id solo si es de ese RFC y el motor ya la guardó).
- **No insiste:** la huella del `.cer` se anota antes de entrar y solo se quita si el portal no la rechazó. Vale también si la corrida se corta. Ante la duda (3xx o 4xx, o
  entrada aceptada sin sesión) se toma como rechazo. Vuelve a entrar cuando cambia el `.cer` o con `--solo RFC`.
- **Se detiene:** con un captcha o con dos fallas o rechazos seguidos. Cada día empieza en otro cliente, para que los mismos no dejen fuera a los demás.
- **Una corrida a la vez**, con candado propio. No usa el del Monitoreo SAT.
- **Bitácora:** `_Sistema/Bitácora/repse_AAAAMM.log`, solo fecha, RFC y resultado.
- **Pruebas del motor:** `test_repse_diario` 17 y `test_leer_repse` 17. Correr los archivos de `herramientas/sat` uno tras otro: comparten llaves de prueba en Windows.

### Para encenderla (después de publicar el servidor)

1. En la app, marcar «Sí» solo en pocos clientes con permiso por escrito.
2. Probar un cliente sin ventana, contra producción: `herramientas\sat\repse_diario.bat --solo RFC`.
3. Registrar y encender: `herramientas\sat\programar_repse.ps1 -Encender` (15:00, de lunes a viernes). Sin `-Encender`, la deja apagada, también si ya existía.

### Probar la corrida en la app local

La prueba usa llaves y copias aparte (`BUZON_SERVICIO_LLAVES` y `BUZON_SERVICIO_ACCESOS`), porque los números de los accesos locales se repiten en producción. No correr
`recoger_buzon.py` contra la app local: registraría e.firmas en el motor real y podría lanzar sus tareas. Al terminar, borrar esas copias.

### Sin comprobar

- Qué responde el portal a una e.firma mala.
- Un segundo cliente en otro día y uno en periodo de renovación.
- Si la corrida se corta a media entrada, ese cliente queda en espera y solo lo dice la bitácora, no la app.
