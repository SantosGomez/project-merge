<template>
  <q-page class="my-cases-page">
    <q-tabs
      v-model="pestana"
      v-pestanas-deslizantes
      no-caps
      inline-label
      align="left"
      active-color="primary"
      indicator-color="primary"
      class="my-cases-page__tabs pestanas-deslizantes"
    >
      <q-tab name="casos" icon="list_alt" label="Mis casos">
        <q-tooltip>Los casos que registraste o te asignaron.</q-tooltip>
      </q-tab>
      <q-tab
        v-if="session.actividadesHabilitadas"
        name="actividades"
        icon="task_alt"
        label="Mis actividades"
        v-show="session.trabajaCasos"
      >
        <q-tooltip>
          Tu jornada de hoy, lo que te toca hacer en el mes, tu calendario de vencimientos y tus
          informes de horas.
        </q-tooltip>
      </q-tab>
    </q-tabs>

    <q-tab-panels
      v-model="pestana"
      keep-alive
      animated
      transition-prev="fade"
      transition-next="fade"
      :transition-duration="150"
      class="my-cases-page__paneles"
    >
      <q-tab-panel name="casos" class="my-cases-page__panel">
        <AvisoSoloLectura
          v-if="soloConsulta"
          seccion="tus casos"
          accion="registrarlos, editarlos, pasarlos ni cambiar su estado"
        />
        <div class="my-cases-page__head">
          <p v-if="soloConsulta" class="my-cases-page__lead">
            Aquí están los casos que registraste, los que te asignó el administrador, los de tus
            auxiliares y los de los contadores a los que apoyas. Solo puedes consultarlos: usa «Ver»
            para abrir la ficha completa.
          </p>
          <p v-else class="my-cases-page__lead">
            Aquí están los casos que registraste, los que te asignó el administrador, los de tus
            auxiliares y los de los contadores a los que apoyas. Cambia el estado desde la lista;
            usa «Ver» para consultar la ficha completa sin cambiarla y «Editar» para
            modificarla.<template v-if="session.esAuxiliar">
              Solo tu contador puede marcar un caso como importante.</template
            >
          </p>
          <q-btn
            v-if="!soloConsulta"
            class="my-cases-page__register-btn control-touch boton-presionable boton-moderno"
            color="primary"
            no-caps
            unelevated
            icon="add_circle"
            label="Registrar caso"
            aria-haspopup="dialog"
            :disable="cases.guardando"
            @click="abrirRegistro"
          >
            <q-tooltip>Abre el formulario para registrar un caso nuevo.</q-tooltip>
          </q-btn>
          <q-select
            :transition-duration="180"
            v-if="contadoresQueMeTienenComoAuxiliar.length > 0"
            v-show="!soloConsulta"
            v-model="contadorSeleccionadoParaRegistro"
            :options="
              contadoresQueMeTienenComoAuxiliar.map((c) => ({ label: c.nombre, value: c.id }))
            "
            @popup-show="selectorAbierto = true"
            @popup-hide="selectorAbierto = false"
            option-label="label"
            option-value="value"
            emit-value
            map-options
            dense
            outlined
            options-dense
            clearable
            dropdown-icon="expand_more"
            popup-content-class="menu-seleccion-custom"
            transition-show="jump-down"
            transition-hide="jump-up"
            class="selector-moderno my-cases-page__registrar-para"
            :disable="cases.guardando"
            label="Registrar caso para"
          >
            <template #prepend><q-icon name="person_add" /></template>
            <q-tooltip v-if="!selectorAbierto"
              >Registra el caso a nombre de este contador (tú eres su auxiliar).</q-tooltip
            >
          </q-select>
          <q-select
            :transition-duration="180"
            v-if="misAuxiliares.length > 0"
            v-show="!soloConsulta"
            v-model="auxiliarSeleccionadoParaRegistro"
            :options="misAuxiliares.map((a) => ({ label: a.nombre, value: a.id }))"
            @popup-show="selectorAbierto = true"
            @popup-hide="selectorAbierto = false"
            option-label="label"
            option-value="value"
            emit-value
            map-options
            dense
            outlined
            options-dense
            clearable
            dropdown-icon="expand_more"
            popup-content-class="menu-seleccion-custom"
            transition-show="jump-down"
            transition-hide="jump-up"
            class="selector-moderno my-cases-page__registrar-para"
            :disable="cases.guardando"
            label="Registrar caso para"
          >
            <template #prepend><q-icon name="person_add" /></template>
            <q-tooltip v-if="!selectorAbierto"
              >Registra el caso a nombre de este auxiliar y le avisa.</q-tooltip
            >
          </q-select>
        </div>

        <!-- Aviso del mapeo (63c): lo antiguo se liga con un cliente del catálogo, sin cambiar su texto. -->
        <q-banner
          v-if="casosSinCliente.length > 0 && !soloConsulta"
          rounded
          dense
          class="my-cases-page__aviso bg-dg-aviso-fondo text-dg-aviso-texto"
          role="status"
        >
          <template #avatar><q-icon name="link_off" aria-hidden="true" /></template>
          Tienes {{ casosSinCliente.length }}
          {{ casosSinCliente.length === 1 ? 'caso' : 'casos' }} sin cliente del catálogo.
          {{ casosSinCliente.length === 1 ? 'Lígalo' : 'Lígalos' }} al catálogo de clientes; el
          texto no cambia.
          <template #action>
            <q-btn
              flat
              no-caps
              icon="link"
              label="Ligar con un cliente"
              aria-haspopup="dialog"
              class="boton-tonal control-touch boton-presionable"
              @click="ligarAbierto = true"
            >
              <q-tooltip
                >Elige el cliente del catálogo de cada caso sin cliente; el texto no
                cambia.</q-tooltip
              >
            </q-btn>
          </template>
        </q-banner>

        <ScreenLoader v-if="screenStateName === SCREEN_STATES.loading" text="Cargando tus casos…" />

        <ErrorState
          v-else-if="screenStateName === SCREEN_STATES.error"
          :detail="mensajeError"
          @retry="retry"
        />

        <div v-else class="my-cases-page__body">
          <EmptyState
            v-if="cases.casos.length === 0"
            title="Todavía no tienes casos"
            message="Registra el primero con «Registrar caso». Los casos que te asigne el administrador también aparecerán aquí."
            action-label="Registrar caso"
            v-show="!soloConsulta"
            @action="abrirRegistro"
          />

          <template v-else>
            <FiltrosCasos v-model="filtros" />

            <div v-if="paginacion.totalPaginas === 0" class="sin-resultados" role="status">
              <q-icon name="filter_alt" size="28px" color="dg-texto-tenue" aria-hidden="true" />
              <p v-if="sonFiltrosIniciales" class="sin-resultados__texto">
                No tienes casos abiertos. Los terminados están en el filtro «Finalizado».
              </p>
              <template v-else>
                <p class="sin-resultados__texto">Ningún caso cumple estos filtros.</p>
                <q-btn
                  flat
                  no-caps
                  icon="filter_alt_off"
                  label="Limpiar filtros"
                  class="sin-resultados__limpiar control-touch boton-presionable boton-tonal"
                  @click="limpiarFiltros"
                >
                  <q-tooltip>Vuelve a mostrar los casos abiertos, sin otros filtros.</q-tooltip>
                </q-btn>
              </template>
            </div>

            <!-- Las filas van directo en la lista: así se pintan los separadores y todas existen en la página. -->
            <q-list v-else bordered separator class="case-list" aria-label="Tus casos">
              <!-- Solo se anima la salida de una fila que pasa a Finalizado; al filtrar no se anima nada. -->
              <TransitionGroup
                name="caso-salida"
                :css="animarSalida"
                :move-class="animarSalida ? 'caso-salida-move' : 'caso-sin-movimiento'"
              >
                <CasoItem
                  v-for="item in filas"
                  :id="`caso-${item.id}`"
                  :key="item.id"
                  tabindex="-1"
                  :class="{ 'caso-resaltado': String(item.id) === casoResaltadoId }"
                  :caso="item"
                  :deshabilitado="guardandoId === item.id"
                  :contador-autenticado-id="contadorAutenticadoId"
                  :puede-marcar-importante="!session.esAuxiliar"
                  :solo-consulta="soloConsulta"
                  :equipo-para-pasar="equipoParaPasar"
                  @pasar="(destino) => pedirPasarCaso(item.id, destino)"
                  @alternar-importante="guardarCambio(item.id, { importante: !item.important })"
                  @cambiar-estado="(v) => guardarCambio(item.id, { estado: v })"
                  @editar="abrirEdicion(item.id)"
                  @ver="abrirDetalle(item.id)"
                />
              </TransitionGroup>
            </q-list>

            <div v-if="paginacion.totalPaginas > 0" class="paginacion">
              <p class="paginacion__texto" aria-live="polite">{{ paginacion.texto }}</p>
              <q-select
                v-model="porPagina"
                :options="OPCIONES_POR_PAGINA"
                dense
                outlined
                options-dense
                dropdown-icon="expand_more"
                popup-content-class="menu-seleccion-custom"
                transition-show="jump-down"
                transition-hide="jump-up"
                :transition-duration="180"
                label="Por página"
                class="paginacion__por-pagina selector-moderno"
                @popup-show="selectorAbierto = true"
                @popup-hide="selectorAbierto = false"
              >
                <template #option="{ itemProps, opt, selected }">
                  <q-item
                    v-bind="itemProps"
                    :class="['item-opcion-custom', { 'opcion-seleccionada': selected }]"
                  >
                    <q-item-section>
                      <q-item-label>{{ opt }}</q-item-label>
                    </q-item-section>
                    <q-item-section v-if="selected" side>
                      <q-icon name="check" size="18px" color="primary" />
                    </q-item-section>
                  </q-item>
                </template>
                <q-tooltip v-if="!selectorAbierto"
                  >Cuántos casos se muestran en cada página.</q-tooltip
                >
              </q-select>
              <q-pagination
                v-if="paginacion.totalPaginas > 1"
                :model-value="paginacion.pagina"
                :max="paginacion.totalPaginas"
                :max-pages="5"
                direction-links
                boundary-numbers
                color="primary"
                active-design="unelevated"
                class="paginacion__paginas"
                @update:model-value="(p) => (pagina = p)"
              />
            </div>
          </template>
          <!-- Con «Mi trabajo» en lectura el vacío no manda a «Registrar caso», que no se ofrece. -->
          <EmptyState
            v-if="soloConsulta && cases.casos.length === 0"
            title="Todavía no tienes casos"
            message="Cuando tengas casos, aparecerán aquí para consultarlos."
          />
        </div>

        <CaseFormDialog
          v-model="dialogoRegistroAbierto"
          :caso="casoEnEdicion"
          :contador-duenio-id="contadorSeleccionadoParaRegistro"
          :auxiliar-destino="auxiliarDestino"
          @registrado="alRegistrar"
          @guardado="alGuardarEdicion"
        />
        <LigarClientesDialog
          v-model="ligarAbierto"
          tipo="casos"
          :registros="casosSinCliente"
          @ligado="cargarCasosSinCliente"
        />
        <CasoDetalleDialog v-if="casoEnDetalle" v-model="detalleAbierto" :caso="casoEnDetalle" />
      </q-tab-panel>

      <q-tab-panel
        v-if="session.actividadesHabilitadas"
        name="actividades"
        class="my-cases-page__panel"
      >
        <MisActividades />
      </q-tab-panel>
    </q-tab-panels>
  </q-page>
