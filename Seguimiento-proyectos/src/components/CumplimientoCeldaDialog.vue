<template>
  <q-dialog
    v-model="dialogoAbierto"
    :persistent="guardando || hayDatosSinGuardar"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    :transition-duration="220"
    aria-labelledby="cumplimiento-celda-titulo"
    @shake="pedirDescartar"
  >
    <q-card ref="tarjeta" class="cumplimiento-celda">
      <q-form novalidate aria-label="Formulario del cumplimiento del mes" @submit="guardar">
        <q-card-section>
          <h2 id="cumplimiento-celda-titulo" class="cumplimiento-celda__titulo">
            {{ celda?.nombre }}
          </h2>
          <p class="cumplimiento-celda__contexto">{{ cliente?.nombre }} · {{ nombreDelMes }}</p>
        </q-card-section>

        <q-card-section class="cumplimiento-celda__cuerpo">
          <div class="form-group">
            <label for="cumplimiento-estado" class="form-label"
              >Estado <span aria-hidden="true" class="required-mark">*</span></label
            >
            <q-select
              v-model="form.estado"
              for="cumplimiento-estado"
              :options="ESTADOS_CUMPLIMIENTO"
              outlined
              dense
              options-dense
              emit-value
              map-options
              dropdown-icon="expand_more"
              popup-content-class="menu-seleccion-custom"
              transition-show="jump-down"
              transition-hide="jump-up"
              :transition-duration="180"
              class="selector-moderno"
              aria-required="true"
              :error="false"
              @update:model-value="quitarError('fecha_cumplimiento')"
            >
              <template #prepend><q-icon name="flag" /></template>
            </q-select>
          </div>

          <div class="form-group">
            <label for="cumplimiento-fecha-limite" class="form-label">Fecha límite</label>
            <q-input
              v-model="form.fecha_limite"
              for="cumplimiento-fecha-limite"
              type="text"
              placeholder="DD-MM-AAAA"
              maxlength="10"
              outlined
              dense
              class="input-moderno"
              aria-describedby="cumplimiento-fecha-limite-ayuda"
              :error="!!errorDeCampo('fecha_limite')"
              :error-message="errorDeCampo('fecha_limite')"
              @update:model-value="quitarError('fecha_limite')"
            >
              <template #prepend><q-icon name="event_busy" /></template>
              <template #append>
                <q-btn
                  flat
                  round
                  dense
                  icon="event"
                  class="control-touch"
                  color="dg-acento"
                  aria-label="Abrir calendario de la fecha límite"
                >
                  <q-popup-proxy
                    :breakpoint="700"
                    transition-show="jump-down"
                    transition-hide="jump-up"
                    :transition-duration="180"
                  >
                    <q-date
                      v-model="form.fecha_limite"
                      mask="DD-MM-YYYY"
                      today-btn
                      @update:model-value="quitarError('fecha_limite')"
                    >
                      <div class="row justify-end">
                        <q-btn v-close-popup label="Listo" color="primary" flat no-caps />
                      </div>
                    </q-date>
                  </q-popup-proxy>
                </q-btn>
              </template>
            </q-input>
            <p id="cumplimiento-fecha-limite-ayuda" class="form-help">
              Formato DD-MM-AAAA. Déjala vacía si todavía no la sabes.
            </p>
          </div>

          <div v-if="pideFechaCumplimiento" class="form-group">
            <label for="cumplimiento-fecha-cumplimiento" class="form-label"
              >Fecha de cumplimiento</label
            >
            <q-input
              v-model="form.fecha_cumplimiento"
              for="cumplimiento-fecha-cumplimiento"
              type="text"
              placeholder="DD-MM-AAAA"
              maxlength="10"
              outlined
              dense
              class="input-moderno"
              aria-describedby="cumplimiento-fecha-cumplimiento-ayuda"
              :error="!!errorDeCampo('fecha_cumplimiento')"
              :error-message="errorDeCampo('fecha_cumplimiento')"
              @update:model-value="quitarError('fecha_cumplimiento')"
            >
              <template #prepend><q-icon name="event_available" /></template>
              <template #append>
                <q-btn
                  flat
                  round
                  dense
                  icon="event"
                  class="control-touch"
                  color="dg-acento"
                  aria-label="Abrir calendario de la fecha de cumplimiento"
                >
                  <q-popup-proxy
                    :breakpoint="700"
                    transition-show="jump-down"
                    transition-hide="jump-up"
                    :transition-duration="180"
                  >
                    <q-date
                      v-model="form.fecha_cumplimiento"
                      mask="DD-MM-YYYY"
                      :options="diaPermitidoParaCobro"
                      today-btn
                      @update:model-value="quitarError('fecha_cumplimiento')"
                    >
                      <div class="row justify-end">
                        <q-btn v-close-popup label="Listo" color="primary" flat no-caps />
                      </div>
                    </q-date>
                  </q-popup-proxy>
                </q-btn>
              </template>
            </q-input>
            <p id="cumplimiento-fecha-cumplimiento-ayuda" class="form-help">
              Formato DD-MM-AAAA. Es opcional y no puede ser posterior a hoy.
            </p>
          </div>

          <div class="form-group">
            <label for="cumplimiento-observaciones" class="form-label">Observaciones</label>
            <q-input
              v-model="form.observaciones"
              for="cumplimiento-observaciones"
              type="textarea"
              autogrow
              outlined
              dense
              class="input-moderno"
              :error="!!errorDeCampo('observaciones')"
              :error-message="errorDeCampo('observaciones')"
              @update:model-value="quitarError('observaciones')"
            />
          </div>

          <CumplimientoHistorial
            :cliente-id="cliente?.id"
            :obligacion-id="celda?.obligacion_id"
            :periodo="periodo"
          />

          <p v-if="errorGeneral" class="error-banner" role="alert">{{ errorGeneral }}</p>
        </q-card-section>

        <q-card-actions align="right" class="cumplimiento-celda__acciones">
          <q-btn
            v-if="puedeNotificarCelda"
            outline
            no-caps
            color="dg-acento"
            icon="mail"
            label="Notificar"
            class="cumplimiento-celda__notificar control-touch boton-presionable"
            aria-haspopup="menu"
            :disable="guardando"
          >
            <q-menu max-width="300px">
              <q-list>
                <q-item-label v-if="hayDatosSinGuardar" header role="status">
                  El correo usa la fecha límite guardada. Las observaciones nunca se envían.
                </q-item-label>
                <q-item
                  v-for="opcion in MOTIVOS"
                  :key="opcion.motivo"
                  v-close-popup
                  clickable
                  class="control-touch"
                  @click="abrirAviso(opcion.motivo)"
                >
                  <q-item-section>
                    <q-item-label>{{ opcion.etiqueta }}</q-item-label>
                    <q-item-label caption>{{ opcion.ayuda }}</q-item-label>
                  </q-item-section>
                </q-item>
              </q-list>
            </q-menu>
          </q-btn>
          <div class="cumplimiento-celda__principales">
            <q-btn
              flat
              no-caps
              label="Cancelar"
              class="boton-tonal control-touch boton-presionable"
              :disable="guardando"
              @click="cerrar"
            />
            <q-btn
              type="submit"
              color="primary"
              unelevated
              no-caps
              icon="save"
              label="Guardar"
              class="boton-moderno control-touch boton-presionable"
              :loading="guardando"
              :disable="guardando"
            />
          </div>
        </q-card-actions>
      </q-form>
    </q-card>
  </q-dialog>

  <!-- Fuera del q-form: Enter o «Enviar correo» no deben guardar el cumplimiento. -->
  <NotificarClienteDialog
    v-model="avisoAbierto"
    :cliente="cliente"
    :periodo="periodo"
    :obligacion="obligacionAvisada"
    :motivo="motivoElegido"
  />
