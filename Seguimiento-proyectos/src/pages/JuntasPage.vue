<template>
  <q-page class="juntas-page">
    <AvisoSoloLectura
      v-if="!puedeEditar"
      seccion="tu calendario"
      accion="crear, editar ni borrar juntas ni responder invitaciones"
    />
    <q-banner
      v-if="session.esRecepcionista"
      dense
      rounded
      inline-actions
      class="juntas-page__atiende"
      :class="{ 'juntas-page__atiende--sin': atendidos.length === 0 && !agendaId }"
      role="status"
    >
      <template #avatar>
        <q-icon
          :name="agendaId ? 'event_note' : atendidos.length === 0 ? 'event_busy' : 'support_agent'"
        />
      </template>
      {{ textoAviso }}
      <template v-if="accionesDeRecepcion.length > 1" #action>
        <q-btn-dropdown
          flat
          no-caps
          dense
          icon="event_note"
          label="Elegir agenda"
          transition-show="jump-down"
          transition-hide="jump-up"
          class="boton-tonal control-touch boton-presionable"
        >
          <q-list>
            <q-item
              v-for="administrador in atendidos"
              :key="administrador.id"
              v-close-popup
              clickable
              class="control-touch"
              @click="cambiarAgenda(String(administrador.id))"
            >
              <q-item-section>{{ administrador.nombre }}</q-item-section>
            </q-item>
          </q-list>
        </q-btn-dropdown>
      </template>
      <template v-else-if="accionesDeRecepcion.length === 1" #action>
        <q-btn
          v-for="accion in accionesDeRecepcion"
          :key="accion.id ?? 'volver'"
          flat
          no-caps
          dense
          :icon="accion.id ? 'event_note' : 'undo'"
          :label="accion.texto"
          class="boton-tonal control-touch boton-presionable"
          @click="cambiarAgenda(accion.id)"
        >
        </q-btn>
      </template>
    </q-banner>

    <q-banner
      v-else-if="agendaId"
      dense
      rounded
      inline-actions
      class="juntas-page__atiende"
      role="status"
    >
      <template #avatar>
        <q-icon name="event_note" />
      </template>
      Estás viendo la agenda de {{ nombreDeLaAgenda }}.
      <template #action>
        <q-btn
          flat
          no-caps
          dense
          icon="undo"
          label="Volver a mi agenda"
          class="boton-tonal control-touch boton-presionable"
          @click="cambiarAgenda(null)"
        >
        </q-btn>
      </template>
    </q-banner>

    <BarraPeriodo
      :periodo="periodo"
      :vista="vista"
      :opciones-de-vista="OPCIONES_DE_VISTA"
      :guia="textoGuia"
      :resumen-opciones="resumenDeFiltros"
      @update:vista="cambiarVista"
      @anterior="moverA(-1)"
      @hoy="irAHoy"
      @siguiente="moverA(1)"
    >
      <template #proxima>
        <ProximaJunta ref="proximaJunta" @ver="abrirDetalle" />
      </template>

      <template #acciones>
        <q-btn
          v-if="puedeEditar"
          class="boton-moderno juntas-page__nueva control-touch boton-presionable"
          color="primary"
          no-caps
          unelevated
          icon="add_circle"
          label="Nueva junta"
          aria-haspopup="dialog"
          @click="abrirNueva()"
        />
      </template>

      <template #opciones>
        <div class="juntas-page__opciones-grupo">
          <label for="juntas-agenda" class="sr-only">Ver agenda de</label>
          <q-select
            :model-value="agendaId"
            for="juntas-agenda"
            :options="opcionesDeAgenda"
            emit-value
            map-options
            outlined
            dense
            options-dense
            prefix="Ver agenda de:"
            dropdown-icon="expand_more"
            :hide-dropdown-icon="Boolean(agendaId)"
            popup-content-class="menu-seleccion-custom"
            transition-show="jump-down"
            transition-hide="jump-up"
            :transition-duration="180"
            class="filtro-pildora juntas-page__selector"
            :class="{ 'filtro-pildora--activo': agendaId }"
            :loading="cargandoPersonas"
            :use-input="muchasPersonas"
            :hide-selected="muchasPersonas && selectorAbierto"
            :placeholder="muchasPersonas && selectorAbierto ? 'Busca…' : undefined"
            input-class="campo-sin-zoom"
            input-debounce="0"
            @filter="filtrarAgenda"
            @popup-show="selectorAbierto = true"
            @popup-hide="selectorAbierto = false"
            @update:model-value="cambiarAgenda"
          >
            <template #prepend>
              <q-icon name="event_note" />
            </template>
            <template #selected-item="{ opt }">
              <span class="juntas-page__seleccionado">{{ opt.label }}</span>
            </template>
            <template #option="{ itemProps, opt, selected }">
              <q-item-label
                v-if="opt.encabezado"
                :key="`grupo-${opt.label}`"
                header
                class="juntas-page__grupo"
              >
                <q-icon v-if="opt.icono" :name="opt.icono" size="16px" aria-hidden="true" />
                {{ opt.label }}
              </q-item-label>
              <q-item
                v-else
                :key="`persona-${opt.value}`"
                v-bind="itemProps"
                class="item-opcion-custom"
                :class="{ 'opcion-seleccionada': selected }"
              >
                <q-item-section>
                  <q-item-label>{{ opt.label }}</q-item-label>
                  <q-item-label v-if="opt.detalle" caption>{{ opt.detalle }}</q-item-label>
                </q-item-section>
                <q-item-section v-if="selected" side>
                  <q-icon name="check" size="20px" aria-hidden="true" />
                </q-item-section>
              </q-item>
            </template>
            <template #no-option>
              <q-item>
                <q-item-section class="text-dg-texto-secundario">
                  Nadie coincide con tu búsqueda.
                </q-item-section>
              </q-item>
            </template>
            <template #append>
              <q-btn
                v-if="agendaId"
                flat
                round
                dense
                icon="close"
                aria-label="Quitar la agenda elegida y volver a la mía"
                class="filtro-pildora__quitar control-touch boton-presionable"
                @click.stop.prevent="cambiarAgenda(null)"
                @mousedown.stop
                @touchstart.stop
              >
              </q-btn>
            </template>
            <q-tooltip v-if="!selectorAbierto" max-width="320px">
              Elige a otra persona para ver cuándo está ocupada y agendar una junta con ella.
            </q-tooltip>
          </q-select>

          <!-- En celular ya están plegados en «Opciones de la vista»: el panel va directo, sin otro botón. -->
          <FiltrosCalendario
            v-if="$q.screen.lt.sm"
            v-model:ocultos="tiposOcultos"
            v-model:cliente="clienteFiltrado"
            :tipos="tiposDisponibles"
            :hay-filtros="cantidadDeFiltros > 0"
            @quitar="quitarFiltros"
          />
          <q-btn
            v-else
            outline
            no-caps
            color="dg-acento"
            icon="filter_alt"
            label="Filtros"
            :icon-right="filtrosAbiertos ? 'expand_less' : 'expand_more'"
            class="juntas-page__filtros control-touch boton-presionable"
            :aria-expanded="String(filtrosAbiertos)"
            aria-controls="calendario-filtros"
            @click="filtrosAbiertos = !filtrosAbiertos"
          >
            <q-badge
              v-if="cantidadDeFiltros > 0"
              color="primary"
              class="juntas-page__filtros-cantidad"
            >
              {{ cantidadDeFiltros }}<span class="sr-only"> puestos</span>
            </q-badge>
          </q-btn>
        </div>
      </template>
    </BarraPeriodo>

    <div v-if="!$q.screen.lt.sm" v-show="filtrosAbiertos" id="calendario-filtros">
      <FiltrosCalendario
        v-model:ocultos="tiposOcultos"
        v-model:cliente="clienteFiltrado"
        :tipos="tiposDisponibles"
        :hay-filtros="cantidadDeFiltros > 0"
        class="juntas-page__panel-filtros"
        @quitar="quitarFiltros"
      />
    </div>

    <q-banner
      v-if="textoFiltros"
      dense
      rounded
      inline-actions
      class="juntas-page__aviso-filtros"
      role="status"
    >
      <template #avatar>
        <q-icon name="filter_alt" />
      </template>
      {{ textoFiltros }}
      <template #action>
        <q-btn
          flat
          no-caps
          dense
          label="Quitar filtros"
          class="boton-tonal control-touch boton-presionable"
          @click="quitarFiltros"
        />
      </template>
    </q-banner>

    <q-page-sticky
      v-if="$q.screen.lt.sm"
      v-show="puedeEditar"
      class="juntas-page__flotante"
      position="bottom-right"
      :offset="[16, 16]"
    >
      <q-btn
        fab
        color="primary"
        icon="add_circle"
        aria-label="Nueva junta"
        aria-haspopup="dialog"
        class="boton-presionable control-touch"
        @click="abrirNueva()"
      />
    </q-page-sticky>

    <q-banner
      v-if="
        (vencimientosActivos && errorVencimientos) || (cumplimientosActivos && errorCumplimientos)
      "
      dense
      rounded
      class="juntas-page__aviso-vencimientos"
      role="status"
    >
      <template #avatar>
        <q-icon name="event_busy" color="dg-aviso-texto" />
      </template>
      No se pudieron cargar los vencimientos.
      <template #action>
        <q-btn
          flat
          no-caps
          dense
          label="Reintentar"
          class="boton-tonal control-touch boton-presionable"
          @click="reintentarVencimientos()"
        >
        </q-btn>
      </template>
    </q-banner>

    <ScreenLoader v-if="cargando && !cargadoUnaVez" :text="textoCarga" />

    <ErrorState v-else-if="errorCarga && !cargadoUnaVez" :detail="errorCarga" @retry="cargar()" />

    <template v-else>
      <q-banner v-if="errorCarga" dense rounded class="juntas-page__aviso-carga" role="alert">
        <template #avatar>
          <q-icon name="error_outline" color="dg-error" />
        </template>
        {{ errorCarga }}
        <template #action>
          <q-btn
            flat
            no-caps
            dense
            icon="refresh"
            label="Reintentar"
            class="boton-tonal control-touch boton-presionable"
            @click="cargar()"
          >
          </q-btn>
        </template>
      </q-banner>

      <div
        class="juntas-page__contenido"
        :class="{ 'juntas-page__contenido--cargando': cargando }"
        :aria-busy="cargando"
      >
        <q-linear-progress
          v-if="cargando"
          indeterminate
          size="2px"
          color="primary"
          class="juntas-page__progreso"
          aria-label="Actualizando el calendario"
        />

        <q-banner
          v-if="
            juntas.length === 0 &&
            !errorCarga &&
            !textoFiltros &&
            !avisoTaparia &&
            !avisoSinJuntasOculto
          "
          dense
          rounded
          inline-actions
          class="juntas-page__vacio"
          role="status"
        >
          <template #avatar>
            <q-icon name="event_available" color="dg-acento" />
          </template>
          {{ textoVacio }}
          <template #action>
            <q-btn
              flat
              round
              dense
              icon="close"
              aria-label="Quitar este aviso"
              class="juntas-page__vacio-cerrar control-touch boton-presionable"
              @click="quitarAvisoSinJuntas"
            />
          </template>
        </q-banner>

        <AnioJuntas
          v-if="vista === 'anio'"
          :anio="anio"
          :juntas="juntasVisibles"
          :hoy="hoy"
          :fecha="fecha"
          :ausencias="ausenciasVisibles"
          @elegir-dia="elegirDia"
        />

        <CalendarioJuntas
          v-else
          :vista="vista"
          :fecha="fecha"
          :juntas="juntasVisibles"
          :usuario-id="session.id"
          :vencimientos="vencimientos"
          :rol="session.rol ?? ''"
          :agenda-id="agendaId"
          :con-fin-de-semana="conFinDeSemana"
          :resaltada-id="juntaResaltadaId"
          :hoy="hoy"
          :ausencias="ausenciasVisibles"
          @elegir-dia="fijarDia"
          @abrir-junta="abrirDetalle"
          @nueva-junta="abrirNueva"
          @abrir-vencimiento="abrirVencimiento"
        />
      </div>
    </template>

    <JuntaDetalleDialog
      v-if="juntaSeleccionada"
      v-model="detalleAbierto"
      :junta="juntaSeleccionada"
      :solo-lectura="!puedeEditar"
      @editar="abrirEdicion"
      @borrada="alBorrar"
      @respondida="alResponder"
      @cerrada="alCerrarFicha"
    />

    <CumplimientoClientesDialog
      v-if="cumplimientoElegido"
      v-model="clientesAbierto"
      :vencimiento="cumplimientoElegido"
    />

    <JuntaFormDialog
      v-model="formularioAbierto"
      :junta="juntaEnEdicion"
      :fecha-inicial="precarga.fecha"
      :hora-inicial="precarga.hora"
      :invitado-inicial="invitadoInicial"
      :organizador="organizadorDeLaJunta"
      @guardada="alGuardar"
      @cerrada="alCerrarFormulario"
    />
  </q-page>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useQuasar } from 'quasar'
