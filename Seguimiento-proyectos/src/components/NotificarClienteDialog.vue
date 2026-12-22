<template>
  <q-dialog
    v-model="dialogoAbierto"
    :persistent="enviando || hayDatosSinGuardar"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    :transition-duration="220"
    aria-labelledby="notificar-cliente-titulo"
    @shake="pedirDescartar"
  >
    <q-card ref="tarjeta" class="notificar-cliente">
      <q-form novalidate aria-label="Notificar al cliente por correo" @submit="enviar">
        <q-card-section>
          <h2 id="notificar-cliente-titulo" class="notificar-cliente__titulo">
            {{ titulo }}
          </h2>
          <p class="notificar-cliente__contexto">{{ contexto }}</p>
        </q-card-section>

        <q-card-section class="notificar-cliente__cuerpo">
          <div v-if="cargando" role="status">
            <q-skeleton type="rect" height="160px" />
            <span class="sr-only">Preparando el aviso…</span>
          </div>

          <ErrorState
            v-else-if="errorCarga"
            :detail="errorCarga"
            @retry="cargar({ conservarTexto: textoEditado })"
          />

          <template v-else>
            <p v-if="correo" class="notificar-cliente__correo">
              Se enviará a <strong>{{ correo }}</strong>
            </p>
            <p v-else class="error-banner" role="alert">
              Este cliente no tiene un correo válido registrado. Agrégalo en los datos del cliente
              para poder notificarlo.
            </p>
            <q-btn
              v-if="!correo && veClientesDeAjustes"
              flat
              no-caps
              icon="business"
              label="Abrir los clientes de Ajustes"
              class="boton-tonal control-touch boton-presionable"
              :to="{ name: 'ajustes', query: { tab: 'clientes' } }"
            />

            <q-btn-toggle
              v-model="modo"
              :options="MODOS"
              no-caps
              unelevated
              spread
              toggle-color="primary"
              color="dg-fondo-panel"
              text-color="dg-texto"
              class="notificar-cliente__modos"
              aria-label="Tipo de notificación"
              :disable="enviando"
            />

            <template v-if="modo === 'rapida'">
              <div v-if="aviso" class="notificar-cliente__previa" aria-label="Texto del correo">
                <p class="notificar-cliente__asunto">{{ aviso.asunto }}</p>
                <p class="notificar-cliente__mensaje">{{ aviso.mensaje }}</p>
                <ul class="notificar-cliente__lista">
                  <li v-for="detalle in aviso.detalles" :key="detalle.etiqueta">
                    <strong>{{ detalle.etiqueta }}</strong
                    >: {{ detalle.valor }}
                  </li>
                </ul>
              </div>
              <p v-else class="notificar-cliente__contexto" role="status">
                {{ sinAviso }}
              </p>
            </template>

            <template v-else>
              <div class="form-group">
                <label for="notificar-asunto" class="form-label"
                  >Asunto <span aria-hidden="true" class="required-mark">*</span></label
                >
                <q-input
                  v-model="form.asunto"
                  for="notificar-asunto"
                  type="text"
                  :maxlength="MAX_ASUNTO"
                  outlined
                  dense
                  aria-required="true"
                  class="input-moderno"
                  :error="!!erroresCampo.asunto"
                  :error-message="erroresCampo.asunto"
                  @update:model-value="quitarError('asunto')"
                />
              </div>
              <div class="form-group">
                <label for="notificar-mensaje" class="form-label"
                  >Mensaje <span aria-hidden="true" class="required-mark">*</span></label
                >
                <q-input
                  v-model="form.mensaje"
                  for="notificar-mensaje"
                  type="textarea"
                  :maxlength="MAX_MENSAJE"
                  counter
                  outlined
                  dense
                  aria-required="true"
                  class="input-moderno"
                  :error="!!erroresCampo.mensaje"
                  :error-message="erroresCampo.mensaje"
                  @update:model-value="quitarError('mensaje')"
                />
              </div>
              <template v-if="aviso">
                <q-toggle
                  v-model="form.incluirObligaciones"
                  color="primary"
                  :label="etiquetaIncluir"
                  class="control-touch"
                />
                <ul v-if="form.incluirObligaciones" class="notificar-cliente__lista">
                  <li v-for="detalle in aviso.detalles" :key="detalle.etiqueta">
                    <strong>{{ detalle.etiqueta }}</strong
                    >: {{ detalle.valor }}
                  </li>
                </ul>
              </template>
            </template>

            <p v-if="errorGeneral" class="error-banner" role="alert">{{ errorGeneral }}</p>
          </template>
        </q-card-section>

        <q-card-actions align="right">
          <q-btn
            flat
            no-caps
            label="Cancelar"
            class="boton-tonal control-touch boton-presionable"
            :disable="enviando"
            @click="cerrar"
          />
          <q-btn
            type="submit"
            color="primary"
            unelevated
            no-caps
            icon="send"
            label="Enviar correo"
            class="boton-moderno control-touch boton-presionable"
            :loading="enviando"
            :disable="!puedeEnviar"
          />
        </q-card-actions>
      </q-form>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useQuasar } from 'quasar'

