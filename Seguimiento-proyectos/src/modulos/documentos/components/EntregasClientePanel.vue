<template>
  <div>
    <!-- Con nivel «lectura» en direccionamiento se ve la lista, sin entregar -->
    <AvisoSoloLectura
      seccion="los trabajos por entregar al cliente"
      accion="entregarlos"
      v-if="!puedeEntregar"
    />

    <q-card class="shadow-2 rounded-borders bg-white">
      <q-card-section class="row items-center justify-between q-pb-none q-col-gutter-md">
        <div class="col-12 col-sm">
          <div class="text-h6 text-weight-bold text-grey-8">Trabajos terminados</div>
          <div class="text-caption text-grey-8">
            Trabajos que el contador marcó como «Completado» y que el cliente aún no recoge.
          </div>
        </div>
        <div class="col-12 col-sm-auto row q-col-gutter-sm items-center">
          <q-select
            v-model="mes"
            :options="opcionesMes"
            emit-value
            map-options
            dense
            outlined
            options-dense
            dropdown-icon="expand_more"
            label="Mes en que se completó"
            aria-label="Elegir el mes en que el contador completó el trabajo"
            name="mesCompletado"
            class="selector-mes selector-moderno"
            popup-content-class="menu-seleccion-custom"
            transition-show="jump-down"
            transition-hide="jump-up"
          >
            <template #prepend>
              <q-icon name="calendar_month" size="18px" class="text-primary" />
            </template>
            <template #selected-item="scope">
              <span class="text-weight-medium text-primary text-capitalize ellipsis">
                {{ scope.opt?.label ?? scope.opt }}
              </span>
            </template>
            <q-tooltip>Mes en que el contador marcó el trabajo como «Completado»</q-tooltip>
          </q-select>
          <q-input
            v-model="busqueda"
            dense
            outlined
            aria-label="Buscar trabajos por folio, cliente o RFC"
            name="busquedaEntregaCliente"
            autocomplete="off"
            placeholder="Buscar folio, cliente o RFC…"
            class="filtro-busqueda input-busqueda-moderno"
          >
            <template #append>
              <q-icon name="search" aria-hidden="true" />
            </template>
          </q-input>
        </div>
      </q-card-section>

      <q-card-section>
        <q-table
          :rows="filasFiltradas"
          :columns="columns"
          row-key="id"
          flat
          bordered
          :no-data-label="mensajeVacio"
          no-results-label="No hay trabajos que coincidan con la búsqueda"
          loading-label="Cargando trabajos…"
          :pagination="{ rowsPerPage: 6 }"
          rows-per-page-label="Trabajos por página:"
          :pagination-label="etiquetaPaginacion"
          :loading="cargando"
        >
          <template #body-cell-cliente="props">
            <q-td :props="props" class="celda-texto">
              <tooltip-recortado>{{ props.row.cliente }}</tooltip-recortado>
              <div class="text-weight-bold text-grey-8">{{ props.row.cliente }}</div>
              <div class="text-caption text-primary">RFC: {{ textoRfc(props.row.rfc) }}</div>
              <!-- En móvil se ocultan Folio y Asunto: aquí se muestran bajo el cliente -->
              <div class="text-caption text-grey-8 solo-en-xs">
                {{ props.row.folio }} · {{ props.row.asunto }}
              </div>
            </q-td>
          </template>

          <template #body-cell-asunto="props">
            <q-td :props="props" class="celda-texto celda-asunto">
              <tooltip-recortado>{{ props.value }}</tooltip-recortado>
              {{ props.value }}
            </q-td>
          </template>

          <template #body-cell-contador="props">
            <q-td :props="props" class="celda-texto celda-contador">
              <tooltip-recortado>{{ props.value }}</tooltip-recortado>
              {{ props.value || 'Sin contador' }}
            </q-td>
          </template>

          <template #body-cell-fechaCompletado="props">
            <q-td :props="props">{{ formatearFechaHora(props.value) }}</q-td>
          </template>

          <template #body-cell-acciones="props">
            <q-td :props="props" class="text-center">
              <q-btn
                flat
                v-if="puedeEntregar"
                dense
                no-caps
                icon="how_to_reg"
                :round="$q.screen.xs"
                :label="$q.screen.xs ? undefined : 'Entregar al cliente'"
                :aria-label="`Entregar al cliente el trabajo ${props.row.folio}`"
                class="accion-tonal accion-tonal--exito control-touch boton-presionable"
                @click="abrirEntrega(props.row)"
              >
                <q-tooltip>Registrar quién recoge el trabajo y las firmas de entrega</q-tooltip>
              </q-btn>
            </q-td>
          </template>
        </q-table>
      </q-card-section>
    </q-card>

    <div class="sr-only" aria-live="polite" aria-atomic="true">
      Mostrando {{ filasFiltradas.length }} trabajos por entregar al cliente
    </div>

    <EntregaClienteDialog
      v-model="mostrarEntrega"
      :documento="documentoSeleccionado"
      @entregado="alEntregar"
    />

    <!-- Acuse de la entrega: se genera el PDF al mostrarse y se guarda en la carpeta del cliente -->
    <q-dialog
      v-model="mostrarAcuse"
      transition-show="dialogo-entra"
      transition-hide="dialogo-sale"
      :transition-duration="220"
      aria-label="Acuse de entrega al cliente"
      @show="guardarAcuseEnCarpeta"
      @hide="cerrarAcuse"
    >
      <q-card class="dialogo-acuse">
        <q-card-section class="row items-center no-wrap bg-primary text-white">
          <q-icon name="verified" size="32px" class="q-mr-sm" aria-hidden="true" />
          <div>
            <div class="text-h6 text-weight-bold">Acuse de entrega al cliente</div>
            <div class="text-caption">Folio: {{ acuse.folio }}</div>
          </div>
        </q-card-section>

        <q-card-section>
          <q-list separator dense>
            <q-item>
              <q-item-section class="text-grey-8">Cliente:</q-item-section>
              <q-item-section side class="text-weight-bold texto-acuse">{{
                acuse.cliente
              }}</q-item-section>
            </q-item>
            <q-item>
              <q-item-section class="text-grey-8">Asunto:</q-item-section>
              <q-item-section side class="text-weight-bold texto-acuse">{{
                acuse.asunto
              }}</q-item-section>
            </q-item>
            <q-item>
              <q-item-section class="text-grey-8">Recogió:</q-item-section>
              <q-item-section side class="text-weight-bold texto-acuse">{{
                acuse.recibe
              }}</q-item-section>
            </q-item>
            <q-item>
              <q-item-section class="text-grey-8">Entregó:</q-item-section>
              <q-item-section side class="text-weight-bold texto-acuse">{{
                acuse.entregadoPor
              }}</q-item-section>
            </q-item>
            <q-item>
              <q-item-section class="text-grey-8">Entregado el:</q-item-section>
              <q-item-section side class="text-weight-bold texto-acuse">{{
                formatearFechaHora(acuse.fechaEntrega)
              }}</q-item-section>
            </q-item>
          </q-list>
          <div class="row items-center no-wrap q-mt-md text-caption text-grey-8" role="status">
            <q-spinner v-if="guardandoAcuse" size="18px" color="primary" class="q-mr-sm" />
            <span v-if="guardandoAcuse">Guardando el acuse en la carpeta del cliente…</span>
            <span v-else>Puedes descargar el acuse o cerrar esta ventana.</span>
          </div>
        </q-card-section>

        <q-card-actions align="right" class="q-pr-md q-pb-md q-gutter-sm">
          <q-btn
            no-caps
            flat
            icon="download"
            label="Descargar acuse"
            :loading="descargando"
            class="boton-tonal control-touch boton-presionable"
            @click="descargarAcuse"
          >
            <q-tooltip>Descargar el acuse de entrega en PDF</q-tooltip>
          </q-btn>
          <q-btn
            no-caps
            unelevated
            label="Cerrar"
            color="primary"
            class="boton-moderno control-touch boton-presionable"
            @click="mostrarAcuse = false"
          />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <AcuseEntregaCliente ref="acuseComp" :acuse-data="acuse" />
  </div>