import { useRoute, useRouter } from 'vue-router'

import AnioJuntas from '../components/AnioJuntas.vue'
import AvisoSoloLectura from '../components/AvisoSoloLectura.vue'
import BarraPeriodo from '../components/BarraPeriodo.vue'
import CalendarioJuntas from '../components/CalendarioJuntas.vue'
import CumplimientoClientesDialog from '../components/CumplimientoClientesDialog.vue'
import ErrorState from '../components/ErrorState.vue'
import FiltrosCalendario from '../components/FiltrosCalendario.vue'
import JuntaDetalleDialog from '../components/JuntaDetalleDialog.vue'
import JuntaFormDialog from '../components/JuntaFormDialog.vue'
import ProximaJunta from '../components/ProximaJunta.vue'
import ScreenLoader from '../components/ScreenLoader.vue'
import { listarAuditorias } from '../services/auditoriaService.js'
import { getMisCasos } from '../services/caseService.js'
import { getCasosImportantesCalendario } from '../services/counterService.js'
import { obtenerVencimientosDeCumplimientos } from '../services/cumplimientosService.js'
import {
  agendaDe,
  listar,
  listarAusencias,
  obtener,
  participantesDisponibles,
} from '../services/juntaService.js'
import { useSessionStore } from '../stores/session.js'
import { agruparAusenciasPorDia } from '../utils/ausenciasEnCalendario.js'
import {
  TIPOS_DE_CALENDARIO,
  cumplimientosDelCliente,
  guardarTiposOcultos,
  leerTiposOcultos,
  soloDelCliente,
  textoDeFiltros,
} from '../utils/filtrosCalendario.js'
import { nivelEn } from '../utils/permisos.js'
import {
  accionesDeAtendidos,
  administraAAdministrador,
  agendaInicialDeRecepcion,
  agruparPersonasPorRol,
  conJuntaGuardada,
  esJuntaOcupada,
  hoyISO,
  invitadoInicialDeAlta,
  juntaCaeEnRango,
  leerAgendaDeUrl,
  leerVistaDeUrl,
  moverPeriodo,
  organizadorDeAlta,
  rangoVisible,
  semanaMuestraFinDeSemana,
  sinJunta,
  textoAdministradoresAtendidos,
  textoGuiaCalendario,
  textoPeriodo,
} from '../utils/juntas.js'
import {
  destinoDeVencimiento,
  guardarAvisoSinJuntasOculto,
  leerAvisoSinJuntasOculto,
  puedeVerVencimientos,
  vencimientosDeAuditorias,
  vencimientosDeCasos,
  vencimientosDeCumplimientos,
} from '../utils/vencimientosEnCalendario.js'

