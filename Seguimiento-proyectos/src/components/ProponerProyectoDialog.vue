<template>
  <q-dialog
    v-model="dialogoAbierto"
    :persistent="guardando || hayDatosSinGuardar"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    :transition-duration="220"
    aria-labelledby="propuesta-titulo"
    @shake="pedirDescartar"
  >
    <q-card ref="tarjeta" class="propuesta-form">
      <q-form
        class="propuesta-form__form"
        novalidate
        aria-label="Formulario para proponer un proyecto especial"
        @submit="guardar"
      >
        <q-card-section class="propuesta-form__head">
          <h2 id="propuesta-titulo" class="propuesta-form__title">Proponer proyecto</h2>
          <p class="propuesta-form__help">
            Gerencia revisará tu propuesta y te avisará si la aprueba o la rechaza. Cuando la
            aprueben, podrás registrar horas en ese proyecto.
          </p>
        </q-card-section>

        <q-card-section class="propuesta-form__body">
          <div class="form-group">
            <label for="propuesta-nombre" class="form-label"
              >Nombre del proyecto <span aria-hidden="true" class="required-mark">*</span></label
            >
            <q-input
              v-model="form.nombre"
              for="propuesta-nombre"
              type="text"
              maxlength="150"
              outlined
              dense
              class="input-moderno"
              aria-required="true"
              :error="!!errorDeCampo('nombre')"
              :error-message="errorDeCampo('nombre')"
              @update:model-value="quitarError('nombre')"
            >
              <template #prepend><q-icon name="folder_special" /></template>
            </q-input>
          </div>

          <div class="form-group">
            <label for="propuesta-descripcion" class="form-label">Descripción</label>
            <q-input
              v-model="form.descripcion"
              for="propuesta-descripcion"
              type="textarea"
              autogrow
              maxlength="2000"
              outlined
              dense
              class="input-moderno"
              aria-describedby="propuesta-descripcion-ayuda"
              :error="!!errorDeCampo('descripcion')"
              :error-message="errorDeCampo('descripcion')"
              @update:model-value="quitarError('descripcion')"
            />
            <p id="propuesta-descripcion-ayuda" class="form-help">
              Opcional. Explica en qué consiste el trabajo y por qué hace falta.
            </p>
          </div>

          <div class="form-group">
            <label for="propuesta-cliente" class="form-label">Cliente</label>
            <SelectorClienteCartera
              v-model="form.clienteId"
              input-id="propuesta-cliente"
              limpiable
              describedBy="propuesta-cliente-ayuda"
              :error="errorDeCampo('clienteId')"
              @update:model-value="quitarError('clienteId')"
            />
            <p id="propuesta-cliente-ayuda" class="form-help">
              Opcional: déjalo vacío si es un proyecto interno del despacho.
            </p>
          </div>

          <ErrorState
            v-if="errorGuardado"
            title="No se pudo enviar la propuesta"
            :detail="mensajeError"
            @retry="guardar"
          />
        </q-card-section>

        <q-card-actions align="right" class="propuesta-form__actions">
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
            label="Enviar propuesta"
            icon="send"
            no-caps
            unelevated
            class="boton-moderno control-touch boton-presionable"
            :loading="guardando"
            :disable="guardando"
          />
        </q-card-actions>
      </q-form>

      <!-- Esc, un clic fuera o «Cancelar» con datos escritos: se pregunta antes de perderlos. -->
      <q-dialog
        class="dialogo-centrado"
        v-model="confirmacionAbierta"
        transition-show="dialogo-entra"
        transition-hide="dialogo-sale"
        :transition-duration="220"
        aria-labelledby="propuesta-descartar-titulo"
      >
        <q-card class="confirmar-descartar">
          <q-card-section>
            <h2 id="propuesta-descartar-titulo" class="confirmar-descartar__titulo">
              ¿Descartar los cambios?
            </h2>
            <p class="confirmar-descartar__texto">
              Lo que escribiste en este formulario se perderá.
            </p>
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
import { computed, nextTick, reactive, ref, watch } from 'vue'

