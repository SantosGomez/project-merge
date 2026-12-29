<template>
  <q-page class="cumplimientos-page">
    <p ref="inicio" class="cumplimientos-page__lead" tabindex="-1">
      Controla mes a mes las obligaciones fiscales de tus clientes.
      <template v-if="puedeEditar">Toca una obligación para capturar su estado.</template>
      <template v-else>Solo puedes consultar el estado de cada obligación.</template>
    </p>

    <div class="cumplimientos-page__barra-superior">
      <div class="selector-pildora" role="group" aria-label="Elegir el mes">
        <q-btn
          flat
          round
          dense
          color="primary"
          icon="chevron_left"
          aria-label="Mes anterior"
          class="control-touch boton-presionable"
          @click="irAPeriodo(desplazarPeriodo(periodo, -1))"
        />
        <span class="cumplimientos-page__mes" aria-live="polite">
          {{ nombreDelMes }}
          <span class="cumplimientos-page__entrega">Se entrega en {{ mesDeEntrega }}</span>
        </span>
        <q-btn
          flat
          round
          dense
          color="primary"
          icon="chevron_right"
          aria-label="Mes siguiente"
          class="control-touch boton-presionable"
          @click="irAPeriodo(desplazarPeriodo(periodo, 1))"
        />
      </div>

      <q-btn
        v-if="periodo !== mesDeTrabajo()"
        flat
        no-caps
        label="Mes por entregar"
        class="boton-tonal control-touch boton-presionable"
        @click="irAPeriodo(mesDeTrabajo())"
      />

      <!-- Solo el administrador ve todos los clientes: a él le sirve ver la cartera de un contador. -->
      <div v-if="veTodos" class="cumplimientos-page__filtro">
        <label for="cumplimientos-filtro-contador" class="sr-only">Contador</label>
        <q-select
          :model-value="filtroContador"
          for="cumplimientos-filtro-contador"
          :options="opcionesContador"
          outlined
          dense
          options-dense
          emit-value
          map-options
          prefix="Contador:"
          dropdown-icon="expand_more"
          :hide-dropdown-icon="filtroContador !== 'todos'"
          popup-content-class="menu-seleccion-custom"
          transition-show="jump-down"
          transition-hide="jump-up"
          :transition-duration="180"
          class="filtro-pildora"
          :class="{ 'filtro-pildora--activo': filtroContador !== 'todos' }"
          @update:model-value="alElegirContador"
        >
          <template #prepend><q-icon name="person_search" /></template>
          <template #append>
            <q-btn
              v-if="filtroContador !== 'todos'"
              flat
              round
              dense
              icon="close"
              aria-label="Quitar el filtro de contador"
              class="filtro-pildora__quitar control-touch boton-presionable"
              @click.stop.prevent="alElegirContador('todos')"
              @mousedown.stop
              @touchstart.stop
            />
          </template>
        </q-select>
      </div>

      <div class="cumplimientos-page__orden">
        <q-select
          :model-value="orden"
          for="cumplimientos-orden"
          label="Ordenar por"
          :options="OPCIONES_ORDEN"
          outlined
          dense
          options-dense
          emit-value
          map-options
          dropdown-icon="expand_more"
          popup-content-class="menu-seleccion-custom"
          transition-show="jump-down"
          transition-hide="jump-up"
          :transition-duration="180"
          class="input-moderno"
          @update:model-value="alElegirOrden"
        />
      </div>

      <div class="cumplimientos-page__busqueda">
        <label for="cumplimientos-busqueda" class="sr-only">Buscar cliente</label>
        <q-input
          v-model="busqueda"
          for="cumplimientos-busqueda"
          type="search"
          outlined
          dense
          clearable
          debounce="350"
          placeholder="Buscar cliente por nombre o clave"
          class="input-moderno"
          @update:model-value="alBuscar"
        >
          <template #prepend><q-icon name="search" /></template>
        </q-input>
      </div>

      <q-btn
        flat
        no-caps
        icon="download"
        label="Exportar CSV"
        :loading="exportando"
        class="boton-tonal control-touch boton-presionable"
        @click="exportar"
      />

      <q-btn
        v-if="puedeEditar && !modoSeleccion"
        flat
        no-caps
        icon="checklist"
        label="Seleccionar"
        class="boton-tonal control-touch boton-presionable"
        @click="modoSeleccion = true"
      />
    </div>

    <CumplimientosMasivoBarra
      v-if="modoSeleccion"
      v-model="seleccion"
      :ids-pagina="idsPagina"
      :obligaciones="catalogoDelMes"
      :periodo="periodo"
      @aplicado="alAplicarMasivo"
      @cancelar="salirDeSeleccion"
    />

    <CumplimientosTotales
      :totales="totales"
      :activa="filtroSemaforo"
      @seleccionar="alSeleccionarTarjeta"
    />

    <div v-if="filtroSemaforo" class="cumplimientos-page__filtro-activo" role="status">
      <span>{{ textoFiltroSemaforo }}</span>
      <q-btn
        flat
        no-caps
        dense
        label="Quitar el filtro"
        class="boton-tonal control-touch boton-presionable"
        @click="alSeleccionarTarjeta(filtroSemaforo)"
      />
    </div>

    <!-- Recarga en silencio: la lista sigue a la vista y solo se ve una barra fina. -->
    <div class="cumplimientos-page__barra-carga">
      <q-linear-progress
        v-if="recargando"
        indeterminate
        color="primary"
        size="4px"
        role="status"
        aria-label="Actualizando cumplimientos…"
      />
    </div>

    <div :aria-busy="recargando ? 'true' : 'false'">
      <!-- Esqueleto con la forma de la lista; el texto se anuncia a los lectores de pantalla. -->
      <div v-if="cargando" class="cumplimientos-page__carga" role="status">
        <q-skeleton v-for="n in 4" :key="n" type="rect" height="64px" />
        <p class="cumplimientos-page__carga-texto">Cargando cumplimientos…</p>
      </div>

      <ErrorState v-else-if="errorCarga" :detail="mensajeError" @retry="cargar" />

      <template v-else>
        <!-- Escritorio: una fila por cliente y una columna por obligación. -->
        <q-table
          v-if="!usaTarjetas"
          :ref="hacerDeslizable"
          flat
          bordered
          :style="{ '--ancho-tabla': `${anchoTabla}px` }"
          :rows="clientes"
          :columns="columnas"
          row-key="id"
          :filter="hayFiltros ? 'activo' : ''"
          :filter-method="sinFiltroLocal"
          hide-pagination
          :pagination="{ rowsPerPage: 0 }"
          class="cumplimientos-page__tabla"
          :class="{ 'cumplimientos-page__tabla--con-seleccion': modoSeleccion }"
          :aria-label="`Cumplimientos de ${nombreDelMes}`"
          :no-data-label="textoVacio"
          :no-results-label="textoSinResultados"
        >
          <!-- Dos filas: la sección (Parte fiscal, Seguro social, Otros) y debajo sus obligaciones. -->
          <template #header="props">
            <q-tr>
              <q-th
                v-for="col in props.cols.filter((c) => ['seleccion', 'cliente'].includes(c.name))"
                :key="col.name"
                rowspan="2"
                scope="col"
                :class="`text-left cumplimientos-page__encabezado cumplimientos-page__celda--${col.name}`"
              >
                {{ col.label }}
              </q-th>
              <q-th
                v-for="seccion in secciones"
                :key="seccion.nombre"
                :colspan="seccion.obligaciones.length"
                scope="colgroup"
                class="cumplimientos-page__seccion cumplimientos-page__inicio-seccion"
              >
                <span class="cumplimientos-page__seccion-nombre">{{ seccion.nombre }}</span>
              </q-th>
              <q-th
                v-if="puedeEditar"
                rowspan="2"
                scope="col"
                class="text-left cumplimientos-page__encabezado cumplimientos-page__celda--acciones cumplimientos-page__inicio-seccion"
              >
                Acciones
              </q-th>
            </q-tr>
            <q-tr>
              <q-th
                v-for="obligacion in obligacionesEnOrden"
                :key="obligacion.id"
                scope="col"
                class="text-left cumplimientos-page__encabezado"
                :class="{
                  'cumplimientos-page__inicio-seccion': iniciosDeSeccion.has(obligacion.id),
                }"
              >
                <template v-if="obligacion.siglas">
                  <span aria-hidden="true">{{ obligacion.siglas }}</span>
                  <span class="sr-only">{{ obligacion.nombre }}</span>
                  <q-tooltip>{{ obligacion.nombre }}</q-tooltip>
                </template>
                <template v-else>{{ obligacion.nombre }}</template>
              </q-th>
            </q-tr>
          </template>

          <template #body="props">
            <q-tr :props="props">
              <q-td
                v-for="col in props.cols"
                :key="col.name"
                :props="props"
                :class="[
                  `cumplimientos-page__celda cumplimientos-page__celda--${['cliente', 'acciones', 'seleccion'].includes(col.name) ? col.name : 'obligacion'}`,
                  {
                    'cumplimientos-page__inicio-seccion':
                      col.name === 'acciones' || iniciosDeSeccion.has(col.obligacionId),
                  },
                ]"
              >
                <template v-if="col.name === 'seleccion'">
                  <q-checkbox
                    v-model="seleccion"
                    :val="props.row.id"
                    :aria-label="`Seleccionar a ${props.row.nombre}`"
                    class="control-touch"
                  />
                </template>
                <template v-else-if="col.name === 'cliente'">
                  <div class="cumplimientos-page__recorte">
                    {{ props.row.nombre }}
                    <TooltipRecortado>{{ props.row.nombre }}</TooltipRecortado>
                  </div>
                  <div v-if="props.row.clave" class="cumplimientos-page__clave">
                    Clave {{ props.row.clave }}
                  </div>
                  <div v-if="props.row.dictaminada" class="cumplimientos-page__clave">
                    Dictaminada
                  </div>
                  <div v-if="props.row.obligaciones.length === 0" class="cumplimientos-page__sin">
                    {{ textoSinObligaciones(props.row, periodo) }}
                  </div>
                </template>
                <template v-else-if="col.name === 'acciones'">
                  <q-btn
                    v-if="puedeEditar"
                    flat
                    dense
                    icon="tune"
                    :aria-label="`Elegir las obligaciones de ${props.row.nombre}`"
                    class="accion-tonal accion-tonal--info control-touch boton-presionable"
                    @click="abrirObligaciones(props.row)"
                  >
                    <q-tooltip>Elegir obligaciones</q-tooltip>
                  </q-btn>
                  <q-btn
                    v-if="puedeEditar"
                    flat
                    dense
                    icon="mail"
                    :aria-label="`Notificar por correo a ${props.row.nombre}`"
                    class="accion-tonal accion-tonal--info control-touch boton-presionable q-ml-xs"
                    @click="abrirNotificar(props.row)"
                  >
                    <q-tooltip>Notificar por correo</q-tooltip>
                  </q-btn>
                </template>
                <template v-else>
                  <CumplimientoChip
                    v-if="celdaDe(props.row, col.obligacionId)"
                    :celda="celdaDe(props.row, col.obligacionId)"
                    :nombre="col.label"
                    :editable="puedeEditar"
                    :resaltada="idResaltado === idDeCelda(props.row.id, col.obligacionId)"
                    @abrir="abrirCaptura(props.row, celdaDe(props.row, col.obligacionId))"
                  />
                  <template v-else>
                    <span aria-hidden="true" class="cumplimientos-page__vacia">—</span>
                    <span class="sr-only">No aplica a este cliente</span>
                  </template>
                </template>
              </q-td>
            </q-tr>
          </template>

          <template #no-data="{ message }">
            <div class="cumplimientos-page__sin-filas">
              <span role="status">{{ message }}</span>
              <q-btn
                v-if="hayFiltros"
                flat
                no-caps
                :label="quitarFiltrosEtiqueta"
                class="boton-tonal control-touch boton-presionable"
                @click="quitarFiltros"
              />
            </div>
          </template>
        </q-table>

        <!-- Celular y pantallas angostas: una tarjeta por cliente. -->
        <div v-else class="cumplimientos-page__tarjetas">
          <q-card v-if="clientes.length === 0" flat bordered class="cumplimientos-page__vacio">
            <q-card-section role="status">{{
              hayFiltros ? textoSinResultados : textoVacio
            }}</q-card-section>
            <q-card-actions v-if="hayFiltros" align="left">
              <q-btn
                flat
                no-caps
                :label="quitarFiltrosEtiqueta"
                class="boton-tonal control-touch boton-presionable"
                @click="quitarFiltros"
              />
            </q-card-actions>
          </q-card>

          <q-card
            v-for="cliente in clientes"
            :key="cliente.id"
            flat
            bordered
            class="cumplimientos-page__tarjeta"
          >
            <q-card-section>
              <q-checkbox
                v-if="modoSeleccion"
                v-model="seleccion"
                :val="cliente.id"
                :aria-label="`Seleccionar a ${cliente.nombre}`"
                label="Seleccionar"
                class="control-touch"
              />
              <h2 class="cumplimientos-page__tarjeta-titulo">{{ cliente.nombre }}</h2>
              <p v-if="cliente.clave" class="cumplimientos-page__clave">
                Clave {{ cliente.clave }}
              </p>
              <p v-if="cliente.dictaminada" class="cumplimientos-page__clave">Dictaminada</p>
              <p v-if="cliente.obligaciones.length === 0" class="cumplimientos-page__sin">
                {{ textoSinObligaciones(cliente, periodo) }}
              </p>
              <template v-else>
                <section
                  v-for="seccion in seccionesDeCliente(cliente)"
                  :key="seccion.nombre"
                  :aria-label="`${seccion.nombre} de ${cliente.nombre}`"
                >
                  <h3 class="cumplimientos-page__tarjeta-seccion">{{ seccion.nombre }}</h3>
                  <ul class="cumplimientos-page__lista-obligaciones">
                    <li v-for="celda in seccion.celdas" :key="celda.obligacion_id">
                      <span class="cumplimientos-page__obligacion-nombre">{{ celda.nombre }}</span>
                      <CumplimientoChip
                        :celda="celda"
                        :nombre="celda.nombre"
                        :editable="puedeEditar"
                        :resaltada="idResaltado === idDeCelda(cliente.id, celda.obligacion_id)"
                        @abrir="abrirCaptura(cliente, celda)"
                      />
                    </li>
                  </ul>
                </section>
              </template>
            </q-card-section>
            <q-card-actions v-if="puedeEditar" align="right">
              <q-btn
                flat
                no-caps
                icon="mail"
                label="Notificar"
                :aria-label="`Notificar por correo a ${cliente.nombre}`"
                class="accion-tonal accion-tonal--info control-touch boton-presionable"
                @click="abrirNotificar(cliente)"
              />
              <q-btn
                flat
                no-caps
                icon="tune"
                label="Obligaciones"
                :aria-label="`Elegir las obligaciones de ${cliente.nombre}`"
                class="accion-tonal accion-tonal--info control-touch boton-presionable"
                @click="abrirObligaciones(cliente)"
              />
            </q-card-actions>
          </q-card>
        </div>

        <div v-if="total > 0" class="cumplimientos-page__pie">
          <p class="cumplimientos-page__conteo" role="status">{{ textoConteo }}</p>
          <q-pagination
            v-if="totalPaginas > 1"
            v-model="pagina"
            :max="totalPaginas"
            :max-pages="5"
            direction-links
            color="primary"
            aria-label="Páginas de clientes"
            @update:model-value="alCambiarPagina"
          />
        </div>
      </template>
    </div>

    <CumplimientoCeldaDialog
      v-model="capturaAbierta"
      :cliente="clienteEnCaptura"
      :celda="celdaEnCaptura"
      :periodo="periodo"
      @guardado="alGuardarCelda"
    />
    <ObligacionesClienteDialog
      v-model="obligacionesAbierto"
      :cliente="clienteEnObligaciones"
      @guardado="alGuardarObligaciones"
    />
    <NotificarClienteDialog
      v-model="notificarAbierto"
      :cliente="clienteANotificar"
      :periodo="periodo"
    />
  </q-page>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useQuasar } from 'quasar'
