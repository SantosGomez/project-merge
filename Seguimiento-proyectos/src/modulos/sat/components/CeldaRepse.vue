<template>
  <span v-if="sinRepse(cliente)" class="text-dg-texto-secundario">{{ sinRepse(cliente) }}</span>
  <div v-else>
    <q-chip dense square :class="claseRepse(cliente)" class="q-ml-none">
      {{ etiquetaRepse(cliente) }}
    </q-chip>
    <div v-if="periodo" class="text-caption text-dg-texto-secundario tabular-nums">
      Renovar del <span class="celda-repse__fecha">{{ fechaRepse(periodo.inicio) }}</span> al
      <span class="celda-repse__fecha">{{ fechaRepse(periodo.fin) }}</span>
      <template v-if="periodoEstimado(cliente)"> (estimado)</template>
    </div>
    <div v-else-if="cliente.resultado === 'vigente'" class="text-caption text-dg-texto-secundario">
      Sin fecha de vencimiento
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import {
  claseRepse,
  etiquetaRepse,
  fechaRepse,
  periodoEstimado,
  periodoRepse,
} from '../logica/estadoRepse.js'
import { sinRepse } from '../logica/tablaCumplimiento.js'

defineOptions({ name: 'CeldaRepse' })

const props = defineProps({
  /** Fila de la tabla «Seguridad social». */
  cliente: { type: Object, required: true },
})

const periodo = computed(() => periodoRepse(props.cliente))
</script>

<style scoped>
.celda-repse__fecha {
  white-space: nowrap;
}
</style>
