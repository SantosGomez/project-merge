<template>
  <q-dialog
    v-model="dialogoAbierto"
    :persistent="guardando || hayCambios"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    :transition-duration="220"
    aria-labelledby="incapacidad-titulo"
    @show="enfocarPrimerCampo"
    @shake="pedirDescartar"
  >
    <q-card ref="tarjeta" class="incapacidad-form">
      <q-form
        class="incapacidad-form__form"
        novalidate
        :aria-label="esAlta ? 'Registrar incapacidad' : 'Editar incapacidad'"
        @submit="guardar"
      >
        <q-card-section>
          <h2 id="incapacidad-titulo" class="incapacidad-form__title">
            {{ esAlta ? 'Registrar incapacidad' : 'Editar incapacidad' }}
          </h2>
          <p class="incapacidad-form__help">
            <template v-if="esAlta">
              Es solo un registro: no hay que aprobarla. Los días se cuentan seguidos, con fines de
              semana.
            </template>
            <template v-else>
              Corrige el tipo, las fechas, el folio o las observaciones de la incapacidad de
              {{ incapacidad?.nombre_persona }}.
            </template>
            Los campos con * son obligatorios.
          </p>
        </q-card-section>

        <q-card-section class="incapacidad-form__body">
          <div v-if="esAlta" class="form-group">
            <label for="incapacidad-persona" class="form-label"
              >Persona <span aria-hidden="true" class="required-mark">*</span></label
            >
            <q-select
              v-model="form.usuario_id"
              for="incapacidad-persona"
              :options="personasFiltradas"
              option-value="id"
              option-label="nombre"
              emit-value
              map-options
              use-input
              input-debounce="0"
              hide-selected
              fill-input
              outlined
              dense
              class="input-moderno"
              aria-required="true"
              transition-show="jump-down"
              transition-hide="jump-up"
              :transition-duration="180"
              no-option-label="No hay personas que coincidan"
              :error="!!erroresCampo.usuario_id"
              :error-message="erroresCampo.usuario_id"
              :disable="guardando"
              @filter="filtrarPersonas"
              @update:model-value="erroresCampo.usuario_id = null"
            >
              <template #no-option>
                <q-item>
                  <q-item-section class="text-dg-texto-tenue"
                    >No hay personas que coincidan</q-item-section
                  >
                </q-item>
              </template>
            </q-select>
          </div>

          <div class="form-group">
            <label for="incapacidad-tipo" class="form-label"
              >Tipo <span aria-hidden="true" class="required-mark">*</span></label
            >
            <q-select
              v-model="form.tipo"
              for="incapacidad-tipo"
              :options="OPCIONES_TIPO_INCAPACIDAD"
              emit-value
              map-options
              outlined
              dense
              class="input-moderno"
              aria-required="true"
              transition-show="jump-down"
              transition-hide="jump-up"
              :transition-duration="180"
              :error="!!erroresCampo.tipo"
              :error-message="erroresCampo.tipo"
              :disable="guardando"
              @update:model-value="erroresCampo.tipo = null"
            />
          </div>

          <div class="incapacidad-form__fechas">
            <div v-for="campo in CAMPOS_DE_FECHA" :key="campo.nombre" class="form-group">
              <label :for="`incapacidad-${campo.nombre}`" class="form-label"
                >{{ campo.etiqueta }} <span aria-hidden="true" class="required-mark">*</span></label
              >
              <q-input
                v-model="form[campo.nombre]"
                :for="`incapacidad-${campo.nombre}`"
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
                  <q-btn flat round dense icon="event" :aria-label="campo.ariaCalendario">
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
                        today-btn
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
          <p v-if="resumenDias" class="incapacidad-form__dias" aria-live="polite">
            {{ resumenDias }}
          </p>

          <div class="form-group">
            <label for="incapacidad-folio" class="form-label">Folio del IMSS (opcional)</label>
            <q-input
              v-model="form.folio"
              for="incapacidad-folio"
              type="text"
              :maxlength="FOLIO_MAXIMO"
              autocomplete="off"
              outlined
              dense
              class="input-moderno"
              hint="Puedes capturarlo después si aún no llega."
              :error="!!erroresCampo.folio"
              :error-message="erroresCampo.folio"
              :disable="guardando"
              @update:model-value="erroresCampo.folio = null"
            />
          </div>

          <div class="form-group">
            <label for="incapacidad-observaciones" class="form-label"
              >Observaciones (opcional)</label
            >
            <q-input
              v-model="form.observaciones"
              for="incapacidad-observaciones"
              type="textarea"
              autogrow
              outlined
              dense
              :maxlength="OBSERVACIONES_MAXIMO"
              counter
              class="input-moderno"
              :error="!!erroresCampo.observaciones"
              :error-message="erroresCampo.observaciones"
              :disable="guardando"
              @update:model-value="erroresCampo.observaciones = null"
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
            :label="esAlta ? 'Registrar' : 'Guardar cambios'"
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
  FOLIO_MAXIMO,
  OBSERVACIONES_MAXIMO,
  OPCIONES_TIPO_INCAPACIDAD,
  formularioDeIncapacidad,
  formularioIncapacidadVacio,
  hayDatosSinGuardarIncapacidad,
  limitesDeFechas,
  resumenDeDiasEnVivo,
  validarFormularioIncapacidad,
} from '../logica/incapacidades.js'
import { crearIncapacidad, editarIncapacidad } from '../../../services/rhService.js'
import { fechaADominioBackend, fechaParaFormulario } from '../../../utils/fechasCaso.js'