import { useRoute, useRouter } from 'vue-router'

import CumplimientoCeldaDialog from '../components/CumplimientoCeldaDialog.vue'
import CumplimientoChip from '../components/CumplimientoChip.vue'
import CumplimientosMasivoBarra from '../components/CumplimientosMasivoBarra.vue'
import CumplimientosTotales from '../components/CumplimientosTotales.vue'
import ErrorState from '../components/ErrorState.vue'
import NotificarClienteDialog from '../components/NotificarClienteDialog.vue'
import ObligacionesClienteDialog from '../components/ObligacionesClienteDialog.vue'
import TooltipRecortado from '../components/TooltipRecortado.vue'
import {
  descargarExportacion,
  obtenerContadores,
  obtenerObligaciones,
  obtenerTablero,
} from '../services/cumplimientosService.js'
import { nombreArchivoCsv } from '../utils/cumplimientosHistorial.js'
import { useSessionStore } from '../stores/session.js'
import { textoSinObligaciones } from '../utils/datosCliente.js'
import { mesDePeriodo } from '../utils/honorarios.js'
import { nivelEn } from '../utils/permisos.js'
import {
  agruparPorSeccion,
  desplazarPeriodo,
  mesDeTrabajo,
  obligacionesDelMes,
} from '../utils/semaforoCumplimiento.js'

