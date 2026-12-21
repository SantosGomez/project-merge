<template>
  <q-chip
    dense
    square
    :ripple="false"
    role="note"
    :aria-label="etiqueta"
    :class="[
      'ausencia-franja',
      CLASE_DE_AUSENCIA_EN_CALENDARIO[ausencia.tipo],
      { 'ausencia-franja--mes': formato === 'mes' },
    ]"
  >
    <span class="ausencia-franja__texto">{{ etiqueta }}</span>
  </q-chip>
</template>

<script setup>
import { computed } from 'vue'

import {
  CLASE_DE_AUSENCIA_EN_CALENDARIO,
  etiquetaDeAusencia,
} from '../utils/ausenciasEnCalendario.js'

/*
 * Una ausencia de RH como franja de día completo en «Mi Calendario» (rebanada 144). Solo se lee: no abre nada.
 * El texto visible dice tipo y persona («Ausente: Ana»); el color solo refuerza. Sin tooltip: el texto visible y
 * el `aria-label` dan el contexto (regla del calendario). En el Mes ocupa una línea con puntos suspensivos.
 */
const props = defineProps({
  ausencia: { type: Object, required: true },
  /** 'mes' (una línea) o 'dia' (hasta 2 líneas). */
  formato: { type: String, default: 'dia' },
})

const etiqueta = computed(() => etiquetaDeAusencia(props.ausencia))
</script>

<style scoped>
.ausencia-franja {
  box-sizing: border-box;
  display: flex;
  width: 100%;
  max-width: 100%;
  min-height: 22px;
  margin: 0;
  padding: 2px 6px;
  border: 1px solid var(--dg-neutro-borde);
  border-radius: 4px;
  background: var(--dg-neutro-fondo);
  color: var(--dg-texto-secundario);
  font-size: 0.75rem;
  line-height: 1.25;
}

.ausencia-franja :deep(.q-chip__content) {
  min-width: 0;
  max-width: 100%;
}

.ausencia-franja__texto {
  display: -webkit-box;
  min-width: 0;
  overflow: hidden;
  font-weight: 600;
  line-clamp: 2;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow-wrap: anywhere;
}

.ausencia-franja--mes .ausencia-franja__texto {
  line-clamp: 1;
  -webkit-line-clamp: 1;
}

.ausencia-franja--vacaciones {
  border-color: var(--dg-exito-borde);
  background: var(--dg-exito-fondo);
  color: var(--dg-exito-oscuro);
}

.ausencia-franja--permiso {
  border-color: var(--dg-info-borde);
  background: var(--dg-info-fondo);
  color: var(--dg-info-texto);
}

.ausencia-franja--incapacidad {
  border-color: var(--dg-aviso-borde);
  background: var(--dg-aviso-fondo);
  color: var(--dg-aviso-texto);
}
</style>