import ErrorState from './ErrorState.vue'
import { enviarNotificacion, obtenerNotificacion } from '../services/cumplimientosService.js'
import { useSessionStore } from '../stores/session.js'
import { mesDePeriodo } from '../utils/honorarios.js'
import { pestanasDeAjustes } from '../utils/modulos.js'

/*
 * Notificar por correo a un cliente sus cumplimientos del mes (rebanada 147). «Rápida» envía el aviso que arma el
 * servidor según el estado (lo pendiente, o lo ya cumplido); «Personalizada» parte de ese texto y se puede editar.
 * Siempre se ve a qué correo va y qué dice antes de enviar. Con `obligacion` y `motivo` (147b) el aviso es de un
 * solo cumplimiento.
 */
const dialogoAbierto = defineModel({ type: Boolean, default: false })

const props = defineProps({
  /** Cliente a notificar (`id` y `nombre`). */
  cliente: { type: Object, default: null },
  /** Mes del tablero, AAAA-MM. */
  periodo: { type: String, default: '' },
  /** Obligación a notificar (`id` y `nombre`); sin ella se avisa de todo el mes. */
  obligacion: { type: Object, default: null },
  /** 'informacion' o 'aprobacion'; va junto con `obligacion`. */
  motivo: { type: String, default: '' },
})

const MODOS = [
  { label: 'Rápida', value: 'rapida' },
  { label: 'Personalizada', value: 'personalizada' },
]
const TITULOS = {
  informacion: 'Notificar: falta información del cliente',
  aprobacion: 'Notificar: falta la aprobación del cliente',
}
const MAX_ASUNTO = 150
const MAX_MENSAJE = 2000

const $q = useQuasar()
const session = useSessionStore()
const veClientesDeAjustes = computed(() => pestanasDeAjustes(session).clientes)
const tarjeta = ref(null)
const modo = ref('rapida')
const correo = ref(null)
const aviso = ref(null)
const cargando = ref(false)
const errorCarga = ref('')
const enviando = ref(false)
const errorGeneral = ref('')
const erroresCampo = ref({})
const form = reactive({ asunto: '', mensaje: '', incluirObligaciones: true })
const formularioInicial = ref('')

const nombreDelMes = computed(() => (props.periodo ? mesDePeriodo(props.periodo) : ''))
const titulo = computed(() => TITULOS[props.motivo] ?? 'Notificar al cliente')
const contexto = computed(() =>
  [props.cliente?.nombre, props.obligacion?.nombre, nombreDelMes.value].filter(Boolean).join(' · '),
)
const sinAviso = computed(
  () =>
    `${
      props.obligacion
        ? 'Esta obligación ya no está pendiente ni en proceso.'
        : 'Este cliente no tiene obligaciones que avisar en este mes.'
    } Puedes escribirle una notificación personalizada.`,
)
const etiquetaIncluir = computed(() =>
  props.obligacion
    ? 'Incluir la obligación y su fecha límite al final'
    : 'Incluir la lista de obligaciones al final',
)
/** Obligación y motivo como los pide la API; vacío para el aviso de todo el mes. */
const deUna = () =>
  props.obligacion ? { obligacion_id: props.obligacion.id, motivo: props.motivo } : {}
const textoEditado = computed(
  () => formularioInicial.value !== '' && JSON.stringify(form) !== formularioInicial.value,
)
const hayDatosSinGuardar = computed(() => !cargando.value && textoEditado.value)
const puedeEnviar = computed(
  () =>
    !cargando.value &&
    !errorCarga.value &&
    !enviando.value &&
    correo.value !== null &&
    (modo.value === 'personalizada' || aviso.value !== null),
)

const quitarError = (campo) => {
  erroresCampo.value = { ...erroresCampo.value, [campo]: '' }
}

const enfocarPrimerError = () =>
  nextTick(() => {
    const campo = tarjeta.value?.$el?.querySelector('.q-field--error, [role="alert"]')
    if (!campo) return
    campo.scrollIntoView({ block: 'center' })
    campo.querySelector('input, textarea')?.focus({ preventScroll: true })
  })

// Si se cierra o cambia de cliente mientras llega la respuesta, solo vale la última petición.
let ultimaPeticion = 0

/** Pide la vista previa. Con `conservarTexto` no pisa lo que la persona ya escribió. */
const cargar = async ({ conservarTexto = false } = {}) => {
  const esta = ++ultimaPeticion
  cargando.value = true
  errorCarga.value = ''
  try {
    const datos = await obtenerNotificacion(
      props.cliente.id,
      props.periodo,
      props.obligacion && { obligacionId: props.obligacion.id, motivo: props.motivo },
    )
    if (esta !== ultimaPeticion) return
    correo.value = datos.correo
    aviso.value = datos.aviso
    if (!conservarTexto) {
      form.asunto = datos.aviso?.asunto ?? ''
      form.mensaje = datos.aviso?.mensaje ?? ''
      form.incluirObligaciones = datos.aviso !== null
      formularioInicial.value = JSON.stringify(form)
    }
  } catch (fallo) {
    if (esta !== ultimaPeticion) return
    errorCarga.value = fallo?.mensaje ?? 'No se pudo preparar el aviso para el cliente.'
  } finally {
    if (esta === ultimaPeticion) cargando.value = false
  }
}