/*
 * «Cumplimientos» (rebanada 104b): tablero mensual de obligaciones fiscales por cliente. Cada celda muestra el
 * estado y el semáforo de una obligación en el mes elegido; con nivel de edición se captura con un clic.
 * El alcance (todos los clientes, o solo la cartera) lo decide el backend.
 * Rebanada 104c: quien ve todos los clientes (administrador) tiene además el filtro «Contador».
 * Rebanada 117: todos ven las tarjetas de totales del mes de su propio alcance; pulsar «Vencidos» o «Vencen pronto»
 * deja solo los clientes con alguna obligación en ese estado.
 * Rebanada 123: edición masiva. Con nivel de edición, «Seleccionar» muestra una casilla por cliente y una barra para
 * marcar una obligación como presentada o pagada en todos los clientes marcados.
 * Rebanada 146: abre en el mes anterior (lo de noviembre se entrega en diciembre) y separa las obligaciones en secciones.
 * Rebanada 122: «Ordenar por» (nombre, o la fecha límite más cercana de lo que sigue abierto); se guarda en `?orden=`.
 */

const POR_PAGINA = 10
// Por debajo de este ancho se usan tarjetas en lugar de la tabla.
const ANCHO_MINIMO_TABLA = 1360
// Anchos de las columnas. Si las obligaciones no caben, la tabla se desliza de lado dentro de su recuadro (187).
const ANCHO_COLUMNA_OBLIGACION = 104
const ANCHO_COLUMNA_CLIENTE = 190
const ANCHO_COLUMNA_ACCIONES = 106
const ANCHO_COLUMNA_SELECCION = 88
const DURACION_RESALTADO_MS = 1500

