<template>
  <section class="filtros-casos" aria-label="Filtros de casos">
    <div v-if="conInterruptores" class="filtros-casos__barra">
      <label for="filtros-casos-texto" class="sr-only">Buscar por cliente</label>
      <q-input
        for="filtros-casos-texto"
        :model-value="filtros.texto"
        dense
        outlined
        clearable
        autocomplete="off"
        placeholder="Buscar cliente…"
        class="filtros-casos__buscador input-busqueda-moderno"
        @update:model-value="(valor) => cambiar({ texto: valor ?? '' })"
      >
        <template #prepend><q-icon name="search" aria-hidden="true" /></template>
      </q-input>
      <q-btn
        v-if="$q.screen.lt.sm"
        flat
        no-caps
        no-wrap
        icon="tune"
        :label="puestos > 0 ? `Filtros (${puestos})` : 'Filtros'"
        :aria-expanded="abiertos ? 'true' : 'false'"
        aria-controls="filtros-casos-panel"
        class="filtros-casos__abrir boton-tonal control-touch boton-presionable"
        @click="abiertos = !abiertos"
      />
    </div>

    <div v-show="panelVisible" id="filtros-casos-panel" class="filtros-casos__panel">
      <div
        class="filtros-casos__grupo filtros-casos__grupo--estados"
        role="group"
        aria-labelledby="filtro-estado-titulo"
      >
        <span id="filtro-estado-titulo" class="filtros-casos__titulo">Estado</span>
        <q-chip
          v-for="opcion in opcionesVisibles"
          :key="opcion.valor"
          clickable
          :outline="filtros.estado !== opcion.valor"
          :color="filtros.estado === opcion.valor ? 'primary' : 'dg-texto-tenue'"
          :text-color="filtros.estado === opcion.valor ? 'dg-superficie' : 'dg-texto'"
          :aria-pressed="filtros.estado === opcion.valor ? 'true' : 'false'"
          class="filtros-casos__chip boton-presionable"
          @click="cambiar({ estado: opcion.valor })"
        >
          {{ opcion.etiqueta }}
          <q-tooltip>{{ opcion.ayuda }}</q-tooltip>
        </q-chip>
      </div>

      <div
        v-if="conInterruptores"
        class="filtros-casos__grupo filtros-casos__grupo--estados"
        role="group"
        aria-labelledby="filtro-plazo-titulo"
      >
        <span id="filtro-plazo-titulo" class="filtros-casos__titulo">Plazo</span>
        <q-chip
          v-for="opcion in OPCIONES_PLAZO"
          :key="opcion.valor"
          clickable
          :outline="plazo !== opcion.valor"
          :color="plazo === opcion.valor ? 'primary' : 'dg-texto-tenue'"
          :text-color="plazo === opcion.valor ? 'dg-superficie' : 'dg-texto'"
          :aria-pressed="plazo === opcion.valor ? 'true' : 'false'"
          class="filtros-casos__chip boton-presionable"
          @click="elegirPlazo(opcion.valor)"
        >
          {{ opcion.etiqueta }}
          <q-tooltip v-if="opcion.ayuda">{{ opcion.ayuda }}</q-tooltip>
        </q-chip>
      </div>

      <div v-if="conInterruptores" class="filtros-casos__grupo">
        <q-toggle
          :model-value="filtros.soloImportantes"
          color="dg-importante"
          checked-icon="star"
          unchecked-icon="star_border"
          label="Solo importantes"
          class="filtros-casos__toggle"
          @update:model-value="(valor) => cambiar({ soloImportantes: valor })"
        >
          <q-tooltip>Muestra solo los casos marcados como importantes.</q-tooltip>
        </q-toggle>
        <q-toggle
          :model-value="filtros.soloAlta"
          color="primary"
          label="Solo prioridad Alta"
          class="filtros-casos__toggle"
          @update:model-value="(valor) => cambiar({ soloAlta: valor })"
        >
          <q-tooltip>Muestra solo los casos con prioridad Alta.</q-tooltip>
        </q-toggle>
        <q-toggle
          :model-value="filtros.soloSinMovimiento"
          color="primary"
          label="Sin movimiento"
          class="filtros-casos__toggle"
          @update:model-value="(valor) => cambiar({ soloSinMovimiento: valor })"
        >
          <q-tooltip
            >Muestra solo los casos sin finalizar que nadie ha editado en los últimos
            {{ DIAS_SIN_MOVIMIENTO }} días.</q-tooltip
          >
        </q-toggle>

        <q-btn
          v-if="hayFiltrosExtra"
          flat
          no-caps
          dense
          icon="filter_alt_off"
          label="Limpiar filtros"
          class="filtros-casos__limpiar control-touch boton-presionable boton-tonal"
          @click="filtros = { ...FILTROS_INICIALES }"
        >
        </q-btn>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useQuasar } from 'quasar'

