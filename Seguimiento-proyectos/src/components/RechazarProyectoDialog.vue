<template>
  <q-dialog
    v-model="dialogoAbierto"
    :persistent="guardando || hayDatosSinGuardar"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    :transition-duration="220"
    aria-labelledby="rechazo-titulo"
    @shake="pedirDescartar"
  >
    <q-card ref="tarjeta" class="rechazo-form">
      <q-form
        class="rechazo-form__form"
        novalidate
        aria-label="Formulario para rechazar una propuesta de proyecto"
        @submit="guardar"
      >
        <q-card-section class="rechazo-form__head">
          <h2 id="rechazo-titulo" class="rechazo-form__title">Rechazar propuesta</h2>
          <p class="rechazo-form__help">
            Vas a rechazar «{{ proyecto?.nombre }}». La persona que lo propuso recibirá un aviso. Un
            proyecto rechazado no se puede reabrir.
          </p>
        </q-card-section>

        <q-card-section class="rechazo-form__body">
          <div class="form-group">
            <label for="rechazo-motivo" class="form-label">Motivo</label>
            <q-input
              v-model="motivo"
              for="rechazo-motivo"
              type="textarea"
              autogrow
              maxlength="500"
              outlined
              dense
              class="input-moderno"
              aria-describedby="rechazo-motivo-ayuda"
              :error="!!errorMotivo"
              :error-message="errorMotivo"
              @update:model-value="errorMotivo = null"
            />
            <p id="rechazo-motivo-ayuda" class="form-help">
              Opcional. Se lo mostraremos a quien propuso el proyecto.
            </p>
          </div>

          <ErrorState
            v-if="errorGuardado"
            title="No se pudo rechazar la propuesta"
            :detail="mensajeError"
            @retry="guardar"
          />
        </q-card-section>

        <q-card-actions align="right" class="rechazo-form__actions">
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
            label="Rechazar propuesta"
            icon="block"
            no-caps
            unelevated
            class="boton-moderno control-touch boton-presionable"
            :loading="guardando"
            :disable="guardando"
          />
        </q-card-actions>
      </q-form>

      <!-- Esc, un clic fuera o «Cancelar» con un motivo escrito: se pregunta antes de perderlo. -->
      <q-dialog
        class="dialogo-centrado"
        v-model="confirmacionAbierta"
        transition-show="dialogo-entra"
        transition-hide="dialogo-sale"
        :transition-duration="220"
        aria-labelledby="rechazo-descartar-titulo"
      >
        <q-card class="confirmar-descartar">
          <q-card-section>
            <h2 id="rechazo-descartar-titulo" class="confirmar-descartar__titulo">
              ¿Descartar los cambios?
            </h2>
            <p class="confirmar-descartar__texto">Lo que escribiste se perderá.</p>
          </q-card-section>
          <q-card-actions align="right">
            <q-btn
              v-close-popup
              autofocus
              flat
              no-caps
              label="Seguir editando"
              class="boton-tonal control-touch boton-presionable"
            />
            <q-btn
              color="dg-error"
              unelevated
              no-caps
              label="Descartar"
              class="boton-moderno control-touch boton-presionable"
              @click="descartar"
            />
          </q-card-actions>
        </q-card>
      </q-dialog>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { computed, nextTick, ref, watch } from 'vue'

import ErrorState from './ErrorState.vue'
import { rechazar } from '../services/proyectoService.js'

/*
 * Gerencia rechaza una propuesta de proyecto (131), con un motivo opcional que verá quien la propuso.
 */
const dialogoAbierto = defineModel({ type: Boolean, default: false })

const props = defineProps({
  /** Propuesta de la API que se rechaza. */
  proyecto: { type: Object, default: null },
})

const emit = defineEmits(['resuelto'])

const motivo = ref('')
const errorMotivo = ref(null)
const errorGuardado = ref(null)
const guardando = ref(false)
const confirmacionAbierta = ref(false)
const tarjeta = ref(null)

const hayDatosSinGuardar = computed(() => motivo.value.trim() !== '')
const mensajeError = computed(
  () => errorGuardado.value?.mensaje ?? 'el rechazo de la propuesta. Inténtalo de nuevo.',
)

watch(dialogoAbierto, (abierto) => {
  if (!abierto) return
  motivo.value = ''
  errorMotivo.value = null
  errorGuardado.value = null
  guardando.value = false
})

const pedirDescartar = () => {
  if (guardando.value) return
  confirmacionAbierta.value = true
}

const cerrar = () => {
  if (guardando.value) return
  if (hayDatosSinGuardar.value) {
    confirmacionAbierta.value = true
    return
  }
  dialogoAbierto.value = false
}

const descartar = () => {
  confirmacionAbierta.value = false
  dialogoAbierto.value = false
}

/** Lleva la vista y el foco al primer campo con error. */
const enfocarPrimerError = () =>
  nextTick(() => {
    const campo = tarjeta.value?.$el?.querySelector('.q-field--error')
    if (!campo) return
    campo.scrollIntoView({ block: 'center' })
    campo.querySelector('textarea')?.focus({ preventScroll: true })
  })

const guardar = async () => {
  if (guardando.value || !props.proyecto) return
  errorGuardado.value = null
  if (motivo.value.trim().length > 500) {
    errorMotivo.value = 'El motivo es demasiado largo. Escribe como máximo 500 caracteres.'
    enfocarPrimerError()
    return
  }

  guardando.value = true
  try {
    const rechazado = await rechazar(props.proyecto.id, motivo.value)
    dialogoAbierto.value = false
    emit('resuelto', rechazado)
  } catch (error) {
    // Un 409 (otra persona ya la resolvió) se muestra aquí mismo; la página se actualiza al cerrar.
    errorGuardado.value = error
  } finally {
    guardando.value = false
  }
}
</script>

<style scoped>
.rechazo-form {
  width: min(520px, calc(100vw - 32px));
  max-width: none !important;
  min-width: 0;
}

.rechazo-form__form {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.rechazo-form__head {
  padding-bottom: 0;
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
  overflow-wrap: anywhere;
}

.rechazo-form__body {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.rechazo-form__actions {
  min-width: 0;
  padding: 8px 16px 16px;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.form-label {
  font-weight: 600;
  font-size: 0.9rem;
  color: var(--dg-texto);
}

.form-help {
  margin: 0 0 4px;
  color: var(--dg-texto-tenue);
  font-size: 0.85rem;
}

.confirmar-descartar {
  width: min(400px, calc(100vw - 32px));
}

.confirmar-descartar__titulo {
  margin: 0 0 8px;
  color: var(--dg-texto);
  font-size: 1.15rem;
  font-weight: 600;
  line-height: 1.3;
}

.confirmar-descartar__texto {
  margin: 0;
  color: var(--dg-texto-secundario);
  line-height: 1.5;
}
</style>