</template>

<script setup>
import { computed, nextTick, ref, onBeforeUnmount, onMounted, watch } from 'vue'
import { useQuasar } from 'quasar'
import { useRoute, useRouter } from 'vue-router'

import CaseFormDialog from '../components/CaseFormDialog.vue'
import CasoDetalleDialog from '../components/CasoDetalleDialog.vue'
import CasoItem from '../components/CasoItem.vue'
import EmptyState from '../components/EmptyState.vue'
import ErrorState from '../components/ErrorState.vue'
import AvisoSoloLectura from '../components/AvisoSoloLectura.vue'
import FiltrosCasos from '../components/FiltrosCasos.vue'
import LigarClientesDialog from '../components/LigarClientesDialog.vue'
import MisActividades from '../components/MisActividades.vue'
import ScreenLoader from '../components/ScreenLoader.vue'
import { eventos } from '../services/eventosService.js'
import { listarSinCliente } from '../services/mapeoClientesService.js'
import { useCasesStore } from '../stores/cases.js'
import { useAuxiliaresStore } from '../stores/auxiliares.js'
import { useSessionStore } from '../stores/session.js'
import { STATUS_LABELS } from '../utils/constants.js'
import { nivelEn } from '../utils/permisos.js'
import { casoAFila } from '../utils/filasVista.js'
import {
  FILTROS_INICIALES,
  OPCIONES_POR_PAGINA,
  esCasoProximoAVencer,
  esCasoVencido,
  filtrarCasos,
  filtrosDesdeConsulta,
  hoyLocal,
  paginar,
  ubicarCaso,
} from '../utils/filtrosCasos.js'
import { armarEquipoParaPasar, textoDestino } from '../utils/pasarCaso.js'
import { vPestanasDeslizantes } from '../utils/pestanasDeslizantes.js'
import { SCREEN_STATES, screenState } from '../utils/screenState.js'

