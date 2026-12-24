<template>
  <q-page class="visor-sat">
    <header class="visor-sat__encabezado">
      <div>
        <h2 class="visor-sat__titulo">Visor de PDFs SAT</h2>
        <p class="visor-sat__lead">
          Consulta las constancias de situación fiscal y opiniones 32-D vigentes o de revisiones
          anteriores.
        </p>
      </div>
      <q-btn
        outline
        no-caps
        color="dg-acento"
        icon="arrow_back"
        label="Volver al monitoreo"
        class="control-touch boton-presionable gt-sm"
        :to="{ name: 'sat-monitoreo' }"
      />
    </header>

    <ErrorState
      v-if="errorResumen"
      :detail="errorResumen.mensaje ?? 'los clientes del monitoreo SAT.'"
      @retry="cargarClientes"
    />
    <q-inner-loading :showing="cargandoClientes && !errorResumen" label="Cargando clientes…" />

    <div
      v-if="!errorResumen && !cargandoClientes"
      class="visor-sat__layout"
      :class="{ 'visor-sat__layout--con-historial': historialAlLado }"
    >
      <!-- Lista de clientes en escritorio -->
      <q-card flat bordered class="visor-sat__lista-card gt-sm">
        <q-card-section class="q-pb-sm">
          <q-input
            v-model="busqueda"
            outlined
            dense
            clearable
            placeholder="Buscar por cliente o RFC…"
            aria-label="Buscar cliente o RFC"
            class="input-moderno"
          >
            <template #prepend><q-icon name="search" aria-hidden="true" /></template>
          </q-input>
        </q-card-section>

        <q-separator />

        <q-list v-if="clientesFiltrados.length" separator class="visor-sat__lista">
          <q-item
            v-for="cliente in clientesFiltrados"
            :key="cliente.rfc"
            clickable
            :active="cliente.rfc === rfcSeleccionado"
            active-class="visor-sat__item--activo"
            @click="seleccionarCliente(cliente.rfc)"
          >
            <q-item-section>
              <q-item-label class="text-weight-medium ellipsis">
                {{ cliente.nombre || cliente.rfc }}
              </q-item-label>
              <q-item-label caption class="text-dg-texto-secundario">
                {{ cliente.rfc }}
              </q-item-label>
            </q-item-section>
            <q-item-section side>
              <div class="visor-sat__chips-mini">
                <q-badge v-if="cliente.tieneConstancia" color="dg-acento" label="CSF" />
                <q-badge v-if="cliente.tieneOpinion" color="dg-acento" label="32-D" />
              </div>
            </q-item-section>
          </q-item>
        </q-list>
        <q-card-section v-else class="text-center text-dg-texto-secundario">
          No hay clientes que coincidan con tu búsqueda.
        </q-card-section>
      </q-card>

      <!-- Área principal del visor -->
      <q-card flat bordered class="visor-sat__contenido">
        <q-card-section class="visor-sat__barra">
          <!-- Selector de cliente en celular/tablet -->
          <div class="lt-md full-width">
            <label for="visor-sat-cliente" class="visor-sat__etiqueta">Cliente</label>
            <q-select
              for="visor-sat-cliente"
              :model-value="rfcSeleccionado"
              :options="opcionesClientesMovil"
              emit-value
              map-options
              outlined
              dense
              use-input
              hide-selected
              fill-input
              input-debounce="0"
              :placeholder="rfcSeleccionado ? '' : 'Elige un cliente'"
              transition-show="jump-down"
              transition-hide="jump-up"
              @filter="filtrarMovil"
              @update:model-value="seleccionarCliente"
            />
          </div>

          <div class="visor-sat__controles">
            <q-btn-toggle
              v-model="tipoSeleccionado"
              no-caps
              unelevated
              toggle-color="dg-acento"
              color="white"
              text-color="dg-texto"
              class="visor-sat__toggle"
              :options="[
                { label: 'Constancia (CSF)', value: 'constancia' },
                { label: 'Opinión 32-D', value: 'opinion' },
              ]"
            />

            <q-btn
              v-if="!historialAlLado"
              outline
              no-caps
              color="dg-acento"
              icon="history"
              label="Historial"
              class="control-touch boton-presionable"
              :disable="filasHistorial.length === 0"
              @click="mostrarHistorial = true"
            />

            <div v-if="!esMovil" class="visor-sat__acciones">
              <q-btn
                outline
                no-caps
                color="dg-acento"
                icon="download"
                label="Descargar"
                class="control-touch boton-presionable"
                :disable="!pdfUrl"
                @click="descargarActual"
              />
              <q-btn
                unelevated
                no-caps
                color="dg-acento"
                icon="open_in_new"
                label="Abrir aparte"
                class="control-touch boton-presionable"
                :disable="!pdfUrl"
                @click="abrirEnPestana"
              />
            </div>
          </div>
        </q-card-section>

        <q-separator />

        <div class="visor-sat__marco-contenedor">
          <q-inner-loading :showing="cargandoPdf" label="Cargando documento…" />

          <div v-if="!rfcSeleccionado" class="visor-sat__vacio">
            <q-icon name="picture_as_pdf" size="48px" color="dg-acento" aria-hidden="true" />
            <p class="text-weight-medium q-mt-sm q-mb-xs">Selecciona un cliente</p>
            <p class="text-dg-texto-secundario q-ma-none">
              Elige un cliente para ver su constancia de situación fiscal o su opinión 32-D.
            </p>
          </div>

          <!-- Que un cliente no tenga aún ese documento no es un error de carga -->
          <div v-else-if="sinDocumento" class="visor-sat__vacio">
            <q-icon name="description" size="48px" color="dg-texto-secundario" aria-hidden="true" />
            <p class="text-weight-medium q-mt-sm q-mb-xs">Todavía no hay {{ nombreTipo }}</p>
            <p class="text-dg-texto-secundario q-mt-none q-mb-md">
              El motor aún no ha descargado {{ nombreTipo }} de
              {{ clienteActual?.nombre || rfcSeleccionado }}
            </p>
            <q-btn
              v-if="hayOtroTipo"
              outline
              no-caps
              color="dg-acento"
              :label="`Ver ${nombreOtroTipo}`"
              class="control-touch boton-presionable"
              @click="tipoSeleccionado = otroTipo"
            />
          </div>

          <ErrorState v-else-if="errorPdf" :detail="errorPdf" @retry="cargarPdf" />

          <!-- En celular y tableta el navegador no muestra un PDF dentro de un iframe -->
          <div v-else-if="pdfUrl && esMovil" class="visor-sat__movil">
            <q-icon name="picture_as_pdf" size="56px" color="dg-acento" aria-hidden="true" />
            <p class="text-weight-bold q-mt-sm q-mb-xs">{{ tituloDocumento }}</p>
            <p class="text-dg-texto-secundario q-mt-none q-mb-md">
              {{ clienteActual?.nombre || rfcSeleccionado }} · {{ textoRevision }}
            </p>
            <div class="visor-sat__movil-acciones">
              <q-btn
                unelevated
                no-caps
                color="dg-acento"
                icon="open_in_new"
                label="Abrir PDF"
                class="control-touch boton-presionable"
                @click="abrirEnPestana"
              />
              <q-btn
                outline
                no-caps
                color="dg-acento"
                icon="download"
                label="Descargar"
                class="control-touch boton-presionable"
                @click="descargarActual"
              />
            </div>
          </div>

          <iframe
            v-else-if="pdfUrl"
            :src="`${pdfUrl}#navpanes=0&view=FitH`"
            title="Visor de documento PDF del SAT"
            class="visor-sat__iframe"
          />
        </div>
      </q-card>

      <q-card v-if="historialAlLado" flat bordered class="visor-sat__historial">
        <HistorialSat
          :filas="filasHistorial"
          :seleccionada="idSeleccionado"
          :cargando="cargandoHistorial"
          @elegir="revisionSeleccionada = $event"
        />
      </q-card>
    </div>

    <!-- Donde no caben tres columnas, la misma lista se abre con «Historial» -->
    <q-dialog
      v-if="!historialAlLado"
      v-model="mostrarHistorial"
      transition-show="dialogo-entra"
      transition-hide="dialogo-sale"
      transition-duration="220"
      aria-label="Historial"
    >
      <q-card class="visor-sat__historial visor-sat__historial--dialogo">
        <HistorialSat
          :filas="filasHistorial"
          :seleccionada="idSeleccionado"
          :cargando="cargandoHistorial"
          con-cierre
          @elegir="elegirEnDialogo"
        />
      </q-card>
    </q-dialog>
  </q-page>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useQuasar } from 'quasar'

