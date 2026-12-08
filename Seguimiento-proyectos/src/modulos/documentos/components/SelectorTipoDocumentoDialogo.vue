<template>
  <!--
    Selector del tipo de documento de la recepción, con el mismo patrón que el de cliente:
    barra de búsqueda y cuadrícula de tarjetas (nombre y descripción). Son pocos tipos, así
    que no lleva paginación. En móvil el modal ocupa la pantalla.
  -->
  <q-dialog
    :model-value="modelValue"
    :maximized="$q.screen.lt.sm"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    :transition-duration="220"
    aria-label="Elegir tipo de documento"
    @update:model-value="(abierto) => emit('update:modelValue', abierto)"
  >
    <q-card class="dialogo-selector column no-wrap">
      <q-card-section class="row items-center no-wrap q-pb-sm">
        <div class="col">
          <div class="text-h6 text-weight-bold text-primary">Elegir tipo de documento</div>
          <div class="text-caption text-grey-8">
            Busca por nombre o descripción y haz clic en las tarjetas de los tipos que recibes.
            Puedes elegir más de uno.
          </div>
        </div>
        <q-btn
          icon="close"
          flat
          round
          dense
          aria-label="Cerrar sin elegir tipo de documento"
          v-close-popup
          class="control-touch boton-presionable"
        >
          <q-tooltip>Cerrar sin elegir tipo de documento</q-tooltip>
        </q-btn>
      </q-card-section>

      <q-card-section class="q-pt-none">
        <q-input
          v-model="termino"
          label="Buscar tipo de documento"
          name="buscar-tipo-documento"
          autocomplete="off"
          outlined
          dense
          clearable
          autofocus
          class="input-busqueda-moderno"
          @keydown.enter.prevent="elegirUnico"
        >
          <template #prepend>
            <q-icon name="search" color="primary" />
          </template>
        </q-input>
        <div class="text-caption text-grey-8 q-mt-xs" aria-live="polite">{{ textoConteo }}</div>
      </q-card-section>

      <q-card-section class="col scroll q-pt-none">
        <div v-if="filtrados.length === 0" class="text-body2 text-grey-8 q-pa-md text-center">
          Ningún tipo de documento coincide con esa búsqueda.
        </div>

        <div v-else class="row q-col-gutter-sm">
          <div v-for="tipo in filtrados" :key="tipo.id" class="col-12 col-sm-6 col-md-4 col-lg-3">
            <button
              type="button"
              class="tarjeta-tipo full-width full-height"
              :class="{ 'tarjeta-elegida': estaElegido(tipo.nombre) }"
              :aria-pressed="estaElegido(tipo.nombre)"
              @click="emit('alternar', tipo.nombre)"
            >
              <div class="row items-center no-wrap">
                <span class="nombre-tipo">{{ tipo.nombre }}</span>
                <q-space />
                <span v-if="estaElegido(tipo.nombre)" class="text-caption text-primary">
                  <q-icon name="check_circle" size="16px" /> Elegido
                </span>
              </div>
              <div v-if="tipo.descripcion" class="text-caption text-grey-8">
                {{ tipo.descripcion }}
              </div>
            </button>
          </div>
        </div>
      </q-card-section>

      <q-card-actions align="right" class="q-px-md q-py-sm">
        <q-btn
          unelevated
          no-caps
          color="primary"
          label="Listo"
          v-close-popup
          class="control-touch boton-presionable"
        >
          <q-tooltip>Cerrar y conservar los tipos elegidos</q-tooltip>
        </q-btn>
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import { useQuasar } from 'quasar'
import { filtrarTiposDocumento } from '@/modulos/documentos/composables/tiposDocumentoVista.js'

const props = defineProps({
  // Si el modal está abierto (v-model).
  modelValue: { type: Boolean, default: false },
  // Catálogo de tipos: { id, nombre, descripcion }.
  tipos: { type: Array, default: () => [] },
  // Nombres de los tipos ya elegidos, para marcar sus tarjetas.
  seleccionados: { type: Array, default: () => [] },
})

const emit = defineEmits(['update:modelValue', 'alternar'])

const estaElegido = (nombre) => props.seleccionados.includes(nombre)

const $q = useQuasar()

const termino = ref('')

const filtrados = computed(() => filtrarTiposDocumento(props.tipos, termino.value))

const textoConteo = computed(() => {
  const total = filtrados.value.length
  if (total === 0) return 'Sin resultados'
  return `Mostrando ${total} ${total === 1 ? 'tipo' : 'tipos'}`
})

// Al abrir, la búsqueda se vacía.
watch(
  () => props.modelValue,
  (abierto) => {
    if (abierto) termino.value = ''
  },
)

// Enter en la búsqueda marca o desmarca el tipo si solo queda uno.
const elegirUnico = () => {
  if (filtrados.value.length === 1) emit('alternar', filtrados.value[0].nombre)
}
</script>

<style scoped lang="scss">
.dialogo-selector {
  width: 1100px;
  max-width: 92vw;
  max-height: 90vh;
}

// En móvil el modal ocupa toda la pantalla (`maximized`).
.q-dialog__inner--maximized .dialogo-selector {
  max-width: 100vw;
  max-height: 100vh;
}

.tarjeta-tipo {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-height: 84px;
  padding: 10px 12px;
  text-align: left;
  font: inherit;
  color: inherit;
  background: var(--dg-superficie);
  border: 1px solid $secondary-white;
  border-radius: 8px;
  cursor: pointer;
  transition:
    background-color 0.15s,
    border-color 0.15s;

  &:hover {
    background-color: $secondary-white-alternative;
  }

  &:focus-visible {
    outline: 2px solid $primary;
    outline-offset: 2px;
  }
}

.tarjeta-elegida {
  border: 2px solid $primary;
}

.nombre-tipo {
  font-weight: 700;
  color: $primary;
}
</style>
