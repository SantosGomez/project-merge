<template>
  <q-page class="repse">
    <header>
      <h2 class="repse__titulo">Registro de servicios especializados</h2>
      <p class="repse__lead">
        Vigencia del registro REPSE de los clientes marcados con «Sí» en «¿Requiere REPSE?». Se
        renueva en los tres meses completos antes del mes en que vence: verde el primero, amarillo
        el segundo y rojo el último. Después, el portal cierra la renovación.
      </p>
    </header>

    <ErrorState
      v-if="errorCarga"
      :detail="errorCarga.mensaje ?? 'la lista del REPSE.'"
      @retry="cargar"
    />
    <q-inner-loading :showing="cargando && !errorCarga" label="Cargando los clientes…" />

    <template v-if="!errorCarga">
      <section class="repse__tarjetas" aria-label="Resumen del REPSE">
        <q-card
          v-for="tarjeta in tarjetas"
          :key="tarjeta.clave"
          flat
          bordered
          tag="button"
          type="button"
          :aria-pressed="String(filtro === tarjeta.clave)"
          class="repse__tarjeta boton-presionable"
          :class="{
            'repse__tarjeta--alerta': tarjeta.clave === 'atencion' && tarjeta.valor > 0,
            'repse__tarjeta--activa': filtro === tarjeta.clave,
          }"
          @click="filtro = filtro === tarjeta.clave ? null : tarjeta.clave"
        >
          <q-card-section tag="span" class="repse__tarjeta-cuerpo">
            <span class="repse__cifra">{{ tarjeta.valor }}</span>
            <span class="text-dg-texto-secundario">{{ tarjeta.etiqueta }}</span>
            <span class="repse__tarjeta-accion">
              {{ filtro === tarjeta.clave ? 'Quitar filtro' : 'Ver clientes' }}
            </span>
          </q-card-section>
        </q-card>
      </section>

      <div>
        <label for="repse-busqueda" class="sr-only">Buscar cliente</label>
        <q-input
          v-model="busqueda"
          for="repse-busqueda"
          type="search"
          outlined
          dense
          clearable
          placeholder="Buscar por RFC o nombre del cliente"
          class="input-moderno repse__busqueda"
        >
          <template #prepend><q-icon name="search" aria-hidden="true" /></template>
        </q-input>
      </div>

      <q-table
        v-model:pagination="paginacion"
        flat
        bordered
        :rows="filasVisibles"
        :columns="columnas"
        row-key="clienteId"
        :grid="$q.screen.width < ANCHO_MINIMO_TABLA"
        hide-pagination
        :no-data-label="mensajeSinFilas"
        :no-results-label="mensajeSinFilas"
        class="repse__tabla"
      >
        <template #body-cell-nombre="props">
          <q-td :props="props" class="repse__celda-ajustable">
            <div class="text-weight-bold">{{ props.row.nombre }}</div>
            <div class="text-caption text-dg-texto-secundario">
              {{ props.row.rfc || 'Sin RFC' }}
            </div>
          </q-td>
        </template>
        <template #body-cell-estado="props">
          <q-td :props="props" class="repse__celda-ajustable">
            <q-chip dense square :class="claseRepse(props.row)">
              {{ etiquetaRepse(props.row) }}
            </q-chip>
          </q-td>
        </template>
        <template #body-cell-periodo="props">
          <q-td :props="props" class="repse__celda-ajustable tabular-nums">
            <template v-if="periodoRepse(props.row)">
              <div>Del {{ fechaRepse(periodoRepse(props.row).inicio) }}</div>
              <div>al {{ fechaRepse(periodoRepse(props.row).fin) }}</div>
              <div v-if="periodoEstimado(props.row)" class="text-caption text-dg-texto-secundario">
                Estimada
              </div>
            </template>
            <template v-else>{{ vigenciaRepse(props.row) }}</template>
          </q-td>
        </template>
        <template #body-cell-efirma="props">
          <q-td :props="props" class="repse__celda-ajustable">
            <span class="repse__efirma tabular-nums" :class="claseEfirma(props.row.efirmaDias)">
              {{ textoEfirma(props.row.efirmaDias) }}
            </span>
            <div v-if="avisoEfirma(props.row)" class="text-caption text-dg-error">
              {{ avisoEfirma(props.row) }}
            </div>
          </q-td>
        </template>
        <template #body-cell-acciones="props">
          <q-td :props="props">
            <q-btn
              v-if="puedeEditar && props.row.consultable"
              flat
              round
              color="primary"
              icon="sync"
              :loading="consultando.has(props.row.clienteId)"
              :aria-label="`Consultar en el padrón: ${props.row.nombre}`"
              class="control-touch boton-presionable"
              @click="consultar(props.row)"
            >
              <q-tooltip>Consultar en el padrón</q-tooltip>
            </q-btn>
            <q-btn
              flat
              round
              color="primary"
              icon="visibility"
              :aria-label="`Ver el detalle de ${props.row.nombre}`"
              class="control-touch boton-presionable"
              @click="verDetalle(props.row)"
            >
              <q-tooltip>Ver detalle</q-tooltip>
            </q-btn>
          </q-td>
        </template>

        <!-- En pantallas angostas, una tarjeta por cliente. -->
        <template #item="props">
          <div class="col-12 col-sm-6 q-pa-xs">
            <q-card flat bordered class="repse__cliente">
              <q-card-section>
                <div class="text-weight-bold">{{ props.row.nombre }}</div>
                <div class="text-caption text-dg-texto-secundario">
                  {{ props.row.rfc || 'Sin RFC' }}
                </div>
                <q-chip dense square :class="claseRepse(props.row)" class="q-ml-none">
                  {{ etiquetaRepse(props.row) }}
                </q-chip>
                <div class="text-body2">
                  Renovación:
                  <template v-if="periodoRepse(props.row)">
                    <span class="repse__fecha"
                      >del {{ fechaRepse(periodoRepse(props.row).inicio) }}</span
                    >
                    {{ ' ' }}
                    <span class="repse__fecha"
                      >al {{ fechaRepse(periodoRepse(props.row).fin) }}</span
                    >
                    <template v-if="periodoEstimado(props.row)"> (estimada)</template>
                  </template>
                  <template v-else>{{ vigenciaRepse(props.row) }}</template>
                </div>
                <div class="text-body2">
                  e.firma:
                  <span
                    class="repse__efirma tabular-nums"
                    :class="claseEfirma(props.row.efirmaDias)"
                  >
                    {{ textoEfirma(props.row.efirmaDias) }}
                  </span>
                </div>
                <div v-if="avisoEfirma(props.row)" class="text-body2 text-dg-error">
                  {{ avisoEfirma(props.row) }}
                </div>
                <div class="text-body2">
                  Última consulta: {{ fechaRepse(props.row.consultadoEn) }}
                </div>
              </q-card-section>
              <q-card-actions>
                <q-btn
                  v-if="puedeEditar && props.row.consultable"
                  flat
                  no-caps
                  color="primary"
                  icon="sync"
                  label="Consultar"
                  :loading="consultando.has(props.row.clienteId)"
                  class="control-touch boton-presionable"
                  @click="consultar(props.row)"
                />
                <q-btn
                  flat
                  no-caps
                  color="primary"
                  icon="visibility"
                  label="Ver detalle"
                  class="control-touch boton-presionable"
                  @click="verDetalle(props.row)"
                />
              </q-card-actions>
            </q-card>
          </div>
        </template>
      </q-table>

      <div v-if="filasVisibles.length > 0" class="repse__pie">
        <p class="repse__conteo" role="status">{{ textoConteo }}</p>
        <q-pagination
          v-if="totalPaginas > 1"
          v-model="paginacion.page"
          :max="totalPaginas"
          :max-pages="5"
          direction-links
          color="primary"
          aria-label="Páginas de clientes"
        />
      </div>
    </template>

    <RepseDetalleDialog
      v-model="mostrarDetalle"
      :cliente="clienteDetalle"
      :clase-estado="clienteDetalle ? claseRepse(clienteDetalle) : ''"
    />
  </q-page>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useQuasar } from 'quasar'