/*
 * Calendario de juntas del equipo. La vista y la fecha viajan en la URL
 * (`?vista=semana&fecha=2026-11-18`) para recargar sin perderlas. Cada cambio de periodo pide
 * `GET /juntas` con el rango visible; al volver a la pestaña se recarga en silencio.
 * Con `?juntaId=` (enlace de un aviso de la campana) abre la ficha de esa junta.
 * Con `?agenda=ID` se ve la agenda de otra persona (`GET /juntas/agenda/:id`): las juntas donde participas
 * salen completas y las demás como «Ocupado», sin ficha. Desde esa agenda, «Nueva junta» y los huecos
 * abren el formulario con esa persona ya invitada. La recepcionista es secretaria de los administradores:
 * en la agenda de uno de ellos ve sus juntas completas (también las privadas) y la junta nueva se agenda
 * a nombre de él, sin invitarlo. Solo atiende a los administradores que le configura el despacho
 * (`session.administradoresAtendidos`): arriba se avisa de quién es la agenda que administra y, con uno solo,
 * al entrar sin `?agenda=` se abre la de él. Con los demás administradores es una persona más: «Ocupado».
 * En `?vista=anio` se ven los 12 meses con la cantidad de juntas de cada día; un clic en un día abre la
 * vista Día. En mes, semana y día, el administrador, el contador y el auxiliar ven además el vencimiento
 * de sus casos (no los finalizados) y el contador también el de
 * sus auditorías (no las completadas); quien ve «Cumplimientos», también las obligaciones pendientes, agrupadas por
 * obligación y día (rebanada 178); en la agenda de otra persona no se muestran. Si esa carga falla, las juntas se siguen viendo con un aviso para reintentar.
 * «Filtros» (rebanada 185) oculta tipos, que se recuerdan por cuenta y equipo, y deja ver un solo cliente, que no se recuerda.
 */
