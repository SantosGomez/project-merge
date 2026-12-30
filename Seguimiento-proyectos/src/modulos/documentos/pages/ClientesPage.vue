<template>
  <q-page class="q-pa-md fondo-pagina">
    <SeccionAnimada rapida>
      <!-- Encabezado -->
      <div class="row items-center justify-between q-mb-md">
        <div class="col-12 col-sm">
          <p class="ayuda-pagina-doc">
            Estado global de cumplimiento de entrega de documentos de los clientes
          </p>
        </div>
      </div>

      <!-- Filtros -->
      <div class="row q-col-gutter-md q-mb-md items-center">
        <div class="col-12 col-md-3">
          <q-select
            v-model="periodo"
            :options="opcionesPeriodo"
            emit-value
            map-options
            :disable="error !== null"
            dense
            outlined
            options-dense
            dropdown-icon="expand_more"
            popup-content-class="menu-seleccion-custom"
            transition-show="jump-down"
            transition-hide="jump-up"
            label="Periodo"
            aria-label="Seleccionar periodo de consulta"
            class="selector-periodo selector-moderno"
          >
            <template #prepend>
              <q-icon name="calendar_month" size="18px" class="text-primary" />
            </template>
            <template #selected-item="scope">
              <span class="text-weight-medium text-primary ellipsis">
                {{ scope.opt?.label ?? scope.opt }}
              </span>
            </template>
            <template #option="{ itemProps, opt, selected }">
              <q-item
                v-bind="itemProps"
                :class="['item-opcion-custom', { 'opcion-seleccionada': selected }]"
              >
                <q-item-section avatar class="item-seccion-icono">
                  <q-icon
                    :name="esMesActual(opt.value) ? 'today' : 'event'"
                    size="18px"
                    :class="selected ? 'text-primary' : 'text-dg-texto-secundario'"
                  />
                </q-item-section>
                <q-item-section>
                  <q-item-label class="text-weight-medium">
                    {{ opt.label }}
                  </q-item-label>
                </q-item-section>
                <q-item-section v-if="esMesActual(opt.value)" side>
                  <q-badge color="primary" label="Actual" rounded class="badge-mes-actual" />
                </q-item-section>
                <q-item-section v-else-if="selected" side>
                  <q-icon name="check" size="16px" color="primary" />
                </q-item-section>
              </q-item>
            </template>
          </q-select>
        </div>
        <div class="col-12 col-md-3">
          <q-select
            v-model="semaforo"
            :options="OPCIONES_SEMAFORO"
            emit-value
            map-options
            dense
            outlined
            options-dense
            dropdown-icon="expand_more"
            popup-content-class="menu-seleccion-custom"
            transition-show="jump-down"
            transition-hide="jump-up"
            :transition-duration="180"
            label="Semáforo"
            aria-label="Filtrar clientes por semáforo"
            class="selector-periodo selector-moderno"
          >
            <template #prepend>
              <q-icon name="traffic" size="18px" class="text-primary" aria-hidden="true" />
            </template>
            <template #selected-item="scope">
              <span class="text-weight-medium text-primary ellipsis">{{ scope.opt?.label }}</span>
            </template>
            <template #option="{ itemProps, opt, selected }">
              <q-item
                v-bind="itemProps"
                :class="['item-opcion-custom', { 'opcion-seleccionada': selected }]"
              >
                <q-item-section>
                  <q-item-label class="text-weight-medium">{{ opt.label }}</q-item-label>
                </q-item-section>
                <q-item-section v-if="selected" side>
                  <q-icon name="check" size="16px" color="primary" />
                </q-item-section>
              </q-item>
            </template>
          </q-select>
        </div>
        <div class="col-12 col-md-3">
          <q-toggle
            v-model="incluirBaja"
            label="Ver clientes dados de baja"
            aria-label="Incluir clientes dados de baja en los resultados"
          />
        </div>
        <div class="col-12 col-md-3">
          <q-input
            v-model="busqueda"
            dense
            outlined
            aria-label="Buscar clientes por RFC o razón social"
            name="busqueda"
            autocomplete="off"
            placeholder="Buscar por RFC o razón social…"
            class="buscador-clientes input-busqueda-moderno"
          >
            <template #append>
              <q-icon name="search" aria-hidden="true" />
            </template>
          </q-input>
        </div>
      </div>

      <!-- Aviso de error -->
      <q-banner v-if="error" class="bg-negative text-white q-mb-md rounded-borders">
        <template #avatar>
          <q-icon name="error" aria-hidden="true" />
        </template>
        {{ error }}
      </q-banner>

      <!-- Tabla Principal de Clientes -->
      <q-card flat class="tarjeta-doc">
        <q-card-section class="row items-center justify-between q-pb-none">
          <div>
            <div class="titulo-seccion">Clientes</div>
            <div class="text-caption text-dg-texto-secundario">
              Semáforo calculado con los documentos de {{ periodoDocumentos }}
            </div>
          </div>
          <div class="text-caption text-dg-texto-secundario" role="status">
            Mostrando {{ clientesVisibles.length }} de {{ clientes.length }}
            {{ clientes.length === 1 ? 'cliente' : 'clientes' }}
          </div>
        </q-card-section>

        <q-card-section>
          <q-table
            :rows="clientesVisibles"
            :columns="columns"
            row-key="id"
            :loading="cargando"
            :no-data-label="mensajeTablaVacia"
            no-results-label="No hay clientes que coincidan con la búsqueda"
            v-model:pagination="paginacion"
            flat
            bordered
          >
            <!-- RFC y Razón Social -->
            <template #body-cell-cliente="props">
              <q-td :props="props" class="celda-texto">
                <tooltip-recortado
                  >{{ props.row.razonSocial }} — RFC
                  {{ textoRfc(props.row.rfc) }}</tooltip-recortado
                >
                <div class="text-weight-bold text-grey-9">{{ props.row.razonSocial }}</div>
                <div class="text-caption text-primary">
                  <span v-if="props.row.clave">Clave {{ props.row.clave }} · </span>RFC:
                  {{ textoRfc(props.row.rfc) }}
                </div>
              </q-td>
            </template>

            <!-- Contador: se recorta para que el semáforo y las
               acciones no se salgan de la pantalla -->
            <template #body-cell-contador="props">
              <q-td :props="props" class="celda-texto celda-contador">
                <tooltip-recortado>{{ props.value }}</tooltip-recortado>
                {{ props.value }}
              </q-td>
            </template>

            <!-- Semáforo: llega calculado del servidor, solo se pinta -->
            <template #body-cell-semaforo="props">
              <q-td :props="props" class="text-center">
                <q-badge
                  :class="[
                    'badge-semaforo',
                    claseDeSemaforo(props.value).fondo,
                    claseDeSemaforo(props.value).texto,
                  ]"
                >
                  {{ etiquetaDeSemaforo(props.value) }}
                </q-badge>
              </q-td>
            </template>

            <!-- Documentos en el periodo -->
            <template #body-cell-pendientes="props">
              <q-td :props="props">
                <div v-if="props.value === 0" class="text-dg-texto-secundario">
                  <q-icon
                    name="remove_circle_outline"
                    size="18px"
                    aria-hidden="true"
                    class="q-mr-xs"
                  />
                  Sin documentos
                </div>
                <div v-else class="text-primary text-weight-bold">{{ props.value }} documentos</div>
              </q-td>
            </template>

            <!-- Acciones -->
            <template #body-cell-acciones="props">
              <q-td :props="props" class="text-center">
                <q-btn
                  flat
                  round
                  dense
                  icon="folder_open"
                  :aria-label="`Ver expediente de ${props.row.razonSocial}`"
                  @click="verExpediente(props.row)"
                  class="accion-tonal accion-tonal--info control-touch boton-presionable"
                >
                  <q-tooltip>Ver expediente del cliente</q-tooltip>
                </q-btn>
              </q-td>
            </template>
          </q-table>
        </q-card-section>
      </q-card>

      <ExpedienteClienteDialog v-model="dialogoExpediente" :cliente-id="clienteDelExpediente" />
    </SeccionAnimada>
  </q-page>
