# Rebanada 204 — Opinión del IMSS diaria desde el Buzón IMSS

- **Estado:** plan pedido por el usuario el 2026-12-30. Aprobó la 204a, ya programada; falta que la ejecute con un cliente. La 204b y la 204c esperan aprobación.
- **Riesgo:** alto (e.firma de clientes en un portal donde también se firman trámites y se reciben notificaciones).
- **Implementa / revisa:** `implementer` (Sonnet) / `reviewer` (Opus) con la skill `revision-seguridad`.

## Historia

Como contador, quiero tener cada día la opinión de cumplimiento del IMSS de mis clientes, para entregarla en los primeros días hábiles del mes y enterarme
el día en que cambia de positiva a negativa, o al revés.

## Lo que pidió el usuario

1. Se entra con la e.firma **de la empresa**.
2. La opinión se solicita en los primeros días hábiles del mes, pero debe **descargarse a diario**.
3. El IMSS tarda en reflejar el cambio de positiva a negativa, y posiblemente también el inverso.

## Qué se sabe del portal (30-12-2026, sin iniciar sesión)

Visto en la página de entrada y en el código público que carga:

- La entrada pide RFC, `.cer`, `.key` y contraseña, en un recuadro de otro servidor del IMSS (`firmadigitalssl.imss.gob.mx`). No se vio captcha al entrar.
- «32D Consultar Mi Opinión» tiene un botón que genera y descarga el PDF, y una tabla con las consultas anteriores: fecha, **sentido**, vigencia y
  trabajadores. El sentido se puede leer de la tabla, sin interpretar el PDF.
- Cada descarga genera una consulta nueva, que queda en el historial del cliente en el IMSS.
- El portal usa un servicio contra programas automáticos (Incapsula). Puede bloquear al motor.
- La página necesita JavaScript: aquí **no** se puede apagar tras entrar, como en el REPSE.

Según la ayuda del IMSS: los resultados son positiva, negativa o sin opinión; la opinión vale hasta las 23:59 del día en que se emite; y el Buzón debe estar
activado antes (términos firmados y medios de contacto). No dice cada cuánto actualiza la información.

**La llave no sale de la PC:** según el código del recuadro, abre el `.key` en el navegador y solo manda el RFC y el `.cer`, que es público.

**Sin comprobar:** si acepta entradas automáticas todos los días; los textos exactos del
sentido; qué muestra un cliente sin registro patronal o con el Buzón sin activar; si entrar tiene algún efecto sobre las notificaciones pendientes.

## Cómo funciona cada día

Una tarea nueva en la PC del motor, «DelGrow - Opinión IMSS diaria», de lunes a viernes. Por cada cliente con «¿Descargar opinión del IMSS?» en **Sí**:

1. Toma la e.firma del Monitoreo SAT y comprueba en la PC que esté vigente y que la contraseña abra el `.key`.
2. Entra, abre solo «32D Consultar Mi Opinión», descarga el PDF, lee el renglón de hoy y cierra la sesión.
3. Comprueba que el RFC de la respuesta sea el del cliente, y envía al servidor sentido, vigencia, trabajadores y PDF.

Quien falle por el portal se reintenta una vez más tarde. Si ya hay opinión de hoy, no se pide otra.

## Qué ve el contador

Vista nueva **«Opinión IMSS»** en el módulo del SAT, junto a «REPSE», con los clientes marcados «Sí»:

| Columna | Ejemplo |
|---|---|
| Opinión | Positiva · Negativa · Sin opinión |
| Desde | «Negativa desde el 08-01-2027» |
| Opinión del mes | «Descargada el 04-01-2027» o «Falta la de enero» |
| Última revisión | Fecha, o el motivo por el que no se pudo |

- **Primeros días hábiles:** la opinión del mes es la primera que se descarga en ese mes, y se conserva aparte aunque después cambie. Arriba, cuántos
  clientes faltan. Los días inhábiles oficiales no se descuentan: solo sábados y domingos.
- **Retraso del IMSS:** se guarda la opinión de cada día y se marca el día del cambio. El texto dice «desde que el IMSS lo muestra», no desde que se pagó o se
  dejó de pagar. No se calcula ni promete un plazo; con unos meses de historial se podrá medir.
