# Rebanada 200 — REPSE: leer el periodo de renovación en el portal con la e.firma (PLAN)

- **Estado:** sustituido por la rebanada 202 (REPSE diario). No se programó.
- **Riesgo:** alto (e.firma de clientes, columnas nuevas y un portal donde se puede cancelar un registro).
- **Implementa / revisa:** `implementer` (Sonnet) / `reviewer` (Opus), más la skill `revision-seguridad`.

## Historia

Como contador, quiero que la vista REPSE muestre el periodo de renovación que da el propio portal, para no depender solo de un cálculo.

## Qué se comprobó (30-12-2026)

- El acceso pide `.key`, `.cer` y contraseña. No se vio captcha; no se probó si aparece después de varios accesos.
- El formulario **envía los tres al servidor de la STPS** (`POST /autenticar-publico`). No firma en el equipo.
- Con la sesión abierta por el usuario, `/vista-registro` muestra «Periodo de renovación: 2027-07-01 al 2027-09-30» y el folio. La fecha de registro
  sale vacía. El periodo es igual al que ya calcula la app con el RFC (rebanada 199).
- La misma pantalla tiene **«Cancelar registro»** y **«Actualizar datos»**, y el mismo acceso sirve para registrarse.
- El motor ya guarda los `.cer` y `.key` en el resguardo de la PC y la contraseña en el Administrador de credenciales.

**No comprobado:** cómo se ve la pantalla durante el periodo de renovación, con un registro cancelado o con un cliente sin REPSE.

## Cómo funcionaría

1. El motor pregunta al servidor qué clientes faltan. Entran solo los que tienen permiso para usar su e.firma, están vigentes en el padrón y no están
   marcados «No» en «¿Requiere REPSE?».
2. De esos, atiende los que tienen e.firma registrada y vigente en esa PC. Uno a la vez, después de la descarga diaria y con el mismo candado.
3. Entra, lee periodo y folio, cierra la sesión del portal y manda **solo las fechas y el folio**.
4. El servidor acepta el dato si el folio coincide con el del padrón. La vista usa ese periodo y dice «Confirmado en el portal».
5. Sin dato del portal, la vista sigue con el periodo calculado.

**Frecuencia:** una vez por registro. El periodo no cambia hasta que se renueva, así que solo se vuelve a leer si cambia el vencimiento o el folio en el
padrón. No hay accesos diarios.

## Protecciones

- **Solo lectura, por bloqueo:** el navegador del motor rechaza toda petición al portal que no sea la entrada (`/autenticar-publico`), abrir
  `/vista-registro` o cerrar la sesión. No pulsa ningún botón de la pantalla del registro. Prueba automática: un intento de cancelar o actualizar no sale.
- **Permiso por cliente, apagado al inicio:** la e.firma se entregó para el SAT; usarla en la STPS es otro uso.
- **Destino fijo:** solo `https://repse.stps.gob.mx`, con certificado válido. Si redirige a otro sitio, se detiene antes de cargar la e.firma.
- **Un intento por cliente:** si la rechaza, no insiste; queda anotado y lo revisa una persona. Con dos fallas seguidas del portal, termina la corrida.
- **Nada sensible fuera de la PC del motor:** ni en el servidor, ni en bitácoras, ni en capturas de diagnóstico.
- Si aparece un captcha, se detiene. No se intenta resolver.

## Etapas

**200a — Prueba con un cliente (decide si se sigue).** Script del motor que se corre a mano, con el navegador visible, y solo imprime periodo y folio. No
toca la base ni la app. **Lo ejecuta el usuario** en la PC del motor. Se sigue si lee bien al menos dos clientes, uno de ellos en su periodo de renovación.

**200b — Guardar y mostrar.** Columnas nuevas, las dos rutas del motor, el permiso por cliente y «Confirmado en el portal» en la tabla y el detalle.

**200c — Automático.** El motor lo corre después de la descarga diaria, solo con los pendientes. Los errores se ven en el detalle del cliente.

## Cambios técnicos

**`repse_registros`, columnas nuevas (todas aceptan vacío; no se borra nada):** `usar_efirma` (0 al inicio), `portal_folio`, `portal_inicio`,
`portal_fin`, `portal_vencimiento` (el del padrón cuando se leyó, para saber si caducó), `portal_leido_en`, `portal_error`.

**Rutas** (en `autorizacionMatriz.test.js`):

- `GET /sat/repse/motor/pendientes` y `POST /sat/repse/motor/resultado`: solo con `SAT_API_KEY`.
- `PATCH /sat/repse/:clienteId/efirma`: da o quita el permiso; edición de «efirma» y de «repse». Queda en la bitácora de seguridad.

**Archivos**

- Nuevos: `herramientas/sat/leer_repse.py` y `test_leer_repse.py`.
- Se modifican: `descargar_y_enviar.bat` (200c), `seed.js`, `RepseModel.js`, `repseController.js`, `satRoutes.js`, `consolidarClientesRepetidos.js`,
  `estadoRepse.js`, `RepsePage.vue`, `RepseDetalleDialog.vue`, `satService.js` y sus pruebas.
- El motor corre en vivo desde esta carpeta: `leer_repse.py` no se conecta a ninguna tarea hasta la 200c.

## Criterios de aceptación

1. Sin permiso, un cliente nunca aparece como pendiente para el motor.
2. El periodo del portal gana al calculado; si el vencimiento o el folio del padrón cambian, deja de mostrarse hasta volver a leerlo.
3. Un folio distinto, fechas mal formadas o un periodo al revés no se guardan.
4. Si el periodo del portal y el calculado no coinciden, el detalle muestra los dos.
5. Ninguna petición distinta de las permitidas sale hacia el portal.
6. Una falla del portal no borra lo guardado ni cambia el semáforo.
7. Ni la contraseña ni el contenido de la llave aparecen en bitácoras, errores o respuestas.

## Verificación

Pruebas en rojo antes, con un portal simulado en la PC; ninguna prueba automática entra al portal real ni usa una e.firma real. Puertas completas de
backend y frontend, navegador con los cuatro roles y datos `zz_test_`. Revisión de seguridad antes de la 200b.

## Lo que NO entra

Renovar, actualizar o cancelar registros; descargar el acuerdo de «Emisiones»; clientes sin e.firma registrada en el motor; ICSOE y SISUB.

## Decisiones pendientes

1. **¿Vale la pena?** Hoy el dato del portal es igual al calculado. Recomendación: hacer solo la 200a y seguir únicamente si el portal muestra algo distinto.
2. **Permiso de los clientes** para usar su e.firma en el REPSE: quién lo pide y cómo se registra. Recomendación: por escrito.
3. **Quién puede activarlo** en la app. Recomendación: administrador y contador con edición en «Registrar e.firma» y «REPSE».