const cases = useCasesStore()
const session = useSessionStore()
const auxiliaresStore = useAuxiliaresStore()
const $q = useQuasar()
const route = useRoute()
const router = useRouter()

// Con «Mi trabajo» en lectura se consultan los casos, sin registrar, editar, pasar ni cambiar el estado (65d).
const soloConsulta = computed(() => nivelEn(session, 'seguimiento', 'mi_trabajo') !== 'edicion')

// Con una lista de filtro abierta no se muestra su tooltip: en celular quedaba pegado sobre las opciones.
const selectorAbierto = ref(false)

// Pestaña en la URL (?tab=actividades), como «Mi equipo» en «Mi resumen»; sin parámetro, «Mis casos».
// «Mis actividades» solo existe para las cuentas que tienen el módulo habilitado (en pruebas).
const pestanasDisponibles = computed(() =>
  session.actividadesHabilitadas ? ['casos', 'actividades'] : ['casos'],
)
const pestana = computed({
  get: () =>
    pestanasDisponibles.value.includes(route.query.tab) &&
    (route.query.tab !== 'actividades' || session.trabajaCasos)
      ? route.query.tab
      : 'casos',
  set: (valor) => router.replace({ query: { ...route.query, tab: valor } }),
})

// Id del contador autenticado (texto en la sesión, número en el caso). Se usa para mostrar «de …»
// cuando el caso es de un auxiliar.
const contadorAutenticadoId = computed(() => (session.id ? Number(session.id) : null))

