<template>
  <q-item
    class="caso-item"
    :class="{
      'caso-item--importante': caso.important && !soloLectura,
      'caso-item--finalizado': esFinalizado,
      'caso-item--solo-lectura': soloLectura,
      'caso-item--sin-estrella': soloCambiaEstado || !puedeMarcarImportante || soloConsulta,
    }"
  >
    <q-item-section
      v-if="!soloLectura && !soloCambiaEstado && puedeMarcarImportante"
      avatar
      v-show="!soloConsulta"
      class="caso-item__estrella"
    >
      <q-btn
        flat
        round
        :color="caso.important ? 'dg-importante' : 'dg-texto-tenue'"
        :icon="caso.important ? 'star' : 'star_border'"
        :aria-pressed="caso.important ? 'true' : 'false'"
        :aria-label="
          caso.important
            ? `Quitar la marca de importante al caso de ${caso.client}`
            : `Marcar como importante el caso de ${caso.client}`
        "
        :disable="deshabilitado"
        class="control-touch boton-presionable caso-item__estrella-boton"
        @click="emit('alternar-importante')"
      >
        <q-tooltip>{{
          caso.important ? 'Quitar la marca de caso importante.' : 'Marcar como caso importante.'
        }}</q-tooltip>
      </q-btn>
    </q-item-section>

    <q-item-section class="caso-item__datos">
      <q-item-label class="caso-item__cliente">
        <span class="caso-item__nombre">{{ caso.client }}</span>
        <span v-if="caso.important && !soloLectura" class="caso-item__importante">
          Importante
          <q-tooltip>Caso marcado como importante: requiere seguimiento especial.</q-tooltip>
        </span>
        <span v-if="esCasoDeOtroContador" class="caso-item__contador-dueño">
          de {{ caso.contadorNombre }}
          <q-tooltip>{{ ayudaDuenio }}</q-tooltip>
        </span>
        <!-- Con el selector de prioridad (admin) la etiqueta sobraría: el selector ya la muestra. -->
        <PriorityTag v-if="!puedeCambiarPrioridad" :priority="caso.priority" />
        <!-- Lo urgente se ve primero: etiqueta a nivel de fila, con texto (el color no es el único aviso). -->
        <span v-if="vencido" class="caso-item__alerta caso-item__alerta--vencido">
          <q-icon name="error_outline" aria-hidden="true" /> Vencido
        </span>
        <span v-else-if="proximo" class="caso-item__alerta caso-item__alerta--pronto">
          <q-icon name="schedule" aria-hidden="true" /> Vence pronto
        </span>
      </q-item-label>

      <q-item-label
        v-if="caso.description"
        caption
        lines="2"
        class="caso-item__descripcion"
        :title="caso.description"
      >
        {{ caso.description }}
      </q-item-label>

      <q-item-label caption class="caso-item__fechas">
        <span v-if="caso.startDate"
          ><q-icon name="event" aria-hidden="true" /> Inicio {{ caso.startDate }}</span
        >
        <span
          v-if="caso.dueDate"
          class="caso-item__vence"
          :class="{ 'caso-item__vence--vencido': vencido }"
          tabindex="0"
        >
          <q-icon name="schedule" aria-hidden="true" /> Vence {{ caso.dueDate }}
          <q-tooltip>{{ ayudaVence }}</q-tooltip>
        </span>
        <span v-if="caso.inProgressSince && !soloLectura" class="caso-item__ayuda">
          <q-icon name="play_circle_outline" aria-hidden="true" /> En proceso desde
          {{ caso.inProgressSince }}
          <q-tooltip>Primer día en que el caso pasó a «En proceso».</q-tooltip>
        </span>
      </q-item-label>
    </q-item-section>

    <q-item-section v-if="soloLectura" side class="caso-item__acciones">
      <q-select
        v-if="puedeCambiarPrioridad"
        dense
        outlined
        options-dense
        dropdown-icon="expand_more"
        popup-content-class="menu-seleccion-custom"
        transition-show="jump-down"
        transition-hide="jump-up"
        :transition-duration="180"
        :model-value="caso.priority"
        :options="opcionesPrioridad"
        option-label="label"
        option-value="value"
        emit-value
        map-options
        label="Prioridad"
        :aria-label="`Cambiar la prioridad del caso de ${caso.client}`"
        :disable="deshabilitado"
        class="caso-item__estado caso-item__prioridad selector-moderno"
        @update:model-value="(prioridad) => emit('cambiar-prioridad', prioridad)"
        @popup-show="selectorAbierto = true"
        @popup-hide="selectorAbierto = false"
      >
        <template #selected-item="scope">
          <div class="row items-center q-gutter-x-xs no-wrap">
            <span
              class="punto-estado-sm"
              :style="{ '--dot-color': `var(--dg-prioridad-${scope.opt?.value ?? caso.priority})` }"
            />
            <span class="text-weight-medium">{{ scope.opt?.label ?? scope.opt }}</span>
          </div>
        </template>
        <template #option="{ itemProps, opt, selected }">
          <q-item
            v-bind="itemProps"
            :class="['item-opcion-custom', { 'opcion-seleccionada': selected }]"
          >
            <q-item-section avatar class="item-seccion-icono">
              <span
                class="punto-estado"
                :style="{ '--dot-color': `var(--dg-prioridad-${opt.value})` }"
              />
            </q-item-section>
            <q-item-section>
              <q-item-label>{{ opt.label }}</q-item-label>
            </q-item-section>
            <q-item-section v-if="selected" side>
              <q-icon name="check" size="18px" color="primary" />
            </q-item-section>
          </q-item>
        </template>
        <q-tooltip v-if="!selectorAbierto"
          >Cambia la prioridad y avisa al contador. La fecha de vencimiento no cambia.</q-tooltip
        >
      </q-select>
      <span class="caso-item__estado-fijo">
        {{ STATUS_LABELS[caso.status] ?? caso.status }}
        <q-tooltip
          >Pendiente: sin empezar. En proceso: en trabajo. Finalizado: terminado.</q-tooltip
        >
      </span>
      <!-- Solo con «Resumen del despacho» en edición (105): el administrador no pasa casos desde aquí. -->
      <q-btn
        v-if="destinosPasar.length > 0"
        flat
        no-caps
        icon="swap_horiz"
        label="Pasar a otra persona"
        aria-haspopup="menu"
        :aria-label="`Pasar el caso de ${caso.client} a otra persona`"
        :disable="deshabilitado"
        class="accion-tonal accion-tonal--info control-touch boton-presionable"
      >
        <q-menu transition-show="jump-down" transition-hide="jump-up" :transition-duration="180">
          <q-list dense style="min-width: 200px">
            <q-item
              v-for="destino in destinosPasar"
              :key="destino.id"
              v-close-popup
              clickable
              @click="emit('pasar', destino)"
            >
              <q-item-section>{{ destino.esPropio ? 'A mí' : destino.nombre }}</q-item-section>
            </q-item>
          </q-list>
        </q-menu>
      </q-btn>
    </q-item-section>

    <q-item-section v-else side class="caso-item__acciones">
      <q-select
        v-if="!soloConsulta"
        dense
        outlined
        options-dense
        dropdown-icon="expand_more"
        popup-content-class="menu-seleccion-custom"
        transition-show="jump-down"
        transition-hide="jump-up"
        :transition-duration="180"
        :model-value="caso.status"
        :options="opcionesEstado"
        option-label="label"
        option-value="value"
        emit-value
        map-options
        label="Estado"
        :aria-label="`Cambiar estado del caso de ${caso.client}`"
        :color="esFinalizado ? 'dg-exito' : 'primary'"
        :disable="deshabilitado"
        class="caso-item__estado selector-moderno"
        @update:model-value="(estado) => emit('cambiar-estado', estado)"
        @popup-show="selectorAbierto = true"
        @popup-hide="selectorAbierto = false"
      >
        <template #selected-item="scope">
          <div class="row items-center q-gutter-x-xs no-wrap">
            <span
              class="punto-estado-sm"
              :style="{
                '--dot-color': `var(--dg-estado-${(scope.opt?.value ?? caso.status)?.replace(/_/g, '-')})`,
              }"
            />
            <span class="text-weight-medium">{{ scope.opt?.label ?? scope.opt }}</span>
          </div>
        </template>
        <template #option="{ itemProps, opt, selected }">
          <q-item
            v-bind="itemProps"
            :class="['item-opcion-custom', { 'opcion-seleccionada': selected }]"
          >
            <q-item-section avatar class="item-seccion-icono">
              <span
                class="punto-estado"
                :style="{ '--dot-color': `var(--dg-estado-${opt.value?.replace(/_/g, '-')})` }"
              />
            </q-item-section>
            <q-item-section>
              <q-item-label>{{ opt.label }}</q-item-label>
            </q-item-section>
            <q-item-section v-if="selected" side>
              <q-icon name="check" size="18px" color="primary" />
            </q-item-section>
          </q-item>
        </template>
        <q-tooltip v-if="!selectorAbierto">{{ ayudaEstado }}</q-tooltip>
      </q-select>
      <!-- Con «Mi trabajo» en lectura el estado se ve como texto: no se puede cambiar. -->
      <span v-else class="caso-item__estado-fijo">
        {{ STATUS_LABELS[caso.status] ?? caso.status }}
        <q-tooltip
          >Pendiente: sin empezar. En proceso: en trabajo. Finalizado: terminado.</q-tooltip
        >
      </span>
      <q-btn
        flat
        no-caps
        icon="visibility"
        label="Ver"
        aria-haspopup="dialog"
        :aria-label="`Ver la ficha del caso de ${caso.client}`"
        :disable="deshabilitado"
        class="accion-tonal accion-tonal--info control-touch boton-presionable"
        @click="emit('ver')"
      >
      </q-btn>
      <q-btn
        v-if="destinosPasar.length > 0"
        v-show="!soloConsulta"
        flat
        no-caps
        icon="swap_horiz"
        label="Pasar a…"
        aria-haspopup="menu"
        :aria-label="`Pasar el caso de ${caso.client} a otra persona de tu equipo`"
        :disable="deshabilitado"
        class="accion-tonal accion-tonal--info control-touch boton-presionable"
      >
        <q-menu transition-show="jump-down" transition-hide="jump-up" :transition-duration="180">
          <q-list dense style="min-width: 200px">
            <q-item
              v-for="destino in destinosPasar"
              :key="destino.id"
              v-close-popup
              clickable
              @click="emit('pasar', destino)"
            >
              <q-item-section>{{ destino.esPropio ? 'A mí' : destino.nombre }}</q-item-section>
            </q-item>
          </q-list>
        </q-menu>
      </q-btn>
      <q-btn
        v-if="!soloCambiaEstado"
        v-show="!soloConsulta"
        flat
        no-caps
        icon="edit"
        label="Editar"
        aria-haspopup="dialog"
        :aria-label="`Editar el caso de ${caso.client}`"
        :disable="deshabilitado"
        class="accion-tonal accion-tonal--info control-touch boton-presionable"
        @click="emit('editar')"
      >
      </q-btn>
    </q-item-section>
  </q-item>
