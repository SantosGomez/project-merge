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
          <template v-if="!puedeEditar">Solo puedes consultarlos.</template>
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

          <q-btn
            v-if="puedeEditar"
            unelevated
            no-caps
            color="primary"
            icon="add_circle"
            label="Nuevo proyecto"
            class="proyectos-page__agregar boton-moderno control-touch boton-presionable"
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

          <q-card v-else-if="proyectos.length === 0" flat bordered class="proyectos-page__vacio">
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
            :rows="proyectos"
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
                <q-tooltip v-if="celda.row.nombre.length > 28">{{ celda.row.nombre }}</q-tooltip>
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
                <q-tooltip v-if="celda.row.responsable_nombre.length > 20">{{
                  celda.row.responsable_nombre
                }}</q-tooltip>
              </q-td>
            </template>
            <template #body-cell-estado="celda">
              <q-td :props="celda">
                <q-chip
                  dense
                  square
                  :class="CLASE_ESTADO[celda.row.estado]"
                  class="proyectos-page__chip"
                  :label="ETIQUETA_ESTADO[celda.row.estado] ?? celda.row.estado"
                />
              </q-td>
            </template>
            <template #body-cell-acciones="celda">
              <q-td :props="celda" class="proyectos-page__celda-acciones">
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
            <li v-for="proyecto in proyectos" :key="proyecto.id">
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
                </q-card-section>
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
  </q-page>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useQuasar } from 'quasar'
import { useRoute, useRouter } from 'vue-router'

import ErrorState from '../components/ErrorState.vue'
import InformeHorasProyectos from '../components/InformeHorasProyectos.vue'
import ProyectoFormDialog from '../components/ProyectoFormDialog.vue'
import { listar } from '../services/proyectoService.js'
import { useSessionStore } from '../stores/session.js'
import { fechaParaFormulario } from '../utils/fechasCaso.js'
import { nivelEn } from '../utils/permisos.js'

/*
 * «Proyectos especiales» (128): catálogo de proyectos con su responsable y sus fechas. Con nivel `edicion` se crean y
 * editan; con `lectura` solo se consultan. No se borran: se cierran con el estado «Terminado».
 */

// La tabla cabe desde este ancho; por debajo se usan tarjetas.
const ANCHO_MINIMO_TABLA = 1024
const ESPERA_BUSQUEDA_MS = 300

const ETIQUETA_ESTADO = { activo: 'Activo', en_pausa: 'En pausa', terminado: 'Terminado' }
const CLASE_ESTADO = {
  activo: 'bg-dg-info-fondo text-dg-info-texto',
  en_pausa: 'bg-dg-aviso-fondo text-dg-aviso-texto',
  terminado: 'bg-dg-exito-fondo text-dg-exito',
}
const OPCIONES_FILTRO_ESTADO = [
  { value: '', label: 'Todos' },
  { value: 'activo', label: 'Activo' },
  { value: 'en_pausa', label: 'En pausa' },
  { value: 'terminado', label: 'Terminado' },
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
const usaTabla = computed(() => $q.screen.width >= ANCHO_MINIMO_TABLA)

const busqueda = ref('')
const filtroEstado = ref('')
const proyectos = ref([])
const cargando = ref(true)
// Recarga en silencio: tras guardar o al volver a la pestaña la lista sigue a la vista.
const recargando = ref(false)
const errorCarga = ref(null)
const mensajeError = computed(() => errorCarga.value?.mensaje ?? 'los proyectos.')

const hayFiltros = computed(() => busqueda.value.trim() !== '' || filtroEstado.value !== '')
const textoVacio = computed(() =>
  hayFiltros.value
    ? {
        titulo: 'Ningún proyecto coincide',
        detalle: 'Cambia la búsqueda o el estado para ver más proyectos.',
      }
    : {
        titulo: 'Todavía no hay proyectos',
        detalle: puedeEditar.value
          ? 'Crea el primero con «Nuevo proyecto».'
          : 'Cuando se cree un proyecto, lo verás aquí.',
      },
)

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
  { name: 'fin', label: 'Fin', field: 'fecha_fin', align: 'left', format: formatearFecha },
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
}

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

// Recarga en silencio al volver a la pestaña.
const alCambiarVisibilidad = () => {
  if (document.visibilityState === 'visible' && !cargando.value && !dialogoAbierto.value) {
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
  max-width: 220px;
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
  width: 56px;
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
