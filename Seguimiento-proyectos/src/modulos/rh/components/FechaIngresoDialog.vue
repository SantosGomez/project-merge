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
    <q-card ref="tarjeta" class="ingreso-form">
      <q-form
        class="ingreso-form__form"
        novalidate
        aria-label="Datos de la persona"
        @submit="guardar"
      >
        <q-card-section>
          <h2 id="ingreso-titulo" class="ingreso-form__title">Datos de la persona</h2>
          <p v-if="empleado" class="ingreso-form__help">
            {{ empleado.nombre }}. Con la fecha de ingreso se calculan sus días de vacaciones; si la
            dejas vacía, no podrá pedirlas. Su encargado autoriza sus permisos y vacaciones antes
            que Recursos Humanos; sin encargado, llegan directo a Recursos Humanos. El cambio no
            afecta a las solicitudes ya hechas.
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
              :error="!!errores.fecha"
              :error-message="errores.fecha"
              :disable="guardando"
              @update:model-value="errores.fecha = ''"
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
                      @update:model-value="errores.fecha = ''"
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

          <div class="form-group">
            <label for="persona-area" class="form-label">Área</label>
            <q-input
              v-model="area"
              for="persona-area"
              type="text"
              :maxlength="AREA_MAXIMA"
              autocomplete="off"
              outlined
              dense
              class="input-moderno"
              :error="!!errores.area"
              :error-message="errores.area"
              :disable="guardando"
              @update:model-value="errores.area = ''"
            />
          </div>

          <div class="form-group">
            <label for="persona-encargado" class="form-label">Encargado</label>
            <SelectorPersona
              v-model="encargado"
              id-campo="persona-encargado"
              :opciones="opciones"
              :error="errores.encargado"
              :disable="guardando"
              @update:model-value="errores.encargado = ''"
            />
            <div class="ingreso-form__encargado-acciones">
              <q-btn
                v-if="sugerido && encargado === null"
                flat
                no-caps
                icon="person_add"
                :label="`Usar a ${sugerido.nombre}`"
                class="boton-tonal control-touch boton-presionable ingreso-form__sugerencia"
                :disable="guardando"
                @click="encargado = sugerido.id"
              />
              <q-btn
                v-if="encargado !== null"
                flat
                no-caps
                icon="person_off"
                label="Dejar sin encargado"
                class="control-touch boton-presionable"
                :disable="guardando"
                @click="quitarEncargado"
              />
            </div>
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
            label="Guardar datos"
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
import { FECHA_INGRESO_MINIMA } from '../logica/vacaciones.js'
import {
  AREA_MAXIMA,
  encargadoSinAcceso,
  hayCambiosEnPersona,
  opcionesDePersonas,
  validarDatosDePersona,
} from '../logica/encargado.js'
import { fijarIngreso, guardarDatosPersona } from '../../../services/rhService.js'
import { fechaParaFormulario } from '../../../utils/fechasCaso.js'

/*
 * Datos de una persona: fecha de ingreso (DD-MM-AAAA; la API usa AAAA-MM-DD), área y encargado (rebanadas 141,
 * 156 y 157). La sugerencia de encargado nunca se guarda sola. Al guardar avisa con `guardada`.
 */
const dialogoAbierto = defineModel({ type: Boolean, default: false })
const props = defineProps({
  /** Persona a editar: { id, nombre, fecha_ingreso, area, encargado_id, nombre_encargado, encargado_sugerido }. */
  empleado: { type: Object, default: null },
  /** Todas las personas del módulo, para elegir encargado. */
  personas: { type: Array, default: () => [] },
})
const emit = defineEmits(['guardada'])

const $q = useQuasar()
const tarjeta = ref(null)
const fecha = ref('')
const area = ref('')
const encargado = ref(null)
const inicial = ref({ fecha: '', area: '', encargado_id: null })
const errores = ref({ fecha: '', area: '', encargado: '' })
const errorGeneral = ref('')
const guardando = ref(false)

const actual = () => ({ fecha: fecha.value, area: area.value, encargado_id: encargado.value })
const hayCambios = computed(() => hayCambiosEnPersona(actual(), inicial.value))
const sugerido = computed(() => props.empleado?.encargado_sugerido ?? null)