</template>

<script setup>
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useQuasar } from 'quasar'

import CumplimientoHistorial from './CumplimientoHistorial.vue'
import NotificarClienteDialog from './NotificarClienteDialog.vue'
import { guardarCelda } from '../services/cumplimientosService.js'
import { diaPermitidoParaCobro, mesDePeriodo } from '../utils/honorarios.js'
import {
  ESTADOS_CUMPLIMIENTO,
  datosDeCelda,
  erroresDeCelda,
  estaCumplido,
  formularioDeCelda,
} from '../utils/semaforoCumplimiento.js'

/*
 * Captura de una celda del tablero de cumplimientos (rebanada 104b): estado, fecha límite, fecha de cumplimiento
 * (solo con presentado o pagado) y observaciones de una obligación de un cliente en un mes. Emite `guardado`
 * con la celda que devolvió el servidor.
 */
const dialogoAbierto = defineModel({ type: Boolean, default: false })

const props = defineProps({
  /** Cliente de la celda (`id` y `nombre`). */
  cliente: { type: Object, default: null },
  /** Celda de la API: `obligacion_id`, `nombre`, `estado`, `fecha_limite`, `fecha_cumplimiento`, `observaciones`. */
  celda: { type: Object, default: null },
  /** Mes del tablero, AAAA-MM. */
  periodo: { type: String, default: '' },
})

const emit = defineEmits(['guardado'])

const MOTIVOS = [
  {
    motivo: 'informacion',
    etiqueta: 'Falta información del cliente',
    ayuda: 'Le pide lo que falta para poder presentarla.',
  },
  {
    motivo: 'aprobacion',
    etiqueta: 'Falta la aprobación del cliente',
    ayuda: 'Para presentarla y, si lleva pago, generar la línea de captura.',
  },
]

const $q = useQuasar()
const tarjeta = ref(null)

const form = reactive({
  estado: 'pendiente',
  fecha_limite: '',
  fecha_cumplimiento: '',
  observaciones: '',
})
const formularioInicial = ref('')
const erroresCampo = ref({})
const errorGeneral = ref('')
const guardando = ref(false)
const avisoAbierto = ref(false)
const motivoElegido = ref('')