import ErrorState from './ErrorState.vue'
import SelectorClienteCartera from './SelectorClienteCartera.vue'
import { proponer } from '../services/proyectoService.js'

/*
 * Un contador o auxiliar propone un proyecto especial (131): nombre, descripción y cliente opcionales. La fecha de
 * inicio (hoy) y el responsable (quien propone) los fija el servidor. Gerencia aprueba o rechaza.
 */
const dialogoAbierto = defineModel({ type: Boolean, default: false })

const emit = defineEmits(['propuesto'])

/** Campo de la API → campo del formulario, para mostrar un error del servidor bajo su campo. */
const CAMPO_POR_NOMBRE_DE_API = {
  nombre: 'nombre',
  descripcion: 'descripcion',
  cliente_id: 'clienteId',
}

const formularioVacio = () => ({ nombre: '', descripcion: '', clienteId: null })

const form = reactive(formularioVacio())
const erroresCampo = ref({})
const errorGuardado = ref(null)
const guardando = ref(false)
const confirmacionAbierta = ref(false)
const tarjeta = ref(null)

const formularioInicial = ref('')
const hayDatosSinGuardar = computed(() => JSON.stringify(form) !== formularioInicial.value)
const mensajeError = computed(
  () => errorGuardado.value?.mensaje ?? 'el envío de la propuesta. Inténtalo de nuevo.',
)

const quitarError = (...campos) => {
  const restantes = { ...erroresCampo.value }
  campos.forEach((campo) => delete restantes[campo])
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

/** Errores de los datos escritos, en tres partes, antes de enviar nada. */
const validar = () => {
  const errores = {}
  const nombre = form.nombre.trim()
  if (nombre === '' || nombre.length > 150) {
    errores.nombre =
      'El nombre es obligatorio y puede tener hasta 150 caracteres. Escríbelo para continuar.'
  }
  if (form.descripcion.trim().length > 2000) {
    errores.descripcion = 'La descripción es demasiado larga. Escribe como máximo 2000 caracteres.'
  }
  return errores
}

const valoresDeApi = () => ({
  nombre: form.nombre.trim(),
  descripcion: form.descripcion.trim() === '' ? null : form.descripcion.trim(),
  cliente_id: form.clienteId,
})

// Al abrir se parte de un formulario vacío.
watch(dialogoAbierto, (abierto) => {
  if (!abierto) return
  Object.assign(form, formularioVacio())
  formularioInicial.value = JSON.stringify(form)
  erroresCampo.value = {}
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

const guardar = async () => {
  if (guardando.value) return
  errorGuardado.value = null

  erroresCampo.value = validar()
  if (Object.keys(erroresCampo.value).length > 0) {
    enfocarPrimerError()
    return
  }

  guardando.value = true
  try {
    const propuesta = await proponer(valoresDeApi())
    dialogoAbierto.value = false
    emit('propuesto', propuesta)
  } catch (error) {
    // Un error que nombra un campo se muestra bajo ese campo; el resto, en el bloque de error con reintento.
    const sobre = /sobre el campo ([a-z0-9_]+)/.exec(String(error?.mensaje ?? ''))
    const campo = sobre ? CAMPO_POR_NOMBRE_DE_API[sobre[1]] : null
    if (campo) {
      erroresCampo.value = { ...erroresCampo.value, [campo]: error.mensaje }
      enfocarPrimerError()
    } else {
      errorGuardado.value = error
    }
  } finally {
    guardando.value = false
  }
}
</script>

<style scoped>
.propuesta-form {
  width: min(560px, calc(100vw - 32px));
  max-width: none !important;
  min-width: 0;
}

.propuesta-form__form {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.propuesta-form__head {
  padding-bottom: 0;
}

.propuesta-form__title {
  margin: 0 0 6px;
  color: var(--dg-texto);
  font-size: 1.15rem;
  line-height: 1.25;
}

.propuesta-form__help {
  margin: 0;
  color: var(--dg-texto-tenue);
  font-size: 0.85rem;
  line-height: 1.45;
}

.propuesta-form__body {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.propuesta-form__actions {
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

.required-mark {
  color: var(--dg-error);
  font-weight: 700;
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
