<template>
  <q-page class="proyectos-page">
    <q-tabs
      v-model="pestana"
      no-caps
      inline-label
      align="left"
      active-color="primary"
      indicator-color="primary"
      class="proyectos-page__pestanas"
    >
      <q-tab name="proyectos" icon="folder_special" label="Proyectos" />
      <q-tab name="horas" icon="schedule" label="Horas" />
    </q-tabs>

    <!-- Sin animación: las pestañas se usan a menudo y el cambio debe ser inmediato. -->
    <q-tab-panels v-model="pestana" keep-alive class="proyectos-page__paneles">
      <q-tab-panel name="proyectos" class="proyectos-page__panel">
        <p class="proyectos-page__lead">
          Consulta los proyectos especiales del despacho, quién es responsable de cada uno y en qué
          fechas se trabajan.
          <template v-if="puedeEditar">
            Las propuestas de contadores y auxiliares aparecen «En revisión»: apruébalas o
            recházalas.
          </template>
          <template v-else>Solo puedes consultarlos.</template>
        </p>

        <div class="proyectos-page__controles">
          <div class="proyectos-page__filtro proyectos-page__filtro--busqueda">
            <label for="proyectos-busqueda" class="sr-only">Buscar por nombre</label>
            <q-input
              v-model="busqueda"
              for="proyectos-busqueda"
              type="search"
              placeholder="Buscar por nombre"
              outlined
              dense
              clearable
              maxlength="100"
              class="input-moderno"
              @clear="busqueda = ''"
            >
              <template #prepend><q-icon name="search" /></template>
            </q-input>
          </div>

          <div class="proyectos-page__filtro">
            <label for="proyectos-estado" class="sr-only">Estado</label>
            <q-select
              v-model="filtroEstado"
              for="proyectos-estado"
              :options="OPCIONES_FILTRO_ESTADO"
              outlined
              dense
              options-dense
              emit-value
              map-options
              prefix="Estado:"
              dropdown-icon="expand_more"
              popup-content-class="menu-seleccion-custom"
              transition-show="jump-down"
              transition-hide="jump-up"
              :transition-duration="180"
              class="selector-moderno"
            >
              <template #prepend><q-icon name="flag" /></template>
            </q-select>
          </div>

          <div class="proyectos-page__filtro proyectos-page__filtro--responsable">
            <label for="proyectos-responsable" class="sr-only">Responsable</label>
            <q-select
              v-model="filtroResponsable"
              for="proyectos-responsable"
              :options="opcionesResponsable"
              outlined
              dense
              options-dense
              emit-value
              map-options
              prefix="Responsable:"
              dropdown-icon="expand_more"
              popup-content-class="menu-seleccion-custom"
              transition-show="jump-down"
              transition-hide="jump-up"
              :transition-duration="180"
              class="selector-moderno"
            >
              <template #prepend><q-icon name="person" /></template>
              <template #selected-item="{ opt }">
                <span class="ellipsis">
                  <TooltipRecortado>{{ opt.label }}</TooltipRecortado>
                  {{ opt.label }}
                </span>
              </template>
            </q-select>
          </div>

          <q-btn
            v-if="puedeEditar"
            unelevated
            no-caps
            color="primary"
            icon="add_circle"
            label="Nuevo proyecto"
            class="proyectos-page__agregar boton-moderno control-touch gt-xs boton-presionable"
            @click="abrirAlta"
          />
        </div>

        <div class="proyectos-page__contenido" aria-live="polite" :aria-busy="cargando">
          <q-linear-progress
            v-if="recargando"
            indeterminate
            color="primary"
            class="proyectos-page__barra"
            aria-label="Actualizando la lista de proyectos"
          />

          <div
            v-if="cargando"
            class="proyectos-page__esqueleto"
            aria-label="Cargando los proyectos"
          >
            <q-skeleton v-for="n in 3" :key="n" type="rect" height="64px" />
          </div>

          <ErrorState v-else-if="errorCarga" :detail="mensajeError" @retry="cargar" />

          <q-card
            v-else-if="proyectosVisibles.length === 0"
            flat
            bordered
            class="proyectos-page__vacio"
          >
            <q-card-section>
              <h2 class="proyectos-page__vacio-titulo">{{ textoVacio.titulo }}</h2>
              <p class="proyectos-page__vacio-texto">{{ textoVacio.detalle }}</p>
            </q-card-section>
            <q-card-actions v-if="hayFiltros" align="left">
              <q-btn
                flat
                no-caps
                label="Quitar filtros"
                class="boton-tonal control-touch boton-presionable"
                @click="quitarFiltros"
              />
            </q-card-actions>
            <q-card-actions v-else-if="puedeEditar" align="left">
              <q-btn
                unelevated
                no-caps
                color="primary"
                icon="add_circle"
                label="Nuevo proyecto"
                class="boton-moderno control-touch boton-presionable"
                @click="abrirAlta"
              />
            </q-card-actions>
          </q-card>

          <q-table
            v-else-if="usaTabla"
            flat
            bordered
            :rows="proyectosVisibles"
            :columns="columnas"
            row-key="id"
            :pagination="{ rowsPerPage: 0 }"
            hide-pagination
            no-data-label="No hay proyectos"
            no-results-label="No hay proyectos"
            class="proyectos-page__tabla"
          >
            <template #body-cell-nombre="celda">
              <q-td :props="celda" class="proyectos-page__celda-recortada">
                <span class="proyectos-page__recorte proyectos-page__nombre">{{
                  celda.row.nombre
                }}</span>
                <q-tooltip v-if="celda.row.nombre.length > 22">{{ celda.row.nombre }}</q-tooltip>
              </q-td>
            </template>
            <template #body-cell-cliente="celda">
              <q-td :props="celda" class="proyectos-page__celda-recortada">
                <span class="proyectos-page__recorte">{{ textoCliente(celda.row) }}</span>
                <q-tooltip v-if="textoCliente(celda.row).length > 24">{{
                  textoCliente(celda.row)
                }}</q-tooltip>
              </q-td>
            </template>
            <template #body-cell-responsable="celda">
              <q-td :props="celda" class="proyectos-page__celda-recortada">
                <span class="proyectos-page__recorte">{{ celda.row.responsable_nombre }}</span>
                <q-tooltip v-if="celda.row.responsable_nombre.length > 18">{{
                  celda.row.responsable_nombre
                }}</q-tooltip>
              </q-td>
            </template>
            <template #body-cell-estado="celda">
              <q-td
                :props="celda"
                class="proyectos-page__celda-recortada proyectos-page__celda-estado"
              >
                <div class="proyectos-page__estado-celda">
                  <q-chip
                    dense
                    square
                    :class="CLASE_ESTADO[celda.row.estado]"
                    class="proyectos-page__chip"
                    :label="ETIQUETA_ESTADO[celda.row.estado] ?? celda.row.estado"
                  />
                  <q-chip
                    v-if="celda.row.propuesto_por_nombre"
                    dense
                    square
                    outline
                    class="proyectos-page__chip proyectos-page__origen"
                  >
                    <span class="proyectos-page__recorte"
                      >Propuesto por {{ celda.row.propuesto_por_nombre }}</span
                    >
                    <q-tooltip v-if="celda.row.propuesto_por_nombre.length > 12"
                      >Propuesto por {{ celda.row.propuesto_por_nombre }}</q-tooltip
                    >
                  </q-chip>
                  <span
                    v-if="celda.row.estado === 'rechazado'"
                    class="proyectos-page__recorte proyectos-page__motivo"
                    >{{ textoMotivo(celda.row) }}</span
                  >
                  <q-tooltip v-if="celda.row.estado === 'rechazado' && celda.row.motivo_rechazo">{{
                    textoMotivo(celda.row)
                  }}</q-tooltip>
                </div>
              </q-td>
            </template>
            <template #body-cell-acciones="celda">
              <q-td :props="celda" class="proyectos-page__celda-acciones">
                <q-btn
                  v-if="puedeResolver(celda.row)"
                  flat
                  round
                  dense
                  icon="check_circle"
                  color="dg-exito"
                  :aria-label="`Aprobar la propuesta ${celda.row.nombre}`"
                  class="control-touch boton-presionable"
                  :loading="resolviendoId === celda.row.id"
                  :disable="resolviendoId !== null"
                  @click="aprobarPropuesta(celda.row)"
                >
                  <q-tooltip>Aprobar</q-tooltip>
                </q-btn>
                <q-btn
                  v-if="puedeResolver(celda.row)"
                  flat
                  round
                  dense
                  icon="block"
                  color="dg-error"
                  :aria-label="`Rechazar la propuesta ${celda.row.nombre}`"
                  class="control-touch boton-presionable"
                  :disable="resolviendoId !== null"
                  @click="abrirRechazo(celda.row)"
                >
                  <q-tooltip>Rechazar</q-tooltip>
                </q-btn>
                <q-btn
                  v-if="puedeEditar"
                  flat
                  round
                  dense
                  icon="edit"
                  color="dg-acento"
                  :aria-label="`Editar el proyecto ${celda.row.nombre}`"
                  class="control-touch boton-presionable"
                  @click="abrirEdicion(celda.row)"
                >
                  <q-tooltip>Editar</q-tooltip>
                </q-btn>
              </q-td>
            </template>
          </q-table>

          <ul v-else class="proyectos-page__tarjetas" aria-label="Proyectos especiales">
            <li v-for="proyecto in proyectosVisibles" :key="proyecto.id">
              <q-card flat bordered class="proyectos-page__tarjeta">
                <q-card-section>
                  <div class="proyectos-page__tarjeta-cabecera">
                    <h2 class="proyectos-page__tarjeta-titulo">{{ proyecto.nombre }}</h2>
                    <q-chip
                      dense
                      square
                      :class="CLASE_ESTADO[proyecto.estado]"
                      class="proyectos-page__chip"
                      :label="ETIQUETA_ESTADO[proyecto.estado] ?? proyecto.estado"
                    />
                  </div>
                  <dl class="proyectos-page__datos">
                    <div>
                      <dt>Cliente</dt>
                      <dd>{{ textoCliente(proyecto) }}</dd>
                    </div>
                    <div>
                      <dt>Responsable</dt>
                      <dd>{{ proyecto.responsable_nombre }}</dd>
                    </div>
                    <div>
                      <dt>Inicio</dt>
                      <dd>{{ formatearFecha(proyecto.fecha_inicio) }}</dd>
                    </div>
                    <div>
                      <dt>Fin</dt>
                      <dd>{{ formatearFecha(proyecto.fecha_fin) }}</dd>
                    </div>
                  </dl>
                  <q-chip
                    v-if="proyecto.propuesto_por_nombre"
                    dense
                    square
                    outline
                    class="proyectos-page__chip proyectos-page__origen proyectos-page__origen--tarjeta"
                  >
                    <span class="proyectos-page__recorte"
                      >Propuesto por {{ proyecto.propuesto_por_nombre }}</span
                    >
                  </q-chip>
                  <p v-if="proyecto.estado === 'rechazado'" class="proyectos-page__motivo-tarjeta">
                    {{ textoMotivo(proyecto) }}
                  </p>
                </q-card-section>
                <q-card-actions v-if="puedeResolver(proyecto)" align="right">
                  <q-btn
                    flat
                    no-caps
                    icon="block"
                    label="Rechazar"
                    color="dg-error"
                    class="boton-tonal control-touch boton-presionable"
                    :aria-label="`Rechazar la propuesta ${proyecto.nombre}`"
                    :disable="resolviendoId !== null"
                    @click="abrirRechazo(proyecto)"
                  />
                  <q-btn
                    unelevated
                    no-caps
                    icon="check_circle"
                    label="Aprobar"
                    color="primary"
                    class="boton-moderno control-touch boton-presionable"
                    :aria-label="`Aprobar la propuesta ${proyecto.nombre}`"
                    :loading="resolviendoId === proyecto.id"
                    :disable="resolviendoId !== null"
                    @click="aprobarPropuesta(proyecto)"
                  />
                </q-card-actions>
                <q-card-actions v-if="puedeEditar" align="right">
                  <q-btn
                    flat
                    no-caps
                    icon="edit"
                    label="Editar"
                    class="boton-tonal control-touch boton-presionable"
                    :aria-label="`Editar el proyecto ${proyecto.nombre}`"
                    @click="abrirEdicion(proyecto)"
                  />
                </q-card-actions>
              </q-card>
            </li>
          </ul>
        </div>

        <BotonFlotante v-if="puedeEditar" etiqueta="Nuevo proyecto" @click="abrirAlta" />
      </q-tab-panel>

      <q-tab-panel name="horas" class="proyectos-page__panel">
        <InformeHorasProyectos />
      </q-tab-panel>
    </q-tab-panels>

    <ProyectoFormDialog
      v-model="dialogoAbierto"
      :proyecto="proyectoEnEdicion"
      @guardado="alGuardar"
    />

    <RechazarProyectoDialog
      v-model="rechazoAbierto"
      :proyecto="propuestaARechazar"
      @resuelto="alRechazar"
    />
  </q-page>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useQuasar } from 'quasar'
