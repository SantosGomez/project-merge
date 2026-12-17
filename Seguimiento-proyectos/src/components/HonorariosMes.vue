<template>
  <div class="honorarios-mes">
    <!-- Celular, tableta y laptops angostas: una tarjeta por fila, en vez de la tabla ancha. -->
    <div v-if="usaTarjetas" class="honorarios-mes__tarjetas">
      <q-card
        v-for="fila in filas"
        :key="fila.id"
        flat
        bordered
        class="honorarios-mes__tarjeta"
        :class="{ 'honorarios-mes__tarjeta--resaltada': esResaltada(fila) }"
      >
        <q-card-section>
          <div class="honorarios-mes__tarjeta-cabecera">
            <div class="honorarios-mes__tarjeta-titulo">
              <div class="honorarios-mes__cliente">{{ clienteDeFila(fila) }}</div>
              <div class="honorarios-mes__concepto">{{ fila.concepto }}</div>
            </div>
            <div class="honorarios-mes__cifra honorarios-mes__total">
              {{ formatearMonto(fila.honorarios_total) }}
            </div>
          </div>
          <div class="honorarios-mes__linea">
            <q-icon name="person" size="18px" aria-hidden="true" />
            <span>Encargado: {{ encargadoDeFila(fila, session.id) }}</span>
          </div>
          <div v-if="fila.caso_id" class="honorarios-mes__linea">
            <q-icon name="link" size="18px" aria-hidden="true" />
            <span>Caso: {{ fila.caso_descripcion }}</span>
          </div>
          <div class="honorarios-mes__linea">
            <q-icon name="date_range" size="18px" aria-hidden="true" />
            <span
              >Inicio: {{ fechaDeTrabajo(fila.fecha_inicio) }} · Fin:
              {{ fechaDeTrabajo(fila.fecha_fin) }}</span
            >
          </div>
          <p v-if="fila.comentarios" class="honorarios-mes__comentarios">
            {{ fila.comentarios }}
          </p>
          <dl class="honorarios-mes__reparto">
            <div>
              <dt>Participación del encargado</dt>
              <dd class="honorarios-mes__cifra">
                {{ formatearPorcentaje(fila.pct_encargado) }}
                <span class="honorarios-mes__secundario">{{
                  formatearMonto(fila.participacion_encargado)
                }}</span>
              </dd>
            </div>
            <div>
              <dt>Participación del equipo</dt>
              <dd class="honorarios-mes__cifra">
                {{ formatearPorcentaje(fila.pct_equipo) }}
                <span class="honorarios-mes__secundario">{{
                  formatearMonto(fila.participacion_equipo)
                }}</span>
              </dd>
            </div>
            <div>
              <dt>Participación de Alex</dt>
              <dd class="honorarios-mes__cifra">
                {{ formatearPorcentaje(fila.pct_alex) }}
                <span class="honorarios-mes__secundario">{{
                  formatearMonto(fila.participacion_alex)
                }}</span>
              </dd>
            </div>
            <div>
              <dt>Participación de otros</dt>
              <dd class="honorarios-mes__cifra">
                {{ formatearPorcentaje(fila.pct_otros) }}
                <span class="honorarios-mes__secundario">{{
                  formatearMonto(fila.participacion_otros)
                }}</span>
              </dd>
            </div>
            <div>
              <dt>Tiempo</dt>
              <dd class="honorarios-mes__cifra">{{ formatearTiempo(fila.minutos_trabajo) }}</dd>
            </div>
          </dl>
          <q-chip
            dense
            square
            :icon="chipDeCobro(fila).icon"
            :color="chipDeCobro(fila).color"
            :text-color="chipDeCobro(fila).textColor"
          >
            {{ chipDeCobro(fila).etiqueta }}
          </q-chip>
          <div v-for="linea in lineasDeCobro(fila)" :key="linea" class="honorarios-mes__fecha">
            {{ linea }}
          </div>
          <q-chip
            dense
            square
            :icon="fila.factura ? 'receipt_long' : 'block'"
            :color="fila.factura ? 'dg-info-fondo' : 'dg-neutro-fondo'"
            :text-color="fila.factura ? 'dg-info-texto' : 'dg-texto-secundario'"
          >
            {{ etiquetaFactura(fila.factura) }}
          </q-chip>
        </q-card-section>
        <q-card-actions v-if="veTodo" align="right">
          <q-btn
            flat
            no-caps
            icon="visibility"
            label="Ver detalle"
            :aria-label="textoAccion('Ver detalle', fila)"
            class="accion-tonal accion-tonal--info control-touch boton-presionable"
            @click="emit('ver', fila)"
          >
          </q-btn>
          <q-btn
            flat
            no-caps
            icon="edit"
            label="Editar"
            :aria-label="textoAccion('Editar', fila)"
            class="accion-tonal accion-tonal--info control-touch boton-presionable"
            @click="emit('editar', fila)"
          >
          </q-btn>
          <q-btn
            v-if="admiteGestionarCobros(session)"
            flat
            no-caps
            icon="check_circle"
            :label="etiquetaAccionDeCobro(fila)"
            :aria-label="textoAccion(etiquetaAccionDeCobro(fila), fila)"
            class="accion-tonal accion-tonal--exito control-touch boton-presionable"
            @click="emit('cobrar', fila)"
          >
          </q-btn>
          <q-btn
            v-if="veTodo"
            flat
            no-caps
            icon="delete"
            label="Borrar"
            :aria-label="textoAccion('Borrar', fila)"
            class="accion-tonal accion-tonal--error control-touch boton-presionable"
            @click="emit('borrar', fila)"
          >
            <q-tooltip :delay="500">Borra esta fila de honorarios. No se puede deshacer.</q-tooltip>
          </q-btn>
        </q-card-actions>
      </q-card>

      <q-card flat bordered class="honorarios-mes__totales-tarjeta">
        <q-card-section>
          <div class="honorarios-mes__totales-titulo">{{ tituloTotales }}</div>
          <dl class="honorarios-mes__reparto">
            <div>
              <dt>Honorario total + IVA</dt>
              <dd class="honorarios-mes__cifra">
                {{ formatearMonto(totales?.honorarios_total) }}
              </dd>
            </div>
            <div>
              <dt>Participación del encargado</dt>
              <dd class="honorarios-mes__cifra">
                {{ formatearPorcentaje(porcentajeTotal('encargado')) }}
                <span class="honorarios-mes__secundario">{{
                  formatearMonto(totales?.participacion_encargado)
                }}</span>
              </dd>
            </div>
            <div>
              <dt>Participación del equipo</dt>
              <dd class="honorarios-mes__cifra">
                {{ formatearPorcentaje(porcentajeTotal('equipo')) }}
                <span class="honorarios-mes__secundario">{{
                  formatearMonto(totales?.participacion_equipo)
                }}</span>
              </dd>
            </div>
            <div>
              <dt>Participación de Alex</dt>
              <dd class="honorarios-mes__cifra">
                {{ formatearPorcentaje(porcentajeTotal('alex')) }}
                <span class="honorarios-mes__secundario">{{
                  formatearMonto(totales?.participacion_alex)
                }}</span>
              </dd>
            </div>
            <div>
              <dt>Participación de otros</dt>
              <dd class="honorarios-mes__cifra">
                {{ formatearPorcentaje(porcentajeTotal('otros')) }}
                <span class="honorarios-mes__secundario">{{
                  formatearMonto(totales?.participacion_otros)
                }}</span>
              </dd>
            </div>
            <div>
              <dt>Tiempo</dt>
              <dd class="honorarios-mes__cifra">
                {{ formatearTiempo(totales?.minutos_trabajo) }}
              </dd>
            </div>
          </dl>
        </q-card-section>
      </q-card>
    </div>

    <!-- Escritorio: tabla con la fila de totales del mes al final. -->
    <q-table
      v-else
      class="honorarios-mes__tabla"
      flat
      bordered
      :aria-label="`Honorarios de ${nombreDelMes}`"
      :rows="filas"
      :columns="columnas"
      row-key="id"
      :table-row-class-fn="(fila) => (esResaltada(fila) ? 'honorarios-mes__fila--resaltada' : '')"
      hide-pagination
      :pagination="{ rowsPerPage: 0 }"
      no-data-label="Sin honorarios"
      no-results-label="Sin honorarios"
    >
      <template #body-cell-encargado="props">
        <q-td :props="props" class="honorarios-mes__celda-encargado">
          <div class="honorarios-mes__recorte">
            {{ encargadoDeFila(props.row, session.id) }}
            <q-tooltip :delay="500">{{ encargadoDeFila(props.row, session.id) }}</q-tooltip>
          </div>
        </q-td>
      </template>

      <template #body-cell-cliente="props">
        <q-td :props="props" class="honorarios-mes__celda-cliente">
          <div class="honorarios-mes__cliente honorarios-mes__recorte">
            {{ clienteDeFila(props.row) }}
            <tooltip-recortado :retraso="500">{{ clienteDeFila(props.row) }}</tooltip-recortado>
          </div>
        </q-td>
      </template>

      <template #body-cell-concepto="props">
        <q-td :props="props" class="honorarios-mes__celda-concepto">
          <div class="honorarios-mes__concepto honorarios-mes__recorte">
            {{ props.row.concepto }}
            <tooltip-recortado :retraso="500">{{ props.row.concepto }}</tooltip-recortado>
          </div>
          <div v-if="props.row.caso_id" class="honorarios-mes__linea">
            <q-icon name="link" size="16px" aria-hidden="true" />
            <span class="honorarios-mes__recorte"
              >Caso: {{ props.row.caso_descripcion }}
              <q-tooltip :delay="500">Caso: {{ props.row.caso_descripcion }}</q-tooltip></span
            >
          </div>
          <div v-if="props.row.comentarios" class="honorarios-mes__linea">
            <q-icon name="notes" size="16px" aria-hidden="true" />
            <span class="honorarios-mes__recorte"
              >{{ props.row.comentarios }}
              <tooltip-recortado :retraso="500">{{
                props.row.comentarios
              }}</tooltip-recortado></span
            >
          </div>
        </q-td>
      </template>

      <template #body-cell-part_encargado="props">
        <q-td :props="props">
          <div class="honorarios-mes__cifra">
            {{ formatearPorcentaje(props.row.pct_encargado) }}
          </div>
          <div class="honorarios-mes__secundario">
            {{ formatearMonto(props.row.participacion_encargado) }}
          </div>
        </q-td>
      </template>

      <template #body-cell-part_equipo="props">
        <q-td :props="props">
          <div class="honorarios-mes__cifra">
            {{ formatearPorcentaje(props.row.pct_equipo) }}
          </div>
          <div class="honorarios-mes__secundario">
            {{ formatearMonto(props.row.participacion_equipo) }}
          </div>
        </q-td>
      </template>

      <template #body-cell-part_alex="props">
        <q-td :props="props">
          <div class="honorarios-mes__cifra">
            {{ formatearPorcentaje(props.row.pct_alex) }}
          </div>
          <div class="honorarios-mes__secundario">
            {{ formatearMonto(props.row.participacion_alex) }}
          </div>
        </q-td>
      </template>

      <template #body-cell-part_otros="props">
        <q-td :props="props">
          <div class="honorarios-mes__cifra">
            {{ formatearPorcentaje(props.row.pct_otros) }}
          </div>
          <div class="honorarios-mes__secundario">
            {{ formatearMonto(props.row.participacion_otros) }}
          </div>
        </q-td>
      </template>

      <template #body-cell-periodo="props">
        <q-td :props="props" class="honorarios-mes__celda-periodo">
          <div class="honorarios-mes__fecha">
            Inicio {{ fechaCorta(fechaDeTrabajo(props.row.fecha_inicio)) }}
          </div>
          <div class="honorarios-mes__fecha">
            Fin {{ fechaCorta(fechaDeTrabajo(props.row.fecha_fin)) }}
          </div>
          <q-tooltip :delay="500"
            >Inicio {{ fechaDeTrabajo(props.row.fecha_inicio) }} · Fin
            {{ fechaDeTrabajo(props.row.fecha_fin) }}</q-tooltip
          >
        </q-td>
      </template>

      <template #body-cell-cobro="props">
        <q-td :props="props">
          <div class="honorarios-mes__chips-cobro">
            <q-chip
              dense
              square
              class="honorarios-mes__chip-cobro"
              :icon="chipDeCobro(props.row).icon"
              :color="chipDeCobro(props.row).color"
              :text-color="chipDeCobro(props.row).textColor"
            >
              {{ chipDeCobro(props.row).etiqueta }}
            </q-chip>
            <div
              v-for="linea in lineasDeCobro(props.row)"
              :key="linea"
              class="honorarios-mes__fecha"
            >
              {{ linea }}
            </div>
            <q-chip
              dense
              square
              class="honorarios-mes__chip-cobro"
              :icon="props.row.factura ? 'receipt_long' : 'block'"
              :color="props.row.factura ? 'dg-info-fondo' : 'dg-neutro-fondo'"
              :text-color="props.row.factura ? 'dg-info-texto' : 'dg-texto-secundario'"
            >
              {{ etiquetaFactura(props.row.factura) }}
            </q-chip>
          </div>
        </q-td>
      </template>

      <template #body-cell-acciones="props">
        <q-td :props="props" auto-width>
          <div class="honorarios-mes__acciones">
            <q-btn
              v-if="veTodo"
              flat
              round
              dense
              size="sm"
              icon="visibility"
              :aria-label="textoAccion('Ver detalle', props.row)"
              class="honorarios-mes__accion--ver accion-tonal accion-tonal--info boton-presionable"
              @click="emit('ver', props.row)"
            >
              <q-tooltip :delay="500">Ver detalle</q-tooltip>
            </q-btn>
            <q-btn
              v-if="admiteGestionarCobros(session)"
              flat
              round
              dense
              size="sm"
              icon="check_circle"
              :aria-label="textoAccion(etiquetaAccionDeCobro(props.row), props.row)"
              class="honorarios-mes__accion--cobros accion-tonal accion-tonal--exito boton-presionable"
              @click="emit('cobrar', props.row)"
            >
              <q-tooltip :delay="500">Registra, corrige o quita los cobros de esta fila.</q-tooltip>
            </q-btn>
            <q-btn
              v-if="veTodo"
              flat
              round
              dense
              size="sm"
              icon="edit"
              :aria-label="textoAccion('Editar', props.row)"
              class="honorarios-mes__accion--editar accion-tonal accion-tonal--info boton-presionable"
              @click="emit('editar', props.row)"
            >
              <q-tooltip :delay="500">Cambia los datos de esta fila de honorarios.</q-tooltip>
            </q-btn>
            <q-btn
              v-if="veTodo"
              flat
              round
              dense
              size="sm"
              icon="delete"
              :aria-label="textoAccion('Borrar', props.row)"
              class="honorarios-mes__accion--borrar accion-tonal accion-tonal--error boton-presionable"
              @click="emit('borrar', props.row)"
            >
              <q-tooltip :delay="500">Borra la fila. No se puede deshacer.</q-tooltip>
            </q-btn>
          </div>
        </q-td>
      </template>

      <template #bottom-row>
        <q-tr v-if="filas.length > 0" class="honorarios-mes__totales">
          <q-td colspan="3" class="text-weight-bold">{{ tituloTotales }}</q-td>
          <q-td class="text-right honorarios-mes__cifra">{{
            formatearMonto(totales?.honorarios_total)
          }}</q-td>
          <q-td class="text-right honorarios-mes__cifra">
            {{ formatearPorcentaje(porcentajeTotal('encargado')) }}
            <div class="honorarios-mes__secundario">
              {{ formatearMonto(totales?.participacion_encargado) }}
            </div>
          </q-td>
          <q-td class="text-right honorarios-mes__cifra">
            {{ formatearPorcentaje(porcentajeTotal('equipo')) }}
            <div class="honorarios-mes__secundario">
              {{ formatearMonto(totales?.participacion_equipo) }}
            </div>
          </q-td>
          <q-td class="text-right honorarios-mes__cifra">
            {{ formatearPorcentaje(porcentajeTotal('alex')) }}
            <div class="honorarios-mes__secundario">
              {{ formatearMonto(totales?.participacion_alex) }}
            </div>
          </q-td>
          <q-td class="text-right honorarios-mes__cifra">
            {{ formatearPorcentaje(porcentajeTotal('otros')) }}
            <div class="honorarios-mes__secundario">
              {{ formatearMonto(totales?.participacion_otros) }}
            </div>
          </q-td>
          <q-td class="text-right honorarios-mes__cifra">{{
            formatearTiempo(totales?.minutos_trabajo)
          }}</q-td>
          <q-td />
          <q-td />
          <q-td />
        </q-tr>
      </template>
    </q-table>
  </div>
