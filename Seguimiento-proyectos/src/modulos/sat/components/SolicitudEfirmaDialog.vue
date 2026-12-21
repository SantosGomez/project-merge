<template>
  <q-dialog
    :model-value="modelValue"
    :persistent="hayDatosSinGuardar || enviando"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    transition-duration="220"
    @update:model-value="alCerrar($event)"
    @shake="confirmarDescarte"
  >
    <q-card class="solicitud-efirma">
      <q-card-section class="solicitud-efirma__encabezado">
        <div>
          <h2 class="solicitud-efirma__titulo">Registrar e.firma</h2>
          <p class="text-dg-texto-secundario q-ma-none">
            Elige los archivos de la e.firma de un cliente de tu cartera.
            <span v-if="!rfcSinCliente">
              Si no eliges el cliente, se identifica por el RFC del certificado.
            </span>
            Tus archivos se cifran en este navegador y solo el equipo que descarga del SAT puede
            abrirlos.
          </p>
        </div>
        <q-btn
          flat
          round
          dense
          icon="close"
          aria-label="Cerrar"
          class="control-touch"
          @click="intentarCerrar"
        />
      </q-card-section>

      <q-separator />

      <q-card-section class="solicitud-efirma__cuerpo">
        <q-banner
          v-if="!cifradoDisponible"
          dense
          rounded
          role="alert"
          class="bg-dg-aviso-fondo text-dg-aviso-texto q-mb-md"
        >
          <template #avatar><q-icon name="lock" aria-hidden="true" /></template>
          Para registrar una e.firma abre Delgrow Flow con https
        </q-banner>
        <q-banner
          v-else-if="llaveNoConectada"
          dense
          rounded
          role="alert"
          class="bg-dg-aviso-fondo text-dg-aviso-texto q-mb-md"
        >
          <template #avatar><q-icon name="cloud_off" aria-hidden="true" /></template>
          El equipo que descarga del SAT aún no está conectado. Avisa a sistemas.
        </q-banner>
        <q-banner
          v-else-if="errorLlave"
          dense
          rounded
          role="alert"
          class="bg-dg-error-fondo text-dg-error q-mb-md"
        >
          <template #avatar><q-icon name="error" aria-hidden="true" /></template>
          {{ errorLlave }}
          <template #action>
            <q-btn
              flat
              no-caps
              icon="refresh"
              label="Reintentar"
              class="control-touch"
              @click="cargarLlave"
            />
          </template>
        </q-banner>
        <q-banner
          v-if="errorServidor"
          dense
          rounded
          role="alert"
          class="bg-dg-error-fondo text-dg-error q-mb-md"
        >
          <template #avatar><q-icon name="error" aria-hidden="true" /></template>
          {{ errorServidor }}
        </q-banner>

        <q-banner
          v-if="rfcSinCliente"
          dense
          rounded
          role="status"
          class="bg-dg-aviso-fondo text-dg-aviso-texto q-mb-md"
        >
          <template #avatar><q-icon name="person_search" aria-hidden="true" /></template>
          {{ textoRfcSinCliente(rfcSinCliente) }}
        </q-banner>

        <q-form class="solicitud-efirma__form" @submit.prevent="enviar">
          <div>
            <label for="efirma-cliente" class="solicitud-efirma__label">
              Cliente de tu cartera
              <span v-if="rfcSinCliente" aria-hidden="true">*</span>
              <span v-else>(opcional)</span>
            </label>
            <SelectorClienteCartera
              ref="campoCliente"
              input-id="efirma-cliente"
              :placeholder="
                rfcSinCliente
                  ? 'Busca y elige el cliente'
                  : 'Busca y elige un cliente para asociar la e.firma'
              "
              :requerido="Boolean(rfcSinCliente)"
              :permitir-alta="false"
              ayuda-sin-resultados="Si el cliente no aparece, pide a un administrador que te lo asigne."
              :model-value="clienteId"
              :error="errorCliente || null"
              @update:model-value="elegirCliente"
            />
          </div>

          <div v-if="!rfcSinCliente" class="solicitud-efirma__grid">
            <div>
              <label for="efirma-cer" class="solicitud-efirma__label">
                Certificado (.cer) <span aria-hidden="true">*</span>
              </label>
              <q-file
                id="efirma-cer"
                ref="campoCer"
                v-model="archivoCer"
                for="efirma-cer"
                outlined
                dense
                accept=".cer"
                :disable="enviando"
                :display-value="archivoCer ? undefined : 'Selecciona el archivo .cer'"
                :input-class="archivoCer ? '' : 'text-dg-texto-secundario'"
                :error="Boolean(erroresCampo.cer)"
                :error-message="erroresCampo.cer"
                @update:model-value="limpiarErrores"
              >
                <template #prepend><q-icon name="verified_user" aria-hidden="true" /></template>
              </q-file>
            </div>

            <div>
              <label for="efirma-key" class="solicitud-efirma__label">
                Clave privada (.key) <span aria-hidden="true">*</span>
              </label>
              <q-file
                id="efirma-key"
                ref="campoKey"
                v-model="archivoKey"
                for="efirma-key"
                outlined
                dense
                accept=".key"
                :disable="enviando"
                :display-value="archivoKey ? undefined : 'Selecciona el archivo .key'"
                :input-class="archivoKey ? '' : 'text-dg-texto-secundario'"
                :error="Boolean(erroresCampo.key)"
                :error-message="erroresCampo.key"
                @update:model-value="limpiarErrores"
              >
                <template #prepend><q-icon name="key" aria-hidden="true" /></template>
              </q-file>
            </div>

            <div class="solicitud-efirma__completo">
              <label for="efirma-pass" class="solicitud-efirma__label">
                Contraseña de la clave privada <span aria-hidden="true">*</span>
              </label>
              <q-input
                id="efirma-pass"
                ref="campoContrasena"
                v-model="contrasena"
                for="efirma-pass"
                outlined
                dense
                :disable="enviando"
                :type="mostrarContrasena ? 'text' : 'password'"
                autocomplete="new-password"
                placeholder="Contraseña de la e.firma"
                :error="Boolean(erroresCampo.contrasena)"
                :error-message="erroresCampo.contrasena"
                @update:model-value="limpiarErrores"
              >
                <template #append>
                  <q-btn
                    flat
                    round
                    dense
                    :icon="mostrarContrasena ? 'visibility_off' : 'visibility'"
                    :aria-label="mostrarContrasena ? 'Ocultar contraseña' : 'Mostrar contraseña'"
                    @click="mostrarContrasena = !mostrarContrasena"
                  />
                </template>
              </q-input>
            </div>
          </div>

          <div class="solicitud-efirma__acciones">
            <q-btn
              flat
              no-caps
              label="Cancelar"
              class="control-touch"
              :disable="enviando"
              @click="intentarCerrar"
            />
            <q-btn
              type="submit"
              unelevated
              no-caps
              color="dg-acento"
              icon="lock"
              :label="rfcSinCliente ? 'Guardar RFC y enviar' : 'Cifrar y enviar'"
              class="control-touch boton-presionable"
              :loading="enviando"
              :disable="!puedeEnviar"
            />
          </div>
        </q-form>
      </q-card-section>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useQuasar } from 'quasar'