const $q = useQuasar()
const route = useRoute()
const router = useRouter()
const session = useSessionStore()

// Permisos por sección (65d): con «Mi Calendario» en lectura se consulta, sin crear, editar, borrar ni responder.
const puedeEditar = computed(() => nivelEn(session, 'seguimiento', 'calendario') === 'edicion')
// Las capas de vencimientos dependen de otras secciones: los casos de todos, de «Resumen del equipo»; las auditorías, de «Auditorías».
const veDespacho = computed(
  () => nivelEn(session, 'seguimiento', 'resumen_equipo') !== 'sin_acceso',
)
const veAuditorias = computed(() => nivelEn(session, 'seguimiento', 'auditorias') !== 'sin_acceso')
const veCumplimientos = computed(
  () => nivelEn(session, 'seguimiento', 'cumplimientos') !== 'sin_acceso',
)

const OPCIONES_DE_VISTA = [
  { label: 'Año', value: 'anio' },
  { label: 'Mes', value: 'mes' },
  { label: 'Semana', value: 'semana' },
  { label: 'Día', value: 'dia' },
]

// «Hoy» se recalcula al volver a la pestaña: una pantalla abierta de un día para otro no se queda atrás.
const hoy = ref(hoyISO())
// La vista inicial depende del ancho solo al entrar; después manda la URL.
const anchoAlEntrar = $q.screen.width

const estado = computed(() => leerVistaDeUrl(route.query, anchoAlEntrar, hoy.value))
const vista = computed(() => estado.value.vista)
const fecha = computed(() => estado.value.fecha)
const rango = computed(() => rangoVisible(vista.value, fecha.value))
const anio = computed(() => Number(fecha.value.slice(0, 4)))

// Persona de `?agenda=` (id como texto) o null si se ve la propia agenda.
const agendaId = computed(() => leerAgendaDeUrl(route.query, session.id))

// Con la lista de «Ver agenda de» abierta no se muestra su tooltip: en celular tapaba las opciones.
const selectorAbierto = ref(false)

const irA = (nuevaVista, nuevaFecha) =>
  router.replace({ query: { ...route.query, vista: nuevaVista, fecha: nuevaFecha } })

const cambiarVista = (nuevaVista) => irA(nuevaVista, fecha.value)
const moverA = (direccion) => irA(vista.value, moverPeriodo(vista.value, fecha.value, direccion))
const irAHoy = () => {
  hoy.value = hoyISO()
  irA(vista.value, hoy.value)
}

// En la vista de año, un clic en un día abre la vista Día de esa fecha.
const elegirDia = (dia) => irA('dia', dia)

// En celular, la tira de la semana y el mes compacto eligen el día sin cambiar de vista.
const fijarDia = (dia) => irA(vista.value, dia)

// --- filtros (rebanada 185) ---------------------------------------------------------------------------

const filtrosAbiertos = ref(false)
const tiposOcultos = ref(leerTiposOcultos(session.id))
watch(tiposOcultos, (ocultos) => guardarTiposOcultos(session.id, ocultos))
// `{ id, nombre }`, o null con todos. No se guarda: nadie debe abrir otro día un calendario incompleto sin darse cuenta.
const clienteFiltrado = ref(null)

// Los vencimientos no salen en la agenda de otra persona ni en la vista de año; allí tampoco se ofrecen.
const conVencimientos = computed(
  () => puedeVerVencimientos(session.rol) && !agendaId.value && vista.value !== 'anio',
)
const tiposDisponibles = computed(() => {
  const disponible = {
    juntas: true,
    casos: conVencimientos.value,
    auditorias: conVencimientos.value && session.rol === 'contador' && veAuditorias.value,
    cumplimientos: conVencimientos.value && veCumplimientos.value,
    ausencias: true,
  }
  return TIPOS_DE_CALENDARIO.filter(({ valor }) => disponible[valor])
})
const tiposVisibles = computed(() =>
  tiposDisponibles.value
    .map(({ valor }) => valor)
    .filter((valor) => !tiposOcultos.value.includes(valor)),
)
const seVe = (tipo) => tiposVisibles.value.includes(tipo)

const cantidadDeFiltros = computed(
  () =>
    tiposDisponibles.value.length - tiposVisibles.value.length + (clienteFiltrado.value ? 1 : 0),
)
const resumenDeFiltros = computed(() => {
  if (cantidadDeFiltros.value === 0) return ''
  return cantidadDeFiltros.value === 1
    ? '1 filtro puesto'
    : `${cantidadDeFiltros.value} filtros puestos`
})
const quitarFiltros = () => {
  tiposOcultos.value = []
  clienteFiltrado.value = null
}

// Un «Ocupado» de otra agenda no dice de qué cliente es: se queda, para no aparentar que está libre.
const pasaFiltros = (junta) =>
  seVe('juntas') &&
  (esJuntaOcupada(junta) || soloDelCliente([junta], clienteFiltrado.value).length > 0)
const juntasVisibles = computed(() => juntas.value.filter(pasaFiltros))
// Una ausencia no es de ningún cliente.
const ausenciasVisibles = computed(() =>
  seVe('ausencias') && !clienteFiltrado.value ? ausenciasPorDia.value : {},
)

const hayVencimientosEnElPeriodo = computed(() =>
  vencimientos.value.some(({ vence }) => vence >= rango.value.desde && vence <= rango.value.hasta),
)
const textoFiltros = computed(() =>
  textoDeFiltros({
    juntasOcultas: !seVe('juntas'),
    cliente: clienteFiltrado.value,
    // Solo se afirma con todo cargado y todos los tipos a la vista.
    vacio:
      vista.value !== 'anio' &&
      tiposVisibles.value.length === tiposDisponibles.value.length &&
      !cargando.value &&
      !errorCarga.value &&
      !errorVencimientos.value &&
      !errorCumplimientos.value &&
      juntasVisibles.value.length === 0 &&
      !hayVencimientosEnElPeriodo.value,
  }),
)

