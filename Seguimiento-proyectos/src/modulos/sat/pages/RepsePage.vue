<template>
  <q-page class="repse">
    <header>
      <h2 class="repse__titulo">Registro de servicios especializados</h2>
      <p class="repse__lead">
        Vigencia del registro REPSE de cada cliente, según el padrón público de la STPS. Se renueva
        en los tres meses completos antes del mes en que vence: verde el primero, amarillo el
        segundo y rojo el último. Después, el portal cierra la renovación.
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

      <q-banner
        v-if="puedeEditar && elegidos.length > 0"
        dense
        rounded
        :inline-actions="$q.screen.gt.sm"
        role="status"
        class="repse__seleccion bg-dg-info-fondo text-dg-info-texto"
      >
        <span class="text-weight-bold">{{ textoSeleccion }}</span>
        ¿Requieren REPSE?
        <template #action>
          <q-btn
            v-for="opcion in OPCIONES_REQUIERE"
            :key="opcion.value"
            flat
            no-caps
            :label="opcion.label"
            :disable="guardandoVarios"
            class="boton-tonal control-touch boton-presionable"
            @click="marcarSeleccionados(opcion)"
          />
          <q-btn
            v-if="elegidos.length < filasVisibles.length"
            flat
            no-caps
            :label="`Seleccionar los ${filasVisibles.length}`"
            :disable="guardandoVarios"
            class="control-touch boton-presionable"
            @click="seleccionados = [...filasVisibles]"
          />
          <q-btn
            flat
            no-caps
            label="Quitar selección"
            :disable="guardandoVarios"
            class="control-touch boton-presionable"
            @click="seleccionados = []"
          />
        </template>
      </q-banner>

      <q-table
        v-model:pagination="paginacion"
        v-model:selected="seleccionados"
        flat
        bordered
        :selection="puedeEditar ? 'multiple' : 'none'"
        :rows="filasVisibles"
        :columns="columnas"
        row-key="clienteId"
        :grid="$q.screen.width < ANCHO_MINIMO_TABLA"
        hide-pagination
        hide-selected-banner
        :no-data-label="mensajeSinFilas"
        :no-results-label="mensajeSinFilas"
        class="repse__tabla"
      >
        <template #header-selection="scope">
          <q-checkbox
            v-model="scope.selected"
            aria-label="Seleccionar a los clientes de esta página"
            class="control-touch"
          />
        </template>
        <template #body-selection="scope">
          <q-checkbox
            v-model="scope.selected"
            :aria-label="`Seleccionar a ${scope.row.nombre}`"
            class="control-touch"
          />
        </template>
        <template #body-cell-nombre="props">
          <q-td :props="props" class="repse__celda-ajustable">
            <div class="text-weight-bold">{{ props.row.nombre }}</div>
            <div class="text-caption text-dg-texto-secundario">
              {{ props.row.rfc || 'Sin RFC' }}
            </div>
          </q-td>
        </template>
        <template #body-cell-requiere="props">
          <q-td :props="props">
            <q-select
              v-if="puedeEditar"
              :model-value="valorRequiere(props.row)"
              :options="OPCIONES_REQUIERE"
              emit-value
              map-options
              outlined
              dense
              options-dense
              :loading="guardando.has(props.row.clienteId)"
              :disable="guardando.has(props.row.clienteId)"
              :aria-label="`¿Requiere REPSE? ${props.row.nombre}`"
              class="selector-moderno"
              @update:model-value="cambiarRequiere(props.row, $event)"
            />
            <span v-else>{{ textoRequiere(props.row) }}</span>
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
                <div class="row no-wrap items-start">
                  <div class="col text-weight-bold">{{ props.row.nombre }}</div>
                  <q-checkbox
                    v-if="puedeEditar"
                    v-model="props.selected"
                    :aria-label="`Seleccionar a ${props.row.nombre}`"
                    class="control-touch repse__casilla"
                  />
                </div>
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
                <q-select
                  v-if="puedeEditar"
                  :model-value="valorRequiere(props.row)"
                  :options="OPCIONES_REQUIERE"
                  emit-value
                  map-options
                  outlined
                  dense
                  options-dense
                  label="¿Requiere REPSE?"
                  :loading="guardando.has(props.row.clienteId)"
                  :disable="guardando.has(props.row.clienteId)"
                  class="selector-moderno q-mt-sm"
                  @update:model-value="cambiarRequiere(props.row, $event)"
                />
                <div v-else class="text-body2">
                  ¿Requiere REPSE?: {{ textoRequiere(props.row) }}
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
  tarjetasRepse,
  vigenciaRepse,
} from '../logica/estadoRepse.js'
import { claseEfirma, textoEfirma } from '../logica/urgenciaSat.js'
import {
  consultarRepse,
  fijarRequiereRepse,
  fijarRequiereVariosRepse,
  obtenerRepse,
} from '../../../services/satService.js'
import { useSessionStore } from '../../../stores/session.js'
import { nivelEn } from '../../../utils/permisos.js'