</template>

<script setup>
import TooltipRecortado from '@/components/TooltipRecortado.vue'
import AvisoSoloLectura from '@/components/AvisoSoloLectura.vue'
import EntregaClienteDialog from '@/modulos/documentos/components/EntregaClienteDialog.vue'
import AcuseEntregaCliente from '@/modulos/documentos/components/AcuseEntregaCliente.vue'
import { useSessionStore } from '@/stores/session.js'
import { nivelEn } from '@/utils/permisos.js'
import { ref, reactive, computed, nextTick, watch, onMounted } from 'vue'
import { useQuasar } from 'quasar'
import {
  formatearPeriodo,
  periodoDe,
  ultimosPeriodos,
} from '@/modulos/documentos/composables/fechas'
import { obtenerPorEntregarCliente, subirAcuseEntrega } from '@/modulos/documentos/servicios/api.js'
import { mensajeParaUsuario } from '@/modulos/documentos/servicios/cliente.js'
import { textoRfc } from '@/modulos/documentos/composables/clientesVista.js'

const $q = useQuasar()
const sesionApp = useSessionStore()
const puedeEntregar = computed(
  () => nivelEn(sesionApp, 'documentos', 'direccionamiento') === 'edicion',
)

// Lista: por omisión, lo completado en el mes actual; «Todos los meses» no manda mes.
const TODOS = 'todos'
const mes = ref(periodoDe(new Date()))
const opcionesMes = [{ label: 'Todos los meses', value: TODOS }, ...ultimosPeriodos(new Date(), 12)]
const filas = ref([])
const cargando = ref(false)
const error = ref(null)
const busqueda = ref('')