// Contadores para los que el contador autenticado es auxiliar; se usa para registrar casos en su nombre.
const contadoresQueMeTienenComoAuxiliar = ref([])
const contadorSeleccionadoParaRegistro = ref(null)

// Auxiliares del contador autenticado: se les puede registrar un caso a su nombre.
const misAuxiliares = computed(() => (session.esContador ? auxiliaresStore.auxiliares : []))
const auxiliarSeleccionadoParaRegistro = ref(null)
const auxiliarDestino = computed(() => {
  const auxiliar = misAuxiliares.value.find((a) => a.id === auxiliarSeleccionadoParaRegistro.value)
  return auxiliar ? { id: auxiliar.id, nombre: auxiliar.nombre } : null
})

// Equipo al que el contador puede pasar casos (él y sus auxiliares); vacío si no tiene auxiliares.
const equipoParaPasar = computed(() =>
  session.esContador ? armarEquipoParaPasar(session.id, auxiliaresStore.auxiliares) : [],
)

// Confirma y pasa el caso; el store lo mueve de dueño en la lista sin recargar.
const pedirPasarCaso = (caseId, destino) => {
  const cliente = clienteDe(caseId)
  $q.dialog({
    title: 'Pasar caso',
    message: `¿Pasar «${cliente}» a ${textoDestino(destino)}?`,
    cancel: { label: 'Cancelar', flat: true, noCaps: true },
    ok: { label: 'Pasar caso', color: 'primary', noCaps: true },
    persistent: true,
  }).onOk(async () => {
    const nombre = destino.esPropio ? session.nombreVisible : destino.nombre
    guardandoId.value = caseId
    const resultado = await cases.pasarCaso(caseId, destino.id, nombre)
    guardandoId.value = null
    if (resultado.ok) {
      $q.notify({ type: 'positive', message: `Caso pasado a ${textoDestino(destino)}` })
    } else {
      $q.notify({
        type: 'negative',
        message: `No se pasó el caso de ${cliente}.`,
        caption: resultado.error?.mensaje ?? 'Revisa tu conexión y vuelve a intentarlo.',
        timeout: 8000,
      })
      // Conflicto: el caso o el equipo cambiaron; se relee la lista para mostrar lo actual
      if (resultado.error?.codigoHttp === 409) cases.refrescarEnSilencio()
    }
  })
}