import ErrorState from '../../../components/ErrorState.vue'
import HistorialSat from '../components/HistorialSat.vue'
import {
  TIPOS_PDF,
  obtenerHistorialCliente,
  obtenerPdf,
  obtenerPdfDeRevision,
  obtenerResumen,
} from '../../../services/satService.js'
import { historialConCambios } from '../logica/historialVisor.js'

const route = useRoute()
const router = useRouter()
const $q = useQuasar()

// Celulares y tabletas: abren el PDF en su propio visor en lugar del iframe.
const esMovil = computed(() => Boolean($q.platform.is.mobile))

const clientes = ref([])
const cargandoClientes = ref(true)
const errorResumen = ref(null)
const busqueda = ref('')
const filtroMovil = ref('')

const rfcSeleccionado = ref('')
const tipoSeleccionado = ref('constancia')
const historial = ref([])
const cargandoHistorial = ref(false)
const revisionSeleccionada = ref('vigente')

const pdfUrl = ref('')
const cargandoPdf = ref(false)
const errorPdf = ref('')

const liberarPdfUrl = () => {
  if (pdfUrl.value) {
    URL.revokeObjectURL(pdfUrl.value)
    pdfUrl.value = ''
  }
}

// DD-MM-AAAA, HH:mm. Un DATETIME con espacio se pasa a «T» para que todos los navegadores lo lean en hora local.
const formatearFecha = (valor) => {
  if (!valor) return 'Sin fecha'
  const f = new Date(String(valor).replace(' ', 'T'))
  if (Number.isNaN(f.getTime())) return String(valor)
  const dos = (n) => String(n).padStart(2, '0')
  return `${dos(f.getDate())}-${dos(f.getMonth() + 1)}-${f.getFullYear()}, ${dos(f.getHours())}:${dos(f.getMinutes())}`
}

