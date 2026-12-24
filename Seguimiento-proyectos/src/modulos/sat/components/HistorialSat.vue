<template>
  <section class="historial-sat" aria-labelledby="historial-sat-titulo">
    <div class="historial-sat__encabezado">
      <div class="historial-sat__titulo-fila">
        <h3 id="historial-sat-titulo" class="historial-sat__titulo">Historial</h3>
        <q-btn
          v-if="conCierre"
          v-close-popup
          flat
          round
          dense
          icon="close"
          aria-label="Cerrar"
          class="control-touch"
        />
      </div>
      <q-toggle
        v-if="filas.length > 1"
        v-model="soloCambios"
        dense
        color="dg-acento"
        label="Solo días con cambios"
        class="historial-sat__filtro"
      />
    </div>

    <q-separator />

    <div v-if="filas.length === 0" class="historial-sat__vacio">
      {{ cargando ? 'Cargando historial…' : 'Todavía no hay fechas para consultar.' }}
    </div>
    <div v-else-if="grupos.length === 0" class="historial-sat__vacio" role="status">
      No ha habido cambios en estas fechas.
    </div>
    <div v-else class="historial-sat__lista">
      <!-- La clave incluye el filtro: al filtrar se abren todos los meses -->
      <q-expansion-item
        v-for="(grupo, i) in grupos"
        :key="`${grupo.titulo}-${soloCambios}`"
        :label="grupo.titulo"
        :default-opened="soloCambios || i === 0 || tieneSeleccionada(grupo)"
        dense
        header-class="historial-sat__mes"
      >
        <q-list>
          <q-item
            v-for="fila in grupo.filas"
            :key="fila.id"
            clickable
            :active="fila.id === seleccionada"
            :aria-current="fila.id === seleccionada ? 'true' : undefined"
            active-class="historial-sat__fila--activa"
            class="historial-sat__fila"
            @click="emit('elegir', fila.id)"
          >
            <q-item-section>
              <div class="historial-sat__datos">
                <span class="text-weight-medium">{{ diaYHora(fila).dia }}</span>
                <span class="text-dg-texto-secundario">{{ diaYHora(fila).hora }}</span>
                <span
                  v-if="fila.opinionResultado"
                  class="historial-sat__opinion"
                  :class="
                    fila.opinionResultado === 'negativo'
                      ? 'bg-dg-error-fondo text-dg-error'
                      : 'bg-dg-exito-fondo text-dg-exito'
                  "
                >
                  {{ fila.opinionResultado === 'negativo' ? 'Negativo' : 'Positivo' }}
                </span>
              </div>
              <ul v-if="fila.cambios.length" class="historial-sat__cambios">
                <li v-for="cambio in fila.cambios" :key="cambio">{{ cambio }}</li>
              </ul>
            </q-item-section>
          </q-item>
        </q-list>
      </q-expansion-item>
    </div>
  </section>
</template>

<script setup>
import { computed, ref } from 'vue'
import { agruparPorMes, diaYHora } from '../logica/historialVisor.js'

defineOptions({ name: 'HistorialSat' })

const props = defineProps({
  /** Filas de `historialConCambios`, de la más reciente a la más antigua. */
  filas: { type: Array, default: () => [] },
  seleccionada: { type: [Number, String], default: null },
  cargando: { type: Boolean, default: false },
  conCierre: { type: Boolean, default: false },
})
const emit = defineEmits(['elegir'])

const soloCambios = ref(false)
const grupos = computed(() =>
  agruparPorMes(soloCambios.value ? props.filas.filter((f) => f.cambios.length) : props.filas),
)
const tieneSeleccionada = (grupo) => grupo.filas.some((f) => f.id === props.seleccionada)
</script>

<style scoped>
.historial-sat {
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.historial-sat__encabezado {
  padding: 12px 16px;
}

.historial-sat__titulo-fila {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.historial-sat__titulo {
  margin: 0;
  font-size: 1rem;
  font-weight: 700;
  line-height: 1.5;
  color: var(--dg-texto);
}

.historial-sat__filtro {
  min-height: 44px;
}

.historial-sat__lista {
  min-height: 0;
  overflow-y: auto;
}

.historial-sat__lista :deep(.historial-sat__mes) {
  min-height: 44px;
  font-weight: 600;
}

.historial-sat__fila--activa {
  background: var(--dg-fondo-seleccion);
  color: var(--dg-acento);
}

.historial-sat__datos {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  font-variant-numeric: tabular-nums;
}

.historial-sat__opinion {
  margin-left: auto;
  padding: 2px 8px;
  border-radius: 4px;
  font-size: 0.8125rem;
}

/* Los cambios van en texto y con borde: el color no es el único aviso. */
.historial-sat__cambios {
  margin: 6px 0 0;
  padding: 4px 8px;
  list-style: none;
  border-left: 3px solid var(--dg-aviso-texto);
  background: var(--dg-aviso-fondo);
  color: var(--dg-aviso-texto);
  font-size: 0.8125rem;
}

.historial-sat__vacio {
  padding: 24px 16px;
  text-align: center;
  color: var(--dg-texto-secundario);
}
</style>