// Un caso nuevo tiene un solo destino: elegir un auxiliar suelta al contador y al revés.
watch(auxiliarSeleccionadoParaRegistro, (id) => {
  if (id !== null) contadorSeleccionadoParaRegistro.value = null
})
watch(contadorSeleccionadoParaRegistro, (id) => {
  if (id !== null) auxiliarSeleccionadoParaRegistro.value = null
})

// «Mi resumen» abre esta pantalla ya filtrada (?filtro=vencidos, ?filtro=pendiente…).
const filtros = ref(filtrosDesdeConsulta(route.query.filtro))
const pagina = ref(1)
const porPagina = ref(OPCIONES_POR_PAGINA[0])

// Al cambiar los filtros o el tamaño de página se vuelve a la primera página.
watch([filtros, porPagina], () => {
  pagina.value = 1
})

// «Hoy» se recalcula al volver a la ventana: si la app queda abierta de un día para otro,
// los vencidos y los próximos a vencer se actualizan.
const hoy = ref(hoyLocal())
const actualizarHoy = () => {
  if (document.visibilityState !== 'visible') return
  hoy.value = hoyLocal()
  // Además se relee la lista: un cambio hecho mientras la ventana estaba oculta puede no haber llegado.
  cases.refrescarEnSilencio()
  cargarCasosSinCliente()
}

const paginacion = computed(() =>
  paginar(filtrarCasos(cases.casos, filtros.value, hoy.value), pagina.value, porPagina.value),
)

const filas = computed(() =>
  paginacion.value.elementos.map((caso) => ({
    ...casoAFila(caso),
    vencido: esCasoVencido(caso, hoy.value),
    proximo: esCasoProximoAVencer(caso, hoy.value),
  })),
)

const sonFiltrosIniciales = computed(() =>
  Object.keys(FILTROS_INICIALES).every(
    (clave) => filtros.value[clave] === FILTROS_INICIALES[clave],
  ),
)

const limpiarFiltros = () => {
  filtros.value = { ...FILTROS_INICIALES }
}

// Un fallo al guardar un cambio se avisa aparte: la lista sigue a la vista.
const screenStateName = computed(() =>
  screenState({
    loading: cases.cargando,
    error: cases.error,
    rows: cases.casos,
  }),
)