</template>

<script setup>
import TooltipRecortado from '@/components/TooltipRecortado.vue'
import SeccionAnimada from '@/modulos/documentos/components/SeccionAnimada.vue'
import ExpedienteClienteDialog from '@/modulos/documentos/components/ExpedienteClienteDialog.vue'
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { useQuasar } from 'quasar'
import { obtenerDirectorio } from '@/modulos/documentos/servicios/api.js'
import { mensajeParaUsuario } from '@/modulos/documentos/servicios/cliente.js'
import {
  OPCIONES_SEMAFORO,
  claseDeSemaforo,
  etiquetaDeSemaforo,
} from '@/modulos/documentos/composables/semaforoVista.js'
import { TODOS } from '@/utils/filtrosLista.js'
import { textoRfc } from '@/modulos/documentos/composables/clientesVista.js'
import { periodoDe, ultimosPeriodos } from '@/modulos/documentos/composables/fechas.js'

const $q = useQuasar()
const dialogoExpediente = ref(false)
const clienteDelExpediente = ref(null)

// Formato de mes para etiquetas y tooltips
const formatoMesAnio = new Intl.DateTimeFormat('es-MX', { month: 'long', year: 'numeric' })

// Estado reactivo
const clientes = ref([])
const cargando = ref(false)
const error = ref(null)
const periodo = ref(periodoDe(new Date()) || '')
const busqueda = ref('')
const incluirBaja = ref(false)
const semaforo = ref(TODOS)
const paginacion = ref({ rowsPerPage: 10 })

