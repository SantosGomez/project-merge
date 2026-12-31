<template>
  <q-card flat bordered class="masivo-barra" aria-label="Edición masiva de cumplimientos">
    <q-card-section class="masivo-barra__seleccion">
      <q-checkbox
        :model-value="estadoTodos"
        :disable="idsPagina.length === 0 || aplicando"
        label="Seleccionar todos los de la página"
        class="control-touch"
        @update:model-value="alSeleccionarTodos"
      />
      <p class="masivo-barra__conteo" role="status">{{ textoSeleccion }}</p>
    </q-card-section>

    <q-form
      novalidate
      class="masivo-barra__form"
      aria-label="Aplicar a los clientes marcados"
      @submit.prevent="pedirConfirmacion"
    >
      <q-card-section class="masivo-barra__campos">
        <div class="masivo-barra__campo">
          <label for="masivo-obligacion" class="form-label"
            >Obligación <span aria-hidden="true" class="required-mark">*</span></label
          >
          <q-select
            v-model="obligacionId"
            for="masivo-obligacion"
            :options="opcionesObligacion"
            outlined
            dense
            options-dense
            emit-value
            map-options
            dropdown-icon="expand_more"
            popup-content-class="menu-seleccion-custom"
            transition-show="jump-down"
            transition-hide="jump-up"
            :transition-duration="180"
            class="selector-moderno"
            aria-required="true"
            :error="!!errores.obligacion"
            :error-message="errores.obligacion"
            :disable="aplicando"
            @update:model-value="quitarError('obligacion')"
          />
        </div>

        <div class="masivo-barra__campo">
          <label for="masivo-estado" class="form-label"
            >Marcar como <span aria-hidden="true" class="required-mark">*</span></label
          >
          <q-select
            v-model="estado"
            for="masivo-estado"
            :options="ESTADOS_MASIVOS"
            outlined
            dense
            options-dense
            emit-value
            map-options
            dropdown-icon="expand_more"
            popup-content-class="menu-seleccion-custom"
            transition-show="jump-down"
            transition-hide="jump-up"
            :transition-duration="180"
            class="selector-moderno"
            :disable="aplicando"
          />
        </div>

        <div class="masivo-barra__campo">
          <label for="masivo-fecha" class="form-label"
            >Fecha de cumplimiento <span aria-hidden="true" class="required-mark">*</span></label
          >
          <q-input
            v-model="fecha"
            for="masivo-fecha"
            type="text"
            placeholder="DD-MM-AAAA"
            maxlength="10"
            outlined
            dense
            class="input-moderno"
            aria-required="true"
            :error="!!errores.fecha"
            :error-message="errores.fecha"
            :disable="aplicando"
            @update:model-value="quitarError('fecha')"
          >
            <template #prepend><q-icon name="event_available" /></template>
            <template #append>
              <q-btn
                flat
                round
                dense
                icon="event"
                class="control-touch"
                color="dg-acento"
                aria-label="Abrir calendario de la fecha de cumplimiento"
                :disable="aplicando"
              >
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
                    @update:model-value="quitarError('fecha')"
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
      </q-card-section>

      <q-card-actions class="masivo-barra__acciones">
        <q-btn
          type="submit"
          unelevated
          no-caps
          color="primary"
          label="Aplicar"
          :loading="aplicando"
          :disable="seleccion.length === 0"
          class="control-touch boton-presionable"
        />
        <q-btn
          flat
          no-caps
          label="Cancelar"
          :disable="aplicando"
          class="boton-tonal control-touch boton-presionable"
          @click="emit('cancelar')"
        />
      </q-card-actions>
    </q-form>
  </q-card>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { useQuasar } from 'quasar'

import { aplicarMasivo } from '../services/cumplimientosService.js'
import { textoDeConfirmacionMasiva, textoDeResultadoMasivo } from '../utils/cumplimientosMasivo.js'
import { fechaADominioBackend } from '../utils/fechasCaso.js'
import { diaPermitidoParaCobro, fechaCobroFutura, fechaDeHoy } from '../utils/honorarios.js'

/*
 * Barra de la edición masiva de Cumplimientos (rebanada 123): con los clientes marcados, elige una obligación y
 * «Presentado» o «Pagado» con su fecha de cumplimiento, y lo aplica a todos tras confirmarlo. Emite `aplicado` con el
 * resultado del servidor (la página recarga y limpia la selección) y `cancelar` para salir del modo selección.
 */
const seleccion = defineModel({ type: Array, default: () => [] })

const props = defineProps({
  /** Ids de los clientes que se ven en la página. */
  idsPagina: { type: Array, default: () => [] },
  /** Obligaciones activas del catálogo (`id`, `nombre`). */
  obligaciones: { type: Array, default: () => [] },
  /** Mes del tablero, AAAA-MM. */
  periodo: { type: String, required: true },
})

const emit = defineEmits(['aplicado', 'cancelar'])

const $q = useQuasar()

const ESTADOS_MASIVOS = [
  { value: 'presentado', label: 'Presentado' },
  { value: 'pagado', label: 'Pagado' },
]

