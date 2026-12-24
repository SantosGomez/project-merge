# Propuesta 169-173 — Cliente por secciones, física o moral, anual o mensual y varios contactos

**Estado:** propuesta, sin programar. Pedida por el usuario el 2026-12-24. Cada rebanada se puede aprobar y publicar por separado.

## Cómo está hoy

- El alta y la edición son una sola columna larga, repetida en dos formularios: cartera (`ClienteCarteraDialog.vue`) y Ajustes (`ClienteCatalogoDialog.vue`).
- No se guarda si el cliente es persona física o moral.
- Las obligaciones son mensuales. Solo «Avisos de transporte» es anual, y lo es por obligación (`mes_entrega`), no por cliente.
- Cada cliente tiene un solo correo y un solo teléfono (`clientes.email`, `clientes.telefono`). No se envía nada por WhatsApp.
- Producción, clientes activos: 224; 193 sin RFC, 23 con correo, 2 con teléfono y 27 con obligaciones asignadas.

## Resumen

| Rebanada | Qué entrega | Base de datos | Riesgo |
| --- | --- | --- | --- |
| 169 | Formulario por secciones: pasos al crear, pestañas al editar | Sin cambios | Medio |
| 170 | Persona física o moral | 1 columna | Bajo |
| 171 | Cliente mensual o anual, con su fecha | 2 columnas | Alto |
| 172 | Varios correos y números de WhatsApp | 1 tabla | Medio |
| 173 | Notificar a varios contactos y abrir WhatsApp | Sin cambios | Alto |

La 169 va primero porque da lugar a los campos de las demás. La 173 necesita la 172.

## 169 — Formulario por secciones

| Sección | Campos de hoy | Se agregan después |
| --- | --- | --- |
| Datos | Clave, razón social, RFC | Física o moral (170) |
| Contacto | Correo, teléfono | Más correos y WhatsApp (172) |
| Cumplimientos | Dictaminada, transporte | Mensual o anual y fecha (171) |
| Contadores (solo en el alta de Ajustes) | Contadores | — |

- **Nuevo cliente:** `q-stepper` con «Siguiente» y «Atrás». Cada paso valida lo suyo antes de avanzar. Nada se guarda hasta «Agregar cliente», en el último paso.
- **Editar:** `q-tabs`. Se entra a cualquier sección y «Guardar cambios» guarda las tres. Si hay un error en otra pestaña, se abre esa y se enfoca el campo.
- Cambiar de paso o pestaña no pierde lo escrito, y «¿Descartar los cambios?» sigue igual.
- Los campos se escriben una sola vez, en componentes por sección que usan los dos formularios. Los permisos no cambian.
- En celular, el paso muestra solo su icono y el nombre del actual; las pestañas se deslizan. Se prueba a 320 px.

## 170 — Persona física o moral

- Columna `clientes.tipo_persona` (`fisica`, `moral` o vacía = «Sin definir»).
- Selector «Persona física / Persona moral» en Datos. Obligatorio al crear; al editar un cliente anterior puede seguir sin definir.
- Con RFC se elige solo: 12 caracteres es moral y 13, física. Si no coinciden, no se guarda y se explica. Los RFC genéricos (`XAXX010101000`, `XEXX010101000`) no deciden el tipo.
- Al publicar se llena para los 31 activos que ya tienen RFC. Los otros 193 quedan «Sin definir».
- Se ve en la lista de clientes de Ajustes.

## 171 — Cliente mensual o anual

- Interruptor «Cliente anual» en Cumplimientos. Apagado es mensual, como hoy, y nadie cambia al publicar.
- Encendido pide día y mes de entrega, por ejemplo 31 de marzo. Columnas `clientes.anual_mes` y `clientes.anual_dia`; vacías = mensual. Se repite cada año.
- Sus obligaciones asignadas aparecen una sola vez al año, en el mes que corresponde a esa entrega, con esa fecha exacta: sin días adicionales por RFC y sin recorrerla por fin de semana.
- El resto del año, en Cumplimientos se lee «Anual · entrega el 31 de marzo» en lugar de «Sin obligaciones asignadas», y no cuenta como pendiente ni vencido.
- «Avisos de transporte» conserva su propio mes.
- Pasar de mensual a anual no borra nada: lo capturado en otros meses se conserva y vuelve a verse si regresa a mensual.
- **Lo delicado:** la regla del mes (`condicionDeMes`) se usa en el tablero, totales, exportación, edición por lote, avisos, notificaciones y resumen del despacho. Debe cambiar en todos a la vez, con pruebas en cada uno.
- **Efecto a considerar:** Cumplimientos trabaja el mes anterior. Lo que se entrega el 31 de marzo está en febrero, y ese mes se abre el 1 de marzo.

## 172 — Varios correos y WhatsApp