- **Un cambio a negativa es alerta** hasta que vuelva a positiva. Una falla del portal no borra la última opinión conocida ni la vuelve positiva.
- **Detalle:** historial de cambios y descarga del PDF. Un PDF de otro día avisa que ya no está vigente.

## Protecciones

- **Lista cerrada de peticiones:** solo entrar, leer el listado, descargar mi opinión y salir. Quedan bloqueados, entre otros: aceptar términos, autorizar a
  terceros, opinión pública, medios de contacto y **notificaciones**. Abrir una notificación puede darla por recibida ante el IMSS.
- **Recorre el menú, como una persona** (lo pidió el usuario): «Afiliación y Cobranza» → «32D Consultar Mi Opinión» → «Descargar». Los programas del portal sí corren con la
  sesión abierta, pero solo salen el contexto, el listado, el aviso de actividad, la renovación de la sesión y **una** descarga, que se habilita justo al pulsarla. A lo demás
  del Buzón se le contesta «no permitido» en la PC, y ninguna consulta sigue una redirección.
- **Límite que queda:** mientras corre la página de acceso hay envíos (`sendBeacon`) que el bloqueo no ve. Solo pueden ir a los dos servidores del IMSS.
- **Buzón sin activar:** si pide firmar términos o registrar contactos, sale y avisa «El cliente debe activar su Buzón IMSS». El motor nunca firma.
- **Captcha o bloqueo:** se detiene la corrida. No se intenta resolver ni se disfraza el navegador.
- **e.firma rechazada:** un solo intento; no vuelve a entrar hasta que cambie el `.cer`.
- **Portal caído:** dos fallas seguidas terminan la corrida.
- Ni la contraseña, ni el `.key`, ni el texto de una excepción llegan a bitácoras o al servidor.
- El Monitoreo SAT y el REPSE no cambian de comportamiento.

## Etapas

**204a — Prueba con un cliente (decide si se sigue).** `leer_imss.py`, a mano, con el navegador visible. Guarda el PDF en la PC y muestra sentido, vigencia, trabajadores
y tiempo. No toca la app ni la base. **Lo ejecuta el usuario**, con un cliente que lo autorice y cuyo Buzón ya esté activado. Antes de enviar una e.firma se comprueba
adónde viaja el `.key`. Se sigue si lee bien dos clientes, en dos días distintos, sin captcha ni bloqueo; de preferencia uno positivo y otro negativo.

**204b — Guardar y mostrar.** Tablas, rutas, «¿Descargar opinión del IMSS?» en la pestaña «Portales» y la vista.

**204c — Diario.** `imss_diario.py` y su tarea, que nace apagada. Se enciende después de publicar el servidor, con pocos clientes.

Si la 204a no pasa: el contador sube el PDF a mano a la misma vista. La 204b sirve casi igual en los dos casos.

## Cambios técnicos

**Tablas nuevas; ninguna existente cambia:**

- `imss_clientes`: `cliente_id` (PK), `requiere` (vacío = por definir), `intento_en`, `error`.
- `imss_opiniones`: `cliente_id`, `rfc`, `fecha`, `sentido` (`positiva`, `negativa`, `sin_opinion`), `vigencia`, `trabajadores`, `archivo`, `consultada_en`. Una
  por cliente y día. «Desde» y «Opinión del mes» se calculan; no se guardan.

**Rutas**, todas en `autorizacionMatriz.test.js`:

| Ruta | Quién |
|---|---|
| `GET /sat/imss`, `GET /sat/imss/:clienteId`, `GET /sat/imss/opiniones/:id/pdf` | Sección `imss`, lectura |
| `PATCH /sat/imss/:clienteId` (Sí o No) | Sección `imss`, edición |
| `GET /sat/buzon/imss`, `POST /sat/buzon/imss/:clienteId/resultado`, `PUT /sat/buzon/imss/:clienteId/pdf` | Motor, con `SAT_API_KEY` |

**Permisos:** sección nueva `imss`, igual que `repse` y también dependiente de Monitoreo SAT. Cada quien ve los clientes de su cartera, como en REPSE.