/* «REPSE»: lo último que se consultó en el padrón de la STPS para cada cliente de la cartera. */
const $q = useQuasar()
const session = useSessionStore()
const puedeEditar = computed(() => nivelEn(session, 'sat', 'repse') === 'edicion')

// Debajo de este ancho de ventana la tabla se muestra como tarjetas.
const ANCHO_MINIMO_TABLA = 1280

const OPCIONES_REQUIERE = [
  { value: 'por_definir', label: 'Por definir' },
  { value: 'si', label: 'Sí' },
  { value: 'no', label: 'No' },
]
const REQUIERE = { por_definir: null, si: true, no: false }
const valorRequiere = (fila) =>
  fila.requiere === null ? 'por_definir' : fila.requiere ? 'si' : 'no'
const textoRequiere = (fila) => OPCIONES_REQUIERE.find((o) => o.value === valorRequiere(fila)).label

const ancho = (valor) => ({ style: `width: ${valor}`, headerStyle: `width: ${valor}` })
const columnas = [
  { name: 'nombre', label: 'Cliente', field: 'nombre', align: 'left', sortable: true },
  {
    name: 'requiere',
    label: '¿Requiere REPSE?',
    field: 'requiere',
    align: 'left',
    ...ancho('180px'),
  },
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

const tarjetas = computed(() => tarjetasRepse(filas.value))
const filasVisibles = computed(() => filtrarRepse(filas.value, filtro.value, busqueda.value))
const mensajeSinFilas = computed(() =>
  filas.value.length > 0
    ? 'Ningún cliente coincide con la búsqueda o la tarjeta elegida.'
    : 'No tienes clientes activos en tu cartera.',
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

const seleccionados = ref([])
// Los elegidos con sus datos actuales: la fila pudo cambiar o salir de la cartera después de marcarla.
const elegidos = computed(() => {
  const ids = new Set(seleccionados.value.map((fila) => fila.clienteId))
  return filas.value.filter((fila) => ids.has(fila.clienteId))
})
const textoSeleccion = computed(() =>
  elegidos.value.length === 1
    ? '1 cliente seleccionado.'
    : `${elegidos.value.length} clientes seleccionados.`,
)

// Al cambiar lo que se ve se vuelve a la primera página y nadie queda seleccionado sin verse.
watch([filtro, busqueda], () => {
  paginacion.value.page = 1
  seleccionados.value = []
})
// Una fila que sale de la lista (cambio de respuesta o recarga) puede dejar vacía la última página.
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

const guardando = ref(new Set())
const cambiarRequiere = (fila, valor) =>
  conFila(
    guardando,
    fila,
    (id) => fijarRequiereRepse(id, REQUIERE[valor]),
    `No se pudo guardar el cambio de ${fila.nombre}: inténtalo de nuevo.`,
  )

const guardandoVarios = ref(false)
const guardarVarios = async ({ value, label }) => {
  if (guardandoVarios.value) return
  guardandoVarios.value = true
  try {
    const cambiados = await fijarRequiereVariosRepse(
      elegidos.value.map((fila) => fila.clienteId),
      REQUIERE[value],
    )
    const porId = new Map(cambiados.map((cliente) => [cliente.clienteId, cliente]))
    filas.value = filas.value.map((fila) => porId.get(fila.clienteId) ?? fila)
    seleccionados.value = []
    $q.notify({
      type: 'positive',
      message: `${cambiados.length === 1 ? '1 cliente quedó' : `${cambiados.length} clientes quedaron`} en «${label}».`,
    })
  } catch (error) {
    $q.notify({
      type: 'negative',
      message: error?.mensaje || 'No se guardó el cambio de ningún cliente: inténtalo de nuevo.',
    })
  } finally {
    guardandoVarios.value = false
  }
}

// Solo pregunta si se va a sustituir una respuesta que alguien ya había dado.
const marcarSeleccionados = (opcion) => {
  const sustituidos = elegidos.value.filter(
    (fila) => fila.requiere !== null && fila.requiere !== REQUIERE[opcion.value],
  ).length
  if (sustituidos === 0) return guardarVarios(opcion)
  $q.dialog({
    title: '¿Cambiar respuestas ya guardadas?',
    message: `${sustituidos === 1 ? '1 cliente ya tiene' : `${sustituidos} clientes ya tienen`} otra respuesta y quedará en «${opcion.label}».`,
    cancel: { label: 'Cancelar', flat: true, noCaps: true },
    ok: { label: 'Cambiar', color: 'primary', noCaps: true, unelevated: true },
  }).onOk(() => guardarVarios(opcion))
}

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

.repse__casilla {
  margin: -10px -10px 0 0;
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

/* Con la lista larga, lo que se hará con la selección sigue a la vista. */
.repse__seleccion {
  position: sticky;
  top: 60px; /* bajo la barra superior del celular */
  z-index: 2;
  border: 1px solid var(--dg-info-borde);
}

@media (min-width: 1024px) {
  .repse__seleccion {
    top: 8px;
  }
}

/* Con `table-layout: fixed` la columna de casillas necesita su ancho: 44 px de toque y aire. */
.repse__tabla :deep(th.q-table--col-auto-width) {
  width: 72px;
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