import { useRoute, useRouter } from 'vue-router'

import BotonFlotante from '../components/BotonFlotante.vue'
import ErrorState from '../components/ErrorState.vue'
import InformeHorasProyectos from '../components/InformeHorasProyectos.vue'
import ProyectoFormDialog from '../components/ProyectoFormDialog.vue'
import RechazarProyectoDialog from '../components/RechazarProyectoDialog.vue'
import TooltipRecortado from '../components/TooltipRecortado.vue'
import { aprobar, listar } from '../services/proyectoService.js'
import { useSessionStore } from '../stores/session.js'
import { fechaParaFormulario } from '../utils/fechasCaso.js'
import { nivelEn } from '../utils/permisos.js'
import { TODOS } from '../utils/filtrosLista.js'
import { conResponsablesDe } from '../utils/responsablesDeProyectos.js'
import { usarAvisoDeCampana } from '../utils/usarAvisoDeCampana.js'

/*
 * «Proyectos especiales» (128): catálogo de proyectos con su responsable y sus fechas. Con nivel `edicion` se crean y
 * editan; con `lectura` solo se consultan. No se borran: se cierran con el estado «Terminado».
 */

// La tabla cabe desde este ancho; por debajo se usan tarjetas.
const ANCHO_MINIMO_TABLA = 1024
const ESPERA_BUSQUEDA_MS = 300