import SelectorClienteCartera from '../../../components/SelectorClienteCartera.vue'
import { crearSolicitudEfirma, obtenerLlavePublicaEfirma } from '../../../services/satService.js'
import { aBase64, cifrarEfirma, hayCifradoDisponible } from '../logica/cifrarEfirma.js'
import {
  MENSAJE_ERROR_CIFRADO,
  esErrorDelClienteElegido,
  esRfcSinCliente,
  textoAvisoRegistro,
  textoRfcSinCliente,
} from '../logica/solicitudesEfirma.js'

/*
 * Registrar la e.firma de un cliente desde producción (rebanada 133d). El .key y la contraseña se cifran aquí
 * con la llave pública del equipo del motor; el servidor solo guarda el paquete cifrado y no puede abrirlo.
 * Nada de esto se guarda en el navegador ni se escribe en consola: la contraseña se borra al enviar y al cerrar.
 * Si el RFC del certificado no está en el catálogo (rebanada 135), se pide elegir el cliente y se reenvía el mismo
 * paquete cifrado: solo vive en la memoria de este componente y se borra al cerrar.
 */
const props = defineProps({
  modelValue: { type: Boolean, default: false },
})

const emit = defineEmits(['update:modelValue', 'creada'])

const $q = useQuasar()
const cifradoDisponible = hayCifradoDisponible()