</template>

<script setup>
import TooltipRecortado from './TooltipRecortado.vue'
import { computed } from 'vue'

import { useSessionStore } from '../stores/session.js'
import {
  admiteGestionarCobros,
  clienteDeFila,
  encargadoDeFila,
  chipDeCobro,
  etiquetaFactura,
  fechaCorta,
  fechaDeTrabajo,
  lineasDeCobro,
  etiquetaAccionDeCobro,
  formatearMonto,
  formatearPorcentaje,
  formatearTiempo,
  porcentajeDeTotal,
} from '../utils/honorarios.js'
import { nivelEn } from '../utils/permisos.js'

/*
 * Contenido de un mes de «Honorarios» (66f): tabla en escritorio o tarjetas en pantallas angostas, con las
 * acciones de la fila y los totales del mes. No guarda nada: avisa a la página con `ver`, `editar`, `cobrar` y `borrar`.
 */

const props = defineProps({
  /** Filas visibles del mes (ya filtradas). */
  filas: { type: Array, required: true },
  /** Totales de esas filas, con la forma del servidor. */
  totales: { type: Object, default: null },
  tituloTotales: { type: String, required: true },
  /** «Junio 2026», para el nombre accesible de la tabla. */
  nombreDelMes: { type: String, required: true },
  usaTarjetas: { type: Boolean, default: false },
  /** Id de la fila que se acaba de guardar o cobrar: se resalta un momento (85). */
  idResaltado: { type: [Number, String], default: null },
})