const ETIQUETA_ESTADO = {
  propuesto: 'En revisión',
  activo: 'Activo',
  en_pausa: 'En pausa',
  terminado: 'Terminado',
  rechazado: 'Rechazado',
}
const CLASE_ESTADO = {
  propuesto: 'bg-dg-aviso-fondo text-dg-aviso-texto',
  activo: 'bg-dg-info-fondo text-dg-info-texto',
  en_pausa: 'bg-dg-aviso-fondo text-dg-aviso-texto',
  terminado: 'bg-dg-exito-fondo text-dg-exito',
  rechazado: 'bg-dg-error-fondo text-dg-error',
}
const OPCIONES_FILTRO_ESTADO = [
  { value: '', label: 'Todos' },
  { value: 'propuesto', label: 'En revisión' },
  { value: 'activo', label: 'Activo' },
  { value: 'en_pausa', label: 'En pausa' },
  { value: 'terminado', label: 'Terminado' },
  { value: 'rechazado', label: 'Rechazado' },
]

const $q = useQuasar()
const route = useRoute()
const router = useRouter()
const session = useSessionStore()

// La pestaña viaja en la dirección (?tab=horas); sin ella se abre la lista de proyectos. «Horas» (130) la ve quien
// entra a la vista: la sección `proyectos` en lectura o edición.
const pestana = computed({
  get: () => (route.query.tab === 'horas' ? 'horas' : 'proyectos'),
  set: (valor) => router.replace({ query: { ...route.query, tab: valor } }),
})