const clientesFiltrados = computed(() => {
  const q = (busqueda.value || '').trim().toLowerCase()
  if (!q) return clientes.value
  return clientes.value.filter(
    (c) => (c.nombre || '').toLowerCase().includes(q) || c.rfc.toLowerCase().includes(q),
  )
})

const opcionesClientesMovil = computed(() => {
  const q = (filtroMovil.value || '').trim().toLowerCase()
  return clientes.value
    .filter(
      (c) => !q || (c.nombre || '').toLowerCase().includes(q) || c.rfc.toLowerCase().includes(q),
    )
    .map((c) => ({
      label: c.nombre ? `${c.nombre} (${c.rfc})` : c.rfc,
      value: c.rfc,
    }))
})

const filtrarMovil = (val, update) => {
  update(() => {
    filtroMovil.value = val
  })
}

const filasHistorial = computed(() =>
  historialConCambios(
    historial.value,
    tipoSeleccionado.value === 'constancia' ? 'tieneConstancia' : 'tieneOpinion',
  ),
)

// Sin elegir fecha se ve la vigente, que es la primera de la lista.
const idSeleccionado = computed(() =>
  revisionSeleccionada.value === 'vigente'
    ? (filasHistorial.value[0]?.id ?? null)
    : revisionSeleccionada.value,
)

// Lista de clientes, PDF e historial solo caben juntos desde 1280 px.
const historialAlLado = computed(() => $q.screen.width >= 1280)
const mostrarHistorial = ref(false)
const elegirEnDialogo = (id) => {
  revisionSeleccionada.value = id
  mostrarHistorial.value = false
}

const clienteActual = computed(
  () => clientes.value.find((c) => c.rfc === rfcSeleccionado.value) ?? null,
)

const NOMBRE_TIPO = { constancia: 'la constancia (CSF)', opinion: 'la opinión 32-D' }
const CLAVE_TIENE = { constancia: 'tieneConstancia', opinion: 'tieneOpinion' }

const otroTipo = computed(() =>
  tipoSeleccionado.value === 'constancia' ? 'opinion' : 'constancia',
)
const nombreTipo = computed(() => NOMBRE_TIPO[tipoSeleccionado.value])
const nombreOtroTipo = computed(() => NOMBRE_TIPO[otroTipo.value])
const hayOtroTipo = computed(() => Boolean(clienteActual.value?.[CLAVE_TIENE[otroTipo.value]]))

