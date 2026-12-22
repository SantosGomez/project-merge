<template>
  <q-btn
    v-if="editable"
    flat
    no-caps
    dense
    padding="4px 8px"
    class="cumplimiento-chip control-touch boton-presionable"
    :class="clases"
    :aria-label="textoAccesible"
    @click="emit('abrir')"
  >
    <span class="cumplimiento-chip__contenido">
      <span class="cumplimiento-chip__estado">{{ etiquetaEstado }}</span>
      <span v-if="detalle" class="cumplimiento-chip__detalle">
        {{ semaforo.etiqueta }}
        <template v-if="dia"
          >· <span class="cumplimiento-chip__dia">{{ dia }}</span></template
        >
      </span>
    </span>
  </q-btn>
  <q-badge v-else multi-line class="cumplimiento-chip" :class="clases">
    <span v-if="nombre" class="sr-only">{{ nombre }}: </span>
    <span class="cumplimiento-chip__contenido">
      <span class="cumplimiento-chip__estado">{{ etiquetaEstado }}</span>
      <span v-if="detalle" class="cumplimiento-chip__detalle">
        {{ semaforo.etiqueta }}
        <template v-if="dia"
          >· <span class="cumplimiento-chip__dia">{{ dia }}</span></template
        >
      </span>
    </span>
  </q-badge>
</template>

<script setup>
import { computed } from 'vue'

import { fechaParaFormulario } from '../utils/fechasCaso.js'
import {
  etiquetaEstadoCumplimiento,
  semaforoDeCumplimiento,
} from '../utils/semaforoCumplimiento.js'

/*
 * Chip de una celda del tablero de cumplimientos (rebanada 104b): el estado y, debajo, el semáforo con la fecha.
 * El color sigue al semáforo, pero el texto siempre dice lo mismo que el color. Con `editable` es un botón.
 */
const props = defineProps({
  /** Celda de la API: `estado`, `fecha_limite` y `fecha_cumplimiento`. */
  celda: { type: Object, required: true },
  /** Con nivel de edición la celda se pulsa para capturar. */
  editable: { type: Boolean, default: false },
  /** Resalta la celda un momento tras guardarla. */
  resaltada: { type: Boolean, default: false },
  /** Nombre de la obligación, para el texto accesible del botón. */
  nombre: { type: String, default: '' },
})

const emit = defineEmits(['abrir'])

const semaforo = computed(() => semaforoDeCumplimiento(props.celda))
const etiquetaEstado = computed(() => etiquetaEstadoCumplimiento(props.celda.estado))

// DD-MM de una fecha de la API (el mes ya lo da el selector del tablero).
const diaYMes = (fecha) => fechaParaFormulario(fecha).slice(0, 5)

const dia = computed(() => {
  const { clave } = semaforo.value
  if (clave === 'neutro' || clave === 'sin-fecha') return ''
  return diaYMes(clave === 'cumplido' ? props.celda.fecha_cumplimiento : props.celda.fecha_limite)
})
const detalle = computed(() => {
  const { clave, etiqueta } = semaforo.value
  if (clave === 'neutro') return ''
  return dia.value ? `${etiqueta} · ${dia.value}` : etiqueta
})

const clases = computed(() => [
  `cumplimiento-chip--${semaforo.value.clave}`,
  { 'cumplimiento-chip--resaltada': props.resaltada },
])

const textoAccesible = computed(() => {
  const partes = [props.nombre, etiquetaEstado.value, detalle.value].filter(Boolean)
  return props.editable ? `Capturar ${partes.join(', ')}` : partes.join(', ')
})
</script>

<style scoped>
.cumplimiento-chip {
  --chip-fondo: var(--dg-superficie);
  --chip-texto: var(--dg-texto-secundario);
  --chip-borde: var(--dg-borde-fuerte);
  display: inline-flex;
  max-width: 100%;
  min-width: 0;
  padding: 4px 8px;
  border: 1px solid var(--chip-borde);
  border-radius: 8px;
  background: var(--chip-fondo) !important;
  color: var(--chip-texto) !important;
  font-weight: 400;
  text-align: left;
  transition:
    box-shadow 150ms var(--dg-curva-salida),
    background-color 300ms var(--dg-curva-salida),
    transform 120ms var(--dg-curva-salida);
}

.cumplimiento-chip.q-btn {
  min-height: 44px !important;
}

.cumplimiento-chip :deep(.q-btn__content) {
  min-width: 0;
}

.cumplimiento-chip__contenido {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 1px;
  min-width: 0;
  white-space: normal;
  overflow-wrap: anywhere;
  line-height: 1.2;
}

.cumplimiento-chip__estado {
  font-size: 0.8125rem;
  font-weight: 700;
}

.cumplimiento-chip__detalle {
  font-size: 0.75rem;
  text-align: left;
}

/* En una columna angosta la fecha baja completa, sin partirse. */
.cumplimiento-chip__dia {
  white-space: nowrap;
}

.cumplimiento-chip--vencido {
  --chip-fondo: var(--dg-error-fondo);
  --chip-texto: var(--dg-error);
  --chip-borde: var(--dg-error);
}

.cumplimiento-chip--vence-pronto {
  --chip-fondo: var(--dg-vence-pronto-fondo);
  --chip-texto: var(--dg-aviso-texto);
  --chip-borde: var(--dg-aviso-borde);
}

.cumplimiento-chip--en-tiempo {
  --chip-fondo: var(--dg-info-fondo);
  --chip-texto: var(--dg-info-texto);
  --chip-borde: var(--dg-info-borde);
}

.cumplimiento-chip--cumplido {
  --chip-fondo: var(--dg-exito-fondo);
  --chip-texto: var(--dg-exito-oscuro);
  --chip-borde: var(--dg-exito-borde);
}

.cumplimiento-chip--neutro {
  --chip-fondo: var(--dg-neutro-fondo);
  --chip-texto: var(--dg-texto-secundario);
  --chip-borde: var(--dg-neutro-borde);
}

.cumplimiento-chip--resaltada {
  box-shadow: 0 0 0 3px var(--dg-foco);
  transition-duration: 150ms;
}
</style>
