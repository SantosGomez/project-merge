<template>
  <q-dialog
    v-model="dialogoAbierto"
    :persistent="guardando || hayCambios"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    :transition-duration="220"
    aria-labelledby="encargado-titulo"
    @show="enfocarCampo"
    @shake="pedirDescartar"
  >
    <q-card class="encargado-form">
      <q-form
        class="encargado-form__form"
        novalidate
        aria-label="Cambiar encargado"
        @submit="guardar"
      >
        <q-card-section>
          <h2 id="encargado-titulo" class="encargado-form__title">Cambiar encargado</h2>
          <p v-if="solicitud" class="encargado-form__help">
            Solicitud de {{ solicitud.nombre_solicitante }} del {{ resumenDePeriodo(solicitud) }}.
            Hoy espera a {{ solicitud.nombre_encargado }}. Elige quién debe autorizarla o pásala
            directo a Recursos Humanos. Solo cambia esta solicitud.
          </p>
          <p v-if="personas.length === 0" class="encargado-form__help">
            No tenemos la lista de personas, así que solo puedes pasarla directo a Recursos Humanos.
          </p>
        </q-card-section>

        <q-card-section class="encargado-form__body">
          <div class="form-group">
            <label for="cambio-encargado" class="form-label"
              >Quién la autoriza <span aria-hidden="true" class="required-mark">*</span></label
            >
            <SelectorPersona
              v-model="destino"
              id-campo="cambio-encargado"
              :opciones="opciones"
              :error="errorCampo"
              :disable="guardando"
              aria-required="true"
              @update:model-value="errorCampo = ''"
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
            label="Guardar cambio"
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

import SelectorPersona from './SelectorPersona.vue'
import { DIRECTO_A_RH, opcionesDePersonas } from '../logica/encargado.js'
import { resumenDePeriodo } from '../logica/solicitudes.js'
import { cambiarEncargado } from '../../../services/rhService.js'

/*
 * Aprobaciones (rebanada 157): cambia quién debe autorizar una solicitud que espera a su encargado, o la pasa
 * directo a Recursos Humanos. Al terminar (o si otra persona se adelantó) avisa con `cambiado`.
 */
const dialogoAbierto = defineModel({ type: Boolean, default: false })
const props = defineProps({
  solicitud: { type: Object, default: null },
  /** Personas del módulo: [{ id, nombre }]. Vacía si la cuenta no puede consultarlas. */
  personas: { type: Array, default: () => [] },
})
const emit = defineEmits(['cambiado'])

const $q = useQuasar()
const destino = ref(null)
const errorCampo = ref('')
const errorGeneral = ref('')
const guardando = ref(false)

const hayCambios = computed(() => destino.value !== null)

// Ni quien la pidió ni quien ya la tiene a cargo.
const opciones = computed(() => [
  DIRECTO_A_RH,
  ...opcionesDePersonas(props.personas, [
    props.solicitud?.usuario_id,
    props.solicitud?.encargado_id,
  ]),
])

watch(dialogoAbierto, (abierto) => {
  if (!abierto) return
  destino.value = null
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
    message: 'El encargado que elegiste no se guardará.',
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
  nextTick(() => document.getElementById('cambio-encargado')?.focus())
}

const guardar = async () => {
  if (guardando.value || !props.solicitud) return
  errorGeneral.value = ''
  if (destino.value === null) {
    errorCampo.value = 'Elige a una persona o «Pasar directo a Recursos Humanos».'
    enfocarCampo()
    return
  }
  const aRh = destino.value === DIRECTO_A_RH.value
  guardando.value = true
  try {
    await cambiarEncargado(props.solicitud.id, aRh ? null : destino.value)
    dialogoAbierto.value = false
    $q.notify({
      type: 'positive',
      message: aRh
        ? 'La solicitud pasó directo a Recursos Humanos.'
        : 'El encargado se cambió y se le avisó.',
      timeout: 4000,
    })
    emit('cambiado')
  } catch (error) {
    errorGeneral.value = error?.mensaje ?? 'No se pudo cambiar el encargado. Intenta de nuevo.'
    // Si la solicitud ya avanzó, la lista debe actualizarse.
    if (error?.codigoHttp === 409) emit('cambiado')
  } finally {
    guardando.value = false
  }
}
</script>

<style scoped>
.encargado-form {
  width: 100%;
  max-width: 480px;
  min-width: 0;
}

.encargado-form__form,
.encargado-form__body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.encargado-form__title {
  margin: 0 0 6px;
  color: var(--dg-texto);
  font-size: 1.15rem;
  line-height: 1.25;
}

.encargado-form__help {
  margin: 0;
  color: var(--dg-texto-tenue);
  font-size: 0.85rem;
  line-height: 1.45;
  overflow-wrap: anywhere;
}
</style>