</template>

<script setup>
import { computed, ref } from 'vue'

import PriorityTag from './PriorityTag.vue'
import { PRIORITIES, PRIORITY_LABELS, STATUSES, STATUS_LABELS } from '../utils/constants.js'
import { destinosParaPasar } from '../utils/pasarCaso.js'

/*
 * Un caso de «Mis casos» como QItem: estrella de importante, datos del caso y acciones rápidas
 * (estado y Editar). La prioridad se ve como etiqueta y se cambia desde «Editar».
 * En `solo-lectura` (dashboard del administrador) el estado se muestra como texto y no se muestran
 * la estrella, «Importante», «Vencido» ni «En proceso desde»; con `puede-cambiar-prioridad`
 * aparece un selector de prioridad (el administrador la cambia y se avisa al contador).
 * En los casos del contador al que apoyas (`caso.soloEstado`) solo queda el selector de estado:
 * ni estrella ni «Editar». En los de tus auxiliares la edición es completa.
 */
// Con una lista de opciones abierta no se muestra su tooltip: en celular quedaba pegado sobre las opciones.
const selectorAbierto = ref(false)

const props = defineProps({
  /** Fila de `casoAFila` más `vencido` (boolean). */
  caso: {
    type: Object,
    required: true,
  },
  /** Mientras se guarda un cambio, no se aceptan otros. */
  deshabilitado: {
    type: Boolean,
    default: false,
  },
  /** Sin controles de edición (vista de consulta del administrador). */
  soloLectura: {
    type: Boolean,
    default: false,
  },
  /** En la vista de consulta, el administrador puede cambiar la prioridad. */
  puedeCambiarPrioridad: {
    type: Boolean,
    default: false,
  },
  /** Con «Mi trabajo» en lectura: se ve el caso y su ficha, sin estrella, cambio de estado, «Pasar a…» ni «Editar». */
  soloConsulta: {
    type: Boolean,
    default: false,
  },
  /** El auxiliar no marca «Importante»: solo su contador escala un caso. */
  puedeMarcarImportante: {
    type: Boolean,
    default: true,
  },
  /**
   * Id del contador autenticado (texto), para mostrar «de …» cuando el caso es de un auxiliar.
   * En la vista del administrador es el contador elegido: «de …» marca los casos escalados de sus auxiliares.
   */
  contadorAutenticadoId: {
    type: [String, Number],
    default: null,
  },
  /** Equipo del contador (`armarEquipoParaPasar`); vacío si no tiene auxiliares: no se ofrece «Pasar a…». */
  equipoParaPasar: {
    type: Array,
    default: () => [],
  },
  /**
   * Con «Resumen del despacho» en edición (105): contadores a los que se puede pasar el caso desde la vista de
   * consulta (`destinosParaPasarDelDespacho`); vacío si no aplica: no se ofrece «Pasar a…» ahí.
   */
  destinosDespacho: {
    type: Array,
    default: () => [],
  },
})