const obligacionId = ref(null)
const estado = ref('presentado')
const fecha = ref(fechaDeHoy())
const errores = ref({})
const aplicando = ref(false)

const opcionesObligacion = computed(() =>
  props.obligaciones.map((obligacion) => ({ value: obligacion.id, label: obligacion.nombre })),
)

// Al cambiar de mes, una obligación anual elegida puede dejar de existir (148).
watch(
  () => props.obligaciones,
  (lista) => {
    if (!lista.some((obligacion) => obligacion.id === obligacionId.value)) obligacionId.value = null
  },
)

// Casilla de «todos»: marcada si toda la página está marcada, intermedia si solo algunos.
const marcadosEnPagina = computed(
  () => props.idsPagina.filter((id) => seleccion.value.includes(id)).length,
)
const estadoTodos = computed(() => {
  if (props.idsPagina.length === 0 || marcadosEnPagina.value === 0) return false
  return marcadosEnPagina.value === props.idsPagina.length ? true : null
})

const alSeleccionarTodos = (valor) => {
  // Desde «intermedio» el clic marca toda la página; desde «marcada», la desmarca.
  const marcar = valor === true
  const otros = seleccion.value.filter((id) => !props.idsPagina.includes(id))
  seleccion.value = marcar ? [...otros, ...props.idsPagina] : otros
}

const textoSeleccion = computed(() => {
  const n = seleccion.value.length
  if (n === 0) return 'Marca los clientes a los que quieras aplicar el cambio.'
  return n === 1 ? '1 cliente seleccionado' : `${n} clientes seleccionados`
})

const quitarError = (campo) => {
  const restantes = { ...errores.value }
  delete restantes[campo]
  errores.value = restantes
}

const validar = () => {
  const nuevos = {}
  if (obligacionId.value === null) nuevos.obligacion = 'Elige la obligación que vas a marcar.'
  const texto = String(fecha.value ?? '').trim()
  if (texto === '' || fechaADominioBackend(texto) === null) {
    nuevos.fecha = 'Escribe una fecha real con el formato DD-MM-AAAA.'
  } else if (fechaCobroFutura(texto)) {
    nuevos.fecha =
      'La fecha de cumplimiento no puede ser posterior a hoy. Escribe la fecha en que se cumplió, hoy o antes.'
  }
  errores.value = nuevos
  return Object.keys(nuevos).length === 0
}

const aplicar = async () => {
  if (aplicando.value) return
  aplicando.value = true
  try {
    const resultado = await aplicarMasivo({
      periodo: props.periodo,
      obligacion_id: obligacionId.value,
      estado: estado.value,
      fecha_cumplimiento: fechaADominioBackend(fecha.value),
      cliente_ids: [...seleccion.value],
    })
    $q.notify({
      type: resultado.omitidos.length > 0 ? 'warning' : 'positive',
      message: textoDeResultadoMasivo(resultado),
      timeout: resultado.omitidos.length > 0 ? 8000 : 5000,
    })
    emit('aplicado', resultado)
  } catch (fallo) {
    $q.notify({
      type: 'negative',
      message:
        fallo?.mensaje ??
        'No se pudo aplicar el cambio. Revisa tu conexión e intenta de nuevo; tu selección sigue marcada.',
    })
  } finally {
    aplicando.value = false
  }
}

const pedirConfirmacion = () => {
  if (aplicando.value || seleccion.value.length === 0 || !validar()) return
  const obligacion = props.obligaciones.find((o) => o.id === obligacionId.value)
  $q.dialog({
    transitionShow: 'dialogo-entra',
    transitionHide: 'dialogo-sale',
    transitionDuration: 220,
    title: '¿Aplicar el cambio?',
    message: textoDeConfirmacionMasiva({
      obligacion: obligacion?.nombre ?? '',
      estado: estado.value,
      fecha: fecha.value.trim(),
      cantidad: seleccion.value.length,
    }),
    cancel: { label: 'Volver', flat: true, noCaps: true, class: 'control-touch boton-presionable' },
    ok: {
      label: 'Aplicar',
      color: 'primary',
      noCaps: true,
      unelevated: true,
      class: 'control-touch boton-presionable',
    },
    focus: 'cancel',
  }).onOk(aplicar)
}
</script>

<style scoped>
.masivo-barra {
  margin-bottom: 12px;
  border-radius: 12px;
}

.masivo-barra__seleccion {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 16px;
}

.masivo-barra__conteo {
  margin: 0;
  color: var(--dg-texto-secundario);
}

.masivo-barra__campos {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 12px;
  padding-top: 0;
}

.masivo-barra__campo {
  flex: 1 1 220px;
  min-width: 0;
}

.masivo-barra__acciones {
  gap: 8px;
  padding: 0 16px 16px;
}

@media (max-width: 599px) {
  .masivo-barra__campo {
    flex-basis: 100%;
  }

  .masivo-barra__acciones {
    flex-direction: column;
    align-items: stretch;
  }

  .masivo-barra__acciones > .q-btn {
    width: 100%;
    margin-left: 0;
  }
}
</style>