const filasFiltradas = computed(() => {
  const q = busqueda.value.trim().toLowerCase()
  if (!q) return filas.value
  return filas.value.filter((f) =>
    [f.folio, f.cliente, f.rfc].some((valor) =>
      String(valor ?? '')
        .toLowerCase()
        .includes(q),
    ),
  )
})

const mensajeVacio = computed(() => {
  if (error.value) return error.value
  if (busqueda.value.trim()) return 'No hay trabajos que coincidan con la búsqueda'
  if (mes.value === TODOS) return 'No hay trabajos terminados por entregar al cliente'
  return `No hay trabajos terminados por entregar al cliente en ${formatearPeriodo(mes.value)}`
})

const etiquetaPaginacion = (inicio, fin, total) => `${inicio}–${fin} de ${total}`

const fmtFechaHora = new Intl.DateTimeFormat('es-MX', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})
// El servidor manda `AAAA-MM-DDTHH:mm:ss` (lista) o con espacio (acuse): ambos en hora local.
const formatearFechaHora = (valor) => {
  if (!valor) return '—'
  const fecha = new Date(String(valor).replace(' ', 'T'))
  return Number.isNaN(fecha.getTime()) ? '—' : fmtFechaHora.format(fecha)
}

// Columnas: lo que se oculta según el ancho se ve en el acuse; en móvil, folio y asunto pasan
// a un subtítulo bajo el cliente.
const columns = [
  {
    name: 'folio',
    label: 'Folio',
    field: 'folio',
    align: 'left',
    sortable: true,
    classes: 'ocultar-en-xs',
    headerClasses: 'ocultar-en-xs',
  },
  {
    name: 'cliente',
    label: 'Cliente / RFC',
    field: 'cliente',
    align: 'left',
    sortable: true,
    classes: 'celda-cliente',
  },
  {
    name: 'asunto',
    label: 'Asunto',
    field: 'asunto',
    align: 'left',
    classes: 'celda-texto celda-asunto ocultar-bajo-md',
    headerClasses: 'ocultar-bajo-md',
  },
  {
    name: 'contador',
    label: 'Contador',
    field: 'contador',
    align: 'left',
    classes: 'celda-texto celda-contador ocultar-bajo-lg',
    headerClasses: 'ocultar-bajo-lg',
  },
  {
    name: 'fechaCompletado',
    label: 'Completado el',
    field: 'fechaCompletado',
    align: 'left',
    sortable: true,
    classes: 'ocultar-bajo-md',
    headerClasses: 'ocultar-bajo-md',
  },
  { name: 'acciones', label: 'Acciones', field: 'acciones', align: 'center' },
]

const cargar = async () => {
  cargando.value = true
  error.value = null
  try {
    const respuesta = await obtenerPorEntregarCliente(mes.value === TODOS ? undefined : mes.value)
    filas.value = respuesta.documentos || []
  } catch (err) {
    filas.value = []
    error.value = mensajeParaUsuario(err, 'No se pudieron cargar los trabajos por entregar')
    $q.notify({ type: 'negative', message: error.value, position: 'top-right' })
  } finally {
    cargando.value = false
  }
}

watch(mes, cargar)
onMounted(cargar)
defineExpose({ recargar: cargar })

// Entrega: el diálogo hace el POST y avisa con los datos del acuse y las firmas dibujadas.
const mostrarEntrega = ref(false)
const documentoSeleccionado = ref({})