const puedeEditar = computed(() => nivelEn(session, 'seguimiento', 'proyectos') === 'edicion')
// Aprobar y rechazar (131): solo con nivel `edicion` y solo sobre propuestas que siguen en revisión.
const puedeResolver = (proyecto) => puedeEditar.value && proyecto.estado === 'propuesto'
const usaTabla = computed(() => $q.screen.width >= ANCHO_MINIMO_TABLA)

const busqueda = ref('')
const filtroEstado = ref('')
const filtroResponsable = ref(TODOS)
const responsables = ref([])
const proyectos = ref([])
const opcionesResponsable = computed(() => [
  { value: TODOS, label: 'Todos' },
  ...responsables.value,
])
// Nombre y estado los filtra el servidor; el responsable, aquí.
const proyectosVisibles = computed(() =>
  filtroResponsable.value === TODOS
    ? proyectos.value
    : proyectos.value.filter((p) => Number(p.responsable_id) === filtroResponsable.value),
)
const cargando = ref(true)
// Recarga en silencio: tras guardar o al volver a la pestaña la lista sigue a la vista.
const recargando = ref(false)
const errorCarga = ref(null)
const mensajeError = computed(() => errorCarga.value?.mensaje ?? 'los proyectos.')

const hayFiltros = computed(
  () =>
    busqueda.value.trim() !== '' || filtroEstado.value !== '' || filtroResponsable.value !== TODOS,
)
const textoVacio = computed(() =>
  hayFiltros.value
    ? {
        titulo: 'Ningún proyecto coincide',
        detalle: 'Cambia la búsqueda, el estado o el responsable para ver más proyectos.',
      }
    : {
        titulo: 'Todavía no hay proyectos',
        detalle: puedeEditar.value
          ? 'Crea el primero con «Nuevo proyecto».'
          : 'Cuando se cree un proyecto, lo verás aquí.',
      },
)

