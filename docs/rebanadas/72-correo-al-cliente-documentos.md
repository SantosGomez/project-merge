# 72 — Correo al cliente en Recepción de documentos

- **Riesgo:** alto (correos a personas fuera del despacho; cambia `utils/correo.js`, que usan todos los módulos)
- **Implementa:** Claude (`implementer`, Sonnet)
- **Revisa:** Claude (`reviewer` con modelo Opus)
- **Estado:** implementada y probada por el usuario (2026-12-04); commit `6311314`. El reporte del implementer y el veredicto del reviewer no se transcribieron.

## Historia

Como cliente del despacho, quiero recibir un correo cuando entrego documentación, cuando mi trabajo está listo y cuando lo recojo, para tener constancia de cada paso sin llamar al despacho.

## Criterios de aceptación

1. **Solo si se pidió:** se envía únicamente si el documento tiene `notificar_correo = 1` (interruptor de la recepción) y el cliente tiene `clientes.email`. Destinatario: `clientes.email`, nunca una cuenta de usuario.
2. **Tres momentos** (decisión del usuario, 2026-12-03), siempre después del `commit`, sin esperar (como la 71) y nunca si la operación falla:
   1. **Recepción** (`POST /doc/documentos`, cliente → recepción): «Recibimos tu documentación». Detalles: folio, fecha y hora de recepción, asunto, tipo de documento, periodo y empresa del grupo que recibió.
   2. **Completado** (`POST /doc/documentos/:id/estado` a `COMPLETADO`, contador → recepción): «Tu trabajo está listo para recoger». Detalles: folio, asunto, periodo y empresa.
   3. **Entrega al cliente** (`POST /doc/documentos/:id/entrega-cliente`, recepción → cliente): «Recogiste tu trabajo». Detalles: folio, asunto, periodo, fecha y hora de entrega y nombre de quien recogió.
3. **Una sola vez el de «Completado»:** si el documento ya había pasado antes a `COMPLETADO` (otra fila en `documento_historial` con `estado_nuevo = 'COMPLETADO'`), no se envía otra vez. Sin columna nueva.
4. **Contenido para externos:** sin botón ni enlace a la app, sin nombres de contadores ni de usuarios internos (salvo el nombre de quien recogió, que da el cliente), sin observaciones ni prioridad, sin fecha límite interna. Saludo con la razón social del cliente. Pie: «Este correo se envió automáticamente; para cualquier duda comunícate con el despacho.»
5. **`utils/correo.js`:** nueva función `enviarCorreoExterno({ para, nombre, asunto, texto, categoria, detalles })` que reutiliza la plantilla (sin botón y con el pie para externos) y la misma configuración SMTP. Sin `SMTP_HOST` no envía; en pruebas solo con `configurarCorreoPrueba`. `avisarPorCorreo` y los correos de Casos, Juntas y Auditorías no cambian (sus pruebas siguen en verde).
6. **Sin correo del cliente:** en «Nueva recepción», si el interruptor está encendido y el cliente elegido no tiene correo, se muestra debajo del interruptor: «Este cliente no tiene correo registrado: no recibirá avisos. Agrégalo en Ajustes → Clientes.» (no bloquea el registro). En el servidor, si falta el correo, no se envía y se registra con `registrar` de `bitacoraSeguridad` (no en `documento_historial`, que da las fechas del Dashboard y del semáforo).
7. **Texto del interruptor:** pasa de «Notificar al cliente por correo al finalizar» a «Avisar al cliente por correo (recepción, trabajo listo y entrega)», con tooltip. El valor guardado no cambia.
8. Pruebas con transportador falso: un caso de envío por cada momento, no envío con interruptor apagado, sin correo del cliente, con operación fallida y al completar por segunda vez; y que el texto/HTML no contenga observaciones, nombre del contador ni `APP_URL`.

## Archivos autorizados

- `Backend/src/utils/correo.js` y `Backend/test/correo.test.js`
- `Backend/src/modulos/documentos/logica/avisosCorreo.mjs` y `avisosCorreo.test.mjs`
- `Backend/src/modulos/documentos/rutas/documentos.mjs` y sus pruebas (`documentos.test.mjs`, `documentos.firmas.test.mjs`, `documentos.entregaCliente.test.mjs`)
- Lo necesario para que el frontend sepa si el cliente tiene correo (campo `tieneCorreo` en la respuesta que ya llena el buscador de clientes de la recepción; el implementer dice cuál antes de tocarla)
- `Seguimiento-proyectos/src/modulos/documentos/pages/IndexPage.vue` (aviso y texto del interruptor) y su prueba de textos

Fuera de esta lista, el implementer para y pregunta.

## Notas del orquestador

- Remitente: por ahora el Gmail de pruebas de `Backend/.env` (decisión del usuario). Para clientes reales falta la cuenta @delgrow.mx (pendiente en MEMORY.md).
- **NO entra:**
  - Volver a notificar a mano o reenviar (pendiente en MEMORY.md, decisión del usuario).
  - Adjuntar los PDF de los acuses (se guardan en la carpeta del cliente después del registro; sería otra rebanada).
  - Cambios de esquema.
- Trampa: si la primera vez que se completó el cliente no tenía correo y se agrega después, una segunda finalización no envía (regla de una sola vez). Aceptado.
- Probar en navegador con Gmail o Mailpit, usando un cliente de prueba con un correo del usuario, nunca un cliente real.

---

## Reporte del implementer

1. Rebanada completada:
2. Archivos modificados:
3. Prueba en rojo y por qué falló:
4. Puertas (verde / rojo / no aplica):
5. Decisiones no cubiertas:
6. Para la memoria:

## Veredicto del reviewer (vuelta 1)

VEREDICTO:

---

## Prueba del usuario (2026-12-04)

El usuario probó la rebanada por su cuenta y funcionó. El alcance final incluyó el acuse PDF adjunto al correo, aprobado después de la propuesta (la nota «NO entra» de las Notas del orquestador quedó sin efecto).