const $q = useQuasar()
const route = useRoute()
const router = useRouter()
const session = useSessionStore()

// Solo el administrador ve todos los clientes; el backend aplica la misma regla a `contadorId` y a `totales`.
const veTodos = computed(() => session.esAdministrador)
const puedeEditar = computed(() => nivelEn(session, 'seguimiento', 'cumplimientos') === 'edicion')
const usaTarjetas = computed(() => $q.screen.width < ANCHO_MINIMO_TABLA)

// El aviso del mes anterior (119) abre esta pantalla con `?periodo=AAAA-MM`; si no es un mes válido se ignora.
const PERIODO_VALIDO = /^\d{4}-(0[1-9]|1[0-2])$/
const periodo = ref(PERIODO_VALIDO.test(route.query.periodo) ? route.query.periodo : mesDeTrabajo())
const nombreDelMes = computed(() => mesDePeriodo(periodo.value))
const mesDeEntrega = computed(() => mesDePeriodo(desplazarPeriodo(periodo.value, 1)).toLowerCase())

const busqueda = ref('')
// Texto que ya se aplicó a la lista (con la búsqueda a medio escribir no cambia nada).
const busquedaAplicada = ref('')
const pagina = ref(1)
const total = ref(0)
const clientes = ref([])
const catalogo = ref([])
const cargando = ref(true)
const recargando = ref(false)
const errorCarga = ref(null)

// Vista del administrador (104c).
const contadores = ref([])
const filtroContador = ref('todos')
// El aviso de «Mi resumen» (118) abre esta pantalla con `?semaforo=vencido` o `?semaforo=vence-pronto`.
const filtroSemaforo = ref(
  ['vencido', 'vence-pronto'].includes(route.query.semaforo) ? route.query.semaforo : null,
)
const totales = ref(null)

