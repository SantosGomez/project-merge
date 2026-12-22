# 147 — Notificar al cliente y cumplimientos por persona en «Resumen del despacho»

- **Riesgo:** alto (correo a personas externas y alcance de datos de todo el despacho)
- **Estado:** implementada, revisada (`reviewer`, Opus) y probada en navegador; sin publicar

## Decisiones del usuario (2026-12-22)

- Se notifica solo por **correo** (al registrado en el cliente). WhatsApp no.
- **Rápida:** según el estado. Si algo falta, lista lo pendiente con su fecha límite; si todo está cumplido, lo informa. **Personalizada:** parte del mismo texto y se edita (asunto, mensaje y si lleva la lista de obligaciones).
- Por persona: las cifras de **sus clientes asignados** y, aparte, cuántas obligaciones **capturó** en el mes.
- Con «Resumen del despacho» (Brenda) se **ve y se notifica** a cualquier cliente; no se edita lo ajeno.

## Qué cambió

- **Cumplimientos:** botón «Notificar» por cliente (tabla y tarjetas), para quien edita la sección.
- **Resumen del equipo:** pestaña «Cumplimientos» (`CumplimientosEquipo.vue`) para el administrador y el contador con `resumen_despacho`: auxiliares primero, después contadores; al elegir un nombre, sus clientes solo de consulta. Con `lectura` se ve; con `edicion` también se notifica.
- **API:** `GET /cumplimientos/equipo`, `GET /cumplimientos/equipo/:usuarioId`, `GET` y `POST /cumplimientos/clientes/:clienteId/notificacion`.
- `utils/correo.js`: el HTML respeta los saltos de línea del texto (antes se perdían).

## Reglas

- El correo nunca lleva observaciones, nombres internos ni enlaces. El destinatario sale solo de la base.
- Si el estado cambió desde la vista previa: 409, y el diálogo muestra el texto nuevo.
- Solo hay éxito si el servidor de correo aceptó el envío (502 si falla). Si no contesta en 20 s, 504 «no sabemos si salió»: el servidor corta antes que el navegador (28 s) y nginx (30 s), para no invitar a un envío doble.
- Un cliente con varios responsables cuenta en cada uno: las filas no se suman para obtener el total del despacho.
- «Capturó» sale de `cumplimientos_historial` (existe desde la 124).

## Fuera de alcance

- No se guarda en pantalla a quién se notificó ni cuándo (solo queda en la bitácora del servidor); requeriría una tabla nueva.
- «Practicante» no es un rol de Seguimiento: aparecen como auxiliares o contadores según su cuenta.

# 147b — Notificar un solo cumplimiento, con motivo

- **Riesgo:** alto (correo a personas externas)
- **Estado:** implementada, revisada (`reviewer`, Opus) y probada en navegador; sin publicar

## Decisión del usuario (2026-12-22)

Notificar es **por cumplimiento**: el botón va en el diálogo donde se modifica (`CumplimientoCeldaDialog.vue`) y abre un menú para elegir el motivo. Se conserva lo que ya existe (botón por cliente, Rápida/Personalizada, permisos). El usuario confirmará después el texto exacto del segundo motivo.

| Motivo (`motivo`) | Opción del menú | Ayuda visible bajo la opción |
| --- | --- | --- |
| `informacion` | Falta información del cliente | Le pide lo que falta para poder presentarla. |
| `aprobacion` | Falta la aprobación del cliente | Para presentarla y, si lleva pago, generar la línea de captura. |

## Servidor

- `GET …/clientes/:clienteId/notificacion` acepta además `obligacion_id` y `motivo`; `POST` los acepta en el cuerpo. Van los dos o ninguno: uno solo, un id inválido o un motivo desconocido da 400. Sin ellos, todo se comporta igual que hoy.
- La obligación debe ser de ese cliente y estar activa; si no, 404. El alcance se comprueba antes, igual que hoy.
- `armarAvisoDeObligacion(periodo, obligacion, motivo)` en `utils/avisoCumplimientoCliente.js`: devuelve la misma forma que `armarAviso`, con `tipo` igual al motivo y en `detalles` solo esa obligación (fecha límite o «Pendiente»). Si ya no está pendiente ni en proceso, devuelve `null`.
- Con `aviso` nulo por eso, la rápida responde 409 (`ERROR_CAMBIO`), no el 400 de «nada que avisar». La personalizada con la lista también da 409 (ya lo hace al comparar `tipo`).
- `config/obligaciones.js`: `llevaPago` por obligación (falso en DIOT y Balanza; una obligación fuera de la lista, falso).
- La bitácora agrega `obligacionId` y `motivo`.

Textos (`{o}` obligación, `{mes}` como «noviembre de 2026»):

- `informacion`: asunto `Información pendiente: {o} de {mes}`; mensaje `Nos falta información de tu parte para cumplir con la obligación «{o}» de {mes}. Envíanosla lo antes posible para poder presentarla.`
- `aprobacion` con pago: asunto `Falta tu aprobación: {o} de {mes}`; mensaje `Necesitamos tu aprobación de la obligación «{o}» de {mes} para generar la línea de captura con la que podrás hacer el pago. Confírmanosla lo antes posible.`
- `aprobacion` sin pago: mismo asunto; mensaje `Necesitamos tu aprobación de la obligación «{o}» de {mes} para presentarla. Confírmanosla lo antes posible.`

## Pantalla

- `CumplimientoCeldaDialog.vue`: botón «Notificar» (icono `mail`, separado a la izquierda de Cancelar/Guardar) con `q-menu` de las dos opciones. Solo si el estado **guardado** es Pendiente o En proceso. Con cambios sin guardar, el menú dice «El correo usa la fecha límite guardada. Las observaciones nunca se envían.». Elegir un motivo no cierra ni pierde el formulario.
- `NotificarClienteDialog.vue` se reutiliza encima, con props opcionales `obligacion` (`id`, `nombre`) y `motivo`. El título y el contexto dicen el motivo y la obligación. El interruptor pasa a «Incluir la obligación y su fecha límite al final». Sin esas props queda igual.

## Reporte (2026-12-22)

- Hallazgos del revisor, corregidos: (media) la personalizada quedaba en un 409 repetido si la obligación se cumplía mientras se escribía; (baja) la bitácora perdía el motivo al fallar el envío (la causa va ahora en `causa`). También: «Reintentar» ya no borra el texto editado.
- Pruebas: backend, los archivos de cumplimientos, correo y permisos; frontend completo, con la única falla previa de la 139. La suite completa del backend no se repitió tras la 147b.
- Navegador (contador; 833, 375 y 320 px; buzón falso): motivo de aprobación en ISR y DIOT, rápida y personalizada, 409 y reintento, y el formulario del cumplimiento conserva lo no guardado. El motivo de información se comprobó solo con pruebas.
