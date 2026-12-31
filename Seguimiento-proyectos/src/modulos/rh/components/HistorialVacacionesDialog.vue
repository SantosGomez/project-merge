<template>
  <q-dialog
    v-model="dialogoAbierto"
    :persistent="guardando || hayCambios"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    :transition-duration="220"
    aria-labelledby="historial-titulo"
    @show="enfocarPrimerCampo"
    @shake="pedirDescartar"
  >
    <q-card ref="tarjeta" class="historial-form">
      <q-form
        class="historial-form__form"
        novalidate
        aria-label="Registrar vacaciones anteriores"
        @submit="guardar"
      >
        <q-card-section>
          <h2 id="historial-titulo" class="historial-form__title">
            Registrar vacaciones anteriores
          </h2>
          <p class="historial-form__help">
            Vacaciones que {{ persona.nombre }} ya tomó y que no están en el sistema. Quedan
            aprobadas y se descuentan de su saldo. Los campos con * son obligatorios.
          </p>
        </q-card-section>

        <q-card-section class="historial-form__body">
          <div class="historial-form__fechas">
            <div v-for="campo in CAMPOS_DE_FECHA" :key="campo.nombre" class="form-group">
              <label :for="`historial-${campo.nombre}`" class="form-label"
                >{{ campo.etiqueta }} <span aria-hidden="true" class="required-mark">*</span></label
              >
              <q-input
                v-model="form[campo.nombre]"
                :for="`historial-${campo.nombre}`"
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
                @update:model-value="erroresCampo[campo.nombre] = null"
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
                        :options="(dia) => diaPermitido(dia, campo.nombre)"
                        @update:model-value="erroresCampo[campo.nombre] = null"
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

          <div class="form-group">
            <label for="historial-dias" class="form-label"
              >Días tomados <span aria-hidden="true" class="required-mark">*</span></label
            >
            <q-input
              v-model="form.dias"
              for="historial-dias"
              type="text"
              inputmode="numeric"
              maxlength="3"
              autocomplete="off"
              outlined
              dense
              class="input-moderno"
              aria-required="true"
              hint="Son los días hábiles de esas fechas. Bájalos si hubo un día festivo."
              :error="!!erroresCampo.dias"
              :error-message="erroresCampo.dias"
              :disable="guardando"
              @update:model-value="erroresCampo.dias = null"
            />
          </div>

          <p v-if="errorGeneral" class="error-banner" role="alert">{{ errorGeneral }}</p>
        </q-card-section>

        <q-card-actions align="right">
          <q-btn
            flat
            no-caps
            label="Cerrar"
            class="boton-tonal control-touch boton-presionable"
            :disable="guardando"
            @click="cerrar"
          />
          <q-btn
            type="submit"
            color="primary"
            label="Registrar"
            no-caps
            unelevated
            class="boton-moderno control-touch boton-presionable"
            :loading="guardando"
            :disable="guardando"
          />
        </q-card-actions>
      </q-form>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useQuasar } from 'quasar'

import {
  diasPropuestos,
  formularioHistorialVacio,
  hayDatosSinGuardarHistorial,
  validarFormularioHistorial,
} from '../logica/kardex.js'
import { registrarHistorial } from '../../../services/rhService.js'
import { fechaADominioBackend } from '../../../utils/fechasCaso.js'

/*
 * «Registrar vacaciones anteriores» (rebanada 165). Las fechas son DD-MM-AAAA y la API usa AAAA-MM-DD. Al guardar
 * avisa con `guardada` y deja el formulario en blanco para capturar otro.
 */
const dialogoAbierto = defineModel({ type: Boolean, default: false })
const props = defineProps({
  /** `{ id, nombre }` de la persona. */
  persona: { type: Object, required: true },
  /** Su fecha de ingreso (AAAA-MM-DD): no se registra nada anterior. */
  fechaIngreso: { type: String, default: '' },
})
const emit = defineEmits(['guardada'])

const $q = useQuasar()
const tarjeta = ref(null)