/* Caso de otro integrante del equipo: de un auxiliar tuyo o de un contador al que apoyas. */
const esCasoDeOtroContador = computed(
  () =>
    Boolean(props.caso.contadorNombre) &&
    props.contadorAutenticadoId !== null &&
    props.caso.counterId !== undefined &&
    String(props.caso.counterId) !== String(props.contadorAutenticadoId),
)

/*
 * Lo decide el backend (`solo_estado`): en los casos del contador al que apoyas solo cambias
 * el estado; en los de tus auxiliares la edición es completa (estrella y «Editar»).
 */
const soloCambiaEstado = computed(() => props.caso.soloEstado === true)

/*
 * «Pasar a…» lo ve el contador con equipo (nunca en casos de solo estado) y, en la vista de consulta, solo el contador
 * con «Resumen del despacho» en edición: sin ella, el administrador no lo ve.
 */
const destinosPasar = computed(() => {
  if (props.soloLectura) {
    return props.destinosDespacho.filter((d) => Number(d.id) !== Number(props.caso.counterId))
  }
  return soloCambiaEstado.value
    ? []
    : destinosParaPasar(props.equipoParaPasar, props.caso.counterId)
})

const ayudaDuenio = computed(() => {
  if (props.soloLectura)
    return 'Caso de un auxiliar de este contador: el contador lo marcó como importante.'
  return soloCambiaEstado.value
    ? 'Este caso es del contador al que apoyas: solo puedes cambiar su estado.'
    : 'Este caso es de tu auxiliar: puedes editarlo completo.'
})