**Se modifican:** `seed.js`, `permisos.js` y su copia, `satRoutes.js`, `consolidarClientesRepetidos.js` (para no perder el historial al fusionar), el router, el
menú lateral y el dock, y la pestaña «Portales». Lo común con `repse_diario.py` (candado, rechazos, bitácora) se importa; si hay que moverlo, se pregunta antes.

## Criterios de aceptación

1. Un cliente en «No», «Por definir», inactivo o sin RFC válido nunca entra al portal.
2. Una respuesta con otro RFC, un sentido desconocido o un archivo que no sea PDF no se guarda, y se muestra como error.
3. Positiva, negativa y positiva en tres días dan dos cambios, con sus fechas; un día sin lectura no cuenta como cambio.
4. La opinión del mes es la primera del mes y no cambia con las siguientes.
5. Una falla conserva la última opinión, con su fecha.
6. Ninguna petición fuera de la lista cerrada sale hacia el IMSS.
7. Una e.firma rechazada no se vuelve a intentar.
8. Nadie ve ni descarga la opinión de un cliente fuera de su cartera.

## Verificación

Pruebas en rojo antes, con un portal simulado: ninguna prueba automática entra al IMSS ni usa una e.firma real. Puertas completas, navegador con cada rol y datos
`zz_test_`, y revisión de seguridad antes de cada etapa que use e.firma.

## Lo que NO entra

Activar Buzones, firmar, leer notificaciones, autorizar a terceros, avisos por correo, Infonavit, IDSE y Escritorio Virtual.

## Decisiones pendientes

1. **Qué clientes.** Recomendación: marcarlos uno por uno, porque hace falta su permiso y no todos tienen trabajadores.
2. **Horario.** Recomendación: 9:00 con un reintento a las 12:00, para tenerla en la mañana de los primeros días del mes.
3. **Permiso.** La e.firma se entregó para el SAT; usarla en el IMSS es otro uso. Recomendación: por escrito, y puede ser el mismo documento del REPSE.
4. **PDF de cada día.** Recomendación: guardarlos todos, porque cada uno solo vale el día en que se emite.
5. **Con qué clientes se prueba la 204a.**

## Reporte de la 204a

**Archivos:** `herramientas/sat/leer_imss.py` y `test_leer_imss.py`. No tocan la app, la base, el Monitoreo SAT ni el REPSE.

**Cómo se corre** (lo hace el usuario, en la PC del motor, desde la raíz del proyecto):

```powershell
herramientas\sat\motor\.venv\Scripts\python.exe herramientas\sat\leer_imss.py --sin-entrar
herramientas\sat\motor\.venv\Scripts\python.exe herramientas\sat\leer_imss.py --lista
herramientas\sat\motor\.venv\Scripts\python.exe herramientas\sat\leer_imss.py RFC
herramientas\sat\motor\.venv\Scripts\python.exe herramientas\sat\leer_imss.py --archivos
```

`--sin-entrar` solo abre la página de acceso, sin e.firma. Con un cliente, pide escribir el RFC para confirmar, hace un solo intento y guarda el PDF en
`%LOCALAPPDATA%\DelGrowSAT\imss_pruebas`, fuera del proyecto. Cada corrida genera una opinión en el historial del cliente.

**Comprobado:** pruebas contra un Buzón simulado que intenta firmar, autorizar, abrir notificaciones y mandar la contraseña; y la página real abre con el bloqueo puesto,
sin captcha y sin enviar nada del cliente (30-12-2026, 5 s).

**Revisión de seguridad (reviewer, 30-12-2026):** encontró dos fallas, ya corregidas y con prueba. La detección de fugas no veía la contraseña ni el `.key` en un formulario,
en base64, en la dirección, en una cabecera o con otro método; y una redirección con la sesión abierta podía llegar a una ruta prohibida. No detecta un secreto que la página
cifre antes de enviarlo. El cierre de sesión usa la misma dirección que el botón de salir del portal.