// El semáforo ya viene calculado del servidor: se filtra aquí, sin volver a pedir la lista.
const clientesVisibles = computed(() =>
  semaforo.value === TODOS
    ? clientes.value
    : clientes.value.filter((cliente) => cliente.semaforo === semaforo.value),
)

// Con otro semáforo la página actual puede quedar vacía: se vuelve a la primera.
watch(semaforo, () => {
  paginacion.value.page = 1
})

// Opciones del selector de periodo: últimos 12 meses. Con `emit-value` y
// `map-options` en el q-select, `periodo` guarda el texto 'YYYY-MM' y no el
// objeto de la opción: sin ellos se pedía `?periodo=[object Object]` y el
// servidor caía al mes en curso sin avisar.
const opcionesPeriodo = ultimosPeriodos(new Date(), 12)

// Mes en curso: se marca con «Actual» dentro del desplegable del periodo.
const periodoActual = periodoDe(new Date())
const esMesActual = (valor) => valor === periodoActual

// Periodo formateado para mostrar en la vista
const periodoDocumentos = computed(() => {
  if (!periodo.value) return ''
  const fecha = new Date(`${periodo.value}-01T12:00:00`)
  return formatoMesAnio.format(fecha)
})

// Mensaje de tabla vacía según el estado de la búsqueda
const mensajeTablaVacia = computed(() => {
  if (semaforo.value !== TODOS && clientes.value.length > 0) {
    return `Ningún cliente de esta lista tiene el semáforo en ${etiquetaDeSemaforo(semaforo.value)}. Elige otro semáforo u otro periodo.`
  }
  if (busqueda.value.trim()) {
    return 'No hay clientes que coincidan con la búsqueda'
  }
  return 'No hay clientes registrados'
})

// Columnas de la tabla
const columns = [
  {
    name: 'cliente',
    label: 'Cliente / RFC',
    field: 'razonSocial',
    align: 'left',
    sortable: true,
    classes: 'celda-cliente',
  },
  // En pantallas chicas se ocultan para que el semáforo y las acciones queden a la vista
  {
    name: 'contador',
    label: 'Contador Asignado',
    field: 'contador',
    align: 'left',
    classes: 'ocultar-en-chico',
    headerClasses: 'ocultar-en-chico',
  },
  {
    name: 'semaforo',
    label: 'Semáforo de Entrega',
    field: 'semaforo',
    align: 'center',
    sortable: true,
  },
  {
    name: 'pendientes',
    label: 'Documentos en el Periodo',
    field: 'totalDocumentos',
    align: 'left',
    classes: 'ocultar-en-chico',
    headerClasses: 'ocultar-en-chico',
  },
  { name: 'acciones', label: 'Acciones', field: 'acciones', align: 'center' },
]