const vencido = computed(() => Boolean(props.caso.vencido) && !props.soloLectura)
const proximo = computed(() => Boolean(props.caso.proximo) && !props.soloLectura)

// El vencimiento lo pone el contador dueño; nunca se calcula a partir de la prioridad.
const ayudaVence = computed(() => {
  if (vencido.value) return 'La fecha de vencimiento ya pasó y el caso no está finalizado.'
  if (soloCambiaEstado.value) return 'Fecha límite que puso el contador dueño del caso.'
  return props.soloLectura
    ? 'Fecha límite que puso el contador al registrar el caso.'
    : 'Fecha límite para terminar el caso. La pones tú y puedes cambiarla con «Editar».'
})

// El auxiliar solo cambia el estado; el dueño puede cambiar todo desde «Editar».
const ayudaEstado = computed(() =>
  soloCambiaEstado.value
    ? 'Solo puedes cambiar el estado. Los demás datos los edita el contador dueño.'
    : 'Pendiente: sin empezar. En proceso: en trabajo. Finalizado: terminado.',
)

/* El verde de Finalizado aplica al contador y a la vista de consulta del administrador. */
const esFinalizado = computed(() => props.caso.status === 'finalizado')

const emit = defineEmits([
  'alternar-importante',
  'cambiar-estado',
  'editar',
  'cambiar-prioridad',
  'ver',
  'pasar',
])

const opcionesEstado = STATUSES.map((s) => ({ label: STATUS_LABELS[s], value: s }))
const opcionesPrioridad = PRIORITIES.map((p) => ({ label: PRIORITY_LABELS[p], value: p }))
</script>

<style scoped>
.caso-item {
  flex-wrap: wrap;
  gap: 8px 4px;
  padding: 12px;
  border-left: 4px solid transparent;
}

/* El ámbar acompaña a la etiqueta «Importante»: el color no es el único aviso. */
.caso-item--importante {
  border-left-color: var(--dg-importante);
  background: var(--dg-importante-fondo-suave);
}

/*
 * Un caso Finalizado se pinta en verde. Va después del ámbar para que el verde gane
 * cuando el caso sea además «Importante»; el texto «Finalizado» sigue visible, así que
 * el color nunca es el único indicador.
 */