// Sábado y domingo solo se pintan en la semana que tiene juntas o vencimientos en esos días.
const conFinDeSemana = computed(
  () =>
    vista.value === 'semana' &&
    semanaMuestraFinDeSemana(
      fecha.value,
      juntasVisibles.value,
      vencimientos.value.map((vencimiento) => vencimiento.vence),
    ),
)
const periodo = computed(() => textoPeriodo(vista.value, fecha.value, conFinDeSemana.value))

// --- agenda de otra persona --------------------------------------------------------------------------

const personas = ref([])
const cargandoPersonas = ref(false)
// Persona cuya agenda se ve, tal como la devolvió la API ({ id, nombre, rol }); null en la propia.
const usuarioAgenda = ref(null)

// Administradores cuya agenda administra la recepcionista (vacío para los demás roles).
const atendidos = computed(() => session.administradoresAtendidos)
// Con una agenda abierta el aviso habla solo de esa persona; los demás se eligen en «Ver agenda de».
const textoAviso = computed(() => {
  if (!agendaId.value) return textoAdministradoresAtendidos(atendidos.value)
  const suya = atendidos.value.filter((a) => String(a.id) === agendaId.value)
  return suya.length > 0
    ? textoAdministradoresAtendidos(suya)
    : `Estás viendo la agenda de ${nombreDeLaAgenda.value}.`
})
const accionesDeRecepcion = computed(() => accionesDeAtendidos(atendidos.value, agendaId.value))

// Las personas van en categorías, una por rol, con los administradores primero. Los encabezados son opciones
// deshabilitadas (no se pueden elegir). «Tú la administras» sale debajo del nombre del administrador que atiendes.
const textoBusquedaAgenda = ref('')
const muchasPersonas = computed(() => personas.value.length > 10)
const ICONO_DE_GRUPO = { administrador: 'star' }
const opcionesDeAgenda = computed(() => {
  const texto = textoBusquedaAgenda.value.trim().toLocaleLowerCase('es')
  const visibles = texto
    ? personas.value.filter((p) => String(p.nombre).toLocaleLowerCase('es').includes(texto))
    : personas.value
  const opciones = texto ? [] : [{ label: 'Mi agenda', value: null, detalle: '' }]
  for (const grupo of agruparPersonasPorRol(visibles)) {
    opciones.push({
      label: grupo.titulo,
      encabezado: true,
      icono: ICONO_DE_GRUPO[grupo.rol] ?? '',
      disable: true,
    })
    for (const p of grupo.personas) {
      opciones.push({
        label: p.nombre,
        detalle: administraAAdministrador(p, atendidos.value) ? 'Tú la administras' : '',
        value: String(p.id),
      })
    }
  }
  return opciones
})

const filtrarAgenda = (texto, actualizar) => {
  actualizar(() => {
    textoBusquedaAgenda.value = texto
  })
}

const nombreDeLaAgenda = computed(
  () =>
    usuarioAgenda.value?.nombre ??
    personas.value.find((p) => String(p.id) === agendaId.value)?.nombre ??
    'la persona elegida',
)
const textoGuia = computed(() => textoGuiaCalendario(vista.value))
const textoCarga = computed(() =>
  agendaId.value ? `Cargando la agenda de ${nombreDeLaAgenda.value}…` : 'Cargando tus juntas…',
)
const textoVacio = computed(() =>
  agendaId.value ? 'No tiene juntas en este periodo.' : 'No tienes juntas en este periodo.',
)

// Quien quita el aviso ya no lo vuelve a ver: un calendario sin juntas se entiende solo, y los fallos llevan su propio aviso.
const avisoSinJuntasOculto = ref(leerAvisoSinJuntasOculto(session.id))
const quitarAvisoSinJuntas = () => {
  avisoSinJuntasOculto.value = true
  guardarAvisoSinJuntasOculto(session.id)
}

// Persona de la agenda que se ve ahora (null en la propia, aunque quede un valor viejo mientras recarga).
const personaDeLaAgenda = computed(() => (agendaId.value ? usuarioAgenda.value : null))
const organizadorDeLaJunta = computed(() =>
  organizadorDeAlta(session.rol, personaDeLaAgenda.value, atendidos.value),
)
const invitadoInicial = computed(() =>
  invitadoInicialDeAlta(session.rol, personaDeLaAgenda.value, atendidos.value),
)

const cambiarAgenda = (id) => {
  const query = { ...route.query }
  if (id) query.agenda = id
  else delete query.agenda
  router.replace({ query })
}

const cargarPersonas = async () => {
  cargandoPersonas.value = true
  try {
    personas.value = await participantesDisponibles()
  } catch {
    personas.value = []
  } finally {
    cargandoPersonas.value = false
  }
}

// --- datos ----------------------------------------------------------------------------------------

const juntas = ref([])
const cargando = ref(true)
// Verdadero cuando ya hubo una carga buena: desde entonces el calendario no se desmonta al cambiar de periodo.
const cargadoUnaVez = ref(false)
const errorCarga = ref('')
// Solo vale la última petición: una respuesta lenta de un periodo anterior se descarta.
let peticionActual = 0

const MENSAJE_DE_CARGA =
  'Qué ocurrió: No se pudieron cargar las juntas. Sobre: el calendario de juntas. Qué hacer: Pulsa «Reintentar»; si el error continúa, revisa tu conexión.'

/**
 * Carga las juntas del periodo visible. En silencio (al volver a la pestaña) no muestra el
 * indicador de carga y, si falla, conserva lo que ya se veía sin presentarlo como error de un guardado.
 */
