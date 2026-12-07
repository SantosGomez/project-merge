<template>
  <q-dialog
    v-model="dialogoAbierto"
    :persistent="guardando || hayDatosSinGuardar"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    :transition-duration="220"
    aria-labelledby="honorario-cobro-titulo"
    @shake="pedirDescartar"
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
            <template #prepend><q-icon name="paid" /></template>
            <template #append>
              <q-btn
                flat
                round
                dense
                icon="event"
                color="dg-acento"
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
                    :options="diaPermitidoParaCobro"
                    today-btn
                    @update:model-value="errorFecha = null"
                  >
                    <div class="row justify-end">
                      <q-btn v-close-popup label="Listo" color="primary" flat no-caps />
                    </div>
                  </q-date>
                </q-popup-proxy>
              </q-btn>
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
            class="boton-tonal control-touch boton-presionable"
            :disable="guardando"
            @click="cerrar"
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
            class="boton-moderno control-touch boton-presionable"
            :loading="guardando"
            :disable="guardando"
          >
            <q-tooltip>Guarda la fecha de cobro de esta fila.</q-tooltip>
          </q-btn>
        </q-card-actions>
      </q-form>

      <!-- Esc, un clic fuera o «Cancelar» con la fecha cambiada: se pregunta antes de perderla. -->
      <q-dialog
        v-model="confirmacionAbierta"
        transition-show="dialogo-entra"
        transition-hide="dialogo-sale"
        :transition-duration="220"
        aria-labelledby="honorario-cobro-descartar-titulo"
      >
        <q-card class="honorario-cobro__descartar">
          <q-card-section>
            <h2 id="honorario-cobro-descartar-titulo" class="honorario-cobro__titulo">
              ¿Descartar los cambios?
            </h2>
            <p class="honorario-cobro__descartar-texto">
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
            >
              <q-tooltip>Vuelve al formulario con la fecha que escribiste.</q-tooltip>
            </q-btn>
            <q-btn
              color="dg-error"
              unelevated
              no-caps
              label="Descartar"
              class="boton-moderno control-touch boton-presionable"
              @click="descartar"
            >
              <q-tooltip>Cierra el formulario y pierde la fecha que escribiste.</q-tooltip>
            </q-btn>
          </q-card-actions>
        </q-card>
      </q-dialog>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { computed, ref, watch } from 'vue'

import ErrorState from './ErrorState.vue'
import { editar } from '../services/honorarioService.js'
import {
  MENSAJE_FECHA_COBRO_FUTURA,
  clienteDeFila,
  diaPermitidoParaCobro,
  fechaCobroFutura,
  fechaDeHoy,
  formatearMonto,
} from '../utils/honorarios.js'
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
const confirmacionAbierta = ref(false)
const fechaInicial = ref('')

const mensajeError = computed(
  () => errorGuardado.value?.mensaje ?? 'la fecha de cobro de este honorario.',
)

// Hay algo que se perdería al cerrar: la fecha escrita difiere de la que se puso al abrir (hoy).
const hayDatosSinGuardar = computed(() => fecha.value !== fechaInicial.value)

watch(dialogoAbierto, (abierto) => {
  if (!abierto) return
  fecha.value = fechaDeHoy()
  fechaInicial.value = fecha.value
  errorFecha.value = null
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
  const fechaApi = fechaADominioBackend(fecha.value)
  if (fechaApi === null) {
    errorFecha.value = 'Escribe una fecha real con el formato DD-MM-AAAA.'
    return
  }
  if (fechaCobroFutura(fecha.value)) {
    errorFecha.value = MENSAJE_FECHA_COBRO_FUTURA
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

.honorario-cobro__descartar {
  width: min(400px, calc(100vw - 32px));
}

.honorario-cobro__descartar-texto {
  margin: 0;
  color: var(--dg-texto-secundario);
  line-height: 1.5;
}
</style>