const OPCIONES_ORDEN = [
  { value: 'nombre', label: 'Nombre' },
  { value: 'fecha_limite', label: 'Fecha límite más cercana' },
]
// `?orden=` solo vale con uno de los dos valores; cualquier otro se ignora.
const orden = ref(
  ['nombre', 'fecha_limite'].includes(route.query.orden) ? route.query.orden : 'nombre',
)

const opcionesContador = computed(() => [
  { value: 'todos', label: 'Todos' },
  ...contadores.value.map((contador) => ({ value: contador.id, label: contador.nombre })),
])
const contadorIdActivo = computed(() =>
  veTodos.value && filtroContador.value !== 'todos' ? filtroContador.value : null,
)
const hayFiltros = computed(
  () =>
    busquedaAplicada.value !== '' ||
    filtroSemaforo.value !== null ||
    contadorIdActivo.value !== null,
)
const textoFiltroSemaforo = computed(() =>
  filtroSemaforo.value === 'vencido'
    ? 'Mostrando solo los clientes con alguna obligación vencida.'
    : 'Mostrando solo los clientes con alguna obligación que vence hoy o en los próximos 3 días.',
)
const quitarFiltrosEtiqueta = computed(() =>
  filtroSemaforo.value !== null || contadorIdActivo.value !== null
    ? 'Quitar los filtros'
    : 'Quitar la búsqueda',
)

const totalPaginas = computed(() => Math.max(1, Math.ceil(total.value / POR_PAGINA)))
const mensajeError = computed(() => errorCarga.value?.mensaje ?? 'los cumplimientos fiscales.')

const textoVacio = computed(() =>
  session.esAdministrador
    ? 'No hay clientes activos en el catálogo. Da de alta clientes en Ajustes para verlos aquí.'
    : 'No hay clientes en tu cartera. Cuando tengas clientes asignados, aparecerán aquí.',
)
const textoSinResultados = computed(() =>
  busquedaAplicada.value !== ''
    ? `No hay clientes que coincidan con «${busquedaAplicada.value}». Revisa el nombre o la clave.`
    : 'No hay clientes con esos filtros en este mes. Quita el filtro para ver todos.',
)

const textoConteo = computed(() => {
  const desde = (pagina.value - 1) * POR_PAGINA + 1
  const hasta = Math.min(pagina.value * POR_PAGINA, total.value)
  return total.value === 1 ? '1 cliente' : `Clientes ${desde} a ${hasta} de ${total.value}`
})

// La lista ya viene filtrada del servidor: la tabla no vuelve a filtrar, solo usa el filtro para su aviso de vacío.
const sinFiltroLocal = (filas) => filas

// Secciones de la tabla (146) y las obligaciones con las que empieza cada una, para dibujar su separación.
// Las anuales (148) solo aparecen en su mes.
const catalogoDelMes = computed(() => obligacionesDelMes(catalogo.value, periodo.value))
const secciones = computed(() => agruparPorSeccion(catalogoDelMes.value))
const obligacionesEnOrden = computed(() => secciones.value.flatMap((s) => s.obligaciones))
const iniciosDeSeccion = computed(() => new Set(secciones.value.map((s) => s.obligaciones[0].id)))
const seccionesDeCliente = (cliente) =>
  secciones.value
    .map(({ nombre, obligaciones }) => ({
      nombre,
      celdas: obligaciones.map((o) => celdaDe(cliente, o.id)).filter(Boolean),
    }))
    .filter(({ celdas }) => celdas.length > 0)

const columnas = computed(() => [
  ...(modoSeleccion.value
    ? [{ name: 'seleccion', label: 'Seleccionar', field: 'id', align: 'left' }]
    : []),
  { name: 'cliente', label: 'Cliente', field: 'nombre', align: 'left' },
  ...obligacionesEnOrden.value.map((obligacion) => ({
    name: `obligacion-${obligacion.id}`,
    label: obligacion.nombre,
    obligacionId: obligacion.id,
    align: 'left',
  })),
  ...(puedeEditar.value ? [{ name: 'acciones', label: 'Acciones', align: 'left' }] : []),
])

const anchoTabla = computed(
  () =>
    ANCHO_COLUMNA_CLIENTE +
    obligacionesEnOrden.value.length * ANCHO_COLUMNA_OBLIGACION +
    (puedeEditar.value ? ANCHO_COLUMNA_ACCIONES : 0) +
    (modoSeleccion.value ? ANCHO_COLUMNA_SELECCION : 0),
)
// El área que se desliza la crea Quasar: se le da foco para recorrerla con las flechas del teclado.
const hacerDeslizable = (tabla) => {
  const area = tabla?.$el.querySelector('.q-table__middle')
  area?.setAttribute('tabindex', '0')
  area?.setAttribute('role', 'region')
  area?.setAttribute('aria-label', 'Tabla de cumplimientos, se desliza de lado')
}

const celdaDe = (cliente, obligacionId) =>
  cliente.obligaciones.find((celda) => celda.obligacion_id === obligacionId) ?? null
const idDeCelda = (clienteId, obligacionId) => `${clienteId}-${obligacionId}`

// Edición masiva (123): los ids marcados se conservan al cambiar de página; cambiar de mes, de búsqueda o de filtro no
// los quita, y el backend omite a quien ya no corresponda.
const modoSeleccion = ref(false)
const seleccion = ref([])
const idsPagina = computed(() => clientes.value.map((cliente) => cliente.id))