const cargar = async ({ silencioso = false } = {}) => {
  const numero = ++peticionActual
  if (!silencioso) {
    cargando.value = true
    errorCarga.value = ''
  }
  try {
    const pedida = agendaId.value
    const respuesta = pedida ? await agendaDe(pedida, rango.value) : null
    const lista = respuesta ? respuesta.juntas : await listar(rango.value)
    if (numero !== peticionActual) return
    juntas.value = lista
    usuarioAgenda.value = respuesta ? respuesta.usuario : null
    errorCarga.value = ''
    cargadoUnaVez.value = true
  } catch (error) {
    if (numero !== peticionActual || silencioso) return
    // Las juntas que se veían son de otro periodo: se vacían para no mostrarlas en el nuevo.
    juntas.value = []
    errorCarga.value = error?.mensaje ?? MENSAJE_DE_CARGA
  } finally {
    if (numero === peticionActual) cargando.value = false
  }
}

watch(
  () => `${rango.value.desde}|${rango.value.hasta}|${agendaId.value}`,
  () => cargar(),
)

// --- ausencias de RH (rebanada 144) ------------------------------------------------------------------

// Lo que decide qué se ve (tipo, horario o solo «Ausente») lo manda el servidor. En «Mi agenda»
// llegan las propias y las del equipo; en la agenda de otra persona, solo las de esa persona.
const ausencias = ref([])
let peticionDeAusencias = 0
const ausenciasPorDia = computed(() =>
  agruparAusenciasPorDia(ausencias.value, rango.value.desde, rango.value.hasta),
)

/**
 * Pide las ausencias del rango visible. Un fallo se ignora: las juntas se ven igual, sin ausencias, y no
 * se presenta como error. Solo vale la última petición.
 */
const cargarAusencias = async () => {
  const numero = ++peticionDeAusencias
  try {
    const lista = await listarAusencias(rango.value.desde, rango.value.hasta, agendaId.value)
    if (numero === peticionDeAusencias) ausencias.value = lista
  } catch {
    if (numero === peticionDeAusencias) ausencias.value = []
  }
}

watch(
  () => `${rango.value.desde}|${rango.value.hasta}|${agendaId.value}`,
  () => cargarAusencias(),
)

// --- vencimientos de casos --------------------------------------------------------------------------

const casosParaVencimientos = ref([])
const auditoriasParaVencimientos = ref([])
const cumplimientosParaVencimientos = ref([])
const vencimientosCargados = ref(false)
const errorVencimientos = ref(false)
const errorCumplimientos = ref(false)
let peticionDeVencimientos = 0

// Casos y auditorías se piden juntos: basta con que se vea uno de los dos.
const vencimientosActivos = computed(() => seVe('casos') || seVe('auditorias'))

const vencimientos = computed(() => {
  const cliente = clienteFiltrado.value
  return [
    ...(seVe('casos')
      ? vencimientosDeCasos(soloDelCliente(casosParaVencimientos.value, cliente))
      : []),
    ...(seVe('auditorias')
      ? vencimientosDeAuditorias(soloDelCliente(auditoriasParaVencimientos.value, cliente))
      : []),
    ...(seVe('cumplimientos')
      ? vencimientosDeCumplimientos(
          cumplimientosDelCliente(cumplimientosParaVencimientos.value, cliente),
          { hoy: hoy.value },
        )
      : []),
  ]
})

// En pantallas anchas el aviso de «sin juntas» flota sobre el calendario y taparía los vencimientos; en celular va arriba.
const avisoTaparia = computed(() => $q.screen.gt.xs && hayVencimientosEnElPeriodo.value)

/**
 * Pide lo que se marca: los casos importantes de todos si eres administrador, los tuyos (con los de tus
 * auxiliares) si eres contador o auxiliar y, si eres contador, también tus auditorías. Si algo falla se
 * muestra el aviso. En silencio conserva lo que ya se veía.
 */
const cargarVencimientos = async ({ silencioso = false } = {}) => {
  const numero = ++peticionDeVencimientos
  if (!silencioso) errorVencimientos.value = false
  try {
    const [casos, auditorias] = await Promise.all([
      session.rol === 'administrador' && veDespacho.value
        ? getCasosImportantesCalendario()
        : getMisCasos(),
      session.rol === 'contador' && veAuditorias.value ? listarAuditorias({ propias: true }) : [],
    ])
    if (numero !== peticionDeVencimientos) return
    casosParaVencimientos.value = casos
    auditoriasParaVencimientos.value = auditorias
    vencimientosCargados.value = true
    errorVencimientos.value = false
  } catch {
    if (numero !== peticionDeVencimientos || silencioso) return
    errorVencimientos.value = true
  }
}

// Al activarse por primera vez se piden; después solo se recargan al volver a la pestaña.
watch(vencimientosActivos, (activos) => {
  if (activos && !vencimientosCargados.value) cargarVencimientos()
})

// Los cumplimientos llegan por rango visible (casos y auditorías llegan completos): se piden al entrar, al cambiar de
// periodo y al volver a mostrarlos. Un fallo no quita los demás vencimientos.
const cumplimientosActivos = computed(() => seVe('cumplimientos'))
let peticionDeCumplimientos = 0

const cargarCumplimientos = async ({ silencioso = false } = {}) => {
  const numero = ++peticionDeCumplimientos
  if (!silencioso) errorCumplimientos.value = false
  try {
    const grupos = await obtenerVencimientosDeCumplimientos(rango.value.desde, rango.value.hasta)
    if (numero !== peticionDeCumplimientos) return
    cumplimientosParaVencimientos.value = grupos
    errorCumplimientos.value = false
  } catch {
    if (numero !== peticionDeCumplimientos || silencioso) return
    cumplimientosParaVencimientos.value = []
    errorCumplimientos.value = true
  }
}

watch(
  () => (cumplimientosActivos.value ? `${rango.value.desde}|${rango.value.hasta}` : ''),
  (rangoPedido) => {
    if (rangoPedido) cargarCumplimientos()
  },
  { immediate: true },
)

const reintentarVencimientos = () => {
  if (errorVencimientos.value) cargarVencimientos()
  if (errorCumplimientos.value) cargarCumplimientos()
}