import ErrorState from '../../../components/ErrorState.vue'
import RepseDetalleDialog from '../components/RepseDetalleDialog.vue'
import {
  avisoEfirma,
  claseRepse,
  etiquetaRepse,
  fechaRepse,
  filtrarRepse,
  periodoEstimado,
  periodoRepse,
  soloRequeridos,
  tarjetasRepse,
  vigenciaRepse,
} from '../logica/estadoRepse.js'
import { claseEfirma, textoEfirma } from '../logica/urgenciaSat.js'
import { consultarRepse, obtenerRepse } from '../../../services/satService.js'
import { useSessionStore } from '../../../stores/session.js'
import { nivelEn } from '../../../utils/permisos.js'

/* «REPSE»: solo consulta, de los clientes de la cartera marcados «Sí». La respuesta se cambia en el cliente. */
const $q = useQuasar()
const session = useSessionStore()
const puedeEditar = computed(() => nivelEn(session, 'sat', 'repse') === 'edicion')

// Debajo de este ancho de ventana la tabla se muestra como tarjetas.
const ANCHO_MINIMO_TABLA = 1280

const ancho = (valor) => ({ style: `width: ${valor}`, headerStyle: `width: ${valor}` })
const columnas = [
  { name: 'nombre', label: 'Cliente', field: 'nombre', align: 'left', sortable: true },
  { name: 'estado', label: 'Estado', field: 'resultado', align: 'center', ...ancho('180px') },
  {
    name: 'periodo',
    label: 'Renovación',
    field: vigenciaRepse,
    align: 'center',
    ...ancho('130px'),
  },
  {
    name: 'efirma',
    label: 'e.firma vence',
    field: 'efirmaDias',
    align: 'center',
    ...ancho('140px'),
  },
  {
    name: 'consulta',
    label: 'Última consulta',
    field: 'consultadoEn',
    format: fechaRepse,
    align: 'center',
    ...ancho('140px'),
  },
  { name: 'acciones', label: 'Acciones', field: 'clienteId', align: 'right', ...ancho('130px') },
]

