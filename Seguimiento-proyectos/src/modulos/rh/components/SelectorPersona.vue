<template>
  <q-select
    v-model="seleccion"
    :for="idCampo"
    :options="visibles"
    emit-value
    map-options
    use-input
    input-debounce="0"
    hide-selected
    fill-input
    outlined
    dense
    class="input-moderno"
    transition-show="jump-down"
    transition-hide="jump-up"
    :transition-duration="180"
    :error="!!error"
    :error-message="error"
    :disable="disable"
    @filter="filtrar"
  >
    <template #no-option>
      <q-item>
        <q-item-section class="text-dg-texto-tenue">No hay personas que coincidan</q-item-section>
      </q-item>
    </template>
  </q-select>
</template>

<script setup>
import { computed, ref } from 'vue'

import { filtrarPersonas } from '../logica/encargado.js'

/* Lista de personas con buscador, para elegir a un encargado. */
const seleccion = defineModel({ type: [Number, String], default: null })
const props = defineProps({
  /** id del campo, para su `<label for>`. */
  idCampo: { type: String, required: true },
  /** [{ value, label }] */
  opciones: { type: Array, required: true },
  error: { type: String, default: '' },
  disable: { type: Boolean, default: false },
})

const texto = ref('')
const visibles = computed(() => filtrarPersonas(props.opciones, texto.value))
const filtrar = (escrito, actualizar) => {
  actualizar(() => {
    texto.value = escrito
  })
}
</script>
