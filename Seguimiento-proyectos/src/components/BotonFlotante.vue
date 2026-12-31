<template>
  <!-- Aire al final de la página para que el botón no tape lo último de la lista. -->
  <div class="boton-flotante__aire lt-sm" aria-hidden="true"></div>
  <q-page-sticky class="lt-sm boton-flotante" position="bottom-right" :offset="[16, 16]">
    <q-btn
      fab
      no-caps
      color="primary"
      icon="add"
      class="boton-presionable"
      :label="conTexto ? etiqueta : undefined"
      :aria-label="etiqueta"
      aria-haspopup="dialog"
      :disable="disable"
      @click="emit('click', $event)"
    />
  </q-page-sticky>
</template>

<script setup>
/*
 * Botón de crear en celular (menos de 600 px): fijo abajo a la derecha, al alcance del pulgar. Desde 600 px no sale
 * y la pantalla usa su botón de siempre. `con-texto` cuando la pantalla crea más de una cosa y el «+» no basta.
 */
defineProps({
  etiqueta: { type: String, required: true },
  conTexto: { type: Boolean, default: false },
  disable: { type: Boolean, default: false },
})
const emit = defineEmits(['click'])
</script>

<style scoped>
.boton-flotante {
  z-index: 5;
}

.boton-flotante__aire {
  height: 72px;
}
</style>