// Cargar clientes desde el servidor
const cargarClientes = async () => {
  cargando.value = true
  error.value = null
  try {
    const respuesta = await obtenerDirectorio({
      periodo: periodo.value,
      busqueda: busqueda.value.trim(),
      incluirBaja: incluirBaja.value,
    })
    clientes.value = respuesta.clientes || []
  } catch (err) {
    clientes.value = []
    error.value = mensajeParaUsuario(err, 'No se pudieron cargar los clientes')
    $q.notify({
      type: 'negative',
      message: error.value,
      position: 'top-right',
    })
  } finally {
    cargando.value = false
  }
}

// Debounce de búsqueda: espera 300ms después de la última pulsación
let temporizador = null
watch(busqueda, () => {
  clearTimeout(temporizador)
  temporizador = setTimeout(() => {
    cargarClientes()
  }, 300)
})

// Recargar al cambiar periodo o datos de baja
watch(periodo, () => cargarClientes())
watch(incluirBaja, () => cargarClientes())

// Limpiar temporizador al desmontar
onUnmounted(() => {
  clearTimeout(temporizador)
})

// Cargar al montar
onMounted(() => {
  cargarClientes()
})

// Acciones
const verExpediente = (cliente) => {
  clienteDelExpediente.value = cliente.id
  dialogoExpediente.value = true
}
</script>

<style scoped lang="scss">
/* Fondo de la página con un neutro de la paleta institucional (en lugar de `bg-grey-2`) */
/* Buscador: ancho completo dentro de su columna */
.buscador-clientes {
  width: 100%;
}

/* Selector de periodo: ancho completo dentro de su columna */
.selector-periodo {
  width: 100%;
}

/* Badge del semáforo: tamaño y peso en clase, no en estilo en línea */
.badge-semaforo {
  padding: 6px 10px;
  font-size: 0.8rem;
  font-weight: 700;
  border-radius: 6px;
}

/* Chips de documentos pendientes: neutro institucional, porque el color de
   estado ya lo comunica la columna del semáforo */
.chip-pendiente {
  background-color: $secondary-white-alternative;
}

/* Los chips se envuelven en varias líneas. Sin esto NO bajaban: Vue los renderiza
   uno tras otro sin espacio entre ellos, y dos elementos en línea sin un espacio
   en medio no tienen punto de corte, así que la celda crecía hasta 364px para
   mostrar los tres chips en una sola línea y la tabla se salía de su contenedor. */
.lista-pendientes {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

/* Columnas de texto largo. Sin esto la tabla medía 1303px dentro de un contenedor
   de 1124px en un monitor de 1440px y las columnas Semáforo, Pendientes y
   Acciones quedaban fuera de la pantalla: el botón para abrir el expediente había
   que buscarlo con barra de desplazamiento horizontal.
   El texto completo sigue disponible en el tooltip. */
.celda-texto {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.celda-cliente {
  max-width: 240px;
}

.celda-contador {
  max-width: 155px;
}

/* Por debajo de 1024 px se ocultan Contador y Pendientes (a 768 px la tabla se salía 137 px y las
   acciones quedaban fuera de la pantalla); en celular además se recorta más el nombre del
   cliente, para que semáforo y acciones quepan sin desplazar la tabla.
   `:deep` es necesario porque las celdas las renderiza QTable, fuera del
   ámbito del template del componente. */
@media (max-width: 1023.98px) {
  :deep(.ocultar-en-chico) {
    display: none;
  }
}

@media (max-width: 599.98px) {
  :deep(.celda-cliente) {
    max-width: 96px;

    @media (max-width: 359.98px) {
      max-width: 88px;
    }
  }

  /* Celdas más compactas y encabezados en dos líneas: a 375 px las tres columnas que quedan
     medían 406 px dentro de 307 px. */
  :deep(.q-table th),
  :deep(.q-table td) {
    padding: 8px;
    white-space: normal;
  }

  :deep(.celda-texto) {
    white-space: nowrap;
  }
}
</style>