/** Porcentaje real de una participación dentro del total del mes (null con total en 0: se muestra un guion). */
const porcentajeTotal = (campo) =>
  porcentajeDeTotal(props.totales?.[`participacion_${campo}`], props.totales?.honorarios_total)

const esResaltada = (fila) =>
  props.idResaltado !== null && String(fila.id) === String(props.idResaltado)

const emit = defineEmits(['ver', 'editar', 'cobrar', 'borrar'])

const session = useSessionStore()
const veTodo = computed(() => nivelEn(session, 'seguimiento', 'honorarios') === 'edicion')

const textoAccion = (accion, fila) => `${accion}: ${clienteDeFila(fila)}, ${fila.concepto}`

const columnas = [
  { name: 'encargado', label: 'Encargado', align: 'left', field: 'encargado_nombre' },
  { name: 'cliente', label: 'Cliente', align: 'left', field: 'cliente_nombre' },
  { name: 'concepto', label: 'Concepto', align: 'left', field: 'concepto' },
  {
    name: 'total',
    label: 'Honorario total + IVA',
    align: 'right',
    headerClasses: 'honorarios-mes__encabezado-total',
    field: (f) => formatearMonto(f.honorarios_total),
    classes: 'honorarios-mes__cifra',
  },
  {
    name: 'part_encargado',
    label: 'Part. encargado',
    align: 'right',
    field: (f) => formatearMonto(f.participacion_encargado),
    classes: 'honorarios-mes__cifra',
  },
  {
    name: 'part_equipo',
    label: 'Part. equipo',
    align: 'right',
    field: (f) => formatearMonto(f.participacion_equipo),
    classes: 'honorarios-mes__cifra',
  },
  {
    name: 'part_alex',
    label: 'Part. Alex',
    align: 'right',
    field: (f) => formatearMonto(f.participacion_alex),
    classes: 'honorarios-mes__cifra',
  },
  {
    name: 'part_otros',
    label: 'Part. otros',
    align: 'right',
    field: (f) => formatearMonto(f.participacion_otros),
    classes: 'honorarios-mes__cifra',
  },
  {
    name: 'tiempo',
    label: 'Tiempo',
    align: 'right',
    field: (f) => formatearTiempo(f.minutos_trabajo),
    classes: 'honorarios-mes__cifra',
  },
  { name: 'periodo', label: 'Periodo', align: 'left', field: 'fecha_inicio' },
  { name: 'cobro', label: 'Cobro', align: 'left', field: 'cobrado' },
  // «Editar»: quien entra a la vista siempre tiene nivel edicion (107).
  { name: 'acciones', label: 'Acciones', align: 'center', field: 'id' },
]
</script>