**Falla del primer intento, corregida:** el recuadro de la e.firma esconde sus ventanas con una hoja de estilos de `gob.mx`, que el lector bloquea; una de ellas tapaba el botón.
Ahora el lector las esconde, y si se agota el tiempo dice en qué paso. Se recorrió la página real de principio a fin con una e.firma inventada y las respuestas simuladas en la PC.

**Segundo intento:** el IMSS validó la e.firma, aceptó la entrada automática y abrió la sesión, sin captcha. Falló la primera consulta: el IMSS mandó a la página de entrada, que es lo
que hace cuando no reconoce la sesión. El portal la termina de abrir al cargar su portada; ahora el lector la pide como texto, sin ejecutar sus programas. La causa se dedujo del
código público y de cómo contesta sin sesión; falta confirmarla con el cliente.

**Cambio de ruta:** en vez de consultar por su cuenta, el lector usa la pantalla del portal, a petición del usuario. Se comprobó con el código real del portal
(menú, pantalla y descarga) y con la sesión y los datos simulados en la PC. Si se corta una petición del portal, él mismo cierra la sesión; por eso se le contesta «no permitido».

**Revisión del cambio de ruta, corregida y con pruebas:** el portal podía enviar algo al salir (ahora la sesión se cierra desde otra pestaña), seguir una redirección desde un
archivo o una ventana nueva, y pedir cosas con un `SharedWorker`; el sentido podía salir de un listado viejo (ahora solo cuenta un renglón nuevo, pedido después de la descarga);
y un doble envío o una falla del listado perdían un PDF ya generado (ahora se entrega y se avisa que falta el sentido).

**Tercer intento:** entró y se abrió el portal, pero no pidió los datos del cliente. **Causa sin confirmar.** La sospecha: el portal no encontró o no aceptó la clave de acceso y volvió
a su propia pantalla de entrada; con su código real y una clave vencida ocurre eso mismo, sin consultar nada. El reloj de la PC está bien. Ahora, si se detiene con la sesión abierta, el lector
muestra «Para sistemas, cómo quedó el portal»: rutas, respuestas, pantalla y si hay clave y cuánto le queda, sin mostrar su valor.

**Cuarto intento:** el diagnóstico mostró que la portada no contestó en los 60 s de espera; el usuario también notó que tarda en abrir. Eso corrige la sospecha del tercer intento: lo más probable
es lentitud del IMSS, no la clave. Sin sesión contesta en menos de 1 s. Con la sesión abierta el lector ahora espera hasta 3 minutos por paso, y el diagnóstico ya no se queda colgado.

**Primera lectura real correcta (quinto intento):** la espera de 60 s era la falla; con más tiempo el recorrido por el menú funcionó. El listado escribe «Opinión Positiva», y el lector ya lo reconoce.

Para la 204b:
- El PDF también trae el sentido en un texto fijo (`Opinion:POSITIVA`): conviene leerlo de ahí y compararlo con el listado.
- El número de trabajadores del listado no es el del PDF («trabajadores activos»). Mostrar el del PDF.
- Unos 2.5 minutos por cliente: 50 clientes serían unas 2 horas, si el IMSS responde igual.

**Sin comprobar:** el texto exacto de una negativa o de «sin opinión», otro cliente, otro día, y si el IMSS acepta entradas diarias.

| Fecha | Cliente (sin datos) | Opinión leída | Coincide con el PDF | Captcha o bloqueo | Tiempo |
|---|---|---|---|---|---|
| 30-12-2026 | Cliente 1 (el de las pruebas del REPSE) | No: el clic en «Validar» no llegó; no se envió nada | — | No | 60 s |
| 30-12-2026 | Cliente 1, segundo intento | No: entró, pero no se reconoció la sesión al consultar; no se generó opinión | — | No | — |
| 30-12-2026 | Cliente 1, tercer intento (por el menú) | No: entró, pero el portal no consultó los datos del cliente; no se llegó a descargar | — | No | 60 s |
| 30-12-2026 | Cliente 1, cuarto intento | No: entró, pero el portal no contestó en 60 s; no se llegó a descargar | — | No | 60 s |
| 30-12-2026 | Cliente 1, quinto intento | **Sí: positiva**, vigente hasta las 23:59 | Sentido y vigencia sí; trabajadores no (listado 20, PDF 14) | No | 152 s |

