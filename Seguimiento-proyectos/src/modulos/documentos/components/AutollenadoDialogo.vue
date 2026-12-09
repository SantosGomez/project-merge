<template>
  <!--
    Modal de autollenado: elige un cliente con recepciones previas, muestra su
    última recepción y, al confirmar, la vista la repite en el formulario sin
    tocar periodo, archivos, observaciones ni firmas.
  -->
  <q-dialog
    :model-value="modelValue"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    :transition-duration="220"
    aria-label="Repetir la última recepción de un cliente"
    @update:model-value="(abierto) => emit('update:modelValue', abierto)"
  >
    <q-card class="dialogo-autollenado">
      <q-card-section class="row items-center no-wrap q-pb-sm">
        <div class="col">
          <div class="text-h6 text-weight-bold text-primary">Repetir la última recepción</div>
          <div class="text-caption text-dg-texto-tenue">
            Elige el cliente y revisa lo que entregó la vez pasada. Se llenan los datos de
            clasificación; el periodo, los archivos, las observaciones y las firmas los pones tú.
          </div>
        </div>
        <q-btn
          icon="close"
          flat
          round
          dense
          aria-label="Cerrar sin autollenar"
          v-close-popup
          class="control-touch boton-presionable"
        >
          <q-tooltip>Cerrar sin autollenar</q-tooltip>
        </q-btn>
      </q-card-section>

      <q-card-section class="q-pt-none column q-gutter-y-md">
        <q-select
          v-model="clienteElegido"
          :options="opcionesFiltradas"
          label="Cliente con recepciones previas *"
          name="cliente-autollenado"
          autocomplete="off"
          outlined
          dense
          options-dense
          emit-value
          map-options
          use-input
          input-debounce="0"
          @filter="filtrar"
          dropdown-icon="expand_more"
          popup-content-class="menu-seleccion-custom"
          transition-show="jump-down"
          transition-hide="jump-up"
          class="selector-moderno"
        >
          <template #prepend>
            <q-icon name="person_search" color="primary" />
          </template>
          <template #selected-item="scope">
            <span class="text-weight-medium text-primary ellipsis">
              {{ scope.opt?.label ?? scope.opt }}
            </span>
          </template>
          <template #option="{ itemProps, opt, selected }">
            <q-item
              v-bind="itemProps"
              :class="['item-opcion-custom', { 'opcion-seleccionada': selected }]"
            >
              <q-item-section>
                <q-item-label class="text-weight-medium">{{ opt?.label ?? opt }}</q-item-label>
              </q-item-section>
              <q-item-section v-if="selected" side>
                <q-icon name="check" size="16px" color="primary" />
              </q-item-section>
            </q-item>
          </template>
          <template #no-option>
            <q-item>
              <q-item-section class="text-dg-texto-tenue">
                Ningún cliente frecuente coincide
              </q-item-section>
            </q-item>
          </template>
          <q-tooltip>Solo aparecen clientes con al menos una recepción registrada</q-tooltip>
        </q-select>

        <q-list v-if="ultima" bordered separator class="rounded-borders resumen-ultima">
          <q-item-label header class="text-weight-bold text-dg-texto">
            Su última recepción
          </q-item-label>
          <q-item v-for="fila in filasResumen" :key="fila.etiqueta" dense>
            <q-item-section>
              <q-item-label caption>{{ fila.etiqueta }}</q-item-label>
              <q-item-label class="text-dg-texto">{{ fila.valor }}</q-item-label>
            </q-item-section>
          </q-item>
        </q-list>
      </q-card-section>

      <q-card-actions align="right" class="q-px-md q-pb-md q-pt-none">
        <q-btn
          flat
          no-caps
          label="Cancelar"
          v-close-popup
          class="boton-tonal control-touch boton-presionable"
        />
        <q-btn
          unelevated
          no-caps
          label="Repetir en el formulario"
          color="primary"
          icon-right="replay"
          :disable="!puedeAplicar"
          @click="confirmar"
          class="boton-moderno control-touch boton-presionable"
        >
          <q-tooltip>Llenar el formulario con los datos de esa recepción</q-tooltip>
        </q-btn>
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import { filtrarOpcionesClientes } from '@/modulos/documentos/composables/clientesVista.js'

const props = defineProps({
  // Si el modal está abierto (v-model).
  modelValue: { type: Boolean, default: false },
  // Opciones de `opcionesDeClientes`: { value, label, clave, razonSocial, rfc }.
  clientes: { type: Array, default: () => [] },
  // Última recepción de cada cliente frecuente, por id: { [clienteId]: ultima }.
  ultimas: { type: Object, default: () => ({}) },
})

const emit = defineEmits(['update:modelValue', 'confirmar'])

const clienteElegido = ref(null)
const termino = ref('')

const opcionesFiltradas = computed(() => filtrarOpcionesClientes(props.clientes, termino.value))
const filtrar = (valor, actualizar) => actualizar(() => (termino.value = valor))

const ultima = computed(() =>
  clienteElegido.value == null ? null : (props.ultimas[clienteElegido.value] ?? null),
)
const puedeAplicar = computed(() => ultima.value != null)

const VIAS = { DIGITAL: 'Digital', PRESENCIAL: 'Físico', CORREO: 'Correo electrónico' }
const PRIORIDADES = { BAJA: 'Baja', MEDIA: 'Media', ALTA: 'Alta', URGENTE: 'Urgente' }
const filasResumen = computed(() => {
  const u = ultima.value
  if (!u) return []
  return [
    { etiqueta: 'Asunto', valor: u.asunto || '—' },
    { etiqueta: 'Tipos de documento', valor: (u.tiposDocumento ?? []).join(', ') || '—' },
    { etiqueta: 'Departamento', valor: u.departamento || '—' },
    {
      etiqueta: 'Prioridad y vía de entrega',
      valor: `${PRIORIDADES[u.prioridad] ?? '—'} · ${VIAS[u.viaEntrega] ?? 'Otra'}`,
    },
  ]
})

// Cada apertura empieza limpia: no se arrastra la elección anterior.
watch(
  () => props.modelValue,
  (abierto) => {
    if (!abierto) return
    clienteElegido.value = null
    termino.value = ''
  },
)

const confirmar = () => {
  if (!puedeAplicar.value) return
  emit('confirmar', { clienteId: clienteElegido.value, ultima: ultima.value })
  emit('update:modelValue', false)
}
</script>

<style scoped lang="scss">
.dialogo-autollenado {
  width: 560px;
  max-width: 92vw;
}
</style>