/*
 * «Registrar incapacidad» y «Editar incapacidad» (rebanada 142). Con `incapacidad` edita (la persona no se
 * cambia); sin ella registra. Las fechas son DD-MM-AAAA y la API usa AAAA-MM-DD. Al guardar avisa con `guardada`.
 */
const dialogoAbierto = defineModel({ type: Boolean, default: false })
const props = defineProps({
  /** Incapacidad a corregir; null para registrar una nueva. */
  incapacidad: { type: Object, default: null },
  /** Personas que se pueden elegir al registrar: `{ id, nombre }`. */
  personas: { type: Array, default: () => [] },
})
const emit = defineEmits(['guardada'])

const $q = useQuasar()
const tarjeta = ref(null)

const CAMPOS_DE_FECHA = [
  {
    nombre: 'fecha_inicio',
    etiqueta: 'Primer día',
    ariaCalendario: 'Abrir calendario del primer día',
  },
  {
    nombre: 'fecha_fin',
    etiqueta: 'Último día',
    ariaCalendario: 'Abrir calendario del último día',
  },
]

const form = reactive(formularioIncapacidadVacio())
// Cómo se abrió el formulario, para saber si hay cambios sin guardar.
const original = ref(formularioIncapacidadVacio())
const erroresCampo = reactive({})
const errorGeneral = ref('')
const guardando = ref(false)
const textoBusqueda = ref('')

const esAlta = computed(() => props.incapacidad === null)
const hayCambios = computed(() => hayDatosSinGuardarIncapacidad(form, original.value))
const resumenDias = computed(() => resumenDeDiasEnVivo(form))

const personasFiltradas = computed(() => {
  const texto = textoBusqueda.value.trim().toLowerCase()
  return texto
    ? props.personas.filter((p) => p.nombre.toLowerCase().includes(texto))
    : props.personas
})

const filtrarPersonas = (texto, actualizar) => {
  actualizar(() => {
    textoBusqueda.value = texto
  })
}

// Días que el calendario deja elegir (q-date entrega AAAA/MM/DD): de un año atrás a un año adelante; el último día,
// desde el primero.
const diaPermitido = (dia, campo) => {
  const { minima, maxima } = limitesDeFechas()
  const texto = dia.replaceAll('/', '-')
  const desde = campo === 'fecha_fin' ? (fechaADominioBackend(form.fecha_inicio) ?? minima) : minima
  return texto >= desde && texto <= maxima
}

watch(dialogoAbierto, (abierto) => {
  if (!abierto) return
  Object.assign(
    form,
    props.incapacidad ? formularioDeIncapacidad(props.incapacidad) : formularioIncapacidadVacio(),
  )
  original.value = { ...form }
  for (const campo of Object.keys(erroresCampo)) delete erroresCampo[campo]
  errorGeneral.value = ''
  textoBusqueda.value = ''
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
    message: 'Lo que escribiste en esta incapacidad se perderá.',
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
  nextTick(() =>
    document.getElementById(esAlta.value ? 'incapacidad-persona' : 'incapacidad-tipo')?.focus(),
  )
}

/** Lleva la vista y el foco al primer campo con error (en celular puede estar fuera de la pantalla). */
const enfocarPrimerError = () =>
  nextTick(() => {
    const campo = tarjeta.value?.$el?.querySelector('.q-field--error')
    if (!campo) return
    campo.scrollIntoView({ block: 'center' })
    campo.querySelector('input, textarea')?.focus({ preventScroll: true })
  })

const CAMPOS = ['usuario_id', 'tipo', 'fecha_inicio', 'fecha_fin', 'folio', 'observaciones']

const guardar = async () => {
  if (guardando.value) return
  errorGeneral.value = ''
  const { valido, errores, cuerpo } = validarFormularioIncapacidad(form, { esAlta: esAlta.value })
  for (const campo of CAMPOS) erroresCampo[campo] = errores[campo] ?? null
  if (!valido) {
    enfocarPrimerError()
    return
  }
  guardando.value = true
  try {
    const guardada = esAlta.value
      ? await crearIncapacidad(cuerpo)
      : await editarIncapacidad(props.incapacidad.id, cuerpo)
    dialogoAbierto.value = false
    $q.notify({
      type: 'positive',
      message: esAlta.value ? 'La incapacidad se registró.' : 'Los cambios se guardaron.',
      timeout: 4000,
    })
    emit('guardada', guardada)
  } catch (error) {
    errorGeneral.value = error?.mensaje ?? 'No se pudo guardar la incapacidad. Intenta de nuevo.'
  } finally {
    guardando.value = false
  }
}
</script>

<style scoped>
.incapacidad-form {
  width: 100%;
  max-width: 560px;
  min-width: 0;
}

.incapacidad-form__form,
.incapacidad-form__body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.incapacidad-form__title {
  margin: 0 0 6px;
  color: var(--dg-texto);
  font-size: 1.15rem;
  line-height: 1.25;
}

.incapacidad-form__help {
  margin: 0;
  color: var(--dg-texto-tenue);
  font-size: 0.85rem;
  line-height: 1.45;
}

.incapacidad-form__fechas {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 12px;
}

.incapacidad-form__dias {
  margin: -4px 0 0;
  font-weight: 600;
  color: var(--dg-texto-secundario);
}

@media (max-width: 480px) {
  .incapacidad-form__fechas {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