// Un cumplimiento puede ser de varios clientes: primero se ve de quiénes es y de ahí se abre «Cumplimientos».
const cumplimientoElegido = ref(null)
const clientesAbierto = ref(false)

const abrirVencimiento = (vencimiento) => {
  if (vencimiento.tipo === 'cumplimiento') {
    cumplimientoElegido.value = vencimiento
    clientesAbierto.value = true
    return
  }
  const destino = destinoDeVencimiento(vencimiento, session.rol)
  if (destino) router.push(destino)
}

const alVolverALaPestana = () => {
  if (document.visibilityState !== 'visible') return
  hoy.value = hoyISO()
  cargar({ silencioso: true })
  cargarAusencias()
  if (vencimientosActivos.value) cargarVencimientos({ silencioso: true })
  if (cumplimientosActivos.value) cargarCumplimientos({ silencioso: true })
}

onMounted(() => {
  // Sin vista y fecha en la URL se escriben, para que recargar la página conserve lo que se ve.
  // La recepcionista que atiende a un solo administrador entra directo a la agenda de él; el cambio de
  // `?agenda=` ya dispara la carga, por eso no se pide la propia antes.
  const agendaInicial = agendaInicialDeRecepcion(session.rol, atendidos.value, route.query)
  if (agendaInicial) {
    router.replace({
      query: { ...route.query, vista: vista.value, fecha: fecha.value, agenda: agendaInicial },
    })
  } else {
    if (route.query.vista !== vista.value || route.query.fecha !== fecha.value) {
      irA(vista.value, fecha.value)
    }
    cargar()
  }
  if (vencimientosActivos.value) cargarVencimientos()
  cargarAusencias()
  cargarPersonas()
  abrirJuntaDeLaUrl()
  document.addEventListener('visibilitychange', alVolverALaPestana)
})
onBeforeUnmount(() => document.removeEventListener('visibilitychange', alVolverALaPestana))

// --- diálogos -------------------------------------------------------------------------------------

const juntaSeleccionada = ref(null)
const detalleAbierto = ref(false)
const formularioAbierto = ref(false)
const juntaEnEdicion = ref(null)
const precarga = ref({ fecha: '', hora: '' })

// Los bloques ajenos de la agenda de otra persona no tienen ficha.
const abrirDetalle = (junta) => {
  if (esJuntaOcupada(junta)) return
  juntaSeleccionada.value = junta
  detalleAbierto.value = true
}

// «Nueva junta» sin hueco elegido arranca en el día que se ve, a las 9:00.
const abrirNueva = (hueco = null) => {
  if (!puedeEditar.value) return
  juntaEnEdicion.value = null
  precarga.value = hueco ?? { fecha: fecha.value, hora: '09:00' }
  formularioAbierto.value = true
}

// «Editar» desde la ficha: el formulario se abre cuando la ficha termina de cerrarse, para que no haya dos fondos a la vez.
let edicionPendiente = false

const abrirEdicion = (junta) => {
  if (!puedeEditar.value) return
  juntaEnEdicion.value = junta
  precarga.value = { fecha: '', hora: '' }
  edicionPendiente = true
  detalleAbierto.value = false
}

const alCerrarFicha = () => {
  if (!edicionPendiente) return
  edicionPendiente = false
  formularioAbierto.value = true
}

// Junta resaltada unos 3 s después de guardarla y junta a la que vuelve el foco al cerrar el formulario.
const juntaResaltadaId = ref(null)
let temporizadorResaltado = null
let juntaParaEnfocar = null

const resaltar = (id) => {
  juntaResaltadaId.value = id
  clearTimeout(temporizadorResaltado)
  temporizadorResaltado = setTimeout(() => {
    juntaResaltadaId.value = null
  }, 3000)
}
onBeforeUnmount(() => clearTimeout(temporizadorResaltado))

// El foco vuelve al bloque de la junta si está a la vista; si no hay bloque (por ejemplo, «Ocupado»), no se mueve.
const alCerrarFormulario = async () => {
  const id = juntaParaEnfocar ?? juntaEnEdicion.value?.id ?? null
  juntaParaEnfocar = null
  if (id === null) return
  await nextTick()
  const bloque = document.querySelector(`[data-junta-id="${id}"]`)
  if (!bloque) return
  const sinMovimiento = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  bloque.scrollIntoView({ block: 'nearest', behavior: sinMovimiento ? 'auto' : 'smooth' })
  bloque.focus({ preventScroll: true })
}

/**
 * La junta que devolvió la API entra a la lista al instante. Si cae fuera del periodo o de la vista que se ve,
 * la pantalla navega a su fecha (esa carga ya la reconcilia); si no, una recarga silenciosa lo hace.
 */
const alGuardar = async (guardada) => {
  $q.notify({
    type: 'positive',
    message: pasaFiltros(guardada)
      ? 'Junta guardada.'
      : 'Junta guardada. Tus filtros no la muestran.',
  })
  proximaJunta.value?.recargar()
  const visible = juntaCaeEnRango(guardada, rango.value)
  juntas.value = conJuntaGuardada(juntas.value, guardada, rango.value)
  juntaParaEnfocar = guardada.id
  resaltar(guardada.id)
  if (visible) {
    cargar({ silencioso: true })
    return
  }
  await irA(vista.value, guardada.inicio.slice(0, 10))
  juntas.value = conJuntaGuardada(juntas.value, guardada, rango.value)
}

const alBorrar = (junta) => {
  $q.notify({ type: 'positive', message: 'Junta borrada.' })
  juntas.value = sinJunta(juntas.value, junta.id)
  cargar({ silencioso: true })
  proximaJunta.value?.recargar()
}

// La ficha abierta pasa a la versión nueva (con tu respuesta y el estado) y el calendario se recarga.
// No se notifica: el botón marcado de la ficha ya confirma la respuesta.
const alResponder = (junta) => {
  juntaSeleccionada.value = junta
  cargar({ silencioso: true })
  proximaJunta.value?.recargar()
}