import { DIAS_SIN_MOVIMIENTO, FILTROS_INICIALES, contarFiltros } from '../utils/filtrosCasos.js'

/*
 * Barra de filtros de casos: estado (chips) y, en «Mis casos», búsqueda por cliente, plazo e
 * interruptores. En celular solo la búsqueda queda a la vista; lo demás se abre con «Filtros».
 * Solo edita el objeto de filtros; la lista se filtra en la página con `filtrarCasos`.
 */
const filtros = defineModel({ type: Object, required: true })

const props = defineProps({
  /** Estados que se ofrecen como chips, en orden; por defecto, los de «Mis casos». */
  estados: {
    type: Array,
    default: () => ['abiertos', 'pendiente', 'en_proceso', 'finalizado', 'todos'],
  },
  /** Muestra la búsqueda, el plazo, los interruptores y «Limpiar filtros». */
  conInterruptores: {
    type: Boolean,
    default: true,
  },
})

const OPCIONES_ESTADO = [
  { valor: 'abiertos', etiqueta: 'Abiertos', ayuda: 'Casos pendientes y en proceso.' },
  { valor: 'pendiente', etiqueta: 'Pendiente', ayuda: 'Casos que aún no se empiezan.' },
  { valor: 'en_proceso', etiqueta: 'En proceso', ayuda: 'Casos en los que ya se está trabajando.' },
  { valor: 'finalizado', etiqueta: 'Finalizado', ayuda: 'Casos terminados.' },
  { valor: 'todos', etiqueta: 'Todos', ayuda: 'Todos los casos, incluidos los finalizados.' },
]

// El plazo es uno solo: un caso no puede estar vencido y próximo a vencer a la vez.
const OPCIONES_PLAZO = [
  { valor: 'cualquiera', etiqueta: 'Cualquiera' },
  {
    valor: 'vencidos',
    etiqueta: 'Vencidos',
    ayuda: 'Casos cuya fecha de vencimiento ya pasó y que no están finalizados.',
  },
  {
    valor: 'proximos',
    etiqueta: 'Próximos a vencer',
    ayuda: 'Casos sin finalizar que vencen hoy o en los próximos 3 días.',
  },
]

const $q = useQuasar()
const abiertos = ref(false)
const puestos = computed(() => contarFiltros(filtros.value))
const panelVisible = computed(() => !props.conInterruptores || !$q.screen.lt.sm || abiertos.value)

const plazo = computed(() => {
  if (filtros.value.soloVencidos) return 'vencidos'
  return filtros.value.soloProximos ? 'proximos' : 'cualquiera'
})

const elegirPlazo = (valor) => {
  cambiar({ soloVencidos: valor === 'vencidos', soloProximos: valor === 'proximos' })
}

const opcionesVisibles = computed(() =>
  props.estados
    .map((valor) => OPCIONES_ESTADO.find((opcion) => opcion.valor === valor))
    .filter(Boolean),
)

const hayFiltrosExtra = computed(() =>
  Object.keys(FILTROS_INICIALES).some((clave) => filtros.value[clave] !== FILTROS_INICIALES[clave]),
)

const cambiar = (cambio) => {
  filtros.value = { ...filtros.value, ...cambio }
}
</script>

<style scoped>
.filtros-casos__barra {
  display: flex;
  align-items: center;
  gap: 8px;
}

.filtros-casos__buscador {
  flex: 1 1 auto;
  min-width: 0;
  max-width: 420px;
}

.filtros-casos__abrir {
  flex: none;
}

.filtros-casos,
.filtros-casos__panel {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.filtros-casos {
  padding: 12px;
  border: 1px solid var(--dg-borde);
  border-radius: 10px;
  background: var(--dg-fondo-suave);
}

.filtros-casos__grupo {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  min-width: 0;
}

/* Entre filas de chips, 12 px: sus áreas táctiles (44 px) no se enciman al saltar de línea. */
.filtros-casos__grupo--estados {
  row-gap: 12px;
}

.filtros-casos__titulo {
  margin-right: 4px;
  color: var(--dg-texto-tenue);
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.02em;
  text-transform: uppercase;
}

/* El chip se ve de 32 px, pero su área táctil llega a 44 px con 6 px invisibles arriba y abajo. */
.filtros-casos__chip {
  position: relative;
  min-height: 32px;
  margin: 0;
  font-weight: 600;
}

.filtros-casos__chip::after {
  content: '';
  position: absolute;
  inset: -6px 0;
}

.filtros-casos__toggle {
  min-height: 44px;
  color: var(--dg-texto);
  font-weight: 600;
}

.filtros-casos__limpiar {
  margin-left: auto;
}
</style>