const textoMotivo = (proyecto) =>
  proyecto.motivo_rechazo ? `Motivo: ${proyecto.motivo_rechazo}` : 'Sin motivo indicado'
const textoCliente = (proyecto) => proyecto.cliente_nombre ?? 'Sin cliente (interno)'
const formatearFecha = (fecha) => fechaParaFormulario(fecha) || '—'

const columnas = [
  { name: 'nombre', label: 'Proyecto', field: 'nombre', align: 'left' },
  { name: 'cliente', label: 'Cliente', field: 'cliente_nombre', align: 'left' },
  { name: 'responsable', label: 'Responsable', field: 'responsable_nombre', align: 'left' },
  { name: 'estado', label: 'Estado', field: 'estado', align: 'left' },
  {
    name: 'inicio',
    label: 'Inicio',
    field: 'fecha_inicio',
    align: 'left',
    format: formatearFecha,
  },
  {
    name: 'fin',
    label: 'Fin',
    field: 'fecha_fin',
    align: 'left',
    format: formatearFecha,
    // Bajo 1200 px no cabe junto a las acciones de una propuesta: la fecha final se ve en «Editar».
    classes: 'proyectos-page__col-fin',
    headerClasses: 'proyectos-page__col-fin',
  },
  { name: 'acciones', label: '', field: 'id', align: 'right' },
]

// Si los filtros cambian mientras llega una respuesta, solo vale la de la última petición.
let ultimaPeticion = 0

