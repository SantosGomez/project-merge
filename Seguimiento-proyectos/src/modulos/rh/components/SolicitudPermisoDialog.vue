<template>
  <q-dialog
    v-model="dialogoAbierto"
    :persistent="guardando || hayCambios"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    :transition-duration="220"
    aria-labelledby="permiso-titulo"
    @show="enfocarPrimerCampo"
    @shake="pedirDescartar"
  >
    <q-card ref="tarjeta" class="permiso-form">
      <q-form class="permiso-form__form" novalidate aria-label="Pedir un permiso" @submit="guardar">
        <q-card-section>
          <h2 id="permiso-titulo" class="permiso-form__title">Pedir permiso</h2>
          <p class="permiso-form__help">
            Elige si el permiso es de uno o varios días completos, o de unas horas de un solo día.
            Recursos Humanos lo aprobará o lo rechazará y te avisaremos. Los campos con * son
            obligatorios.
          </p>
        </q-card-section>

        <q-card-section class="permiso-form__body">
          <div class="form-group">
            <span id="permiso-tipo-etiqueta" class="form-label">Tipo de permiso</span>
            <q-btn-toggle
              v-model="form.modo"
              :options="OPCIONES_TIPO_PERMISO"
              no-caps
              unelevated
              spread
              toggle-color="primary"
              aria-labelledby="permiso-tipo-etiqueta"
              class="permiso-form__tipo control-touch"
              :disable="guardando"
            />
          </div>

          <div class="permiso-form__fechas" :class="{ 'permiso-form__fechas--una': porHoras }">
            <div class="form-group">
              <label for="permiso-fecha-inicio" class="form-label"
                >{{ porHoras ? 'Día' : 'Primer día' }}
                <span aria-hidden="true" class="required-mark">*</span></label
              >
              <q-input
                v-model="form.fecha_inicio"
                for="permiso-fecha-inicio"
                type="text"
                placeholder="DD-MM-AAAA"
                maxlength="10"
                autocomplete="off"
                outlined
                dense
                class="input-moderno"
                aria-required="true"
                :error="!!erroresCampo.fecha_inicio"
                :error-message="erroresCampo.fecha_inicio"
                :disable="guardando"
                @update:model-value="erroresCampo.fecha_inicio = null"
              >
                <template #append>
                  <q-btn flat round dense icon="event" aria-label="Abrir calendario del primer día">
                    <q-popup-proxy
                      :breakpoint="700"
                      transition-show="jump-down"
                      transition-hide="jump-up"
                      :transition-duration="180"
                    >
                      <q-date
                        v-model="form.fecha_inicio"
                        mask="DD-MM-YYYY"
                        :options="diaPermitido"
                        today-btn
                        @update:model-value="erroresCampo.fecha_inicio = null"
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

            <div v-if="!porHoras" class="form-group">
              <label for="permiso-fecha-fin" class="form-label"
                >Último día <span aria-hidden="true" class="required-mark">*</span></label
              >
              <q-input
                v-model="form.fecha_fin"
                for="permiso-fecha-fin"
                type="text"
                placeholder="DD-MM-AAAA"
                maxlength="10"
                autocomplete="off"
                outlined
                dense
                class="input-moderno"
                aria-required="true"
                :error="!!erroresCampo.fecha_fin"
                :error-message="erroresCampo.fecha_fin"
                :disable="guardando"
                @update:model-value="erroresCampo.fecha_fin = null"
              >
                <template #append>
                  <q-btn flat round dense icon="event" aria-label="Abrir calendario del último día">
                    <q-popup-proxy
                      :breakpoint="700"
                      transition-show="jump-down"
                      transition-hide="jump-up"
                      :transition-duration="180"
                    >
                      <q-date
                        v-model="form.fecha_fin"
                        mask="DD-MM-YYYY"
                        :options="diaPermitidoFin"
                        today-btn
                        @update:model-value="erroresCampo.fecha_fin = null"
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

          <div v-if="porHoras" class="permiso-form__horas">
            <div v-for="campo in CAMPOS_DE_HORA" :key="campo.nombre" class="form-group">
              <label :for="`permiso-${campo.nombre}`" class="form-label"
                >{{ campo.etiqueta }} <span aria-hidden="true" class="required-mark">*</span></label
              >
              <q-input
                v-model="form[campo.nombre]"
                :for="`permiso-${campo.nombre}`"
                type="text"
                mask="##:##"
                placeholder="HH:MM"
                inputmode="numeric"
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
                  <q-btn flat round dense icon="schedule" :aria-label="campo.ariaReloj">
                    <q-popup-proxy
                      :breakpoint="700"
                      transition-show="jump-down"
                      transition-hide="jump-up"
                      :transition-duration="180"
                    >
                      <q-time
                        v-model="form[campo.nombre]"
                        mask="HH:mm"
                        format24h
                        @update:model-value="erroresCampo[campo.nombre] = null"
                      >
                        <div class="row justify-end">
                          <q-btn v-close-popup label="Listo" color="primary" flat no-caps />
                        </div>
                      </q-time>
                    </q-popup-proxy>
                  </q-btn>
                </template>
              </q-input>
            </div>
          </div>

          <div class="form-group">
            <label for="permiso-motivo" class="form-label"
              >Motivo <span aria-hidden="true" class="required-mark">*</span></label
            >
            <q-input
              v-model="form.motivo"
              for="permiso-motivo"
              type="textarea"
              autogrow
              outlined
              dense
              :maxlength="MOTIVO_MAXIMO"
              counter
              class="input-moderno"
              aria-required="true"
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
  MOTIVO_MAXIMO,
  OPCIONES_TIPO_PERMISO,
  fechaMinimaDePermiso,
  formularioVacio,
  hayDatosSinGuardar,
  validarFormularioPermiso,
} from '../logica/solicitudes.js'
import { crearSolicitud } from '../../../services/rhService.js'
import { fechaADominioBackend, fechaParaFormulario } from '../../../utils/fechasCaso.js'

