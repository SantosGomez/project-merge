<template>
  <q-dialog
    v-model="dialogoAbierto"
    :persistent="guardando || hayCambios"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    :transition-duration="220"
    aria-labelledby="ingreso-titulo"
    @show="enfocarCampo"
    @shake="pedirDescartar"
  >
    <q-card class="ingreso-form">
      <q-form class="ingreso-form__form" novalidate aria-label="Fecha de ingreso" @submit="guardar">
        <q-card-section>
          <h2 id="ingreso-titulo" class="ingreso-form__title">Fecha de ingreso</h2>
          <p v-if="empleado" class="ingreso-form__help">
            {{ empleado.nombre }}. Con esta fecha se calculan sus días de vacaciones. Si la dejas
            vacía, se borra la fecha y la persona no podrá pedir vacaciones.
          </p>
        </q-card-section>

        <q-card-section class="ingreso-form__body">
          <div class="form-group">
            <label for="ingreso-fecha" class="form-label">Día en que ingresó</label>
            <q-input
              v-model="fecha"
              for="ingreso-fecha"
              type="text"
              placeholder="DD-MM-AAAA"
              maxlength="10"
              autocomplete="off"
              outlined
              dense
              class="input-moderno"
              :error="!!errorCampo"
              :error-message="errorCampo"
              :disable="guardando"
              @update:model-value="errorCampo = ''"
            >
              <template #append>
                <q-btn flat round dense icon="event" aria-label="Abrir calendario de ingreso">
                  <q-popup-proxy
                    :breakpoint="700"
                    transition-show="jump-down"
                    transition-hide="jump-up"
                    :transition-duration="180"
                  >
                    <q-date
                      v-model="fecha"
                      mask="DD-MM-YYYY"
                      :options="diaPermitido"
                      today-btn
                      @update:model-value="errorCampo = ''"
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
            label="Guardar fecha"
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
import { computed, nextTick, ref, watch } from 'vue'
import { useQuasar } from 'quasar'

import { FECHA_INGRESO_MINIMA, validarFechaIngreso } from '../logica/vacaciones.js'
import { fijarIngreso } from '../../../services/rhService.js'
import { fechaParaFormulario } from '../../../utils/fechasCaso.js'

/*
 * Captura o borra la fecha de ingreso de una persona (DD-MM-AAAA; la API usa AAAA-MM-DD). Al guardar avisa con
 * `guardada`.
 */
const dialogoAbierto = defineModel({ type: Boolean, default: false })
const props = defineProps({
  /** Persona a editar: { id, nombre, fecha_ingreso (AAAA-MM-DD o null) }. */
  empleado: { type: Object, default: null },
})
const emit = defineEmits(['guardada'])

const $q = useQuasar()
const fecha = ref('')
const inicial = ref('')
const errorCampo = ref('')
const errorGeneral = ref('')
const guardando = ref(false)

const hayCambios = computed(() => fecha.value.trim() !== inicial.value)

// q-date entrega AAAA/MM/DD: de 1950 a hoy.
const diaPermitido = (dia) => {
  const iso = dia.replaceAll('/', '-')
  const hoy = new Date()
  const hoyIso = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`
  return iso >= FECHA_INGRESO_MINIMA && iso <= hoyIso
}

watch(dialogoAbierto, (abierto) => {
  if (!abierto) return
  inicial.value = props.empleado?.fecha_ingreso
    ? fechaParaFormulario(props.empleado.fecha_ingreso)
    : ''
  fecha.value = inicial.value
  errorCampo.value = ''
  errorGeneral.value = ''
})

const pedirDescartar = () => {
  if (guardando.value) return
  $q.dialog({
    transitionShow: 'dialogo-entra',
    transitionHide: 'dialogo-sale',
    transitionDuration: 220,
    title: '¿Descartar los cambios?',
    message: 'La fecha que escribiste no se guardará.',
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

const enfocarCampo = () => {
  nextTick(() => document.getElementById('ingreso-fecha')?.focus())
}

const guardar = async () => {
  if (guardando.value || !props.empleado) return
  errorGeneral.value = ''
  const { valido, error, fecha: iso } = validarFechaIngreso(fecha.value)
  errorCampo.value = error
  if (!valido) {
    enfocarCampo()
    return
  }
  guardando.value = true
  try {
    await fijarIngreso(props.empleado.id, iso)
    dialogoAbierto.value = false
    $q.notify({
      type: 'positive',
      message: iso ? 'La fecha de ingreso se guardó.' : 'La fecha de ingreso se borró.',
      timeout: 4000,
    })
    emit('guardada')
  } catch (err) {
    errorGeneral.value = err?.mensaje ?? 'No se pudo guardar la fecha. Intenta de nuevo.'
  } finally {
    guardando.value = false
  }
}
</script>

<style scoped>
.ingreso-form {
  width: 100%;
  max-width: 480px;
  min-width: 0;
}

.ingreso-form__form,
.ingreso-form__body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.ingreso-form__title {
  margin: 0 0 6px;
  color: var(--dg-texto);
  font-size: 1.15rem;
  line-height: 1.25;
}

.ingreso-form__help {
  margin: 0;
  color: var(--dg-texto-tenue);
  font-size: 0.85rem;
  line-height: 1.45;
  overflow-wrap: anywhere;
}
</style>