const filas = ref([])
const cargando = ref(false)
const errorCarga = ref(null)
const busqueda = ref('')
const filtro = ref(null)

const requeridos = computed(() => soloRequeridos(filas.value))
const tarjetas = computed(() => tarjetasRepse(requeridos.value))
const filasVisibles = computed(() => filtrarRepse(requeridos.value, filtro.value, busqueda.value))
const mensajeSinFilas = computed(() =>
  requeridos.value.length > 0
    ? 'Ningún cliente coincide con la búsqueda o la tarjeta elegida.'
    : 'Ningún cliente de tu cartera tiene «Sí» en «¿Requiere REPSE?». Se marca al editar el cliente, en la pestaña «Portales».',
)

const cargar = async ({ silencioso = false } = {}) => {
  if (!silencioso) cargando.value = true
  try {
    filas.value = await obtenerRepse()
    errorCarga.value = null
  } catch (error) {
    // Un fallo al releer en silencio no tapa los datos que ya se ven.
    if (!silencioso || filas.value.length === 0) errorCarga.value = error
  } finally {
    cargando.value = false
  }
}

const CLIENTES_POR_PAGINA = 25
const paginacion = ref({ page: 1, rowsPerPage: CLIENTES_POR_PAGINA })
const totalPaginas = computed(() => Math.ceil(filasVisibles.value.length / CLIENTES_POR_PAGINA))
const textoConteo = computed(() => {
  const total = filasVisibles.value.length
  const desde = (paginacion.value.page - 1) * CLIENTES_POR_PAGINA + 1
  return `Mostrando ${desde}–${Math.min(desde + CLIENTES_POR_PAGINA - 1, total)} de ${total}`
})