const salirDeSeleccion = () => {
  seleccion.value = []
  modoSeleccion.value = false
}

const alAplicarMasivo = () => {
  seleccion.value = []
  modoSeleccion.value = false
  cargar({ enSilencio: true, mensajeFallo: MENSAJE_FALLO_TRAS_GUARDAR })
}

// Si el mes cambia mientras llega una respuesta, solo vale la de la última petición.
let ultimaPeticion = 0

/**
 * Lee el tablero del mes. Sin `enSilencio` se ve el esqueleto; con él la lista sigue a la vista y, si falla,
 * solo avisa cuando se da `mensajeFallo` (una relectura al volver a la pestaña no molesta a nadie).
 */
const cargar = async ({ enSilencio = false, mensajeFallo = null } = {}) => {
  const esta = ++ultimaPeticion
  if (enSilencio) {
    recargando.value = true
  } else {
    cargando.value = true
    recargando.value = false
    totales.value = null
  }
  errorCarga.value = null
  try {
    const [obligaciones, tablero] = await Promise.all([
      catalogo.value.length > 0 ? catalogo.value : obtenerObligaciones(),
      obtenerTablero({
        periodo: periodo.value,
        q: busquedaAplicada.value,
        pagina: pagina.value,
        limite: POR_PAGINA,
        contadorId: contadorIdActivo.value,
        semaforo: filtroSemaforo.value,
        orden: orden.value,
      }),
    ])
    if (esta !== ultimaPeticion) return
    catalogo.value = obligaciones
    clientes.value = tablero.clientes
    total.value = tablero.total
    totales.value = tablero.totales ?? null
    // Si la página pedida quedó vacía (por ejemplo, tras quitar clientes), se vuelve a la última que tiene.
    const ultima = Math.max(1, Math.ceil(tablero.total / POR_PAGINA))
    if (pagina.value > ultima) {
      pagina.value = ultima
      cargar({ enSilencio: true, mensajeFallo })
    }
  } catch (error) {
    if (esta !== ultimaPeticion) return
    if (enSilencio) {
      if (mensajeFallo) $q.notify({ type: 'warning', message: mensajeFallo })
      return
    }
    clientes.value = []
    total.value = 0
    totales.value = null
    errorCarga.value = error
  } finally {
    if (esta === ultimaPeticion) {
      cargando.value = false
      recargando.value = false
    }
  }
}

const MENSAJE_FALLO_LISTA =
  'No se pudo actualizar la lista de cumplimientos. Revisa tu conexión e intenta de nuevo.'
const MENSAJE_FALLO_TRAS_GUARDAR =
  'No se pudo actualizar el tablero. Tu cambio sí quedó guardado. Recarga la página para ver los cambios.'

// Al recargar o compartir el enlace se vuelve a lo que se ve. El mes por entregar no se escribe: cambia solo.
const actualizarUrl = () =>
  router.replace({
    query: {
      ...route.query,
      periodo: periodo.value === mesDeTrabajo() ? undefined : periodo.value,
      semaforo: filtroSemaforo.value ?? undefined,
      orden: orden.value === 'nombre' ? undefined : orden.value,
    },
  })

const irAPeriodo = (nuevo) => {
  periodo.value = nuevo
  actualizarUrl()
  pagina.value = 1
  cargar()
}

const alBuscar = () => {
  busquedaAplicada.value = (busqueda.value ?? '').trim()
  pagina.value = 1
  cargar({ enSilencio: true, mensajeFallo: MENSAJE_FALLO_LISTA })
}

// Quita la búsqueda y los filtros del administrador de una vez. El botón desaparece: el foco pasa al inicio de la vista.
const inicio = ref(null)
const quitarFiltros = () => {
  inicio.value?.focus({ preventScroll: true })
  busqueda.value = ''
  busquedaAplicada.value = ''
  filtroSemaforo.value = null
  filtroContador.value = 'todos'
  actualizarUrl()
  pagina.value = 1
  cargar({ enSilencio: true, mensajeFallo: MENSAJE_FALLO_LISTA })
}

const alElegirContador = (valor) => {
  filtroContador.value = valor ?? 'todos'
  pagina.value = 1
  cargar({ enSilencio: true, mensajeFallo: MENSAJE_FALLO_LISTA })
}

const alElegirOrden = (valor) => {
  orden.value = valor === 'fecha_limite' ? 'fecha_limite' : 'nombre'
  actualizarUrl()
  pagina.value = 1
  cargar({ enSilencio: true, mensajeFallo: MENSAJE_FALLO_LISTA })
}

// Pulsar la tarjeta que ya filtra quita el filtro.
const alSeleccionarTarjeta = (clave) => {
  filtroSemaforo.value = filtroSemaforo.value === clave ? null : clave
  actualizarUrl()
  pagina.value = 1
  cargar({ enSilencio: true, mensajeFallo: MENSAJE_FALLO_LISTA })
}

const alCambiarPagina = () => cargar({ enSilencio: true, mensajeFallo: MENSAJE_FALLO_LISTA })

// Exportar CSV (124): baja todas las filas del mes con la búsqueda y los filtros activos, no solo la página.
const exportando = ref(false)