/*
 * «Pedir permiso»: día completo (uno o varios días) o por horas (un solo día). Las fechas son DD-MM-AAAA y las
 * horas HH:MM de 24 horas; la API usa AAAA-MM-DD. Al guardar avisa con `creada`.
 */
const dialogoAbierto = defineModel({ type: Boolean, default: false })
const emit = defineEmits(['creada'])

const $q = useQuasar()
const tarjeta = ref(null)

const CAMPOS_DE_HORA = [
  {
    nombre: 'hora_inicio',
    etiqueta: 'Hora de inicio',
    ariaReloj: 'Abrir reloj de la hora de inicio',
  },
  { nombre: 'hora_fin', etiqueta: 'Hora de fin', ariaReloj: 'Abrir reloj de la hora de fin' },
]

const form = reactive(formularioVacio())
const erroresCampo = reactive({})
const errorGeneral = ref('')
const guardando = ref(false)

const porHoras = computed(() => form.modo === 'horas')
const hayCambios = computed(() => hayDatosSinGuardar(form))

// Días que el calendario deja elegir (q-date entrega AAAA/MM/DD): desde hace 30 días en adelante.
const diaPermitido = (dia) => dia.replaceAll('/', '-') >= fechaMinimaDePermiso()
const diaPermitidoFin = (dia) => {
  const inicio = fechaADominioBackend(form.fecha_inicio)
  const texto = dia.replaceAll('/', '-')
  return texto >= (inicio ?? fechaMinimaDePermiso())
}

watch(dialogoAbierto, (abierto) => {
  if (!abierto) return
  Object.assign(form, formularioVacio())
  for (const campo of Object.keys(erroresCampo)) delete erroresCampo[campo]
  errorGeneral.value = ''
})

// Al pasar a «Por horas» o volver, se limpian los errores de los campos que cambian.
watch(
  () => form.modo,
  () => {
    for (const campo of ['fecha_fin', 'hora_inicio', 'hora_fin']) erroresCampo[campo] = null
  },
)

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
  nextTick(() => document.getElementById('permiso-fecha-inicio')?.focus())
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
  const { valido, errores, cuerpo } = validarFormularioPermiso(form)
  for (const campo of ['fecha_inicio', 'fecha_fin', 'hora_inicio', 'hora_fin', 'motivo']) {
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
      message: 'Tu solicitud se envió a Recursos Humanos.',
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
.permiso-form {
  width: 100%;
  max-width: 560px;
  min-width: 0;
}

.permiso-form__form,
.permiso-form__body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.permiso-form__title {
  margin: 0 0 6px;
  color: var(--dg-texto);
  font-size: 1.15rem;
  line-height: 1.25;
}

.permiso-form__help {
  margin: 0;
  color: var(--dg-texto-tenue);
  font-size: 0.85rem;
  line-height: 1.45;
}

.permiso-form__tipo {
  border: 1px solid var(--dg-borde-fuerte);
  border-radius: 8px;
}

.permiso-form__fechas,
.permiso-form__horas {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 12px;
}

.permiso-form__fechas--una {
  grid-template-columns: minmax(0, 1fr);
}

@media (max-width: 480px) {
  .permiso-form__fechas,
  .permiso-form__horas {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