watch(dialogoAbierto, (abierto) => {
  if (!abierto || !props.cliente) {
    ultimaPeticion += 1
    return
  }
  modo.value = 'rapida'
  formularioInicial.value = ''
  correo.value = null
  aviso.value = null
  errorGeneral.value = ''
  erroresCampo.value = {}
  cargar()
})

const DIALOGO = {
  transitionShow: 'dialogo-entra',
  transitionHide: 'dialogo-sale',
  transitionDuration: 220,
}

const pedirDescartar = () => {
  if (enviando.value) return
  $q.dialog({
    ...DIALOGO,
    title: '¿Descartar los cambios?',
    message: 'El mensaje que escribiste no se enviará ni se guardará.',
    cancel: {
      label: 'Seguir editando',
      flat: true,
      noCaps: true,
      class: 'control-touch boton-presionable',
    },
    ok: {
      label: 'Descartar',
      color: 'dg-error',
      noCaps: true,
      unelevated: true,
      class: 'control-touch boton-presionable',
    },
    focus: 'cancel',
  }).onOk(() => {
    dialogoAbierto.value = false
  })
}

const cerrar = () => {
  if (enviando.value) return
  if (hayDatosSinGuardar.value) pedirDescartar()
  else dialogoAbierto.value = false
}

const enviar = async () => {
  if (!puedeEnviar.value) return
  errorGeneral.value = ''
  const personalizada = modo.value === 'personalizada'
  if (personalizada) {
    erroresCampo.value = {
      ...(form.asunto.trim() ? {} : { asunto: 'Escribe el asunto del correo.' }),
      ...(form.mensaje.trim() ? {} : { mensaje: 'Escribe el mensaje para el cliente.' }),
    }
    if (Object.keys(erroresCampo.value).length > 0) {
      enfocarPrimerError()
      return
    }
  }
  enviando.value = true
  try {
    const enviado = await enviarNotificacion(
      props.cliente.id,
      personalizada
        ? {
            periodo: props.periodo,
            ...deUna(),
            personalizada: true,
            asunto: form.asunto,
            mensaje: form.mensaje,
            // Si ya no hay aviso, el interruptor no se ve: no se pide una lista que no existe.
            incluir_obligaciones: form.incluirObligaciones && aviso.value !== null,
            tipo: aviso.value?.tipo,
          }
        : { periodo: props.periodo, ...deUna(), tipo: aviso.value.tipo },
    )
    dialogoAbierto.value = false
    $q.notify({ type: 'positive', message: `Correo enviado a ${enviado.correo}.` })
  } catch (fallo) {
    const campo = fallo?.datos?.campo
    if (campo && campo in form) {
      erroresCampo.value = { ...erroresCampo.value, [campo]: fallo.mensaje }
    } else {
      // Sin respuesta del servidor no se sabe si el correo salió: no se invita a reenviar a ciegas.
      errorGeneral.value =
        fallo?.codigoHttp == null
          ? 'No recibimos respuesta y no sabemos si el correo salió. Antes de enviarlo otra vez, confirma con el cliente si lo recibió.'
          : (fallo.mensaje ?? 'No se pudo enviar el correo. Intenta de nuevo en unos minutos.')
      // 409: el estado cambió mientras se revisaba; se vuelve a leer para mostrar el texto nuevo.
      if (fallo?.codigoHttp === 409) await cargar({ conservarTexto: hayDatosSinGuardar.value })
    }
    enfocarPrimerError()
  } finally {
    enviando.value = false
  }
}
</script>

<style scoped>
.notificar-cliente {
  width: min(560px, calc(100vw - 32px));
  max-width: none !important;
  min-width: 0;
  border-radius: 12px;
}

.notificar-cliente__cuerpo {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.notificar-cliente__titulo {
  margin: 0 0 4px;
  color: var(--dg-texto);
  font-size: 1.15rem;
  line-height: 1.25;
}

.notificar-cliente__contexto,
.notificar-cliente__correo {
  margin: 0;
  color: var(--dg-texto-secundario);
  overflow-wrap: anywhere;
}

.notificar-cliente__modos {
  border: 1px solid var(--dg-borde);
  border-radius: 10px;
}

.notificar-cliente__previa {
  padding: 12px 14px;
  border: 1px solid var(--dg-borde);
  border-radius: 10px;
  background: var(--dg-fondo-panel);
  color: var(--dg-texto);
}

.notificar-cliente__asunto {
  margin: 0 0 6px;
  font-weight: 700;
}

.notificar-cliente__mensaje {
  margin: 0;
}

.notificar-cliente__lista {
  margin: 8px 0 0;
  padding-left: 18px;
  color: var(--dg-texto);
}
</style>
