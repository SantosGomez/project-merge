<template>
  <div
    :class="['ausencia', CLASE_DE_AUSENCIA[ausencia.tipo], { 'ausencia--compacta': compacta }]"
    role="listitem"
    :aria-label="textoAusencia(ausencia)"
  >
    <span class="ausencia__nombre">{{ ausencia.persona.nombre }}</span>
    <span class="ausencia__detalle">
      {{ etiquetaTipoAusencia(ausencia.tipo) }}<template v-if="horario"> · {{ horario }}</template>
    </span>
  </div>
</template>

<script setup>
import { computed } from 'vue'

import {
  CLASE_DE_AUSENCIA,
  etiquetaTipoAusencia,
  textoAusencia,
  textoHorario,
} from '../logica/calendario.js'

/*
 * Una ausencia del calendario (rebanada 143): nombre, tipo y horario con texto visible; el color solo refuerza.
 * Sin tooltip: el texto visible y el `aria-label` dan el contexto.
 */
const props = defineProps({
  ausencia: { type: Object, required: true },
  compacta: { type: Boolean, default: false },
})

const horario = computed(() => textoHorario(props.ausencia))
</script>

<style scoped lang="scss">
.ausencia {
  min-width: 0;
  padding: 4px 8px;
  border: 1px solid transparent;
  border-left-width: 4px;
  border-radius: 8px;
  line-height: 1.25;
}

.ausencia__nombre,
.ausencia__detalle {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ausencia__nombre {
  font-weight: 600;
  font-size: 0.85rem;
}

.ausencia__detalle {
  font-size: 0.75rem;
}

.ausencia--compacta {
  padding: 2px 6px;
}

/* En la celda del mes el nombre baja de renglón: ahí no hay otra forma de leerlo completo. */
.ausencia--compacta .ausencia__nombre {
  white-space: normal;
  overflow-wrap: anywhere;
}

.ausencia--vacaciones {
  background: var(--dg-exito-fondo);
  color: var(--dg-exito-oscuro);
  border-color: var(--dg-exito-borde);
}

.ausencia--permiso {
  background: var(--dg-info-fondo);
  color: var(--dg-info-texto);
  border-color: var(--dg-info-borde);
}

.ausencia--incapacidad {
  background: var(--dg-aviso-fondo);
  color: var(--dg-aviso-texto);
  border-color: var(--dg-aviso-borde);
}
</style>
