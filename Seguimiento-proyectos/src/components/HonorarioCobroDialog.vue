<template>
  <q-dialog
    v-model="dialogoAbierto"
    :persistent="guardando"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    :transition-duration="220"
    aria-labelledby="honorario-cobro-titulo"
  >
    <q-card class="honorario-cobro">
      <q-form
        novalidate
        aria-label="Formulario para marcar un honorario como cobrado"
        @submit="guardar"
      >
        <q-card-section>
          <h2 id="honorario-cobro-titulo" class="honorario-cobro__titulo">Marcar cobrado</h2>
          <p v-if="honorario" class="honorario-cobro__fila">
            {{ clienteDeFila(honorario) }} · {{ honorario.concepto }}
            <strong class="honorario-cobro__monto">{{
              formatearMonto(honorario.honorarios_total)
            }}</strong>
          </p>

          <label for="honorario-cobro-fecha" class="honorario-cobro__etiqueta">
            Fecha de cobro <span aria-hidden="true" class="honorario-cobro__requerido">*</span>
          </label>
          <q-input
            v-model="fecha"
            for="honorario-cobro-fecha"
            type="text"
            placeholder="DD-MM-AAAA"
            maxlength="10"
            outlined
            dense
            class="input-moderno"
            aria-required="true"
            aria-describedby="honorario-cobro-ayuda"
            :error="!!errorFecha"
            :error-message="errorFecha"
            @update:model-value="errorFecha = null"
          >
            <template #append>
              <q-icon
                name="event"
                class="honorario-cobro__icono"
                tabindex="0"
                role="button"
                aria-label="Abrir calendario de la fecha de cobro"
              >
                <q-tooltip>Elegir la fecha de cobro en el calendario.</q-tooltip>
                <q-popup-proxy
                  :breakpoint="700"
                  transition-show="jump-down"
                  transition-hide="jump-up"
                  :transition-duration="180"
                >
                  <q-date
                    v-model="fecha"
                    mask="DD-MM-YYYY"
                    today-btn
                    @update:model-value="errorFecha = null"
                  >
                    <div class="row justify-end">
                      <q-btn v-close-popup label="Listo" color="primary" flat no-caps />
                    </div>
                  </q-date>
                </q-popup-proxy>
              </q-icon>
            </template>
          </q-input>
          <p id="honorario-cobro-ayuda" class="honorario-cobro__ayuda">
            Formato DD-MM-AAAA. Empieza con la fecha de hoy.
          </p>

          <ErrorState
            v-if="errorGuardado"
            title="No se pudo marcar como cobrado"
            :detail="mensajeError"
            :nivel-titulo="3"
            @retry="guardar"
          />
        </q-card-section>

        <q-card-actions align="right">
          <q-btn
            flat
            no-caps
            label="Cancelar"
            class="control-touch boton-presionable"
            :disable="guardando"
            @click="dialogoAbierto = false"
          >
            <q-tooltip>Cierra esta ventana sin marcar la fila como cobrada.</q-tooltip>
          </q-btn>
          <q-btn
            type="submit"
            color="primary"
            unelevated
            no-caps
            icon="check_circle"
            label="Marcar cobrado"
            class="control-touch boton-presionable"
            :loading="guardando"
            :disable="guardando"
          >
            <q-tooltip>Guarda la fecha de cobro de esta fila.</q-tooltip>
          </q-btn>
        </q-card-actions>
      </q-form>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { computed, ref, watch } from 'vue'

import ErrorState from './ErrorState.vue'
import { editar } from '../services/honorarioService.js'
import { clienteDeFila, fechaDeHoy, formatearMonto } from '../utils/honorarios.js'
import { fechaADominioBackend } from '../utils/fechasCaso.js'

/*
 * «Marcar cobrado» (66e): pide la fecha de cobro de una fila por cobrar y envía solo `fecha_cobro`.
 */
const dialogoAbierto = defineModel({ type: Boolean, default: false })

const props = defineProps({
  /** Fila de la API que se marca como cobrada. */
  honorario: { type: Object, default: null },
})

const emit = defineEmits(['guardado'])

const fecha = ref('')
const errorFecha = ref(null)
const errorGuardado = ref(null)
const guardando = ref(false)

const mensajeError = computed(
  () => errorGuardado.value?.mensaje ?? 'la fecha de cobro de este honorario.',
)

watch(dialogoAbierto, (abierto) => {
  if (!abierto) return
  fecha.value = fechaDeHoy()
  errorFecha.value = null
  errorGuardado.value = null
  guardando.value = false
})

const guardar = async () => {
  if (guardando.value) return
  errorGuardado.value = null
  const fechaApi = fechaADominioBackend(fecha.value)
  if (fechaApi === null) {
    errorFecha.value = 'Escribe una fecha real con el formato DD-MM-AAAA.'
    return
  }
  guardando.value = true
  try {
    const guardado = await editar(props.honorario.id, { fecha_cobro: fechaApi })
    dialogoAbierto.value = false
    emit('guardado', guardado)
  } catch (error) {
    errorGuardado.value = error
  } finally {
    guardando.value = false
  }
}
</script>

<style scoped>
.honorario-cobro {
  width: min(440px, calc(100vw - 32px));
}

.honorario-cobro__titulo {
  margin: 0 0 8px;
  color: var(--dg-texto);
  font-size: 1.15rem;
  font-weight: 600;
  line-height: 1.3;
}

.honorario-cobro__fila {
  margin: 0 0 16px;
  color: var(--dg-texto-secundario);
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.honorario-cobro__monto {
  color: var(--dg-texto);
  font-variant-numeric: tabular-nums;
}

.honorario-cobro__etiqueta {
  display: block;
  margin-bottom: 4px;
  font-weight: 600;
  font-size: 0.9rem;
  color: var(--dg-texto);
}

.honorario-cobro__requerido {
  color: var(--dg-error);
  font-weight: 700;
}

.honorario-cobro__ayuda {
  margin: 4px 0;
  color: var(--dg-texto-tenue);
  font-size: 0.85rem;
}

.honorario-cobro__icono {
  cursor: pointer;
  color: var(--dg-acento);
}
</style>