<style scoped>
.honorarios-mes {
  padding: 12px;
}

/* Matriz 2×2: cada acción tiene su celda fija; si una no aplica, su celda queda vacía y las demás no se mueven. */
.honorarios-mes__acciones {
  display: grid;
  grid-template-columns: repeat(2, 32px);
  grid-template-areas:
    'ver cobros'
    'editar borrar';
  gap: 2px;
  justify-content: center;
}

.honorarios-mes__acciones .q-btn {
  width: 32px;
  height: 32px;
  min-width: 0;
  min-height: 0;
  padding: 0;
}

.honorarios-mes__accion--ver {
  grid-area: ver;
}

.honorarios-mes__accion--cobros {
  grid-area: cobros;
}

.honorarios-mes__accion--editar {
  grid-area: editar;
}

.honorarios-mes__accion--borrar {
  grid-area: borrar;
}

/* Monto bajo el porcentaje de cada participación: texto secundario y pequeño. */
.honorarios-mes__secundario {
  display: block;
  font-size: 0.75rem;
  font-weight: 400;
  color: var(--dg-texto-tenue);
}

/* Fechas del trabajo en dos líneas pequeñas, sin ensanchar la columna. */
.honorarios-mes__fecha {
  font-size: 0.75rem;
  white-space: nowrap;
  color: var(--dg-texto-secundario);
}