// Casos propios sin cliente del catálogo (mapeo de la 63c) y el diálogo para ligarlos.
const casosSinCliente = ref([])
const ligarAbierto = ref(false)
const cargarCasosSinCliente = async () => {
  try {
    casosSinCliente.value = await listarSinCliente('casos')
  } catch {
    // En silencio: el aviso solo ayuda; un fallo al leer no es un fallo de lo que se acaba de ligar.
  }
}

const dialogoRegistroAbierto = ref(false)
const casoEnEdicion = ref(null)
// Detalle de solo lectura («Ver»).
const detalleAbierto = ref(false)
const casoEnDetalle = ref(null)
// Fila que se está guardando: solo esa se deshabilita mientras tanto.
const guardandoId = ref(null)
// Se activa solo al finalizar un caso, para que esa fila salga con un fundido (no al filtrar).
const animarSalida = ref(false)
const DURACION_SALIDA_MS = 150

const mensajeError = computed(() => cases.error?.mensaje ?? 'la lista de tus casos.')

const clienteDe = (caseId) =>
  cases.casos.find((caso) => String(caso.id) === String(caseId))?.cliente ?? 'este cliente'

const avisoDeExito = (cliente, cambios) => {
  if (cambios.estado === 'finalizado') {
    return `Caso de ${cliente} marcado como Finalizado. Lo encuentras en el filtro «Finalizado».`
  }
  if (cambios.estado)
    return `Estado cambiado a «${STATUS_LABELS[cambios.estado] ?? cambios.estado}».`
  return 'Cambio guardado.'
}

// Espera que apaga la animación de salida; se cancela al desmontar la vista.
let esperaSalida = null

// Guarda un cambio de estado o de importante. Si falla, el aviso ofrece repetir el mismo cambio.
const guardarCambio = async (caseId, cambios) => {
  if (cases.guardando) return
  const cliente = clienteDe(caseId)
  guardandoId.value = caseId
  if (cambios.estado === 'finalizado') animarSalida.value = true

  const resultado = await cases.actualizarCaso(caseId, cambios)
  guardandoId.value = null
  // Se apaga cuando la fila ya salió, para que el siguiente filtro no se anime.
  if (animarSalida.value) {
    clearTimeout(esperaSalida)
    esperaSalida = setTimeout(() => (animarSalida.value = false), DURACION_SALIDA_MS + 50)
  }

  if (resultado.ok) {
    $q.notify({ type: 'positive', message: avisoDeExito(cliente, cambios) })
  } else if (!resultado.descartado) {
    // Un guardado descartado (llegó otro más nuevo) no es un fallo: no se avisa.
    $q.notify({
      type: 'negative',
      message: `No se guardó el cambio del caso de ${cliente}.`,
      caption: resultado.error?.mensaje ?? 'Revisa tu conexión y vuelve a intentarlo.',
      timeout: 8000,
      actions: [
        {
          label: 'Reintentar',
          color: 'dg-texto-claro',
          noCaps: true,
          handler: () => guardarCambio(caseId, cambios),
        },
      ],
    })
  }
}

const abrirRegistro = () => {
  if (soloConsulta.value) return
  casoEnEdicion.value = null
  dialogoRegistroAbierto.value = true
}

// El mismo diálogo, en modo edición, con el caso tal como lo guarda el store.
const abrirEdicion = (caseId) => {
  casoEnEdicion.value = cases.casos.find((caso) => String(caso.id) === String(caseId)) ?? null
  dialogoRegistroAbierto.value = casoEnEdicion.value !== null
}

// Abre la ficha de solo lectura con los datos completos del caso.
const casoParaDetalle = (caseId) => {
  const caso = cases.casos.find((c) => String(c.id) === String(caseId)) ?? null
  // El POST /casos no devuelve el nombre del contador (sin join); si es el propio, se usa el de la sesión.
  if (
    caso &&
    !caso.nombre_contador &&
    session.nombreVisible &&
    String(caso.contador_id) === String(session.id)
  ) {
    return { ...caso, nombre_contador: session.nombreVisible }
  }
  return caso
}