// Solo la vigente se sabe de antemano por el resumen; una fecha del historial ya trae su documento.
const sinDocumento = computed(
  () =>
    revisionSeleccionada.value === 'vigente' &&
    Boolean(clienteActual.value) &&
    !clienteActual.value[CLAVE_TIENE[tipoSeleccionado.value]],
)

const tituloDocumento = computed(() =>
  tipoSeleccionado.value === 'constancia'
    ? 'Constancia de Situación Fiscal'
    : 'Opinión del cumplimiento 32-D',
)

const textoRevision = computed(() => {
  const fila = filasHistorial.value.find((f) => f.id === idSeleccionado.value)
  if (!fila) return 'Más reciente'
  return formatearFecha(fila.fechaRevision)
})

const sincronizarUrl = () => {
  if (!rfcSeleccionado.value) return
  router.replace({
    query: {
      rfc: rfcSeleccionado.value,
      tipo: tipoSeleccionado.value,
    },
  })
}

const cargarHistorial = async (rfc) => {
  if (!rfc) {
    historial.value = []
    return
  }
  cargandoHistorial.value = true
  try {
    historial.value = await obtenerHistorialCliente(rfc)
  } catch (error) {
    historial.value = []
    // Sin historial se sigue viendo el PDF vigente; solo faltan las revisiones anteriores.
    $q.notify({
      type: 'warning',
      message:
        error?.mensaje ??
        'No se pudieron cargar las revisiones anteriores. Por ahora solo se muestra la vigente; recarga la página para intentarlo de nuevo.',
    })
  } finally {
    cargandoHistorial.value = false
  }
}

const cargarPdf = async () => {
  errorPdf.value = ''
  const claveTipo = TIPOS_PDF[tipoSeleccionado.value]
  if (!rfcSeleccionado.value || sinDocumento.value || !claveTipo) {
    liberarPdfUrl()
    return
  }

  cargandoPdf.value = true
  try {
    const blob =
      revisionSeleccionada.value === 'vigente'
        ? await obtenerPdf(rfcSeleccionado.value, claveTipo)
        : await obtenerPdfDeRevision(revisionSeleccionada.value, claveTipo)
    // El PDF anterior sigue a la vista hasta que llega el nuevo: así no parpadea en blanco al cambiar.
    const anterior = pdfUrl.value
    pdfUrl.value = URL.createObjectURL(blob)
    if (anterior) URL.revokeObjectURL(anterior)
  } catch (error) {
    liberarPdfUrl()
    // Solo un 404 significa que no hay documento; lo demás (red, permisos, servidor) se dice tal cual.
    errorPdf.value =
      error?.codigoHttp === 404
        ? `No hay ${tipoSeleccionado.value === 'constancia' ? 'constancia (CSF)' : 'opinión 32-D'} disponible para ${clienteActual.value?.nombre || rfcSeleccionado.value} en esa fecha.`
        : (error?.mensaje ??
          'No se pudo cargar el documento. Revisa tu conexión e inténtalo de nuevo.')
  } finally {
    cargandoPdf.value = false
  }
}

const seleccionarCliente = async (rfc) => {
  if (!rfc || rfc === rfcSeleccionado.value) return
  rfcSeleccionado.value = rfc
  revisionSeleccionada.value = 'vigente'
  sincronizarUrl()
  await cargarHistorial(rfc)
  await cargarPdf()
}

const cargarClientes = async () => {
  cargandoClientes.value = true
  errorResumen.value = null
  try {
    const { revisiones } = await obtenerResumen()
    clientes.value = revisiones

    const rfcUrl = String(route.query.rfc || '').toUpperCase()
    const tipoUrl = String(route.query.tipo || '')
    if (tipoUrl === 'constancia' || tipoUrl === 'opinion') {
      tipoSeleccionado.value = tipoUrl
    }

    const existeEnLista = revisiones.find((c) => c.rfc === rfcUrl)
    const inicial = existeEnLista?.rfc ?? revisiones[0]?.rfc ?? ''
    if (inicial) {
      rfcSeleccionado.value = inicial
      await cargarHistorial(inicial)
      await cargarPdf()
    }
  } catch (error) {
    errorResumen.value = error
  } finally {
    cargandoClientes.value = false
  }
}