const CAMPOS_DE_FECHA = [
  {
    nombre: 'fecha_inicio',
    etiqueta: 'Fecha inicial',
    ariaCalendario: 'Abrir calendario de la fecha inicial',
  },
  {
    nombre: 'fecha_fin',
    etiqueta: 'Fecha final',
    ariaCalendario: 'Abrir calendario de la fecha final',
  },
]

const form = reactive(formularioHistorialVacio())
const erroresCampo = reactive({})
const errorGeneral = ref('')
const guardando = ref(false)

const hayCambios = computed(() => hayDatosSinGuardarHistorial(form))

const limpiar = () => {
  Object.assign(form, formularioHistorialVacio())
  for (const campo of Object.keys(erroresCampo)) delete erroresCampo[campo]
  errorGeneral.value = ''
}

watch(dialogoAbierto, (abierto) => {
  if (abierto) limpiar()
})

// Al cambiar las fechas se vuelven a proponer los días, aunque antes se hayan bajado.
watch(
  () => [form.fecha_inicio, form.fecha_fin],
  () => {
    form.dias = diasPropuestos(form)
    erroresCampo.dias = null
  },
)

// q-date entrega AAAA/MM/DD: del ingreso a hoy; la fecha final, desde la inicial.
const diaPermitido = (dia, campo) => {
  const iso = dia.replaceAll('/', '-')
  const ahora = new Date()
  const hoyIso = `${ahora.getFullYear()}-${String(ahora.getMonth() + 1).padStart(2, '0')}-${String(ahora.getDate()).padStart(2, '0')}`
  const desde =
    campo === 'fecha_fin'
      ? (fechaADominioBackend(form.fecha_inicio) ?? props.fechaIngreso)
      : props.fechaIngreso
  return iso >= desde && iso <= hoyIso
}

const pedirDescartar = () => {
  if (guardando.value) return
  $q.dialog({
    transitionShow: 'dialogo-entra',
    transitionHide: 'dialogo-sale',
    transitionDuration: 220,
    title: '¿Descartar los cambios?',
    message: 'Las vacaciones que escribiste no se registrarán.',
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
  nextTick(() => document.getElementById('historial-fecha_inicio')?.focus())
}

/** Lleva la vista y el foco al primer campo con error. */
const enfocarPrimerError = () =>
  nextTick(() => {
    const campo = tarjeta.value?.$el?.querySelector('.q-field--error')
    if (!campo) return
    campo.scrollIntoView({ block: 'center' })
    campo.querySelector('input')?.focus({ preventScroll: true })
  })

const guardar = async () => {
  if (guardando.value) return
  errorGeneral.value = ''
  const { valido, errores, cuerpo } = validarFormularioHistorial(form, {
    fechaIngreso: props.fechaIngreso,
  })
  for (const campo of Object.keys(formularioHistorialVacio())) {
    erroresCampo[campo] = errores[campo] ?? null
  }
  if (!valido) {
    enfocarPrimerError()
    return
  }
  guardando.value = true
  try {
    await registrarHistorial(props.persona.id, cuerpo)
  } catch (error) {
    errorGeneral.value =
      error?.mensaje ?? 'No se pudieron registrar las vacaciones. Intenta de nuevo.'
    return
  } finally {
    guardando.value = false
  }
  limpiar()
  $q.notify({ type: 'positive', message: 'Las vacaciones se registraron.', timeout: 4000 })
  emit('guardada')
  enfocarPrimerCampo()
}
</script>

<style scoped>
.historial-form {
  width: 100%;
  max-width: 480px;
  min-width: 0;
}

.historial-form__form,
.historial-form__body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.historial-form__title {
  margin: 0 0 6px;
  color: var(--dg-texto);
  font-size: 1.15rem;
  line-height: 1.25;
}

.historial-form__help {
  margin: 0;
  color: var(--dg-texto-tenue);
  font-size: 0.85rem;
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.historial-form__fechas {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 12px;
}

@media (max-width: 480px) {
  .historial-form__fechas {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