## Reporte de la 204b (30-12-2026)

**Qué cambió:** el visor (ahora «Visor de PDFs») tiene un tercer botón, «Opinión IMSS», y la etiqueta «IMSS» en cada cliente que ya la tiene. Se ve, se descarga y tiene
historial con positiva o negativa y el día en que cambió, como la 32-D. Usa los mismos permisos y la misma cartera del Monitoreo SAT. Un cliente con opinión del IMSS pero sin
revisiones del SAT también aparece.

- Tabla `imss_opiniones`: una fila por RFC y día; la última del día gana. El PDF va en la carpeta del SAT (`RFC/RFC_IMSS_AAAAMMDD.pdf`). No se usó `sat_revisiones`, porque ahí la
  revisión más reciente define el estado del SAT.
- Rutas: `PUT /sat/buzon/imss` (clave del motor), `GET /sat/imss`, `GET /sat/imss/:rfc` y `GET /sat/imss/opiniones/:id/pdf` (lectura de `monitoreo`).
- Lector: `leer_imss.py RFC --enviar`. Antes de entrar al portal comprueba que Delgrow Flow la pueda recibir. El sentido sale del PDF; si no coincide con el listado, se guarda sin sentido y se avisa.
  Si el envío falla, el PDF queda en la PC y no hay reenvío: hay que volver a correrlo, y eso genera otra opinión.
- Al fusionar clientes repetidos, sus opiniones pasan al que se conserva.
- Visor: una respuesta atrasada ya no puede mostrar el PDF de otro cliente (también para CSF y 32-D).

**Sin comprobar:** nada de esto en producción.

**Revisión (reviewer, 30-12-2026):** tres fallas del visor, corregidas. Dos venían de antes: al cambiar de cliente mientras cargaba podía quedar el PDF del anterior bajo el nombre del
nuevo; se reprodujeron en el navegador sin el arreglo y ya no ocurren con él. La tercera: si fallaba la lista del IMSS se perdían también la constancia y la 32-D; ahora solo se avisa.

**Opcionales:** reenviar un PDF ya descargado sin volver a entrar; avisar en el visor que la opinión del IMSS solo vale el día en que se emite.

**Pedirla desde la app (30-12-2026, a petición del usuario):** donde hay motor, el visor muestra «Pedir opinión de hoy» en «Opinión IMSS» para los clientes con e.firma registrada en esa PC
(también los que aún no tienen documentos). Pide confirmación, corre `leer_imss.py RFC --enviar --confirmado` con Edge a la vista y, al terminar, muestra el PDF o el motivo de la falla.
Rutas `GET/POST /sat/motor/imss`, con permiso de edición de `monitoreo`; una petición a la vez. En Docker no hay motor y el botón no sale.
Comprobado con el motor simulado y con la cadena real hasta la página pública del IMSS, sin entrar con ningún cliente.

**Primera petición real desde el visor (30-12-2026, 18:30):** correcta con el cliente 1. Opinión positiva, vigente hasta las 23:59; el PDF quedó completo (777 KB), ligado al cliente, y su sentido
coincide con el guardado. Sigue faltando un segundo cliente en otro día antes de la tarea diaria (204c).

## Propuesta de la 204c: descarga diaria (30-12-2026, aprobada con «Constrúyela apagada»)

Sustituye a las decisiones de horario y clientes de arriba donde difieran.

**Medido en esta PC:** 52 clientes con e.firma en el motor. El SAT corre a las 7:00 (en la semana terminó entre las 7:08 y las 8:46), y sus reintentos a las 10:30 y 13:30 (hasta las 10:47 y las 13:48).
El REPSE tiene reservadas las 15:00, sin encender. Una lectura del IMSS tomó 152 s; con pausa de 20 s son unos 3 minutos por cliente. Es una sola medida.