/* Comentarios completos en las tarjetas: se parten en varias líneas y, si son largos, hacen scroll interno. */
.honorarios-mes__comentarios {
  max-height: 120px;
  margin: 8px 0 0;
  overflow-y: auto;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
  color: var(--dg-texto-secundario);
  font-size: 0.875rem;
}

.honorarios-mes__cliente {
  font-weight: 700;
  color: var(--dg-texto);
}

.honorarios-mes__concepto {
  color: var(--dg-texto-secundario);
}

.honorarios-mes__linea {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 4px;
  color: var(--dg-texto-tenue);
  font-size: 0.875rem;
}

.honorarios-mes__celda-cliente {
  max-width: 118px;
}

.honorarios-mes__celda-concepto {
  max-width: 100px;
}

.honorarios-mes__celda-encargado {
  max-width: 96px;
}

/* Texto largo en una sola línea con «…»; el texto completo sale en el tooltip. */
.honorarios-mes__recorte {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.honorarios-mes__celda-cliente .honorarios-mes__recorte {
  max-width: 110px;
}

.honorarios-mes__celda-concepto .honorarios-mes__recorte {
  max-width: 92px;
}

.honorarios-mes__celda-encargado .honorarios-mes__recorte {
  max-width: 88px;
}

/* Dentro de la línea flex, sin esto el texto no se encoge y no se recorta. */
.honorarios-mes__linea .honorarios-mes__recorte {
  min-width: 0;
}

/* Cobro y factura se apilan: lado a lado ensanchaban la columna y la tabla desbordaba. */
.honorarios-mes__chips-cobro {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
}

/* La etiqueta del cobro puede ir en dos líneas, en vez de ensanchar la columna. */
.honorarios-mes__chip-cobro {
  height: auto;
  min-height: 24px;
  max-width: 96px;
}

.honorarios-mes__chip-cobro :deep(.q-chip__content) {
  white-space: normal;
}

.honorarios-mes__tabla {
  background: var(--dg-superficie);
}

/* Celdas y encabezados compactos (112): las doce columnas caben desde 1280 px de ventana. */
.honorarios-mes__tabla :deep(th) {
  padding-left: 4px;
  padding-right: 4px;
  font-size: 0.75rem;
  line-height: 1.2;
  white-space: normal;
}

/* «Honorario total + IVA» parte en dos líneas para no ensanchar la columna. */
.honorarios-mes__tabla :deep(th.honorarios-mes__encabezado-total) {
  white-space: normal;
}

.honorarios-mes__tabla :deep(td) {
  padding-left: 4px;
  padding-right: 4px;
  font-size: 0.8125rem;
}

/* Montos un punto más chicos: «$9,999,999.00» es lo más ancho de la fila. */
.honorarios-mes__tabla :deep(.honorarios-mes__cifra) {
  font-size: 0.75rem;
}

.honorarios-mes__totales td {
  background: var(--dg-fondo-suave);
  color: var(--dg-texto);
  font-weight: 700;
}

.honorarios-mes__tarjetas {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.honorarios-mes__tarjeta,
.honorarios-mes__totales-tarjeta {
  background: var(--dg-superficie);
  border-color: var(--dg-borde);
  border-radius: 12px;
}

.honorarios-mes__totales-tarjeta {
  background: var(--dg-fondo-suave);
}

/* Resaltado de la fila cambiada (85): entra rápido y se desvanece al quitarse la clase. */
.honorarios-mes__tarjeta {
  transition: background-color 1200ms var(--dg-curva-salida);
}

.honorarios-mes__tarjeta--resaltada {
  background: var(--dg-info-fondo);
  transition-duration: 150ms;
}

.honorarios-mes__tabla :deep(tbody tr td) {
  transition: background-color 1200ms var(--dg-curva-salida);
}

.honorarios-mes__tabla :deep(tr.honorarios-mes__fila--resaltada td) {
  background: var(--dg-info-fondo);
  transition-duration: 150ms;
}

.honorarios-mes__tarjeta-cabecera {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.honorarios-mes__tarjeta-titulo {
  min-width: 0;
  overflow-wrap: anywhere;
}

.honorarios-mes__total {
  flex-shrink: 0;
  font-weight: 700;
  color: var(--dg-texto);
}

.honorarios-mes__totales-titulo {
  margin-bottom: 8px;
  font-weight: 700;
  color: var(--dg-texto);
}

.honorarios-mes__reparto {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 12px;
  margin: 12px 0 8px;
}

.honorarios-mes__reparto dt {
  font-size: 0.8125rem;
  color: var(--dg-texto-tenue);
}

.honorarios-mes__reparto dd {
  margin: 0;
  font-weight: 600;
  color: var(--dg-texto);
}
</style>