const archivoCer = ref(null)
const archivoKey = ref(null)
const contrasena = ref('')
const mostrarContrasena = ref(false)
const enviando = ref(false)
const errorServidor = ref('')

// Paquete ya cifrado, a la espera de que la persona elija el cliente. Variable simple: no se muestra ni se persiste.
let paqueteCifrado = null
const rfcSinCliente = ref(null)
const clienteId = ref(null)
const errorCliente = ref('')
const campoCliente = ref(null)

const llavePublica = ref('')
const cargandoLlave = ref(false)
const llaveNoConectada = ref(false)
const errorLlave = ref('')

const campoCer = ref(null)
const campoKey = ref(null)
const campoContrasena = ref(null)

const erroresCampo = reactive({ cer: '', key: '', contrasena: '' })

const hayDatosSinGuardar = computed(() =>
  Boolean(
    archivoCer.value ||
    archivoKey.value ||
    contrasena.value ||
    rfcSinCliente.value ||
    clienteId.value,
  ),
)

const puedeEnviar = computed(
  () => cifradoDisponible && Boolean(llavePublica.value) && !cargandoLlave.value && !enviando.value,
)

const limpiarErrores = () => {
  erroresCampo.cer = ''
  erroresCampo.key = ''
  erroresCampo.contrasena = ''
  errorServidor.value = ''
  errorCliente.value = ''
}

const elegirCliente = (id) => {
  clienteId.value = id
  errorCliente.value = ''
}

const limpiarFormulario = () => {
  archivoCer.value = null
  archivoKey.value = null
  contrasena.value = ''
  mostrarContrasena.value = false
  paqueteCifrado = null
  rfcSinCliente.value = null
  clienteId.value = null
  errorCliente.value = ''
  limpiarErrores()
}

const cargarLlave = async () => {
  if (!cifradoDisponible || cargandoLlave.value) return
  cargandoLlave.value = true
  llaveNoConectada.value = false
  errorLlave.value = ''
  llavePublica.value = ''
  try {
    llavePublica.value = await obtenerLlavePublicaEfirma()
  } catch (error) {
    if (error?.codigoHttp === 503) llaveNoConectada.value = true
    else errorLlave.value = error?.mensaje || 'No se pudo consultar la llave del equipo del motor.'
  } finally {
    cargandoLlave.value = false
  }
}

watch(
  () => props.modelValue,
  (abierto) => {
    if (abierto) cargarLlave()
  },
  { immediate: true },
)

const alCerrar = (valor) => {
  if (!valor) limpiarFormulario()
  emit('update:modelValue', valor)
}

const confirmarDescarte = () => {
  if (enviando.value) return
  if (!hayDatosSinGuardar.value) {
    alCerrar(false)
    return
  }
  $q.dialog({
    title: '¿Descartar los cambios?',
    message: 'Tienes archivos o datos sin enviar. Si cierras ahora se perderán.',
    persistent: true,
    transitionShow: 'dialogo-entra',
    transitionHide: 'dialogo-sale',
    transitionDuration: 220,
    cancel: { label: 'Seguir editando', flat: true, noCaps: true, class: 'control-touch' },
    ok: { label: 'Descartar', color: 'dg-error', unelevated: true, noCaps: true },
  }).onOk(() => alCerrar(false))
}

const intentarCerrar = () => {
  if (enviando.value) return
  if (hayDatosSinGuardar.value) confirmarDescarte()
  else alCerrar(false)
}

const enfocarPrimerError = () => {
  if (erroresCampo.cer) campoCer.value?.focus?.()
  else if (erroresCampo.key) campoKey.value?.focus?.()
  else if (erroresCampo.contrasena) campoContrasena.value?.focus?.()
}

const bytesDe = async (archivo) => new Uint8Array(await archivo.arrayBuffer())