const abrirDetalle = (caseId) => {
  casoEnDetalle.value = casoParaDetalle(caseId)
  detalleAbierto.value = casoEnDetalle.value !== null
}

/*
 * Si el caso cambia mientras la ficha está abierta (aviso en tiempo real o recarga silenciosa),
 * la ficha recibe la versión nueva y ella misma dice qué cambió. Si el caso ya no está en la
 * lista, la ficha conserva lo último que mostró. Se vigila el caso tal como está en el store:
 * su identidad solo cambia cuando llega una versión nueva.
 */
watch(
  () => cases.casos.find((c) => String(c.id) === String(casoEnDetalle.value?.id)),
  (nuevo) => {
    if (detalleAbierto.value && nuevo) casoEnDetalle.value = casoParaDetalle(nuevo.id)
  },
)

const alGuardarEdicion = () => {
  $q.notify({ type: 'positive', message: 'Cambios guardados.' })
  // Editar un caso antiguo lo liga con su cliente: el aviso se pone al día.
  cargarCasosSinCliente()
}

const alRegistrar = async () => {
  $q.notify({ type: 'positive', message: 'Caso registrado.' })
  cargarCasosSinCliente()

  // Si la lista no había cargado, se recarga para que el caso nuevo quede visible.
  if (cases.error) {
    await cases.reintentar()
  } else if (contadorSeleccionadoParaRegistro.value !== null) {
    // El caso para el contador al que apoyas se guardó en otro store: se relee la lista.
    await cases.refrescarEnSilencio()
  } else if (auxiliarSeleccionadoParaRegistro.value !== null) {
    // Lo mismo con el caso que registraste para uno de tus auxiliares.
    await cases.refrescarEnSilencio()
  }

  // Después de registrar, se limpian los selectores para no crear el siguiente caso
  // para la misma persona por error.
  contadorSeleccionadoParaRegistro.value = null
  auxiliarSeleccionadoParaRegistro.value = null
}

const retry = () => cases.reintentar()

/*
 * Aviso de la campana (?casoId=): cuando la lista termina de cargar, ajusta filtro y página para
 * que el caso quede a la vista, lleva la pantalla hasta él y lo resalta unos segundos.
 * La marca se quita de la dirección para no repetirlo en cada recarga de la lista.
 */
const casoResaltadoId = ref(null)
let temporizadorResaltado = null

const irAlCasoDelAviso = async () => {
  const casoId = route.query.casoId
  if (!casoId || cases.cargando || cases.error) return

  const consultaSinCaso = { ...route.query }
  delete consultaSinCaso.casoId
  router.replace({ query: consultaSinCaso })

  const ubicacion = ubicarCaso(cases.casos, casoId, filtros.value, hoy.value, porPagina.value)
  if (!ubicacion) {
    $q.notify({ type: 'warning', message: 'Ese caso ya no está en tu lista.' })
    return
  }

  filtros.value = ubicacion.filtros
  // El cambio de filtros regresa a la página 1: la página se fija después de ese ajuste.
  await nextTick()
  pagina.value = ubicacion.pagina
  casoResaltadoId.value = String(casoId)
  await nextTick()

  const fila = document.getElementById(`caso-${casoId}`)
  const sinMovimiento = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  fila?.scrollIntoView({ block: 'center', behavior: sinMovimiento ? 'auto' : 'smooth' })
  fila?.focus({ preventScroll: true })

  clearTimeout(temporizadorResaltado)
  temporizadorResaltado = setTimeout(() => {
    casoResaltadoId.value = null
  }, 4000)
}

watch([() => route.query.casoId, () => cases.cargando], irAlCasoDelAviso)
onBeforeUnmount(() => clearTimeout(temporizadorResaltado))