// «Tu próxima junta» (rebanada 42): se refresca sola; aquí, además, tras guardar, borrar o responder.
const proximaJunta = ref(null)

// --- enlace de un aviso ---------------------------------------------------------------------------

/**
 * Abre la ficha de la junta de `?juntaId=` aunque caiga fuera del periodo visible, y quita el
 * parámetro de la URL para que recargar o volver a tocar el mismo aviso funcione de nuevo.
 */
const abrirJuntaDeLaUrl = async () => {
  const juntaId = route.query.juntaId
  if (juntaId === undefined) return
  const resto = { ...route.query }
  delete resto.juntaId
  router.replace({ query: { ...resto, vista: vista.value, fecha: fecha.value } })
  try {
    abrirDetalle(await obtener(String(juntaId)))
  } catch {
    $q.notify({ type: 'warning', message: 'Esa junta ya no está disponible.' })
  }
}

watch(
  () => route.query.juntaId,
  (juntaId) => {
    if (juntaId !== undefined) abrirJuntaDeLaUrl()
  },
  { immediate: true },
)
</script>

<style scoped>
.juntas-page {
  padding: 16px;
}

.juntas-page__atiende {
  margin-bottom: 12px;
  border: 1px solid var(--dg-info-borde);
  background: var(--dg-info-fondo);
  color: var(--dg-info-texto);
}

.juntas-page__atiende--sin {
  border-color: var(--dg-aviso-borde);
  background: var(--dg-aviso-fondo);
  color: var(--dg-aviso-texto);
}

.juntas-page__nueva {
  min-width: 44px;
  min-height: 44px;
  white-space: nowrap;
  flex-shrink: 0;
}

.juntas-page__opciones-grupo {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: nowrap;
  flex-shrink: 0;
}

/* Ancho fijo: si creciera al abrirlo o al elegir un nombre, la cabecera saltaría a otro renglón. */
.juntas-page__selector {
  flex: 0 0 250px;
  min-width: 150px;
}

/* Con otra agenda se da más lugar al nombre. */
.juntas-page__selector.filtro-pildora--activo {
  flex-basis: 380px;
}

/* Nombre y buscador en una línea; cerrado, el buscador no le quita lugar al nombre. */
.juntas-page__selector :deep(.q-field__native) {
  flex-wrap: nowrap;
}

.juntas-page__selector:not(.q-field--focused) :deep(.q-field__input) {
  flex: 0 0 0;
  width: 0;
  min-width: 0 !important;
}

/* El nombre elegido va completo y en una línea; el rol solo sale en la lista de opciones. */
.juntas-page__seleccionado {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.juntas-page__filtros {
  flex-shrink: 0;
  white-space: nowrap;
}

.juntas-page__filtros-cantidad {
  margin-left: 6px;
  font-variant-numeric: tabular-nums;
}

.juntas-page__panel-filtros {
  margin-bottom: 12px;
}

.juntas-page__aviso-filtros {
  margin-bottom: 12px;
  border: 1px solid var(--dg-info-borde);
  background: var(--dg-info-fondo);
  color: var(--dg-info-texto);
}

.juntas-page__aviso-filtros :deep(.q-banner__avatar) {
  align-self: center;
  font-size: 24px;
}

@media (max-width: 599px) {
  .juntas-page__opciones-grupo {
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
  }

  .juntas-page__selector,
  .juntas-page__selector.filtro-pildora--activo {
    min-width: 100%;
    /* En columna, el flex-basis de 250 px sería el alto: se deja al contenido. */
    flex: 0 0 auto;
  }
}

.juntas-page__aviso-vencimientos {
  margin-bottom: 12px;
  border: 1px solid var(--dg-aviso-borde);
  background: var(--dg-aviso-fondo);
  color: var(--dg-aviso-texto);
}

/* El contenido (calendario) se queda montado al cambiar de periodo: con la carga baja su opacidad. */
.juntas-page__contenido {
  position: relative;
  transition: opacity 150ms var(--dg-curva-salida);
}

.juntas-page__contenido--cargando {
  opacity: 0.6;
}

/* Barra fina arriba de la tarjeta: va sobre ella para no cambiar el alto de la página. */
.juntas-page__progreso {
  position: absolute;
  top: 0;
  right: 0;
  left: 0;
  z-index: 3;
  border-radius: 12px 12px 0 0;
}

.juntas-page__aviso-carga {
  margin-bottom: 12px;
  border: 1px solid var(--dg-error-borde-suave);
  background: var(--dg-error-fondo);
  color: var(--dg-error);
}

/* «No tienes juntas»: flota sobre la tarjeta (sin empujar el calendario) y deja pasar los clics a los huecos. */
.juntas-page__vacio {
  position: absolute;
  top: 96px;
  left: 50%;
  z-index: 3;
  width: max-content;
  max-width: calc(100% - 24px);
  transform: translateX(-50%);
  border: 1px solid var(--dg-info-borde);
  background: var(--dg-info-fondo);
  color: var(--dg-info-texto);
  box-shadow: var(--dg-sombra-menu);
  pointer-events: none;
}

.juntas-page__vacio :deep(.q-banner__avatar) {
  align-self: center;
}

/* El aviso deja pasar los clics; su botón sí los recibe. */
.juntas-page__vacio-cerrar {
  pointer-events: auto;
}

/* Sobre el calendario, cuyas capas llegan a 4 (la línea de la hora actual). */
.juntas-page__flotante {
  z-index: 5;
}

@media (max-width: 599px) {
  /* Aire abajo para que el botón flotante no tape el final del calendario. */
  .juntas-page {
    padding-bottom: 88px;
  }

  /* En celular el aviso va arriba del calendario: flotando tapaba una semana de fechas. */
  .juntas-page__vacio {
    position: static;
    width: auto;
    max-width: none;
    margin-bottom: 8px;
    transform: none;
    box-shadow: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .juntas-page__contenido {
    transition: none;
  }
}
</style>