const exportar = async () => {
  if (exportando.value) return
  exportando.value = true
  try {
    const archivo = await descargarExportacion({
      periodo: periodo.value,
      q: busquedaAplicada.value,
      contadorId: contadorIdActivo.value,
      semaforo: filtroSemaforo.value,
      orden: orden.value,
    })
    const enlace = document.createElement('a')
    const direccion = URL.createObjectURL(archivo)
    enlace.href = direccion
    enlace.download = nombreArchivoCsv(periodo.value)
    document.body.appendChild(enlace)
    enlace.click()
    enlace.remove()
    setTimeout(() => URL.revokeObjectURL(direccion), 1000)
    $q.notify({ type: 'positive', message: 'Se descargó el archivo CSV.' })
  } catch (error) {
    $q.notify({
      type: 'negative',
      message:
        error?.mensaje ?? 'No se pudo exportar el archivo. Revisa tu conexión e intenta de nuevo.',
    })
  } finally {
    exportando.value = false
  }
}

// Celda resaltada un momento tras guardarla.
const idResaltado = ref(null)
let temporizadorResaltado = null

const resaltarCelda = (id) => {
  clearTimeout(temporizadorResaltado)
  idResaltado.value = id
  temporizadorResaltado = setTimeout(() => {
    idResaltado.value = null
  }, DURACION_RESALTADO_MS)
}

// Captura de una celda.
const capturaAbierta = ref(false)
const clienteEnCaptura = ref(null)
const celdaEnCaptura = ref(null)

const abrirCaptura = (cliente, celda) => {
  if (!puedeEditar.value) return
  clienteEnCaptura.value = cliente
  celdaEnCaptura.value = celda
  capturaAbierta.value = true
}

const alGuardarCelda = ({ clienteId, celda }) => {
  $q.notify({ type: 'positive', message: 'Cumplimiento guardado.' })
  resaltarCelda(idDeCelda(clienteId, celda.obligacion_id))
  cargar({ enSilencio: true, mensajeFallo: MENSAJE_FALLO_TRAS_GUARDAR })
}

// Obligaciones que le aplican a un cliente.
const obligacionesAbierto = ref(false)
const clienteEnObligaciones = ref(null)

const abrirObligaciones = (cliente) => {
  if (!puedeEditar.value) return
  clienteEnObligaciones.value = cliente
  obligacionesAbierto.value = true
}

const alGuardarObligaciones = () => {
  $q.notify({ type: 'positive', message: 'Obligaciones guardadas.' })
  cargar({ enSilencio: true, mensajeFallo: MENSAJE_FALLO_TRAS_GUARDAR })
}

// Correo al cliente con sus obligaciones del mes (147).
const notificarAbierto = ref(false)
const clienteANotificar = ref(null)

const abrirNotificar = (cliente) => {
  clienteANotificar.value = cliente
  notificarAbierto.value = true
}

// Al volver a la pestaña se relee el mes sin esqueleto, por si cambió una fecha límite o el día.
const alCambiarVisibilidad = () => {
  if (document.visibilityState === 'visible' && !cargando.value) cargar({ enSilencio: true })
}

// La lista de contadores del filtro; si falla, el tablero sigue funcionando sin ese filtro.
const cargarContadores = async () => {
  try {
    contadores.value = await obtenerContadores()
  } catch {
    $q.notify({
      type: 'warning',
      message:
        'No se pudo cargar la lista de contadores. Recarga la página para filtrar por contador.',
    })
  }
}

onMounted(() => {
  document.addEventListener('visibilitychange', alCambiarVisibilidad)
  if (veTodos.value) cargarContadores()
  cargar()
})

onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', alCambiarVisibilidad)
  clearTimeout(temporizadorResaltado)
})
</script>

<style scoped>
.cumplimientos-page {
  padding: 16px;
}

.cumplimientos-page__lead {
  margin: 0 0 12px;
  color: var(--dg-texto-secundario);
}

.cumplimientos-page__barra-superior {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  margin-bottom: 8px;
}

.cumplimientos-page__mes {
  min-width: 128px;
  text-align: center;
  font-size: 1.05rem;
  font-weight: 700;
  color: var(--dg-texto);
}

.cumplimientos-page__entrega {
  display: block;
  color: var(--dg-texto-secundario);
  font-size: 0.75rem;
  font-weight: 500;
}

.cumplimientos-page__filtro {
  position: relative;
  flex: 0 1 auto;
  min-width: 0;
  max-width: 100%;
}

.cumplimientos-page__filtro-activo {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 12px;
  margin-bottom: 8px;
  color: var(--dg-texto-secundario);
}

.cumplimientos-page__orden {
  flex: 0 1 240px;
  min-width: 0;
  max-width: 100%;
}

.cumplimientos-page__busqueda {
  flex: 1 1 260px;
  min-width: 0;
  max-width: 420px;
}

.cumplimientos-page__barra-carga {
  height: 4px;
  margin-bottom: 8px;
}