const cargar = async ({ enSilencio = false } = {}) => {
  const esta = ++ultimaPeticion
  if (enSilencio) {
    recargando.value = true
  } else {
    cargando.value = true
    recargando.value = false
  }
  errorCarga.value = null
  try {
    const lista = await listar({ estado: filtroEstado.value, q: busqueda.value ?? '' })
    if (esta !== ultimaPeticion) return
    proyectos.value = lista
    responsables.value = conResponsablesDe(responsables.value, lista)
  } catch (error) {
    if (esta !== ultimaPeticion) return
    if (enSilencio) {
      $q.notify({
        type: 'warning',
        message:
          'No se pudo actualizar la lista de proyectos. Si acabas de guardar, tu cambio sí quedó guardado. Recarga la página para ver los cambios.',
      })
      return
    }
    proyectos.value = []
    errorCarga.value = error
  } finally {
    if (esta === ultimaPeticion) {
      cargando.value = false
      recargando.value = false
    }
  }
}

// La búsqueda espera a que termines de escribir; el estado filtra al instante.
let temporizadorBusqueda = null
watch(busqueda, () => {
  clearTimeout(temporizadorBusqueda)
  temporizadorBusqueda = setTimeout(
    () => cargar({ enSilencio: proyectos.value.length > 0 }),
    ESPERA_BUSQUEDA_MS,
  )
})
watch(filtroEstado, () => cargar({ enSilencio: proyectos.value.length > 0 }))

const quitarFiltros = () => {
  busqueda.value = ''
  filtroEstado.value = ''
  filtroResponsable.value = TODOS
}

// Tocar un aviso de la campana estando ya aquí (159): sin filtros, para que la propuesta nueva quede a la vista.
usarAvisoDeCampana(() => {
  quitarFiltros()
  cargar({ enSilencio: true })
})

// Alta y edición: sin proyecto es alta.
const dialogoAbierto = ref(false)
const proyectoEnEdicion = ref(null)

const abrirAlta = () => {
  proyectoEnEdicion.value = null
  dialogoAbierto.value = true
}

const abrirEdicion = (proyecto) => {
  proyectoEnEdicion.value = proyecto
  dialogoAbierto.value = true
}

const alGuardar = () => {
  $q.notify({
    type: 'positive',
    message: proyectoEnEdicion.value ? 'Cambios guardados.' : 'Proyecto creado.',
  })
  cargar({ enSilencio: true })
}

// Aprobar y rechazar propuestas (131). `resolviendoId` evita un segundo clic mientras se guarda; si otra persona ya la
// resolvió, el servidor responde 409 y la lista se actualiza para mostrar cómo quedó.
const resolviendoId = ref(null)
const rechazoAbierto = ref(false)
const propuestaARechazar = ref(null)

const aprobarPropuesta = async (proyecto) => {
  if (resolviendoId.value !== null) return
  resolviendoId.value = proyecto.id
  try {
    await aprobar(proyecto.id)
    $q.notify({
      type: 'positive',
      message: `Aprobaste «${proyecto.nombre}». Ya aparece como activo y se puede registrar horas.`,
    })
  } catch (error) {
    $q.notify({
      type: 'negative',
      message: 'No se pudo aprobar la propuesta.',
      caption: error.mensaje,
      timeout: 8000,
    })
  } finally {
    resolviendoId.value = null
    cargar({ enSilencio: true })
  }
}

const abrirRechazo = (proyecto) => {
  if (resolviendoId.value !== null) return
  propuestaARechazar.value = proyecto
  rechazoAbierto.value = true
}

const alRechazar = () => {
  $q.notify({ type: 'positive', message: 'Propuesta rechazada. Avisamos a quien la propuso.' })
}

// Al cerrar el diálogo (se rechazó, se canceló o ya la había resuelto otra persona) la lista se actualiza.
watch(rechazoAbierto, (abierto) => {
  if (!abierto) cargar({ enSilencio: true })
})