// Nadie es su propio encargado. El actual se muestra aunque ya no esté en la lista.
const opciones = computed(() => {
  const lista = opcionesDePersonas(props.personas, [props.empleado?.id])
  const { encargado_id: id, nombre_encargado: nombre } = props.empleado ?? {}
  if (id != null && !lista.some((o) => o.value === id)) lista.push({ value: id, label: nombre })
  return lista
})

// q-date entrega AAAA/MM/DD: de 1950 a hoy.
const diaPermitido = (dia) => {
  const iso = dia.replaceAll('/', '-')
  const hoy = new Date()
  const hoyIso = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`
  return iso >= FECHA_INGRESO_MINIMA && iso <= hoyIso
}

// Sin acceso al módulo no puede autorizar y el servidor lo rechaza: hay que elegir a otra persona o a nadie.
const errorDeEncargado = () =>
  encargadoSinAcceso(encargado.value, props.personas)
    ? 'Esa persona ya no tiene acceso a este módulo. Elige a otra o deja sin encargado.'
    : ''

watch(dialogoAbierto, (abierto) => {
  if (!abierto) return
  const ingreso = props.empleado?.fecha_ingreso
  inicial.value = {
    fecha: ingreso ? fechaParaFormulario(ingreso) : '',
    area: props.empleado?.area ?? '',
    encargado_id: props.empleado?.encargado_id ?? null,
  }
  fecha.value = inicial.value.fecha
  area.value = inicial.value.area
  encargado.value = inicial.value.encargado_id
  errores.value = { fecha: '', area: '', encargado: errorDeEncargado() }
  errorGeneral.value = ''
})

const quitarEncargado = () => {
  encargado.value = null
  errores.value.encargado = ''
}

const pedirDescartar = () => {
  if (guardando.value) return
  $q.dialog({
    transitionShow: 'dialogo-entra',
    transitionHide: 'dialogo-sale',
    transitionDuration: 220,
    title: '¿Descartar los cambios?',
    message: 'Lo que cambiaste no se guardará.',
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

/** Lleva la vista y el foco al primer campo con error. */
const enfocarPrimerError = () =>
  nextTick(() => {
    const campo = tarjeta.value?.$el?.querySelector('.q-field--error')
    if (!campo) return
    campo.scrollIntoView({ block: 'center' })
    campo.querySelector('input')?.focus({ preventScroll: true })
  })

const guardar = async () => {
  if (guardando.value || !props.empleado) return
  errorGeneral.value = ''
  const datos = validarDatosDePersona(actual())
  errores.value = { fecha: '', area: '', encargado: '', ...datos.errores }
  if (!datos.valido) {
    enfocarPrimerError()
    return
  }
  if (!hayCambios.value) {
    dialogoAbierto.value = false
    return
  }
  const cambioFecha = fecha.value.trim() !== inicial.value.fecha
  const cambioDatos = hayCambiosEnPersona(
    { ...actual(), fecha: inicial.value.fecha },
    inicial.value,
  )
  if (cambioDatos && errorDeEncargado()) {
    errores.value.encargado = errorDeEncargado()
    enfocarPrimerError()
    return
  }
  guardando.value = true
  try {
    if (cambioFecha) {
      await fijarIngreso(props.empleado.id, datos.fechaIngreso)
      // Ya quedó guardada: si falla lo demás, no se vuelve a mandar ni cuenta como cambio pendiente.
      inicial.value = { ...inicial.value, fecha: fecha.value.trim() }
    }
    if (cambioDatos) {
      await guardarDatosPersona(props.empleado.id, {
        area: datos.area,
        encargado_id: datos.encargado_id,
      })
    }
    dialogoAbierto.value = false
    $q.notify({ type: 'positive', message: 'Los datos se guardaron.', timeout: 4000 })
    emit('guardada')
  } catch (err) {
    errorGeneral.value = err?.mensaje ?? 'No se pudieron guardar los datos. Intenta de nuevo.'
    // La fecha pudo quedar guardada: la tabla se relee.
    emit('guardada')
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

.ingreso-form__encargado-acciones {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 4px;
}

/* Un nombre largo se parte en vez de ensanchar el diálogo. */
.ingreso-form__sugerencia {
  max-width: 100%;
  overflow-wrap: anywhere;
}

.ingreso-form__help {
  margin: 0;
  color: var(--dg-texto-tenue);
  font-size: 0.85rem;
  line-height: 1.45;
  overflow-wrap: anywhere;
}
</style>