onMounted(async () => {
  cases.cargarCasos()
  cargarCasosSinCliente()
  document.addEventListener('visibilitychange', actualizarHoy)

  const idPropio = Number(session.id)
  if (session.esContador) auxiliaresStore.cargarAuxiliares(idPropio)
  const resultado = await auxiliaresStore.listarContadoresQueMeTienenComoAuxiliar(idPropio)
  if (resultado.ok) {
    contadoresQueMeTienenComoAuxiliar.value = resultado.contadores ?? []
  }
})
onBeforeUnmount(() => document.removeEventListener('visibilitychange', actualizarHoy))

// Tiempo real: si el administrador cambia una prioridad, la lista se actualiza sola
const dejarDeEscuchar = [
  eventos.escuchar('aviso-nuevo', () => cases.refrescarEnSilencio()),
  eventos.escuchar('reconectado', () => cases.refrescarEnSilencio()),
]
onBeforeUnmount(() => dejarDeEscuchar.forEach((dejar) => dejar()))
</script>

<style scoped>
.my-cases-page {
  padding: 16px;
}

.my-cases-page__tabs {
  margin-bottom: 4px;
}

.my-cases-page__paneles {
  background: transparent;
}

.my-cases-page__panel {
  padding: 12px 0 0;
}

.my-cases-page__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 16px;
  margin-bottom: 16px;
}

.my-cases-page__lead {
  flex: 1 1 260px;
  min-width: 0;
  margin: 0;
  color: var(--dg-texto-secundario);
  font-size: 0.95rem;
  line-height: 1.5;
}

.my-cases-page__register-btn:focus-visible {
  outline: 3px solid var(--dg-foco) !important;
  outline-offset: 2px;
}

.my-cases-page__body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.case-list {
  position: relative;
  overflow: hidden;
  border-color: var(--dg-borde);
  border-radius: 10px;
  background: var(--dg-superficie);
}

/* Caso al que llevó un aviso de la campana: marco de acento unos segundos. */
.caso-resaltado {
  box-shadow: inset 0 0 0 2px var(--dg-acento);
  transition: box-shadow 200ms var(--dg-curva-salida);
}

.caso-resaltado:focus {
  outline: none;
}

/*
 * Salida de la fila que pasa a Finalizado: se desvanece y se corre un poco en 150 ms; las de abajo
 * suben con la misma curva. La fila sale del flujo (absolute) para que las demás puedan moverse.
 */
.caso-salida-leave-active {
  position: absolute;
  width: 100%;
  transition:
    opacity 150ms var(--dg-curva-salida),
    transform 150ms var(--dg-curva-salida);
}

.caso-salida-leave-to {
  opacity: 0;
  transform: translateX(16px);
}

.caso-salida-move {
  transition: transform 150ms var(--dg-curva-salida);
}

@media (prefers-reduced-motion: reduce) {
  .caso-salida-leave-active,
  .caso-salida-move {
    transition: opacity 150ms linear;
  }

  .caso-salida-leave-to {
    transform: none;
  }
}

.sin-resultados {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  padding: 16px;
  border: 1px dashed var(--dg-borde-fuerte);
  border-radius: 10px;
  background: var(--dg-superficie);
}

.sin-resultados__texto {
  margin: 0;
  flex: 1 1 220px;
  color: var(--dg-texto-secundario);
  font-size: 0.95rem;
}

.paginacion {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
}

.paginacion__texto {
  margin: 0;
  color: var(--dg-texto-secundario);
  font-size: 0.9rem;
}

.paginacion__por-pagina {
  width: 120px;
}

.paginacion__paginas {
  margin-left: auto;
}

@media (max-width: 599px) {
  .paginacion__paginas {
    margin-left: 0;
  }
}

@media (min-width: 1024px) {
  .my-cases-page {
    padding: 20px 24px;
  }
}

.my-cases-page__registrar-para {
  min-width: 240px;
}
</style>