/** Un rechazo del servidor va en el campo que lo causó; si no es de los archivos, en el aviso del diálogo. */
const mostrarErrorDelServidor = (error) => {
  const mensaje = error?.mensaje || 'No se pudo enviar la e.firma. Inténtalo de nuevo.'
  const esDeLosArchivos =
    typeof error?.codigoHttp === 'number' && error.codigoHttp >= 400 && error.codigoHttp < 500
  // Con los archivos ya cifrados esos campos no se muestran: el aviso del diálogo es el lugar.
  if (!esDeLosArchivos || rfcSinCliente.value) {
    errorServidor.value = mensaje
  } else if (error.codigoHttp === 413 || /\.key|llave privada|paquete/i.test(mensaje)) {
    erroresCampo.key = mensaje
  } else {
    erroresCampo.cer = mensaje
  }
  enfocarPrimerError()
}

/** Manda el paquete cifrado (con el cliente elegido, si ya se eligió). Devuelve true si el servidor lo aceptó. */
const mandarPaquete = async (idCliente = null) => {
  try {
    const datos = idCliente === null ? paqueteCifrado : { ...paqueteCifrado, cliente_id: idCliente }
    const solicitud = await crearSolicitudEfirma(datos)
    $q.notify({ type: 'positive', message: textoAvisoRegistro(solicitud), timeout: 7000 })
    emit('creada', solicitud)
    alCerrar(false)
  } catch (error) {
    contrasena.value = ''
    if (esRfcSinCliente(error)) {
      rfcSinCliente.value = { rfc: error.datos.rfc, titular: error.datos.titular }
      nextTick(() => campoCliente.value?.focus?.())
    } else if ((rfcSinCliente.value || clienteId.value) && esErrorDelClienteElegido(error)) {
      errorCliente.value = error.mensaje
    } else {
      mostrarErrorDelServidor(error)
    }
  }
}

const enviarConClienteElegido = async () => {
  if (!clienteId.value) {
    errorCliente.value = 'Elige el cliente al que pertenece el RFC.'
    campoCliente.value?.focus?.()
    return
  }
  enviando.value = true
  try {
    await mandarPaquete(clienteId.value)
  } finally {
    enviando.value = false
  }
}

const enviar = async () => {
  // Bandera de reentrada: un segundo envío (doble clic o Enter) no crea otra solicitud.
  if (enviando.value || !puedeEnviar.value) return
  limpiarErrores()
  if (rfcSinCliente.value) {
    await enviarConClienteElegido()
    return
  }
  erroresCampo.cer = archivoCer.value ? '' : 'Selecciona el archivo .cer.'
  erroresCampo.key = archivoKey.value ? '' : 'Selecciona el archivo .key.'
  erroresCampo.contrasena = contrasena.value ? '' : 'Escribe la contraseña de la clave privada.'
  if (erroresCampo.cer || erroresCampo.key || erroresCampo.contrasena) {
    enfocarPrimerError()
    return
  }

  enviando.value = true
  try {
    const clave = contrasena.value
    const [cer, key] = await Promise.all([bytesDe(archivoCer.value), bytesDe(archivoKey.value)])
    let cifrado
    try {
      cifrado = await cifrarEfirma({
        llavePublicaPem: llavePublica.value,
        keyBytes: key,
        contrasena: clave,
      })
    } catch {
      contrasena.value = ''
      errorServidor.value = MENSAJE_ERROR_CIFRADO
      return
    }
    // Desde aquí la contraseña ya no se necesita: sale del estado antes de la petición.
    contrasena.value = ''
    paqueteCifrado = { cer_b64: aBase64(cer), ...cifrado }
    await mandarPaquete(clienteId.value || null)
  } catch (error) {
    contrasena.value = ''
    mostrarErrorDelServidor(error)
  } finally {
    enviando.value = false
  }
}
</script>

<style scoped>
.solicitud-efirma {
  width: 640px;
  max-width: 96vw;
  border-radius: 12px;
}

.solicitud-efirma__encabezado {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
}

.solicitud-efirma__titulo {
  margin: 0 0 4px;
  font-size: 1.2rem;
  font-weight: 700;
  color: var(--dg-texto);
}

.solicitud-efirma__cuerpo {
  max-height: 75vh;
  overflow-y: auto;
}

.solicitud-efirma__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 12px 16px;
}

.solicitud-efirma__completo {
  grid-column: 1 / -1;
}

.solicitud-efirma__label {
  display: block;
  margin-bottom: 4px;
  font-weight: 600;
  color: var(--dg-texto);
}

.solicitud-efirma__acciones {
  display: flex;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}
</style>
