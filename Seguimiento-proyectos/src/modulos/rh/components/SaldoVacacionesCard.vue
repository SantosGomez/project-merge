<template>
  <q-card flat bordered class="saldo-vacaciones" aria-labelledby="saldo-vacaciones-titulo">
    <q-card-section>
      <h2 id="saldo-vacaciones-titulo" class="saldo-vacaciones__titulo">Mis vacaciones</h2>

      <template v-if="saldo && saldo.fecha_ingreso">
        <dl class="saldo-vacaciones__cifras">
          <div v-for="cifra in cifras" :key="cifra.etiqueta" class="saldo-vacaciones__cifra">
            <dt>{{ cifra.etiqueta }}</dt>
            <dd :class="{ 'saldo-vacaciones__cifra--destacada': cifra.destacada }">
              {{ cifra.valor }}
            </dd>
          </div>
        </dl>
        <p class="saldo-vacaciones__nota">
          Ingresaste el {{ fechaParaFormulario(saldo.fecha_ingreso) }} ({{
            textoAniosCumplidos(saldo.anios_cumplidos)
          }}). {{ textoProximoAniversario(saldo) }}
        </p>
      </template>
      <p v-else-if="saldo" class="saldo-vacaciones__nota saldo-vacaciones__nota--aviso">
        RH aún no captura tu fecha de ingreso. Sin ella no se pueden calcular tus días de
        vacaciones.
      </p>

      <p class="saldo-vacaciones__nota">{{ AVISO_DIAS_HABILES }}</p>
    </q-card-section>
  </q-card>
</template>

<script setup>
import { computed } from 'vue'

import { fechaParaFormulario } from '../../../utils/fechasCaso.js'
import {
  AVISO_DIAS_HABILES,
  textoAniosCumplidos,
  textoProximoAniversario,
} from '../logica/vacaciones.js'

/*
 * Tarjeta «Mis vacaciones»: te corresponden, tomadas, pendientes y disponibles (días hábiles), con el próximo
 * aniversario. Sin fecha de ingreso explica por qué no hay saldo.
 */
const props = defineProps({
  /** Saldo como lo devuelve GET /rh/vacaciones/saldo; null mientras carga. */
  saldo: { type: Object, default: null },
})

const cifras = computed(() => [
  { etiqueta: 'Te corresponden', valor: props.saldo.ganados },
  { etiqueta: 'Tomadas', valor: props.saldo.tomados },
  { etiqueta: 'Pendientes', valor: props.saldo.pendientes },
  { etiqueta: 'Disponibles', valor: props.saldo.disponibles, destacada: true },
])
</script>

<style scoped lang="scss">
.saldo-vacaciones {
  border-radius: 12px;
  min-width: 0;
}

.saldo-vacaciones__titulo {
  margin: 0 0 12px;
  font-size: 1.1rem;
  line-height: 1.25;
  color: var(--dg-texto);
}

.saldo-vacaciones__cifras {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  margin: 0 0 12px;
}

.saldo-vacaciones__cifra {
  min-width: 0;
}

.saldo-vacaciones__cifra dt {
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--dg-texto-tenue);
}

.saldo-vacaciones__cifra dd {
  margin: 0;
  font-size: 1.6rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: var(--dg-texto);
}

.saldo-vacaciones__cifra .saldo-vacaciones__cifra--destacada {
  color: var(--dg-exito);
}

.saldo-vacaciones__nota {
  margin: 0 0 6px;
  font-size: 0.85rem;
  line-height: 1.45;
  color: var(--dg-texto-secundario);
}

.saldo-vacaciones__nota--aviso {
  font-weight: 600;
  color: var(--dg-aviso-texto);
}

@media (max-width: 599px) {
  .saldo-vacaciones__cifras {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