const descargarActual = () => {
  if (!pdfUrl.value || !rfcSeleccionado.value) return
  const marca = TIPOS_PDF[tipoSeleccionado.value].toUpperCase()
  const enlace = document.createElement('a')
  enlace.href = pdfUrl.value
  // Con la fecha de la revisión, para que dos revisiones del mismo cliente no se sobrescriban al bajarlas.
  const revision =
    revisionSeleccionada.value === 'vigente'
      ? clienteActual.value
      : historial.value.find((r) => r.id === revisionSeleccionada.value)
  const f = new Date(String(revision?.fechaRevision ?? '').replace(' ', 'T'))
  const dos = (n) => String(n).padStart(2, '0')
  const fecha = Number.isNaN(f.getTime())
    ? ''
    : `_${f.getFullYear()}${dos(f.getMonth() + 1)}${dos(f.getDate())}`
  enlace.download = `${rfcSeleccionado.value}_${marca}${fecha}.pdf`
  enlace.click()
}

const abrirEnPestana = () => {
  if (!pdfUrl.value) return
  window.open(pdfUrl.value, '_blank', 'noopener')
}

watch(tipoSeleccionado, () => {
  revisionSeleccionada.value = 'vigente'
  sincronizarUrl()
  cargarPdf()
})

watch(revisionSeleccionada, (nuevo, anterior) => {
  if (nuevo !== anterior && rfcSeleccionado.value) {
    cargarPdf()
  }
})

onMounted(cargarClientes)
onBeforeUnmount(liberarPdfUrl)
</script>

<style scoped lang="scss">
.visor-sat {
  /* Alto de las tres columnas: lo que queda de pantalla bajo los encabezados. */
  --visor-alto: max(520px, calc(100vh - 172px));

  padding: 12px 20px;
}

.visor-sat__encabezado {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  margin-bottom: 12px;
}

.visor-sat__titulo {
  margin: 0;
  font-size: 1.5rem;
  font-weight: 700;
  color: var(--dg-texto);
}

.visor-sat__lead {
  margin: 4px 0 0;
  color: var(--dg-texto-secundario);
}

.visor-sat__layout {
  display: grid;
  grid-template-columns: 300px minmax(0, 1fr);
  gap: 16px;
  align-items: stretch;
}

.visor-sat__lista-card {
  display: flex;
  flex-direction: column;
  border-radius: 12px;
  max-height: var(--visor-alto);
}

.visor-sat__lista {
  overflow-y: auto;
  flex: 1 1 auto;
}

.visor-sat__item--activo {
  background: var(--dg-fondo-seleccion);
  color: var(--dg-acento);
}

.visor-sat__chips-mini {
  display: flex;
  gap: 4px;
}

.visor-sat__contenido {
  display: flex;
  flex-direction: column;
  border-radius: 12px;
  height: var(--visor-alto);
}

.visor-sat__barra {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.visor-sat__etiqueta {
  display: block;
  margin-bottom: 4px;
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--dg-texto);
}

.visor-sat__controles {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}

.visor-sat__toggle {
  border: 1px solid var(--dg-borde);
  border-radius: 8px;
}

.visor-sat__layout--con-historial {
  grid-template-columns: clamp(250px, 17vw, 330px) minmax(0, 1fr) 260px;
}

.visor-sat__historial {
  display: flex;
  flex-direction: column;
  border-radius: 12px;
  max-height: var(--visor-alto);
}

.visor-sat__historial--dialogo {
  width: 420px;
  max-width: 96vw;
  max-height: 85vh;
}

.visor-sat__acciones {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-left: auto;
}

.visor-sat__marco-contenedor {
  position: relative;
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.visor-sat__iframe {
  flex: 1 1 auto;
  width: 100%;
  border: 0;
  border-radius: 0 0 12px 12px;
}

.visor-sat__vacio {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 32px;
  text-align: center;
}

.visor-sat__movil {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 32px 16px;
  text-align: center;
}

.visor-sat__movil-acciones {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
}

@media (max-width: 1023px) {
  /* En una columna el alto lo da el contenido; el PDF conserva casi toda la pantalla. */
  .visor-sat__contenido {
    height: auto;
  }

  .visor-sat__marco-contenedor {
    min-height: 40vh;
  }

  .visor-sat__iframe {
    min-height: 70vh;
  }

  .visor-sat {
    padding: 14px;
  }

  .visor-sat__layout {
    /* minmax(0, …): un nombre de cliente largo no ensancha la página */
    grid-template-columns: minmax(0, 1fr);
  }

  .visor-sat__acciones {
    margin-left: 0;
  }
}
</style>