const abrirEntrega = (fila) => {
  documentoSeleccionado.value = fila
  mostrarEntrega.value = true
}

// Acuse: se pinta con lo que devolvió el servidor y las firmas recién dibujadas.
const mostrarAcuse = ref(false)
const acuseComp = ref(null)
const acuse = reactive({})
const pdfAcuse = ref(null)
const guardandoAcuse = ref(false)
const descargando = ref(false)

const alEntregar = ({ acuse: datos, firmaClienteUrl, firmaRecepcionUrl }) => {
  for (const clave of Object.keys(acuse)) delete acuse[clave]
  Object.assign(acuse, datos, { firmaClienteUrl, firmaRecepcionUrl })
  pdfAcuse.value = null
  mostrarAcuse.value = true
}

const obtenerPdf = async () => {
  await nextTick()
  if (!pdfAcuse.value) pdfAcuse.value = await acuseComp.value.generarPdf()
  return pdfAcuse.value
}

// Genera el PDF y lo sube a la carpeta del cliente. Si falla, «Reintentar» solo repite esto:
// la entrega ya quedó registrada y no se vuelve a enviar.
const guardarAcuseEnCarpeta = async () => {
  if (guardandoAcuse.value) return
  guardandoAcuse.value = true
  try {
    const pdf = await obtenerPdf()
    await subirAcuseEntrega(acuse.id, pdf, acuse.folio)
    $q.notify({
      type: 'positive',
      message: 'El acuse quedó guardado en la carpeta del cliente.',
      position: 'top-right',
    })
  } catch (err) {
    $q.notify({
      type: 'negative',
      message: `La entrega quedó registrada, pero ${mensajeParaUsuario(err, 'no se pudo guardar el acuse en la carpeta del cliente')}`,
      position: 'top-right',
      timeout: 0,
      actions: [
        { label: 'Reintentar', color: 'white', handler: guardarAcuseEnCarpeta },
        { label: 'Cerrar', color: 'white' },
      ],
    })
  } finally {
    guardandoAcuse.value = false
  }
}

const descargarAcuse = async () => {
  if (descargando.value) return
  descargando.value = true
  try {
    const pdf = await obtenerPdf()
    const direccion = URL.createObjectURL(pdf)
    const enlace = document.createElement('a')
    enlace.href = direccion
    enlace.download = `acuse-entrega-${acuse.folio || 'dca'}.pdf`
    enlace.click()
    setTimeout(() => URL.revokeObjectURL(direccion), 1000)
  } catch {
    $q.notify({
      type: 'negative',
      message: 'No se pudo generar el PDF del acuse. Inténtalo de nuevo.',
      position: 'top-right',
    })
  } finally {
    descargando.value = false
  }
}

// Al cerrar el acuse, el trabajo entregado sale de la lista.
const cerrarAcuse = () => {
  filas.value = filas.value.filter((f) => f.id !== acuse.id)
}
</script>

<style scoped lang="scss">
.selector-mes {
  width: 224px;
}

.filtro-busqueda {
  flex: 1 1 220px;
  min-width: 0;
  max-width: 100%;
}

.dialogo-acuse {
  width: 560px;
  max-width: 95vw;
  max-height: 90vh;
  overscroll-behavior: contain;
}

/* Textos largos del acuse: se acomodan en varias líneas */
.texto-acuse {
  white-space: normal;
  text-align: right;
  max-width: 60%;
}

/* Columnas de texto largo: se recortan con puntos suspensivos y el tooltip muestra el texto
   completo, para que la columna de Acciones nunca se salga de la pantalla. */
.celda-texto {
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.celda-cliente {
  max-width: 190px;
}

.celda-asunto {
  max-width: 200px;
}

.celda-contador {
  max-width: 140px;
}

.solo-en-xs {
  display: none;
}

@media (max-width: 1199.98px) {
  :deep(.ocultar-bajo-lg) {
    display: none;
  }
}

@media (max-width: 899.98px) {
  :deep(.ocultar-bajo-md) {
    display: none;
  }
}

@media (max-width: 599.98px) {
  :deep(.ocultar-en-xs) {
    display: none;
  }

  :deep(.celda-cliente) {
    max-width: 140px;
  }

  .solo-en-xs {
    display: block;
  }

  .selector-mes,
  .filtro-busqueda {
    min-width: 0;
    width: 100%;
  }
}
</style>