| Tema | Propuesta |
|---|---|
| Horario | Lunes a viernes a las 11:00, entre los reintentos del SAT. Segunda vuelta a las 17:00 solo para quien falló |
| Clientes | Solo los marcados «Sí» en «¿Descargar opinión del IMSS?», uno por uno, en «Portales». Nadie nace marcado |
| Arranque | 3 clientes durante 5 días hábiles; después 10; después el resto. Solo se sube si no hubo captcha ni bloqueo |
| Tope | 35 clientes por corrida (unas 1:45 h) y 2 h de límite. Si son más, se rota quién empieza, como en el REPSE |
| Una al día | Si ya hay opinión de hoy, no se pide otra, tampoco en la segunda vuelta |
| Se detiene | Con un captcha o bloqueo, ese día ya no hay segunda vuelta. También con dos fallas seguidas del portal |
| e.firma rechazada | No vuelve a entrar hasta que cambie el `.cer` |
| Buzón sin activar | No se reintenta a diario: se avisa y se vuelve a probar los lunes |
| Navegador | Visible, como en las lecturas correctas. Antes de ocultarlo hay que probarlo con un cliente: no se sabe si el IMSS lo acepta |
| Espacio | 0.78 MB por PDF: con 52 clientes, unos 850 MB al mes. La PC tiene 262 GB libres. La copia de la PC se borraría tras enviarla |

**Lo que se construye:** tabla `imss_clientes` (`cliente_id`, `requiere`, `intento_en`, `error`), la pregunta en «Portales», rutas para que el motor pida la lista y reporte fallas,
`imss_diario.py` con candado compartido con el botón del visor, la tarea (nace apagada) y, en el visor, el motivo de la última falla.

**Antes de encenderla:** (1) permiso de cada cliente para usar su e.firma en el IMSS; (2) leer bien a un segundo cliente en otro día; (3) publicar la 204 en producción: la tarea enviaría allá, y hoy
producción no tiene la tabla ni las rutas.

**Riesgos:** entrar a diario desde la misma PC puede provocar un captcha o un bloqueo, también para quien entre a mano; no se esquiva. La PC debe estar encendida y con la sesión de Windows abierta.

## Reporte de la 204c (30-12-2026): construida, con la tarea APAGADA

**Qué hay:** tabla `imss_clientes`; «¿Descargar opinión del IMSS?» en «Portales» (edición de `monitoreo`); rutas `GET/PATCH /sat/imss/clientes/:id`, `GET /sat/buzon/imss` y
`POST /sat/buzon/imss/:id/resultado`; aviso con la última falla en el visor; `imss_diario.py`, `imss_diario.bat` y `programar_imss.ps1`. La tarea «DelGrow - Opinion IMSS diaria» existe en la PC
del motor, deshabilitada, de lunes a viernes a las 11:00 y 17:00. Bitácora: `imss_AAAAMM.log`.

**Diferencias con la propuesta:** no empieza otro cliente después de 1 h 40 min (la tarea corta a las 2 h); una opinión pedida hoy en esta PC, a mano o con el botón, se envía en vez de pedir otra;
si la primera corrida se corta, la segunda sigue con los que faltaban; si la página quiso sacar la contraseña o el `.key`, la diaria se detiene para todos hasta una corrida correcta con `--solo RFC`.

**Encender** (después de publicar el servidor, con permisos y una segunda lectura en otro día): `programar_imss.ps1 -Encender`. Apagar: deshabilitar la tarea en el Programador de tareas; correr el
script sin `-Encender` conserva el estado que tenga.

**Revisión independiente:** «cambios necesarios»; corregidos los tres: un 403 por bloqueo contaba como e.firma rechazada, un rechazo desde el botón no lo recordaba la diaria y una fuga no se avisaba en
el visor. También, RFC repetido, captcha con `--solo`, reaviso del rechazo y márgenes de tiempo.

**Comprobado:** pruebas del motor, del servidor y del frontend, y navegador (marcar, guardar, falla y recuperación) con la corrida real contra el servidor local y el portal simulado.
**Sin comprobar:** una corrida diaria con el IMSS real, la tarea encendida y producción. No se corrió el resto de las pruebas del backend.

**Opcionales:** avisar si un cliente en «Sí» tiene un RFC mal escrito (hoy se omite sin aviso); guardar la vigencia al reenviar una copia; anotar el intento antes de entrar.