.caso-item--finalizado {
  border-left-color: var(--dg-estado-finalizado);
  background: var(--dg-exito-fondo);
}

/* El selector de prioridad del administrador comparte la clase y conserva sus colores. */
.caso-item--finalizado .caso-item__estado:not(.caso-item__prioridad) {
  color: var(--dg-exito);
}

.caso-item__estrella {
  min-width: 44px;
  padding-right: 4px;
}

/* La estrella se encoge un poco más que un botón normal al presionarla: confirma el cambio de marca. */
.caso-item__estrella-boton {
  transition: transform 150ms var(--dg-curva-salida);
}

.caso-item__estrella-boton:active:not(.disabled) {
  transform: scale(0.9);
}

@media (prefers-reduced-motion: reduce) {
  .caso-item__estrella-boton,
  .caso-item__estrella-boton:active:not(.disabled) {
    transition: none;
    transform: none;
  }
}

.caso-item__datos {
  flex: 1 1 260px;
  min-width: 0;
}

.caso-item__cliente {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  color: var(--dg-texto);
  font-size: 1rem;
  font-weight: 600;
  line-height: 1.4;
}

.caso-item__nombre {
  overflow-wrap: anywhere;
}

.caso-item__importante {
  padding: 1px 8px;
  border-radius: 999px;
  background: var(--dg-importante-fondo);
  color: var(--dg-importante-texto);
  font-size: 0.75rem;
  font-weight: 700;
  cursor: help;
}

/* «de …» indica que el caso pertenece a un auxiliar del contador. */
.caso-item__contador-dueño {
  padding: 1px 8px;
  border-radius: 999px;
  background: var(--dg-fondo-suave);
  color: var(--dg-texto-tenue);
  font-size: 0.75rem;
  font-weight: 600;
  cursor: help;
}

.caso-item__descripcion {
  margin-top: 4px;
  color: var(--dg-texto-tenue);
  font-size: 0.9rem;
  overflow-wrap: anywhere;
}

.caso-item__fechas {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
  margin-top: 6px;
  color: var(--dg-texto-secundario);
  font-size: 0.85rem;
}

.caso-item__vence,
.caso-item__ayuda {
  cursor: help;
}

.caso-item__vence--vencido {
  color: var(--dg-error);
}

/* «Vencido» y «Vence pronto» junto al cliente; el borde distingue «Vence pronto» de «Importante». */
.caso-item__alerta {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 8px;
  border: 1px solid transparent;
  border-radius: 999px;
  font-size: 0.75rem;
  font-weight: 700;
}

.caso-item__alerta--vencido {
  border-color: var(--dg-error);
  background: var(--dg-error-fondo);
  color: var(--dg-error);
}

.caso-item__alerta--pronto {
  border-color: var(--dg-aviso-borde);
  background: var(--dg-aviso-fondo);
  color: var(--dg-aviso-texto);
}

.caso-item__vence:focus-visible {
  outline: 3px solid var(--dg-foco);
  outline-offset: 2px;
}

.caso-item__acciones {
  flex-direction: row;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding-left: 0;
}

.caso-item__estado {
  width: 150px;
}

.caso-item__estado-fijo {
  padding: 2px 10px;
  border: 1px solid var(--dg-borde-fuerte);
  border-radius: 999px;
  background: var(--dg-fondo-suave);
  color: var(--dg-texto);
  font-size: 0.85rem;
  font-weight: 600;
  cursor: help;
}

/* En la vista del administrador, el texto «Finalizado» acompaña al verde de la fila. */
.caso-item--finalizado .caso-item__estado-fijo {
  border-color: var(--dg-exito-borde);
  background: var(--dg-exito-fondo);
  color: var(--dg-exito);
}

/* En celular, las acciones bajan a su propia línea, alineadas con los datos. */
@media (max-width: 599px) {
  .caso-item__acciones {
    flex: 1 1 100%;
    justify-content: flex-start;
    padding-left: 48px;
  }

  /* Sin estrella (admin, auxiliar o caso de solo estado) no hay nada con qué alinear. */
  .caso-item--solo-lectura .caso-item__acciones {
    padding-left: 0;
  }

  .caso-item--sin-estrella .caso-item__acciones {
    padding-left: 0;
  }

  /* El estado ocupa su renglón y «Ver» y «Editar» comparten el siguiente: la tarjeta se acorta. */
  .caso-item__estado {
    flex: 1 1 100%;
    width: auto;
  }
}
</style>