// Cuenta el estado guardado, no el que se está eligiendo: el correo sale con lo que hay en el servidor.
const puedeNotificarCelda = computed(() =>
  ['pendiente', 'en_proceso'].includes(props.celda?.estado),
)
const obligacionAvisada = computed(
  () => props.celda && { id: props.celda.obligacion_id, nombre: props.celda.nombre },
)
const abrirAviso = (motivo) => {
  motivoElegido.value = motivo
  avisoAbierto.value = true
}

const nombreDelMes = computed(() => (props.periodo ? mesDePeriodo(props.periodo) : ''))
const pideFechaCumplimiento = computed(() => estaCumplido(form.estado))

// La fecha de cumplimiento solo cuenta con un estado cumplido, así que no se compara si no se ve.
const comparable = () =>
  JSON.stringify({
    ...form,
    fecha_cumplimiento: pideFechaCumplimiento.value ? form.fecha_cumplimiento : '',
  })
const hayDatosSinGuardar = computed(() => comparable() !== formularioInicial.value)

const quitarError = (campo) => {
  const restantes = { ...erroresCampo.value }
  delete restantes[campo]
  erroresCampo.value = restantes
}
const errorDeCampo = (campo) => erroresCampo.value[campo] ?? null

/** Lleva la vista y el foco al primer campo con error (en celular puede estar fuera de la pantalla). */
const enfocarPrimerError = () =>
  nextTick(() => {
    const campo = tarjeta.value?.$el?.querySelector('.q-field--error, [role="alert"]')
    if (!campo) return
    campo.scrollIntoView({ block: 'center' })
    campo.querySelector('input, textarea, [tabindex="0"]')?.focus({ preventScroll: true })
  })

// Cada apertura empieza con lo guardado de esa celda y sin errores de la vez anterior.
watch(dialogoAbierto, (abierto) => {
  if (!abierto || !props.celda) return
  Object.assign(form, formularioDeCelda(props.celda))
  formularioInicial.value = comparable()
  erroresCampo.value = {}
  errorGeneral.value = ''
  guardando.value = false
})

const DIALOGO = {
  transitionShow: 'dialogo-entra',
  transitionHide: 'dialogo-sale',
  transitionDuration: 220,
}

// Esc, clic fuera o «Cancelar» con cambios: se pregunta antes de perderlos.
const pedirDescartar = () => {
  if (guardando.value) return
  $q.dialog({
    ...DIALOGO,
    title: '¿Descartar los cambios?',
    message: 'Lo que cambiaste en este formulario no se guardará.',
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
  if (guardando.value) return
  if (hayDatosSinGuardar.value) pedirDescartar()
  else dialogoAbierto.value = false
}

const guardar = async () => {
  if (guardando.value || !props.celda || !props.cliente) return
  errorGeneral.value = ''
  erroresCampo.value = erroresDeCelda(form)
  if (Object.keys(erroresCampo.value).length > 0) {
    enfocarPrimerError()
    return
  }
  guardando.value = true
  try {
    const guardada = await guardarCelda(
      props.cliente.id,
      props.celda.obligacion_id,
      props.periodo,
      datosDeCelda(form),
    )
    dialogoAbierto.value = false
    emit('guardado', { clienteId: props.cliente.id, celda: { ...props.celda, ...guardada } })
  } catch (fallo) {
    // Un error que nombra un campo se muestra bajo ese campo; el resto, en el aviso general.
    const campo = fallo?.datos?.campo
    if (campo && campo in form) {
      erroresCampo.value = { ...erroresCampo.value, [campo]: fallo.mensaje }
      enfocarPrimerError()
    } else {
      errorGeneral.value =
        fallo?.mensaje ??
        'No se pudo guardar el cumplimiento. Revisa tu conexión e intenta de nuevo.'
      enfocarPrimerError()
    }
  } finally {
    guardando.value = false
  }
}
</script>

<style scoped>
.cumplimiento-celda {
  width: min(520px, calc(100vw - 32px));
  max-width: none !important;
  min-width: 0;
  border-radius: 12px;
}

.cumplimiento-celda__cuerpo {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.cumplimiento-celda__titulo {
  margin: 0 0 4px;
  color: var(--dg-texto);
  font-size: 1.15rem;
  line-height: 1.25;
  overflow-wrap: anywhere;
}

.cumplimiento-celda__contexto {
  margin: 0;
  color: var(--dg-texto-secundario);
  overflow-wrap: anywhere;
}

.cumplimiento-celda__acciones {
  flex-wrap: wrap;
  gap: 8px;
}

.cumplimiento-celda__notificar {
  margin-right: auto;
}

.cumplimiento-celda__principales {
  display: flex;
  gap: 8px;
}

/* .form-group, .form-label, .required-mark, .form-help y .error-banner viven en app.scss. */
</style>