.cumplimientos-page__carga {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.cumplimientos-page__carga-texto {
  margin: 0;
  color: var(--dg-texto-secundario);
}

.cumplimientos-page__tabla {
  background: var(--dg-superficie);
  border-color: var(--dg-borde);
  border-radius: 12px;
}

/* La tabla ocupa el ancho disponible y reparte las columnas; si no caben, se desliza dentro de su recuadro. */
.cumplimientos-page__tabla :deep(table) {
  width: 100%;
  min-width: var(--ancho-tabla);
  table-layout: fixed;
}

.cumplimientos-page__tabla :deep(.q-table__middle:focus-visible) {
  outline: 3px solid var(--dg-foco);
  outline-offset: -3px;
}

/* Al deslizar de lado, Seleccionar, Cliente y Acciones quedan a la vista, con fondo propio. */
.cumplimientos-page__tabla :deep(.cumplimientos-page__celda--seleccion),
.cumplimientos-page__tabla :deep(.cumplimientos-page__celda--cliente),
.cumplimientos-page__tabla :deep(.cumplimientos-page__celda--acciones) {
  position: sticky;
  z-index: 2;
  background: var(--dg-superficie);
}

.cumplimientos-page__tabla :deep(.cumplimientos-page__celda--seleccion),
.cumplimientos-page__tabla :deep(.cumplimientos-page__celda--cliente) {
  left: 0;
  /* Con el zoom de la pantalla, por la orilla se asomaba una raya de lo que pasa debajo. */
  box-shadow: -1px 0 0 var(--dg-superficie);
}

.cumplimientos-page__tabla--con-seleccion :deep(.cumplimientos-page__celda--cliente) {
  left: 88px;
}

.cumplimientos-page__tabla :deep(.cumplimientos-page__celda--acciones) {
  right: 0;
  box-shadow: 1px 0 0 var(--dg-superficie);
}

.cumplimientos-page__encabezado {
  /* Contiene el texto para lectores de pantalla: sin esto ensancharía la página. */
  position: relative;
  /* El mismo relleno lateral que las celdas: en febrero hay una columna más y las palabras largas se cortaban. */
  padding-inline: 6px;
  white-space: normal;
  font-size: 0.75rem;
  line-height: 1.2;
  vertical-align: bottom;
  overflow-wrap: anywhere;
}

.cumplimientos-page__seccion {
  padding-inline: 6px;
  text-align: left;
  font-size: 0.8125rem;
  font-weight: 700;
  color: var(--dg-texto);
}

/* El nombre de la sección acompaña al deslizar, junto a la columna fija de Cliente. */
.cumplimientos-page__seccion-nombre {
  position: sticky;
  left: 196px;
}

.cumplimientos-page__tabla--con-seleccion .cumplimientos-page__seccion-nombre {
  left: 284px;
}

.cumplimientos-page__tabla :deep(.cumplimientos-page__inicio-seccion) {
  border-left: 1px solid var(--dg-borde);
}

.cumplimientos-page__tarjeta-seccion {
  margin: 14px 0 0;
  color: var(--dg-texto-secundario);
  font-size: 0.8125rem;
  font-weight: 700;
  line-height: 1.3;
}

.cumplimientos-page__celda {
  vertical-align: top;
  padding: 8px 6px;
  white-space: normal;
}

.cumplimientos-page__celda--cliente {
  width: 190px;
  max-width: 190px;
}

.cumplimientos-page__celda--acciones {
  width: 106px;
  max-width: 106px;
}

.cumplimientos-page__celda--seleccion {
  width: 88px;
  max-width: 88px;
}

.cumplimientos-page__recorte {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 600;
  color: var(--dg-texto);
}

.cumplimientos-page__clave,
.cumplimientos-page__sin {
  margin: 2px 0 0;
  color: var(--dg-texto-tenue);
  font-size: 0.8125rem;
}

.cumplimientos-page__vacia {
  color: var(--dg-texto-tenue);
}

.cumplimientos-page__vacio {
  background: var(--dg-superficie);
  border-color: var(--dg-borde);
  border-radius: 12px;
}

.cumplimientos-page__sin-filas {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
}

.cumplimientos-page__tarjetas {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.cumplimientos-page__tarjeta {
  background: var(--dg-superficie);
  border-color: var(--dg-borde);
  border-radius: 12px;
}

.cumplimientos-page__tarjeta-titulo {
  margin: 0;
  color: var(--dg-texto);
  font-size: 1.05rem;
  font-weight: 700;
  line-height: 1.3;
  overflow-wrap: anywhere;
}

.cumplimientos-page__lista-obligaciones {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 1fr));
  gap: 10px 24px;
  margin: 12px 0 0;
  padding: 0;
  list-style: none;
}

.cumplimientos-page__lista-obligaciones li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 4px 12px;
}

.cumplimientos-page__obligacion-nombre {
  flex: 1 1 160px;
  min-width: 0;
  color: var(--dg-texto);
  overflow-wrap: anywhere;
}

/* Con varias columnas el estado va pegado a su obligación: al extremo parecería de la siguiente. */
@media (min-width: 600px) {
  .cumplimientos-page__lista-obligaciones li {
    flex-wrap: nowrap;
    justify-content: flex-start;
  }

  .cumplimientos-page__obligacion-nombre {
    flex: 0 1 auto;
  }

  .cumplimientos-page__lista-obligaciones :deep(.cumplimiento-chip) {
    flex-shrink: 0;
  }
}

.cumplimientos-page__pie {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
  margin-top: 12px;
}

.cumplimientos-page__conteo {
  margin: 0;
  color: var(--dg-texto-secundario);
}
</style>
