# Guía para configurar la API de WhatsApp (Meta Cloud API)

Lista de pasos para completar la configuración de WhatsApp Business Platform (app `DelgrowAvisos` en Meta for Developers) e integrarla primero en **Recepción de documentos** (avisos a clientes) y después en **Seguimiento**.

---

## 1. Prueba inicial en Meta (*Paso 1. Pruébalo*)

1. En **WhatsApp → Paso 1. Pruébalo**, haz clic en **Generar token** (este token caduca en 24 horas y sirve solo para pruebas).
2. Selecciona un número destinatario de prueba verificado y haz clic en **Enviar mensaje** con la plantilla `hello_world` para confirmar que llega a WhatsApp.

---

## 2. Configuración de producción (*Paso 2*)

En el menú izquierdo de Meta for Developers entra a **WhatsApp → Paso 2: Configuración de producción**:

1. **Agregar el número real del despacho** (celular o fijo):
   - El número **no debe tener** una cuenta activa de WhatsApp ni WhatsApp Business App. Si ya tiene una, elimínala primero desde la app del teléfono (*Ajustes → Cuenta → Eliminar cuenta*).
   - Configura el nombre para mostrar (ej. `Grupo DelGrow`) y verifica el número por SMS o llamada.
   - Anota el **nuevo `Phone Number ID`** asignado a este número real (no uses el del número de prueba `+1 555...` en producción).
2. **Agregar método de pago:**
   - En **Meta Business Suite → Facturación y pagos**, vincula una tarjeta para cubrir los mensajes entregados.
   - Referencia de costo (México `+52`): ~\$0.0085 USD (~0.16 MXN) por mensaje de plantilla de **Utilidad** entregado; sin renta mensual. Las respuestas dentro de una ventana de 24 h iniciada por el cliente son gratuitas.

---

## 3. Verificación del negocio (*Paso 3*)

En **WhatsApp → Paso 3: Verificación del negocio** (Centro de seguridad de Meta Business Suite):

- Sube la documentación oficial de **Grupo DelGrow S.C.** (Constancia de Situación Fiscal / acta constitutiva, comprobante de domicilio y dominio/correo corporativo) para habilitar límites reales de envío y permitir pasar la app a producción.

---

## 4. Generar el Token Permanente (Usuario del sistema)

El token del Paso 1 caduca cada 24 h y no debe usarse en el servidor. Para generar uno permanente:

1. Entra a **Meta Business Suite → Configuración del negocio** (`business.facebook.com/settings`).
2. Ve a **Usuarios → Usuarios del sistema → Agregar** (ej. `DelgrowFlowAPI`, rol **Administrador**).
3. Haz clic en **Asignar activos → Apps → `DelgrowAvisos`** y habilita el control de la app.
4. Haz clic en **Generar nuevo token**:
   - App: `DelgrowAvisos`
   - Expiración: **Nunca**
   - Permisos: `whatsapp_business_messaging` y `whatsapp_business_management`
5. Guarda el token en un lugar seguro (se colocará en `Backend/.env`).

---

## 5. Crear y aprobar las plantillas de mensajes

En **WhatsApp Manager → Plantillas de mensajes**, crea las plantillas en **Español (MEX)** y categoría **Utilidad** (*Utility*) para evitar tarifas de Marketing.

Avisos actuales a clientes en **Recepción de documentos** (`Backend/src/modulos/documentos/logica/avisosCorreo.mjs`):

1. **Recepción de documentación (`doc_recibido_cliente`):**
   > Hola {{1}}, confirmamos la recepción de tu documentación en {{2}}. Folio: {{3}} | Fecha: {{4}} | Asunto: {{5}} | Tipo: {{6}} | Periodo: {{7}}.
2. **Trabajo listo para recoger (`doc_listo_cliente`):**
   > Hola {{1}}, tu trabajo ya está listo para que pases a recogerlo en {{2}}. Folio: {{3}} | Asunto: {{4}} | Periodo: {{5}}.
3. **Confirmación de entrega al recoger (`doc_entregado_cliente`)** *(opcional)*:
   > Hola {{1}}, confirmamos la entrega de tu trabajo. Folio: {{2}} | Asunto: {{3}} | Periodo: {{4}} | Fecha: {{5}} | Recogió: {{6}}.

*(Regla del módulo: nunca incluir observaciones ni datos internos en los avisos al cliente).*

Espera a que las plantillas cambien de estado a **Aprobada**.

---

## 6. Pasar la app a Producción (*Live*)

1. En el menú izquierdo ve a **Configuración de la app → Básica** y completa los campos obligatorios (incluida la **URL de Política de Privacidad**).
2. Cambia el interruptor superior de **Development** a **Live / Activo**.

*(Nota: si solo se enviarán notificaciones salientes y no se recibirán mensajes ni estados de lectura en el sistema, no es necesario configurar Webhooks por ahora).*

---

## 7. Pendiente en código (`Backend/`) cuando esté listo en Meta

- [ ] Agregar variables en `Backend/.env` (y claves vacías en `.env.example`):
  - `WHATSAPP_TOKEN=`
  - `WHATSAPP_PHONE_NUMBER_ID=`
  - `WHATSAPP_API_VERSION=v25.0`
- [ ] Crear `Backend/src/utils/whatsapp.js` (siguiendo el patrón de `correo.js` y `push.js`, con `fetch` nativo de Node hacia `https://graph.facebook.com/<version>/<phone_number_id>/messages` y normalización de teléfonos de México a `52` + 10 dígitos).
- [ ] Conectarlo en `Backend/src/modulos/documentos/rutas/documentos.mjs` junto a los envíos de correo al cliente (`armarCorreoClienteRecepcion`, `armarCorreoClienteCompletado` y, si aplica, `armarCorreoClienteEntrega`).
- [ ] Agregar pruebas unitarias del helper y normalización de teléfonos.
- [ ] Después replicar la misma utilidad en el módulo de **Seguimiento**.
