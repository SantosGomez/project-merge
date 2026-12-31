<template>
  <q-dialog
    v-model="dialogoAbierto"
    :persistent="guardando || hayCambios"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    :transition-duration="220"
    aria-labelledby="vacaciones-titulo"
    @show="enfocarPrimerCampo"
    @shake="pedirDescartar"
  >
    <q-card ref="tarjeta" class="vacaciones-form">
      <q-form
        class="vacaciones-form__form"
        novalidate
        aria-label="Pedir vacaciones"
        @submit="guardar"
      >
        <q-card-section>
          <h2 id="vacaciones-titulo" class="vacaciones-form__title">Pedir vacaciones</h2>
          <p class="vacaciones-form__help">
            Tienes {{ textoDiasDisponibles }}. {{ AVISO_DIAS_HABILES }} Si tienes un encargado
            asignado, las autoriza primero; después Recursos Humanos las aprueba o rechaza y te
            avisaremos. Los campos con * son obligatorios.
          </p>
        </q-card-section>

        <q-card-section class="vacaciones-form__body">
          <div class="vacaciones-form__fechas">
            <div v-for="campo in CAMPOS_DE_FECHA" :key="campo.nombre" class="form-group">
              <label :for="`vacaciones-${campo.id}`" class="form-label"
                >{{ campo.etiqueta }} <span aria-hidden="true" class="required-mark">*</span></label
              >
              <q-input
                v-model="form[campo.nombre]"
                :for="`vacaciones-${campo.id}`"
                type="text"
                placeholder="DD-MM-AAAA"
                maxlength="10"
                autocomplete="off"
                outlined
                dense
                class="input-moderno"
                aria-required="true"
                :error="!!erroresCampo[campo.nombre]"
                :error-message="erroresCampo[campo.nombre]"
                :disable="guardando"
                @update:model-value="alEscribirFecha(campo.nombre)"
              >
                <template #append>
                  <q-btn
                    flat
                    round
                    dense
                    icon="event"
                    class="control-touch"
                    :aria-label="campo.ariaCalendario"
                  >
                    <q-popup-proxy
                      :breakpoint="700"
                      transition-show="jump-down"
                      transition-hide="jump-up"
                      :transition-duration="180"
                    >
                      <q-date
                        v-model="form[campo.nombre]"
                        mask="DD-MM-YYYY"
                        :options="campo.nombre === 'fecha_inicio' ? diaPermitido : diaPermitidoFin"
                        today-btn
                        @update:model-value="alEscribirFecha(campo.nombre)"
                      >
                        <div class="row justify-end">
                          <q-btn v-close-popup label="Listo" color="primary" flat no-caps />
                        </div>
                      </q-date>
                    </q-popup-proxy>
                  </q-btn>
                </template>
              </q-input>
            </div>
          </div>

          <p
            v-if="vivo.texto"
            :class="['vacaciones-form__vivo', { 'vacaciones-form__vivo--excede': vivo.excede }]"
            role="status"
          >
            {{ vivo.texto }}
          </p>

          <div class="form-group">
            <label for="vacaciones-motivo" class="form-label">Motivo (opcional)</label>
            <q-input
              v-model="form.motivo"
              for="vacaciones-motivo"
              type="textarea"
              autogrow
              outlined
              dense
              :maxlength="MOTIVO_MAXIMO"
              counter
              class="input-moderno"
              :error="!!erroresCampo.motivo"
              :error-message="erroresCampo.motivo"
              :disable="guardando"
              @update:model-value="erroresCampo.motivo = null"
            />
          </div>

          <p v-if="errorGeneral" class="error-banner" role="alert">{{ errorGeneral }}</p>
        </q-card-section>

        <q-card-actions align="right">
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
            label="Enviar solicitud"
            icon="send"
            no-caps
            unelevated
            class="boton-moderno control-touch boton-presionable"
            :loading="guardando"
            :disable="guardando || vivo.excede"
          />
        </q-card-actions>
      </q-form>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useQuasar } from 'quasar'

import { MOTIVO_MAXIMO } from '../logica/solicitudes.js'
import { textoDeEnvio } from '../logica/encargado.js'
import {
  AVISO_DIAS_HABILES,
  fechaMinimaDeVacaciones,
  formularioVacacionesVacio,
  hayDatosSinGuardarVacaciones,
  resumenEnVivo,
  textoDiasHabiles,
  validarFormularioVacaciones,
} from '../logica/vacaciones.js'
import { crearSolicitud } from '../../../services/rhService.js'
import { fechaADominioBackend, fechaParaFormulario } from '../../../utils/fechasCaso.js'

/*
 * «Pedir vacaciones»: primer y último día (DD-MM-AAAA), con el cálculo en vivo de los días hábiles y del saldo
 * que quedaría. Bloquea el envío si no alcanza el saldo. Al guardar avisa con `creada`.
 */
const dialogoAbierto = defineModel({ type: Boolean, default: false })
const props = defineProps({
  /** Días hábiles disponibles del saldo. */
  disponibles: { type: Number, default: 0 },
  /** Periodos del saldo (`saldo.periodos`), para calcular de cuál se descontaría; null si aún no cargan. */
  periodos: { type: Array, default: null },
})
const emit = defineEmits(['creada'])