// Al cambiar lo que se ve se vuelve a la primera página.
watch([filtro, busqueda], () => {
  paginacion.value.page = 1
})
// Una fila que sale de la lista (consulta o recarga) puede dejar vacía la última página.
watch(totalPaginas, (total) => {
  if (paginacion.value.page > total) paginacion.value.page = Math.max(total, 1)
})

const reemplazar = (cliente) => {
  filas.value = filas.value.map((f) => (f.clienteId === cliente.clienteId ? cliente : f))
}

// Una acción a la vez por cliente; si falla, la fila queda como estaba.
const conFila = async (enCurso, fila, accion, respaldo) => {
  const id = fila.clienteId
  if (enCurso.value.has(id)) return
  enCurso.value.add(id)
  try {
    reemplazar(await accion(id))
  } catch (error) {
    $q.notify({ type: 'negative', message: error?.mensaje || respaldo })
  } finally {
    enCurso.value.delete(id)
  }
}

const consultando = ref(new Set())
const consultar = (fila) =>
  conFila(
    consultando,
    fila,
    consultarRepse,
    `No se pudo consultar a ${fila.nombre}: inténtalo de nuevo.`,
  )

const mostrarDetalle = ref(false)
const idDetalle = ref(null)
const clienteDetalle = computed(
  () => filas.value.find((f) => f.clienteId === idDetalle.value) ?? null,
)
const verDetalle = (fila) => {
  idDetalle.value = fila.clienteId
  mostrarDetalle.value = true
}

const alVolverALaPestana = () => {
  if (document.visibilityState === 'visible') cargar({ silencioso: true })
}

onMounted(() => {
  cargar()
  document.addEventListener('visibilitychange', alVolverALaPestana)
})
onBeforeUnmount(() => document.removeEventListener('visibilitychange', alVolverALaPestana))
</script>

<style scoped>
.repse {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 16px;
}

.repse__titulo {
  margin: 0;
  font-size: 1.6rem;
  font-weight: 700;
  color: var(--dg-texto);
}

.repse__lead {
  margin: 4px 0 0;
  color: var(--dg-texto-secundario);
}

.repse__tarjetas {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 12px;
}

/* La tarjeta filtra la tabla: es un botón, así que se le quita el aspecto propio del navegador. */
.repse__tarjeta {
  padding: 0;
  font: inherit;
  text-align: left;
  cursor: pointer;
  border-color: var(--dg-borde);
  border-radius: 12px;
}

.repse__tarjeta:focus-visible {
  outline: 2px solid var(--dg-acento);
  outline-offset: 2px;
}

.repse__tarjeta--alerta {
  border-color: var(--dg-error-borde-suave);
  background: var(--dg-error-fondo-suave);
}

.repse__tarjeta--activa {
  border-color: var(--dg-acento);
  box-shadow: inset 0 0 0 1px var(--dg-acento);
}

.repse__tarjeta-cuerpo {
  display: flex;
  flex-direction: column;
}

.repse__cifra {
  font-size: 1.9rem;
  font-weight: 700;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
  color: var(--dg-texto);
}

.repse__tarjeta-accion {
  margin-top: 4px;
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--dg-acento);
}

.repse__busqueda {
  max-width: 420px;
}

.repse__tabla {
  background: var(--dg-superficie);
  border-color: var(--dg-borde);
  border-radius: 12px;
}

.repse__tabla :deep(table) {
  width: 100%;
  table-layout: fixed;
}

.repse__tabla :deep(td.repse__celda-ajustable) {
  white-space: normal;
  overflow-wrap: anywhere;
}

.repse__fecha {
  white-space: nowrap;
}

.repse__efirma {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 4px;
}

.repse__pie {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
}

.repse__conteo {
  margin: 0;
  color: var(--dg-texto-secundario);
  font-variant-numeric: tabular-nums;
}

/* En tarjetas, cada cliente ya lleva su borde. */
.repse__tabla.q-table--grid {
  background: transparent;
  border: none;
}

.repse__cliente {
  height: 100%;
  border-color: var(--dg-borde);
  border-radius: 12px;
}
</style>