- El correo y el teléfono actuales siguen siendo los principales, así Recepción de documentos no cambia.
- Tabla `cliente_contactos`: cliente, tipo (`correo` o `whatsapp`), valor, nombre opcional («Contabilidad», «Dueño») y si recibe avisos.
- En Contacto, botones «Agregar correo» y «Agregar WhatsApp»; cada renglón se puede quitar. Hasta 5 adicionales de cada tipo, sin repetir.
- WhatsApp se guarda con lada; si se escriben 10 dígitos se toma como México (+52).
- Los adicionales se ven en el expediente del cliente. Al fusionar clientes repetidos, los contactos se conservan.

## 173 — Notificar a varios contactos

- El diálogo «Notificar» muestra los correos del cliente con casillas; vienen marcados el principal y los que reciben avisos.
- Cada persona recibe su propio correo y no ve los de los demás. Al final se dice a quién se envió y a quién no; «Reintentar» solo va a los que fallaron.
- **WhatsApp:** botón por número que abre WhatsApp con el mensaje ya escrito; la persona revisa y pulsa enviar. No tiene costo ni necesita otra cuenta, pero el sistema no puede saber si se envió, así que no lo dará por enviado.
- El envío automático por WhatsApp requiere contratar la API de WhatsApp Business: número verificado, plantillas aprobadas y costo por mensaje. Quedaría como proyecto aparte.
- Cambia la decisión del 2026-12-22 («WhatsApp no»).

## Decisiones pendientes

1. **¿Un cliente anual hace solo lo anual?** Propuesta: sí, todas sus obligaciones pasan a una vez al año. Si los mensuales también presentan declaración anual, conviene agregar además una obligación «Declaración anual», y eso cambia la 171.
2. **¿La fecha anual se repite cada año?** Propuesta: sí, día y mes.
3. **¿Se propone la fecha según el tipo?** Propuesta: al encender «Cliente anual», moral 31 de marzo y física 30 de abril, siempre editable.
4. **¿WhatsApp con botón o automático?** Propuesta: botón.
5. **¿Los contactos adicionales reciben también los correos de Recepción de documentos?** Propuesta: por ahora no, solo Cumplimientos.

## Detectado al revisar

En Documentos › Clientes, el botón «Enviar recordatorio de documentos» dice «Recordatorio enviado vía WhatsApp/Email», pero no envía nada (`ClientesPage.vue`, `recordatorio`). Conviene ocultarlo o hacerlo funcionar con la 173.

---

# Reporte (2026-12-24)

Hechas las rebanadas 169 a 173. Sin publicar en producción.

- **169, secciones:** un solo `ClienteFormulario.vue` para Ajustes y la cartera. Alta por pasos (cada uno valida lo suyo) y edición por pestañas (si el error está en otra, la abre).
- **170, física o moral:** `clientes.tipo_persona`. Lo decide el RFC; sin RFC se elige a mano. El formulario lo exige al dar de alta; el servidor no, para no romper otras altas (la provisional, la importación). Los clientes con RFC se llenan solos en la migración.
- **171, anual:** `clientes.anual_mes` y `anual_dia`. Todas sus obligaciones salen solo en el periodo que se entrega en ese mes; las que ya tienen mes propio («Avisos de transporte») lo conservan. El 29 de febrero cae en 28 si el año no es bisiesto.
- **172, contactos:** tabla `cliente_contactos`, hasta 5 correos y 5 WhatsApp por cliente, solo para Cumplimientos.
- **173, avisos:** «Notificar» envía un correo aparte a cada contacto elegido, dice cuál salió y reintenta solo los fallidos. WhatsApp abre el mensaje escrito; la app no sabe si se envió.

## Revisión independiente

Siete hallazgos. Corregidos seis: el alta desde la cartera no mandaba los datos nuevos (grave), la fusión de repetidos perdía la fecha anual o el tipo, un doble clic en «Siguiente» guardaba sin ver el último paso, el RFC que completa el SAT no actualizaba el tipo, y «Notificar» podía repetir un correo ya enviado. Queda como límite: al fusionar puede haber más de 5 contactos de un tipo; no se pierden, pero hay que quitar los sobrantes para guardar otros cambios de contactos.

## Verificación

Backend 2314 (`verificarPruebas`) + 417 (`.test.mjs`), frontend 3912, lint, build y prettier en verde. En navegador, con administrador y contador, a 833 y 320 px: alta por pasos, edición, tablero anual, envío con un correo aceptado y otro rechazado (SMTP falso) y alta desde la cartera. Sin probar: un envío real de correo y abrir WhatsApp en un teléfono. 0 filas `zz_test_`.

## Límites conocidos

- Las fechas límite se generan solo para el periodo en curso (ya era así): en otros meses la obligación anual sale «Sin fecha».
- En Documentos › Clientes, «Enviar recordatorio de documentos» dice que envió por WhatsApp o correo, pero no envía nada. Es de la maqueta original; no se tocó.