const $q = useQuasar()
const tarjeta = ref(null)

const CAMPOS_DE_FECHA = [
  {
    nombre: 'fecha_inicio',
    id: 'fecha-inicio',
    etiqueta: 'Primer día',
    ariaCalendario: 'Abrir calendario del primer día',
  },
  {
    nombre: 'fecha_fin',
    id: 'fecha-fin',
    etiqueta: 'Último día',
    ariaCalendario: 'Abrir calendario del último día',
  },
]

const form = reactive(formularioVacacionesVacio())
const erroresCampo = reactive({})
const errorGeneral = ref('')
const guardando = ref(false)

const hayCambios = computed(() => hayDatosSinGuardarVacaciones(form))
const vivo = computed(() => resumenEnVivo(form, props.disponibles, props.periodos))
const textoDiasDisponibles = computed(() => `${textoDiasHabiles(props.disponibles)} disponibles`)

// Días que el calendario deja elegir (q-date entrega AAAA/MM/DD): desde hace 30 días en adelante.
const diaPermitido = (dia) => dia.replaceAll('/', '-') >= fechaMinimaDeVacaciones()
const diaPermitidoFin = (dia) => {
  const inicio = fechaADominioBackend(form.fecha_inicio)
  return dia.replaceAll('/', '-') >= (inicio ?? fechaMinimaDeVacaciones())
}

const alEscribirFecha = (campo) => {
  erroresCampo[campo] = null
  erroresCampo.fecha_fin = null
}

watch(dialogoAbierto, (abierto) => {
  if (!abierto) return
  Object.assign(form, formularioVacacionesVacio())
  for (const campo of Object.keys(erroresCampo)) delete erroresCampo[campo]
  errorGeneral.value = ''
})

// Si el último día queda antes del primero, se acerca solo para no obligar a corregirlo.
watch(
  () => form.fecha_inicio,
  (valor) => {
    const inicio = fechaADominioBackend(valor)
    const fin = fechaADominioBackend(form.fecha_fin)
    if (inicio && fin && fin < inicio) form.fecha_fin = fechaParaFormulario(inicio)
  },
)

const DIALOGO = {
  transitionShow: 'dialogo-entra',
  transitionHide: 'dialogo-sale',
  transitionDuration: 220,
}

const pedirDescartar = () => {
  if (guardando.value) return
  $q.dialog({
    ...DIALOGO,
    title: '¿Descartar los cambios?',
    message: 'Lo que escribiste en esta solicitud se perderá.',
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
  if (hayCambios.value) pedirDescartar()
  else dialogoAbierto.value = false
}

const enfocarPrimerCampo = () => {
  nextTick(() => document.getElementById('vacaciones-fecha-inicio')?.focus())
}

/** Lleva la vista y el foco al primer campo con error (en celular puede estar fuera de la pantalla). */
const enfocarPrimerError = () =>
  nextTick(() => {
    const campo = tarjeta.value?.$el?.querySelector('.q-field--error')
    if (!campo) return
    campo.scrollIntoView({ block: 'center' })
    campo.querySelector('input, textarea')?.focus({ preventScroll: true })
  })

const guardar = async () => {
  if (guardando.value) return
  errorGeneral.value = ''
  const { valido, errores, cuerpo } = validarFormularioVacaciones(
    form,
    props.disponibles,
    new Date(),
    props.periodos,
  )
  for (const campo of ['fecha_inicio', 'fecha_fin', 'motivo']) {
    erroresCampo[campo] = errores[campo] ?? null
  }
  if (!valido) {
    enfocarPrimerError()
    return
  }
  guardando.value = true
  try {
    const solicitud = await crearSolicitud(cuerpo)
    dialogoAbierto.value = false
    $q.notify({
      type: 'positive',
      message: textoDeEnvio(solicitud, { vacaciones: true }),
      timeout: 4000,
    })
    emit('creada', solicitud)
  } catch (error) {
    errorGeneral.value = error?.mensaje ?? 'No se pudo enviar la solicitud. Intenta de nuevo.'
  } finally {
    guardando.value = false
  }
}
</script>

<style scoped>
.vacaciones-form {
  width: 100%;
  max-width: 560px;
  min-width: 0;
}

.vacaciones-form__form,
.vacaciones-form__body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.vacaciones-form__title {
  margin: 0 0 6px;
  color: var(--dg-texto);
  font-size: 1.15rem;
  line-height: 1.25;
}

.vacaciones-form__help {
  margin: 0;
  color: var(--dg-texto-tenue);
  font-size: 0.85rem;
  line-height: 1.45;
}

.vacaciones-form__fechas {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 12px;
}

.vacaciones-form__vivo {
  margin: 0;
  font-weight: 600;
  color: var(--dg-texto);
}

.vacaciones-form__vivo--excede {
  color: var(--dg-error-oscuro);
}

@media (max-width: 480px) {
  .vacaciones-form__fechas {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
