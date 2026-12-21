<template>
  <q-dialog
    v-model="abierto"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    :transition-duration="220"
    aria-labelledby="dia-ausencias-titulo"
  >
    <q-card class="dia-ausencias">
      <q-card-section>
        <h2 id="dia-ausencias-titulo" class="dia-ausencias__titulo">
          Quién falta el {{ fecha ? etiquetaDelDia(fecha) : '' }}
        </h2>
        <p class="dia-ausencias__cuenta">{{ cuenta }}</p>
      </q-card-section>
      <q-card-section class="dia-ausencias__lista" role="list">
        <AusenciaBloque v-for="(a, i) in ausencias" :key="i" :ausencia="a" />
      </q-card-section>
      <q-card-actions align="right">
        <q-btn
          flat
          no-caps
          color="primary"
          label="Cerrar"
          class="control-touch boton-presionable"
          @click="abierto = false"
        />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { computed } from 'vue'

import AusenciaBloque from './AusenciaBloque.vue'
import { etiquetaDelDia } from '../logica/calendario.js'

/* Detalle de un día del calendario de ausencias (rebanada 143): todas las personas que faltan, sin recortar. */
const props = defineProps({
  modelValue: { type: Boolean, default: false },
  fecha: { type: String, default: '' },
  ausencias: { type: Array, default: () => [] },
})
const emit = defineEmits(['update:modelValue'])

const abierto = computed({
  get: () => props.modelValue,
  set: (valor) => emit('update:modelValue', valor),
})

const cuenta = computed(() =>
  props.ausencias.length === 1 ? '1 ausencia' : `${props.ausencias.length} ausencias`,
)
</script>

<style scoped lang="scss">
.dia-ausencias {
  width: 100%;
  max-width: 420px;
  min-width: 0;
}

.dia-ausencias__titulo {
  margin: 0 0 4px;
  color: var(--dg-texto);
  font-size: 1.15rem;
  line-height: 1.25;
}

.dia-ausencias__cuenta {
  margin: 0;
  color: var(--dg-texto-tenue);
  font-size: 0.85rem;
}

.dia-ausencias__lista {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 50vh;
  overflow-y: auto;
  padding-top: 0;
}
</style>
