<template>
  <q-select
    v-model="valor"
    :for="idCampo"
    :aria-label="campo.etiqueta"
    class="filtro-pildora"
    :class="{ 'filtro-pildora--activo': valor !== TODOS }"
    :options="campo.opciones"
    :prefix="`${campo.etiqueta}:`"
    outlined
    dense
    options-dense
    dropdown-icon="expand_more"
    :hide-dropdown-icon="valor !== TODOS"
    popup-content-class="menu-seleccion-custom"
    transition-show="jump-down"
    transition-hide="jump-up"
    :transition-duration="180"
    emit-value
    map-options
  >
    <template #prepend>
      <q-icon :name="campo.icono" aria-hidden="true" />
    </template>
    <template #selected-item="{ opt }">
      <span class="ellipsis">
        <TooltipRecortado>{{ opt.label }}</TooltipRecortado>
        {{ opt.label }}
      </span>
    </template>
    <template #option="{ itemProps, opt, selected }">
      <q-item
        v-bind="itemProps"
        :class="['item-opcion-custom', { 'opcion-seleccionada': selected }]"
      >
        <q-item-section>
          <q-item-label>{{ opt.label }}</q-item-label>
        </q-item-section>
        <q-item-section v-if="selected" side>
          <q-icon name="check" size="18px" color="primary" />
        </q-item-section>
      </q-item>
    </template>
    <template #append>
      <q-btn
        v-if="valor !== TODOS"
        flat
        round
        dense
        icon="close"
        :aria-label="`Quitar el filtro «${campo.etiqueta}»`"
        class="filtro-pildora__quitar control-touch boton-presionable"
        @click.stop.prevent="valor = TODOS"
        @mousedown.stop
        @touchstart.stop
      />
    </template>
  </q-select>
</template>

<script setup>
import TooltipRecortado from './TooltipRecortado.vue'
import { TODOS } from '../utils/filtrosLista.js'

/** Filtro de una lista en píldora, con «×» para quitarlo. La opción sin filtrar vale `TODOS`. */
const valor = defineModel({ type: [String, Number], required: true })

defineProps({
  // { clave, etiqueta, icono, opciones: [{ value, label }] }
  campo: { type: Object, required: true },
  idCampo: { type: String, required: true },
})
</script>