// Recarga en silencio al volver a la pestaña.
const alCambiarVisibilidad = () => {
  if (
    document.visibilityState === 'visible' &&
    !cargando.value &&
    !dialogoAbierto.value &&
    !rechazoAbierto.value
  ) {
    cargar({ enSilencio: true })
  }
}

onMounted(() => {
  cargar()
  document.addEventListener('visibilitychange', alCambiarVisibilidad)
})

onBeforeUnmount(() => {
  clearTimeout(temporizadorBusqueda)
  document.removeEventListener('visibilitychange', alCambiarVisibilidad)
})
</script>

<style scoped>
.proyectos-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 16px;
  min-width: 0;
}

.proyectos-page__pestanas {
  border-bottom: 1px solid var(--dg-borde);
  color: var(--dg-texto-secundario);
}

.proyectos-page__paneles {
  background: transparent;
}

.proyectos-page__panel {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 4px 0 0;
  min-width: 0;
}

.proyectos-page__lead {
  margin: 0;
  color: var(--dg-texto-secundario);
  line-height: 1.5;
}

.proyectos-page__controles {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 12px;
  min-width: 0;
}

.proyectos-page__filtro {
  flex: 0 1 240px;
  min-width: 0;
}

.proyectos-page__filtro--busqueda {
  flex: 1 1 280px;
  max-width: 420px;
}

.proyectos-page__filtro--responsable {
  flex-basis: 340px;
}

.proyectos-page__agregar {
  margin-left: auto;
}

.proyectos-page__contenido {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.proyectos-page__esqueleto {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.proyectos-page__vacio-titulo {
  margin: 0 0 6px;
  color: var(--dg-texto);
  font-size: 1.1rem;
  font-weight: 600;
}

.proyectos-page__vacio-texto {
  margin: 0;
  color: var(--dg-texto-secundario);
}

.proyectos-page__tabla {
  min-width: 0;
}

.proyectos-page__celda-recortada {
  max-width: 170px;
  padding-top: 0;
  padding-bottom: 0;
}

.proyectos-page__recorte {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.proyectos-page__nombre {
  font-weight: 600;
  color: var(--dg-texto);
}

.proyectos-page__celda-acciones {
  width: 1%;
  white-space: nowrap;
}

.proyectos-page__estado-celda {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  min-width: 0;
  padding: 6px 0;
}

@media (max-width: 1199px) {
  .proyectos-page :deep(.proyectos-page__col-fin) {
    display: none;
  }
}

.proyectos-page__celda-estado {
  max-width: 140px;
}

.proyectos-page__origen {
  max-width: 100%;
  min-width: 0;
  margin: 0;
  color: var(--dg-texto-secundario);
}

.proyectos-page__origen :deep(.q-chip__content) {
  min-width: 0;
}

.proyectos-page__origen--tarjeta {
  margin: 12px 0 0;
}

.proyectos-page__motivo,
.proyectos-page__motivo-tarjeta {
  max-width: 100%;
  color: var(--dg-texto-secundario);
  font-size: 0.85rem;
}

.proyectos-page__motivo-tarjeta {
  margin: 8px 0 0;
  overflow-wrap: anywhere;
}

.proyectos-page__chip {
  margin: 0;
  font-weight: 600;
}

.proyectos-page__tarjetas {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.proyectos-page__tarjeta-cabecera {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.proyectos-page__tarjeta-titulo {
  flex: 1 1 200px;
  min-width: 0;
  margin: 0;
  color: var(--dg-texto);
  font-size: 1.05rem;
  font-weight: 600;
  line-height: 1.3;
  overflow-wrap: anywhere;
}

.proyectos-page__datos {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 8px 16px;
  margin: 12px 0 0;
}

.proyectos-page__datos dt {
  color: var(--dg-texto-tenue);
  font-size: 0.8rem;
}

.proyectos-page__datos dd {
  margin: 0;
  color: var(--dg-texto);
  overflow-wrap: anywhere;
}
</style>
