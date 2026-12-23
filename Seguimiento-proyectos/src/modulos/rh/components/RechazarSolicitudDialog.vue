<template>
  <q-dialog
    v-model="dialogoAbierto"
    :persistent="guardando || hayCambios"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    :transition-duration="220"
    aria-labelledby="rechazo-titulo"
    @show="enfocarMotivo"
    @shake="pedirDescartar"
  >
    <q-card ref="tarjeta" class="rechazo-form">
      <q-form
        class="rechazo-form__form"
        novalidate
        aria-label="Rechazar la solicitud"
        @submit="guardar"
      >
        <q-card-section>
          <h2 id="rechazo-titulo" class="rechazo-form__title">Rechazar solicitud</h2>
          <p v-if="solicitud" class="rechazo-form__help">
            {{ solicitud.tipo === 'vacaciones' ? 'Vacaciones' : 'Permiso' }} de
            {{ solicitud.nombre_solicitante }} del {{ resumenDePeriodo(solicitud) }} ({{
              solicitud.tipo === 'vacaciones'
                ? textoDiasHabiles(solicitud.dias_habiles ?? 0)
                : resumenDeHoras(solicitud)
            }}). Explica por qué se rechaza: la persona verá el motivo. Los campos con * son
            obligatorios.
          </p>
        </q-card-section>

        <q-card-section class="rechazo-form__body">
          <div class="form-group">
            <label for="rechazo-motivo" class="form-label"
              >Motivo del rechazo <span aria-hidden="true" class="required-mark">*</span></label
            >
            <q-input
              v-model="motivo"
              for="rechazo-motivo"
              type="textarea"
              autogrow
              outlined
              dense
              :maxlength="MOTIVO_MAXIMO"
              counter
              class="input-moderno"
              aria-required="true"
              :error="!!errorMotivo"
              :error-message="errorMotivo"
              :disable="guardando"
              @update:model-value="errorMotivo = null"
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
            color="dg-error"
            label="Rechazar solicitud"
            icon="block"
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

import { MOTIVO_MAXIMO, resumenDeHoras, resumenDePeriodo } from '../logica/solicitudes.js'
import { textoDiasHabiles } from '../logica/vacaciones.js'
import { resolverSolicitud } from '../../../services/rhService.js'

/*
 * Rechazo de una solicitud: el motivo es obligatorio y lo ve quien la pidió. Al terminar avisa con `resuelta`.
 */
const dialogoAbierto = defineModel({ type: Boolean, default: false })
const props = defineProps({
  /** Solicitud que se va a rechazar. */
  solicitud: { type: Object, default: null },
  /** Función del servicio que envía el rechazo: la de Recursos Humanos o la del visto bueno del encargado. */
  enviar: { type: Function, default: resolverSolicitud },
})
const emit = defineEmits(['resuelta'])

const $q = useQuasar()
const tarjeta = ref(null)
const motivo = ref('')
const errorMotivo = ref(null)
const errorGeneral = ref('')
const guardando = ref(false)

const hayCambios = computed(() => motivo.value.trim() !== '')

watch(dialogoAbierto, (abierto) => {
  if (!abierto) return
  motivo.value = ''
  errorMotivo.value = null
  errorGeneral.value = ''
})

const pedirDescartar = () => {
  if (guardando.value) return
  $q.dialog({
    transitionShow: 'dialogo-entra',
    transitionHide: 'dialogo-sale',
    transitionDuration: 220,
    title: '¿Descartar los cambios?',
    message: 'El motivo que escribiste se perderá.',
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

const enfocarMotivo = () => {
  nextTick(() => document.getElementById('rechazo-motivo')?.focus())
}

/** Lleva la vista y el foco al primer campo con error. */
const enfocarPrimerError = () =>
  nextTick(() => {
    const campo = tarjeta.value?.$el?.querySelector('.q-field--error')
    if (!campo) return
    campo.scrollIntoView({ block: 'center' })
    campo.querySelector('input, textarea')?.focus({ preventScroll: true })
  })

const guardar = async () => {
  if (guardando.value || !props.solicitud) return
  errorGeneral.value = ''
  const texto = motivo.value.trim()
  if (!texto) {
    errorMotivo.value = 'Escribe el motivo del rechazo para que la persona lo entienda.'
    enfocarPrimerError()
    return
  }
  guardando.value = true
  try {
    const resuelta = await props.enviar(props.solicitud.id, {
      decision: 'rechazar',
      motivo_rechazo: texto,
    })
    dialogoAbierto.value = false
    $q.notify({
      type: 'positive',
      message: 'La solicitud se rechazó y se avisó a la persona.',
      timeout: 4000,
    })
    emit('resuelta', resuelta)
  } catch (error) {
    errorGeneral.value = error?.mensaje ?? 'No se pudo rechazar la solicitud. Intenta de nuevo.'
    // Si ya la resolvió o canceló otra persona, la lista debe actualizarse.
    if (error?.codigoHttp === 409 || error?.codigoHttp === 404) emit('resuelta', null)
  } finally {
    guardando.value = false
  }
}
</script>

<style scoped>
.rechazo-form {
  width: 100%;
  max-width: 520px;
  min-width: 0;
}

.rechazo-form__form,
.rechazo-form__body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.rechazo-form__title {
  margin: 0 0 6px;
  color: var(--dg-texto);
  font-size: 1.15rem;
  line-height: 1.25;
}

.rechazo-form__help {
  margin: 0;
  color: var(--dg-texto-tenue);
  font-size: 0.85rem;
  line-height: 1.45;
}
</style>
