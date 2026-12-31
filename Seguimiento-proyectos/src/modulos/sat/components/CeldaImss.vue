<template>
  <span v-if="!celda.clase" class="text-dg-texto-secundario">{{ celda.etiqueta }}</span>
  <div v-else>
    <q-chip dense square :class="celda.clase" class="q-ml-none">{{ celda.etiqueta }}</q-chip>
    <div v-if="opinion" class="text-caption text-dg-texto-secundario tabular-nums">
      Del {{ fechaRepse(opinion.fecha) }}
    </div>
    <div v-if="cliente.imss.falla" class="text-caption text-dg-error">
      {{ conMotivo ? textoFallaImss(cliente.imss.falla) : 'El último intento falló' }}
    </div>
    <q-btn
      v-if="opinion"
      flat
      dense
      no-caps
      color="primary"
      icon="picture_as_pdf"
      label="Ver PDF"
      :aria-label="`Ver PDF de la opinión del IMSS de ${cliente.nombre}`"
      :to="{ name: 'sat-visor', query: { rfc: rfcNormalizado, tipo: 'imss' } }"
      class="control-touch boton-presionable celda-imss__pdf"
    />
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { textoFallaImss } from '../logica/historialVisor.js'
import { fechaRepse } from '../logica/estadoRepse.js'
import { celdaImss } from '../logica/tablaCumplimiento.js'

defineOptions({ name: 'CeldaImss' })

const props = defineProps({
  /** Fila de la tabla «Seguridad social». */
  cliente: { type: Object, required: true },
  /** Explica por qué falló el último intento; si no, solo dice que falló. */
  conMotivo: { type: Boolean, default: false },
})

const celda = computed(() => celdaImss(props.cliente))
const opinion = computed(() => props.cliente.imss.opinion)
const rfcNormalizado = computed(() => props.cliente.rfc.trim().toUpperCase())
</script>

<style scoped>
/* El icono queda alineado con la píldora y la fecha. */
.celda-imss__pdf {
  margin-left: -4px;
}
</style>
