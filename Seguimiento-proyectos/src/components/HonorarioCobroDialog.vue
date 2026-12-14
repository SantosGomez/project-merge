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
        aria-label="Formulario para registrar el cobro de un honorario"
        @submit="guardar"
      >
        <q-card-section>
          <h2 id="honorario-cobro-titulo" class="honorario-cobro__titulo">Registrar cobro</h2>
          <p v-if="honorario" class="honorario-cobro__fila">
            {{ clienteDeFila(honorario) }} · {{ honorario.concepto }}
            <strong class="honorario-cobro__monto">{{
              formatearMonto(honorario.honorarios_total)
            }}</strong>
          </p>

          <label for="honorario-cobro-fecha-1" class="honorario-cobro__etiqueta">
            Fecha del cobro 1
            <span aria-hidden="true" class="honorario-cobro__requerido">*</span>
          </label>
          <q-input
            v-model="fecha1"
            for="honorario-cobro-fecha-1"
            type="text"
            placeholder="DD-MM-AAAA"
            maxlength="10"
            outlined
            dense
            class="input-moderno"
            aria-required="true"
            aria-describedby="honorario-cobro-ayuda-1"
            :error="!!errorFecha1"
            :error-message="errorFecha1"
            @update:model-value="errorFecha1 = null"
          >
            <template #prepend><q-icon name="paid" /></template>
            <template #append>
              <q-btn
                flat
                round
                dense
                icon="event"
                color="dg-acento"
                aria-label="Abrir calendario de la fecha del cobro 1"
              >
                <q-popup-proxy
                  :breakpoint="700"
                  transition-show="jump-down"
                  transition-hide="jump-up"
                  :transition-duration="180"
                >
                  <q-date
                    v-model="fecha1"
                    mask="DD-MM-YYYY"
                    :options="diaPermitidoParaCobro"
                    today-btn
                    @update:model-value="errorFecha1 = null"
                  >
                    <div class="row justify-end">
                      <q-btn v-close-popup label="Listo" color="primary" flat no-caps />
                    </div>
                  </q-date>
                </q-popup-proxy>
              </q-btn>
            </template>
          </q-input>
          <p id="honorario-cobro-ayuda-1" class="honorario-cobro__ayuda">
            Formato DD-MM-AAAA. Empieza con la fecha de hoy.
          </p>

          <label for="honorario-cobro-fecha-2" class="honorario-cobro__etiqueta">
            Fecha del cobro 2 (opcional)
          </label>
          <q-input
            v-model="fecha2"
            for="honorario-cobro-fecha-2"
            type="text"
            placeholder="DD-MM-AAAA"
            maxlength="10"
            outlined
            dense
            class="input-moderno"
            aria-describedby="honorario-cobro-ayuda-2"
            :error="!!errorFecha2"
            :error-message="errorFecha2"
            @update:model-value="errorFecha2 = null"
          >
            <template #prepend><q-icon name="paid" /></template>
            <template #append>
              <q-btn
                flat
                round
                dense
                icon="event"
                color="dg-acento"
                aria-label="Abrir calendario de la fecha del cobro 2"
              >
                <q-popup-proxy
                  :breakpoint="700"
                  transition-show="jump-down"
                  transition-hide="jump-up"
                  :transition-duration="180"
                >
                  <q-date
                    v-model="fecha2"
                    mask="DD-MM-YYYY"
                    :options="diasParaCobro2"
                    today-btn
                    @update:model-value="errorFecha2 = null"
                  >
                    <div class="row justify-end">
                      <q-btn v-close-popup label="Listo" color="primary" flat no-caps />
                    </div>
                  </q-date>
                </q-popup-proxy>
              </q-btn>
            </template>
          </q-input>
          <p id="honorario-cobro-ayuda-2" class="honorario-cobro__ayuda">
            Formato DD-MM-AAAA. Déjala vacía si todavía no se cobra la segunda parte. Con las dos
            fechas, el honorario queda Cobrado.
          </p>

          <ErrorState
            v-if="errorGuardado"
            title="No se pudo guardar el cobro"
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
          </q-btn>
          <q-btn
            type="submit"
            color="primary"
            unelevated
            no-caps
            icon="check_circle"
            label="Guardar cobro"
            class="boton-moderno control-touch boton-presionable"
            :loading="guardando"
            :disable="guardando"
          >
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
            </q-btn>
            <q-btn
              color="dg-error"
              unelevated
              no-caps
              label="Descartar"
              class="boton-moderno control-touch boton-presionable"
              @click="descartar"
            >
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
  clienteDeFila,
  diaPermitidoParaCobro,
  diaPermitidoParaFechaFin,
  erroresDeCobro,
  fechaDeHoy,
  formatearMonto,
} from '../utils/honorarios.js'
import { fechaADominioBackend, fechaParaFormulario } from '../utils/fechasCaso.js'

/*
 * «Registrar cobro» (66e, 111): el cobro se divide en dos fechas. Pide el cobro 1 (obligatorio) y el cobro 2
 * (opcional) y envía `fecha_cobro_1` y `fecha_cobro_2`. Dejar vacío el cobro 2 lo quita; el cobro 1 no se quita aquí
 * (para quitar el cobro completo se usa «Editar»).
 */
const dialogoAbierto = defineModel({ type: Boolean, default: false })

const props = defineProps({
  /** Fila de la API a la que se registra el cobro. */
  honorario: { type: Object, default: null },
})

const emit = defineEmits(['guardado'])

const fecha1 = ref('')
const fecha2 = ref('')
const errorFecha1 = ref(null)
const errorFecha2 = ref(null)
const errorGuardado = ref(null)
const guardando = ref(false)
const confirmacionAbierta = ref(false)
const iniciales = ref({ fecha1: '', fecha2: '' })

const mensajeError = computed(
  () => errorGuardado.value?.mensaje ?? 'las fechas de cobro de este honorario.',
)

// El cobro 2 no deja elegir días futuros ni anteriores al cobro 1.
const diasParaCobro2 = (dia) =>
  diaPermitidoParaCobro(dia) && diaPermitidoParaFechaFin(dia, fecha1.value)

// Hay algo que se perdería al cerrar: alguna fecha difiere de la que se puso al abrir.
const hayDatosSinGuardar = computed(
  () => fecha1.value !== iniciales.value.fecha1 || fecha2.value !== iniciales.value.fecha2,
)

watch(dialogoAbierto, (abierto) => {
  if (!abierto) return
  // Cobro 1: el guardado, o la fecha de hoy si todavía no hay ninguno.
  fecha1.value = fechaParaFormulario(props.honorario?.fecha_cobro_1) || fechaDeHoy()
  fecha2.value = fechaParaFormulario(props.honorario?.fecha_cobro_2)
  iniciales.value = { fecha1: fecha1.value, fecha2: fecha2.value }
  errorFecha1.value = null
  errorFecha2.value = null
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
  const errores = erroresDeCobro(fecha1.value, fecha2.value, new Date(), {
    cobro1Obligatorio: true,
  })
  errorFecha1.value = errores.fechaCobro1 ?? null
  errorFecha2.value = errores.fechaCobro2 ?? null
  if (errores.fechaCobro1 || errores.fechaCobro2) return
  guardando.value = true
  try {
    const guardado = await editar(props.honorario.id, {
      fecha_cobro_1: fechaADominioBackend(fecha1.value),
      fecha_cobro_2: fecha2.value.trim() === '' ? null : fechaADominioBackend(fecha2.value),
    })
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
