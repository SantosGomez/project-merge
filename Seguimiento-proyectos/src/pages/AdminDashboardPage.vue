<template>
  <q-page class="dashboard-page">
    <div class="dashboard-page__inner">
      <q-banner
        v-if="session.esAuxiliar"
        dense
        rounded
        role="status"
        class="bg-dg-info-fondo text-dg-info-texto q-mb-md"
        data-prueba="aviso-auxiliar-equipo"
      >
        <template #avatar>
          <q-icon name="visibility" aria-hidden="true" />
        </template>
        Aquí solo consultas los casos de tu equipo: tu contador es quien asigna casos y cambia
        prioridades.
      </q-banner>
      <AvisoSoloLectura
        v-else-if="!puedeEditar"
        seccion="el resumen del despacho"
        accion="asignar casos ni cambiar prioridades"
      />
      <AvisoCumplimientos v-if="veCumplimientos" despacho />
      <div v-aparecer="{ orden: 0 }" class="dashboard-page__head">
        <div class="dashboard-page__title-area">
          <h2 class="dashboard-page__title">
            Hola<template v-if="session.nombreVisible">, {{ session.nombreVisible }}</template>
          </h2>
          <!-- El texto de ayuda describe la pestaña abierta -->
          <p v-if="enModoDia" class="dashboard-page__lead">
            {{ TEXTO_AYUDA_MODO_DIA }}
          </p>
          <template v-else>
            <!-- 65e: fuera del administrador el resumen es de su equipo, no de todo el despacho -->
            <template v-if="!session.esAdministrador">
              <p v-if="pestana === 'casos'" class="dashboard-page__lead">
                Revisa cuántos {{ textoCasos }} tiene
                <template v-if="veDespacho">todo el despacho</template>
                <template v-else-if="session.esContador">tu equipo (tú y tus auxiliares)</template>
                <template v-else>tu equipo (tu contador y los demás auxiliares)</template>
                en cada estado y selecciona uno para ver sus casos.
              </p>
              <p v-else-if="pestana === 'cumplimientos'" class="dashboard-page__lead">
                {{ TEXTO_AYUDA_CUMPLIMIENTOS }}
              </p>
              <p v-else class="dashboard-page__lead">
                Revisa el avance de tus auditorías: sus indicadores, en qué fase va cada una y qué
                vence después. Haz clic en una auditoría para abrir su ficha.
              </p>
            </template>
            <template v-else>
              <p v-if="pestana === 'casos'" class="dashboard-page__lead">
                Revisa cuántos casos importantes tiene cada contador en cada estado y selecciona uno
                para ver sus casos.
              </p>
              <p v-else-if="pestana === 'cumplimientos'" class="dashboard-page__lead">
                {{ TEXTO_AYUDA_CUMPLIMIENTOS }}
              </p>
              <p v-else class="dashboard-page__lead">
                Revisa el avance de todas las auditorías: sus indicadores, en qué fase va cada una y
                qué vence después. Haz clic en una auditoría para abrir su ficha.
              </p>
            </template>
          </template>
        </div>
        <q-btn
          v-show="puedeAbrirAjustes(session.rol)"
          class="dashboard-page__directory-btn control-touch boton-presionable boton-tonal"
          no-caps
          flat
          icon="groups"
          label="Ver directorio"
          :to="{ name: 'ajustes', query: { tab: 'usuarios' } }"
        >
        </q-btn>
        <!-- El botón de asignar cambia con la pestaña: caso en «Casos», auditoría en «Auditorías» -->
        <template v-if="!enModoDia">
          <q-btn
            v-if="pestana === 'casos'"
            v-show="puedeAsignarCaso"
            class="dashboard-page__asignar-btn control-touch gt-xs boton-presionable boton-moderno"
            color="primary"
            no-caps
            unelevated
            icon="add_circle"
            label="Asignar caso"
            aria-haspopup="dialog"
            :disable="contadores.length === 0"
            @click="dialogoAsignarAbierto = true"
          >
          </q-btn>
          <q-btn
            v-else-if="pestana === 'auditorias'"
            v-show="puedeAsignarAuditoria"
            class="dashboard-page__asignar-btn control-touch gt-xs boton-presionable boton-moderno"
            color="primary"
            no-caps
            unelevated
            icon="add_circle"
            label="Asignar auditoría"
            aria-haspopup="dialog"
            :disable="contadores.length === 0"
            @click="dialogoAuditoriaAbierto = true"
          >
          </q-btn>
        </template>
      </div>

      <!-- Anuncia el cambio de vista a los lectores de pantalla; siempre está montada para que se lea -->
      <p class="sr-only" role="status">{{ anuncioDeVista }}</p>

      <q-banner
        v-if="fallosCalendario.length > 0 && !(todasFallaron && !tuvoDatos)"
        dense
        rounded
        class="dashboard-page__aviso"
        role="alert"
      >
        No se pudo cargar: {{ nombresDeFallos }}. Se muestra lo demás. Pulsa «Reintentar» para
        volver a pedirlo.
        <template #action>
          <q-btn
            flat
            no-caps
            icon="refresh"
            label="Reintentar"
            class="boton-tonal control-touch boton-presionable"
            @click="cargarCalendario()"
          />
        </template>
      </q-banner>

      <ErrorState
        v-if="todasFallaron && !tuvoDatos"
        :detail="`${nombresDeFallos}.`"
        @retry="cargarCalendario()"
      />
      <q-linear-progress
        v-else-if="cargandoCalendario && !tuvoDatos"
        indeterminate
        color="primary"
        class="dashboard-page__progreso"
        aria-label="Cargando lo que requiere atención"
      />
      <ResumenAtencion
        v-else
        v-show="!soloCumplimientos"
        v-aparecer="{ orden: 1 }"
        :cifras="cifras"
        :sin-auditorias="session.esAuxiliar"
        :activo="vista.rango"
        @elegir="elegirRango"
      />

      <div
        class="dashboard-page__cuerpo"
        :class="{ 'dashboard-page__cuerpo--una-columna': soloCumplimientos }"
      >
        <CalendarioAdministrador
          v-show="!soloCumplimientos"
          v-model:contador="contadorElegido"
          v-aparecer="{ orden: 2 }"
          class="dashboard-page__calendario"
          :marcas="marcas"
          :dia-elegido="vista.dia"
          :hoy="hoy"
          :opciones="opcionesDeContadores"
          :compacto="calendarioCompacto"
          @elegir-dia="elegirDia"
        />

        <!-- Entra por partes (pestañas, cifras, contadores); al cambiar de pestaña se repite. -->
        <div class="dashboard-page__principal">
          <VencimientosDelDia
            v-if="enModoDia"
            v-aparecer="{ orden: 3 }"
            ref="vencimientos"
            :elementos="elementosDeLaVista"
            :titulo="tituloDeLaVista"
            :etiqueta-chip="etiquetaDeLaVista"
            :hoy="hoy"
            :mostrar-fecha="vista.rango !== null"
            :texto-vacio="vista.dia ? 'Nada vence este día.' : 'No hay nada en este grupo.'"
            @volver="volverALaVistaGeneral"
          />

          <!-- v-show: al volver de un día o rango no se pierde el contador ni la pestaña abierta -->
          <div v-show="!enModoDia">
            <q-tabs
              v-model="pestana"
              v-aparecer="{ orden: 3 }"
              v-pestanas-deslizantes
              no-caps
              inline-label
              align="left"
              active-color="primary"
              indicator-color="primary"
              class="dashboard-page__tabs pestanas-deslizantes"
            >
              <q-tab name="casos" icon="assignment" label="Casos"> </q-tab>
              <q-tab v-show="veAuditorias" name="auditorias" icon="fact_check" label="Auditorías">
              </q-tab>
              <q-tab
                v-if="veCumplimientosDelEquipo"
                name="cumplimientos"
                icon="event_available"
                label="Cumplimientos"
              />
            </q-tabs>

            <!-- keep-alive: al cambiar de pestaña no se pierde el contador elegido en «Casos» -->
            <q-tab-panels
              v-model="pestana"
              ref="paneles"
              keep-alive
              animated
              transition-prev="fade"
              transition-next="fade"
              :transition-duration="150"
              class="dashboard-page__paneles"
            >
              <q-tab-panel name="casos" class="dashboard-page__panel">
                <ResumenEquipo
                  v-aparecer="{ orden: 4 }"
                  seleccionable
                  :dona="false"
                  titulo="Resumen del despacho"
                  :resumen="resumen"
                  :cargando="cargandoResumen"
                  :error="errorResumen"
                  :activa="filtroKpi"
                  @reintentar="cargarResumen"
                  @seleccionar="alternarFiltroKpi"
                />

                <ScreenLoader
                  v-if="estadoPantalla === SCREEN_STATES.loading"
                  text="Cargando los contadores del equipo y los conteos de sus casos…"
                />

                <ErrorState
                  v-else-if="estadoPantalla === SCREEN_STATES.error"
                  :detail="mensajeError"
                  @retry="reintentar"
                />

                <EmptyState
                  v-else-if="estadoPantalla === SCREEN_STATES.empty"
                  title="No hay contadores registrados"
                  message="El equipo todavía no tiene contadores registrados, por eso no hay conteos ni casos que mostrar."
                />

                <div v-else v-aparecer="{ orden: 5 }" class="dashboard-page__grid">
                  <section class="dashboard-panel" aria-labelledby="counter-list-title">
                    <div class="dashboard-panel__head">
                      <h2 id="counter-list-title" class="dashboard-panel__title">
                        Contadores del equipo
                      </h2>
                      <p class="dashboard-panel__help">
                        Haz clic en el nombre para ver todos sus casos o en un número para ver solo
                        ese estado.
                      </p>
                    </div>

                    <div class="dashboard-panel__body">
                      <q-input
                        v-model="busqueda"
                        dense
                        outlined
                        clearable
                        debounce="150"
                        type="search"
                        label="Buscar contador por nombre"
                        aria-label="Buscar contador por nombre"
                        class="counter-search input-moderno"
                      >
                        <template #prepend>
                          <q-icon name="search" aria-hidden="true" />
                        </template>
                      </q-input>
                      <div class="counter-search__resultado" aria-live="polite">
                        <span
                          >{{ contadoresVisibles.length }} de {{ contadores.length }}
                          {{ contadores.length === 1 ? 'contador' : 'contadores' }}</span
                        >
                        <q-chip
                          v-if="filtroKpi"
                          removable
                          dense
                          color="primary"
                          text-color="dg-superficie"
                          class="counter-search__filtro"
                          :label="`Filtrando: ${ETIQUETAS_KPI[filtroKpi]}`"
                          remove-aria-label="Quitar el filtro de la lista"
                          @remove="filtroKpi = null"
                        />
                      </div>

                      <p
                        v-if="contadoresVisibles.length === 0"
                        class="dashboard-panel__prompt"
                        role="status"
                      >
                        <template v-if="busqueda"
                          >Ningún contador coincide con «{{ busqueda }}»<template v-if="filtroKpi">
                            y tiene casos «{{ ETIQUETAS_KPI[filtroKpi] }}»</template
                          >. Revisa el nombre o borra la búsqueda.</template
                        >
                        <template v-else
                          >{{ textoNingunaCuenta }} tiene {{ textoCasos }} «{{
                            ETIQUETAS_KPI[filtroKpi]
                          }}». Quita el filtro para ver a todos.</template
                        >
                      </p>

                      <q-list v-else tag="ul" class="counter-list">
                        <CounterCountsRow
                          v-for="contador in contadoresVisibles"
                          :key="contador.id"
                          :counter="filaDeCuenta(contador)"
                          :counts="contadoresStore.conteosDe(contador.id)"
                          :selected="contador.id === contadoresStore.contadorSeleccionadoId"
                          :cifra="
                            filtroKpi ? textoCifraKpi(filtroKpi, cifraKpi(contador.id)) : null
                          "
                          :vencidos="filtroKpi === 'vencidos' ? 0 : vencidosDe(contador.id)"
                          :estado-activo="
                            contador.id === contadoresStore.contadorSeleccionadoId
                              ? estadoConteoActivo
                              : null
                          "
                          @select="seleccionar(contador.id)"
                          @filtrar="(estado) => filtrarPorConteo(contador.id, estado)"
                        />
                      </q-list>
                    </div>
                  </section>

                  <!-- Escritorio: el detalle queda al lado de la lista. -->
                  <section
                    v-if="!pantallaChica"
                    class="dashboard-panel"
                    aria-labelledby="counter-detail-title"
                  >
                    <div class="dashboard-panel__head">
                      <h2 id="counter-detail-title" class="dashboard-panel__title">
                        {{ textoCasosTitulo
                        }}<template v-if="contadorSeleccionado">
                          de {{ contadorSeleccionado.nombre }}</template
                        >
                      </h2>
                    </div>

                    <div class="dashboard-panel__body">
                      <DetalleContador
                        v-model:filtros="filtrosDetalle"
                        :contador="contadorSeleccionado"
                        :estado="estadoDetalle"
                        :filas="filasDetalle"
                        :paginacion="paginacionDetalle"
                        :guardando="guardandoPrioridad"
                        :puede-cambiar-prioridad="puedeEditar"
                        :destinos-despacho="destinosDespacho"
                        :todos-los-casos="veDespacho"
                        :es-propio="contadorSeleccionado?.id === Number(session.id)"
                        :error="contadoresStore.errorDetalle"
                        @cambiar-pagina="(p) => (paginaDetalle = p)"
                        @cambiar-prioridad="cambiarPrioridad"
                        @pasar="pedirPasarCaso"
                        @reintentar="reintentarDetalle"
                      />
                    </div>
                  </section>
                </div>

                <!-- Bajo la lista: arriba empujaba a los contadores fuera de la pantalla. -->
                <DonaEstados
                  v-if="resumen && !cargandoResumen && !errorResumen"
                  class="dashboard-page__dona"
                  seleccionable
                  :resumen="resumen"
                  :activa="filtroKpi"
                  @seleccionar="alternarFiltroKpi"
                />
              </q-tab-panel>

              <q-tab-panel name="auditorias" class="dashboard-page__panel">
                <TableroAuditorias ref="tablero" />
              </q-tab-panel>

              <q-tab-panel
                v-if="veCumplimientosDelEquipo"
                name="cumplimientos"
                class="dashboard-page__panel"
              >
                <CumplimientosEquipo
                  :puede-notificar="puedeNotificarClientes"
                  :ve-todos="veCumplimientos"
                />
              </q-tab-panel>
            </q-tab-panels>
          </div>
        </div>
      </div>

      <!--
        Celular y tableta: el detalle sube desde abajo en un diálogo, así no hay que bajar
        hasta el final de la página para verlo ni volver a subir para elegir otro contador.
      -->
      <q-dialog
        v-if="pantallaChica"
        v-model="dialogoDetalle"
        position="bottom"
        :transition-duration="220"
        aria-labelledby="dialogo-detalle-titulo"
      >
        <q-card class="detalle-dialogo">
          <q-card-section class="detalle-dialogo__cabecera">
            <h2 id="dialogo-detalle-titulo" class="detalle-dialogo__titulo">
              {{ textoCasosTitulo }} de {{ contadorSeleccionado?.nombre }}
            </h2>
            <q-btn
              v-close-popup
              flat
              round
              icon="close"
              aria-label="Cerrar el detalle de casos"
              class="control-touch boton-presionable"
            >
            </q-btn>
          </q-card-section>

          <q-separator />

          <q-card-section class="detalle-dialogo__cuerpo">
            <DetalleContador
              v-model:filtros="filtrosDetalle"
              :contador="contadorSeleccionado"
              :estado="estadoDetalle"
              :filas="filasDetalle"
              :paginacion="paginacionDetalle"
              :guardando="guardandoPrioridad"
              :puede-cambiar-prioridad="puedeEditar"
              :destinos-despacho="destinosDespacho"
              :todos-los-casos="veDespacho"
              :es-propio="contadorSeleccionado?.id === Number(session.id)"
              :error="contadoresStore.errorDetalle"
              @cambiar-pagina="(p) => (paginaDetalle = p)"
              @cambiar-prioridad="cambiarPrioridad"
              @pasar="pedirPasarCaso"
              @reintentar="reintentarDetalle"
            />
          </q-card-section>
        </q-card>
      </q-dialog>
      <CaseFormDialog
        v-model="dialogoAsignarAbierto"
        :contadores="contadores"
        @registrado="alAsignar"
      />
      <AuditoriaFormDialog
        v-model="dialogoAuditoriaAbierto"
        :contadores="contadores"
        :es-admin="session.esAdministrador"
        @registrada="alAsignarAuditoria"
      />
      <template v-if="!enModoDia">
        <BotonFlotante
          v-if="pestana === 'casos' && puedeAsignarCaso"
          etiqueta="Asignar caso"
          con-texto
          :disable="contadores.length === 0"
          @click="dialogoAsignarAbierto = true"
        />
        <BotonFlotante
          v-else-if="pestana === 'auditorias' && puedeAsignarAuditoria"
          etiqueta="Asignar auditoría"
          con-texto
          :disable="contadores.length === 0"
          @click="dialogoAuditoriaAbierto = true"
        />
      </template>
    </div>
  </q-page>
</template>

<script setup>
import { useQuasar } from 'quasar'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { reproducirAparicion, vAparecer } from '../utils/aparecer.js'

import BotonFlotante from '../components/BotonFlotante.vue'
import AuditoriaFormDialog from '../components/AuditoriaFormDialog.vue'
import CalendarioAdministrador from '../components/CalendarioAdministrador.vue'
import AvisoCumplimientos from '../components/AvisoCumplimientos.vue'
import AvisoSoloLectura from '../components/AvisoSoloLectura.vue'
import CaseFormDialog from '../components/CaseFormDialog.vue'
import CounterCountsRow from '../components/CounterCountsRow.vue'
import CumplimientosEquipo from '../components/CumplimientosEquipo.vue'
import DetalleContador from '../components/DetalleContador.vue'
import EmptyState from '../components/EmptyState.vue'
import ErrorState from '../components/ErrorState.vue'
import DonaEstados from '../components/DonaEstados.vue'
import ResumenEquipo from '../components/ResumenEquipo.vue'
import ResumenAtencion from '../components/ResumenAtencion.vue'
import ScreenLoader from '../components/ScreenLoader.vue'
import TableroAuditorias from '../components/TableroAuditorias.vue'
import VencimientosDelDia from '../components/VencimientosDelDia.vue'
import { listarAuditorias, listarEntregasCalendario } from '../services/auditoriaService.js'
import { cambiarPrioridadComoAdmin, pasarCaso } from '../services/caseService.js'
import { getCasosImportantesCalendario, getResumenEquipo } from '../services/counterService.js'
import { eventos } from '../services/eventosService.js'
import { useSessionStore } from '../stores/session.js'
import { useCountersStore } from '../stores/counters.js'
import { destinosParaPasarDelDespacho, puedeAbrirAjustes } from '../utils/modulos.js'
import { nivelEn } from '../utils/permisos.js'
import {
  agruparDelDia,
  cifrasDeAtencion,
  TEXTO_AYUDA_MODO_DIA,
  consultaConVista,
  elementosDeRango,
  elementosDelCalendario,
  encabezadoDeDia,
  etiquetaCortaDeDia,
  etiquetaLargaDeDia,
  filtrarPorContador,
  leerVista,
  marcasPorDia,
  opcionesDeContador,
  resumenParaLector,
  tituloDeRango,
} from '../utils/calendarioAdministrador.js'
import { PRIORITY_LABELS } from '../utils/constants.js'
import { casoAFila, contadorAFila } from '../utils/filasVista.js'
import {
  FILTROS_INICIALES,
  contadoresPorKpi,
  filtrarCasos,
  filtrarContadores,
  hoyLocal,
  paginar,
  textoCifraKpi,
} from '../utils/filtrosCasos.js'
import { vPestanasDeslizantes } from '../utils/pestanasDeslizantes.js'
import { SCREEN_STATES } from '../utils/screenState.js'

/*
 * P-2 Dashboard del administrador (RF-11 a RF-15, RF-34 a RF-36, RF-38, RF-39, RNF-02,
 * RNF-03, RNF-08, RNF-09). Obtiene la lista de contadores y sus conteos del backend a
 * través del store y muestra el detalle del contador seleccionado. El estado no se cambia
 * aquí (RF-13); la prioridad sí: se confirma y el backend avisa al contador (el
 * vencimiento no cambia).
 *
 * Al abrir la pantalla se repite la carga completa y no se muestran datos anteriores
 * (RF-34). Si la carga falla, el store descarta los conteos parciales y la selección;
 * el ErrorState ofrece reintentar y P-2 vuelve sin contador seleccionado (RF-36).
 */

const contadoresStore = useCountersStore()
const session = useSessionStore()
// Aviso de obligaciones fiscales vencidas de todo el despacho (rebanada 119).
const veCumplimientos = computed(
  () =>
    session.esAdministrador && nivelEn(session, 'seguimiento', 'cumplimientos') !== 'sin_acceso',
)
const route = useRoute()
const router = useRouter()

// Pestaña en la URL (?tab=auditorias): al volver de una ficha se regresa a la misma pestaña.
// Un enlace viejo con ?tab=calendario abre la vista general (la pestaña ya no existe).
// Permisos por sección (65d): asignar casos y cambiar prioridades piden «Resumen del equipo» en edición; la pestaña
// de auditorías, acceso a «Auditorías» (y asignarlas, edición ahí).
// 65e: «Resumen del equipo» es por equipo (solo el administrador ve todo el despacho) y el auxiliar nunca asigna,
// nunca cambia prioridades ni ve auditorías ahí, aunque tenga edición.
// Rebanada 105: el contador con «Resumen del despacho» ve todo el despacho; con «Puede editar» también cambia la
// prioridad y pasa casos de cualquier persona (el servidor lo vuelve a comprobar).
const veDespacho = computed(
  () => session.esContador && nivelEn(session, 'seguimiento', 'resumen_despacho') !== 'sin_acceso',
)
// Con «Resumen del despacho» se ven todos los casos; sin ella, solo los importantes.
const textoCasos = computed(() => (veDespacho.value ? 'casos' : 'casos importantes'))
const textoNingunaCuenta = computed(() => (veDespacho.value ? 'Ninguna cuenta' : 'Ningún contador'))
const textoCasosTitulo = computed(() => (veDespacho.value ? 'Casos' : 'Casos importantes'))
const editaDespacho = computed(
  () => session.esContador && nivelEn(session, 'seguimiento', 'resumen_despacho') === 'edicion',
)
// Asignar casos nuevos sigue siendo de «Resumen del equipo» en edición: «Resumen del despacho» no lo da.
const puedeAsignarCaso = computed(
  () => nivelEn(session, 'seguimiento', 'resumen_equipo') === 'edicion' && !session.esAuxiliar,
)
const puedeEditar = computed(
  () =>
    (nivelEn(session, 'seguimiento', 'resumen_equipo') === 'edicion' && !session.esAuxiliar) ||
    editaDespacho.value,
)
const veAuditorias = computed(
  () => nivelEn(session, 'seguimiento', 'auditorias') !== 'sin_acceso' && !session.esAuxiliar,
)
// Solo el administrador elige a qué contadores se asigna una auditoría: para los demás el servidor la asigna a quien la registra.
const puedeAsignarAuditoria = computed(
  () =>
    session.esAdministrador &&
    puedeEditar.value &&
    nivelEn(session, 'seguimiento', 'auditorias') === 'edicion',
)
// Rebanada 147: cumplimientos de cada persona, para el administrador y el contador con «Resumen del despacho».
const TEXTO_AYUDA_CUMPLIMIENTOS =
  'Revisa cómo va cada auxiliar y contador con las obligaciones fiscales de sus clientes.'
const veCumplimientosDelEquipo = computed(() => veCumplimientos.value || veDespacho.value)
const puedeNotificarClientes = computed(
  () =>
    editaDespacho.value ||
    (session.esAdministrador && nivelEn(session, 'seguimiento', 'cumplimientos') === 'edicion'),
)
const PESTANAS = ['casos', 'auditorias', 'cumplimientos']
const pestana = computed({
  get: () =>
    PESTANAS.includes(route.query.tab) &&
    (route.query.tab !== 'auditorias' || veAuditorias.value) &&
    (route.query.tab !== 'cumplimientos' || veCumplimientosDelEquipo.value)
      ? route.query.tab
      : 'casos',
  set: (valor) => router.replace({ query: { ...route.query, tab: valor } }),
})

// Las pestañas se conservan en memoria y no se montan de nuevo: al cambiar, se repite su entrada.
const paneles = ref(null)
watch(pestana, () => nextTick(() => reproducirAparicion(paneles.value?.$el)))

/*
 * Calendario y franja «Requiere atención»: casos importantes, auditorías y entregas se piden una
 * sola vez aquí y alimentan la franja, el calendario y el modo día. Cada fuente se pide aparte: si
 * una falla se dice cuál y se muestran las otras. Al releer en silencio un fallo no borra lo que
 * ya se veía.
 */
const hoy = ref(hoyLocal())
const casosCalendario = ref([])
const auditoriasCalendario = ref([])
const entregasCalendario = ref([])
const fallosCalendario = ref([])
const cargandoCalendario = ref(true)
const tuvoDatos = ref(false)
// 0 es «Todos los contadores»; el filtro aplica al calendario, a la franja y al modo día.
const contadorElegido = ref(0)

const todosLosElementos = computed(() =>
  elementosDelCalendario({
    casos: casosCalendario.value,
    auditorias: auditoriasCalendario.value,
    entregas: entregasCalendario.value,
  }),
)
const opcionesDeContadores = computed(() => opcionesDeContador(todosLosElementos.value))
const elementosVisibles = computed(() =>
  filtrarPorContador(todosLosElementos.value, contadorElegido.value || null),
)
const marcas = computed(() => marcasPorDia(elementosVisibles.value, hoy.value))
const cifras = computed(() => cifrasDeAtencion(elementosVisibles.value, hoy.value))

// Si el contador elegido ya no aparece tras releer, se vuelve a «Todos».
watch(opcionesDeContadores, (lista) => {
  if (contadorElegido.value !== 0 && !lista.some((c) => c.id === contadorElegido.value)) {
    contadorElegido.value = 0
  }
})

const NOMBRES_DE_FUENTE = {
  casos: 'los casos importantes',
  auditorias: 'los vencimientos de las auditorías',
  entregas: 'las entregas de auditoría',
}
const nombresDeFallos = computed(() =>
  fallosCalendario.value.map((f) => NOMBRES_DE_FUENTE[f]).join(', '),
)
const todasFallaron = computed(() => fallosCalendario.value.length === 3)

// Evita que una respuesta lenta pise a una más reciente.
let secuenciaCalendario = 0

const cargarCalendario = async ({ silencioso = false } = {}) => {
  const actual = ++secuenciaCalendario
  if (!silencioso) cargandoCalendario.value = true
  const [losCasos, lasAuditorias, lasEntregas] = await Promise.allSettled([
    getCasosImportantesCalendario(),
    veAuditorias.value ? listarAuditorias() : Promise.resolve([]),
    session.esAuxiliar ? Promise.resolve([]) : listarEntregasCalendario(),
  ])
  if (actual !== secuenciaCalendario) return
  const nuevosFallos = []
  const aplicar = (clave, resultado, destino) => {
    if (resultado.status === 'fulfilled') destino.value = resultado.value
    else nuevosFallos.push(clave)
  }
  aplicar('casos', losCasos, casosCalendario)
  aplicar('auditorias', lasAuditorias, auditoriasCalendario)
  aplicar('entregas', lasEntregas, entregasCalendario)
  if (!silencioso || nuevosFallos.length === 0) fallosCalendario.value = nuevosFallos
  if (nuevosFallos.length < 3) tuvoDatos.value = true
  cargandoCalendario.value = false
}

/*
 * Estado en la dirección: ?dia=AAAA-MM-DD o ?rango=vencidos|hoy|semana|entregas abren el modo día;
 * recargar o compartir el enlace conserva lo elegido. Sin ellos se ve la vista general.
 */
const vista = computed(() => leerVista(route.query))
const enModoDia = computed(() => vista.value.dia !== null || vista.value.rango !== null)
// «Requiere atención» y el calendario son de casos y auditorías: en «Cumplimientos» se quitan de en medio.
const soloCumplimientos = computed(() => !enModoDia.value && pestana.value === 'cumplimientos')

const vencimientos = ref(null)

// Qué abrió el modo (una cifra o un día) para devolverle el foco al volver a la vista general.
const origenDeVista = ref(null)

const irALaVista = async (nueva) => {
  await router.replace({ query: consultaConVista(route.query, nueva) })
  await nextTick()
  // El router lleva la página arriba tras navegar: se espera al siguiente cuadro y se corrige.
  requestAnimationFrame(() => {
    if (nueva) {
      vencimientos.value?.enfocar({ alInicio: calendarioCompacto.value })
    } else {
      devolverElFoco()
    }
  })
}

// Botón de un día en la tira de la semana o en el q-date (este se vuelve a pintar: se busca por nombre).
const botonDeDia = (dia) => {
  const [anio, mes, numero] = dia.split('-').map(Number)
  const nombre = `${numero} ${$q.lang.date.months[mes - 1]} ${anio}`.toLowerCase()
  const enTira = document.querySelector(`.semana__dia[data-dia="${dia}"]`)
  if (enTira) return enTira
  return [...document.querySelectorAll('.q-date__calendar-days .q-btn[aria-label]')].find((boton) =>
    boton.getAttribute('aria-label').toLowerCase().startsWith(nombre),
  )
}

const devolverElFoco = () => {
  const origen = origenDeVista.value
  origenDeVista.value = null
  const control = origen?.rango
    ? document.querySelector(`[data-rango="${origen.rango}"]`)
    : origen?.dia
      ? botonDeDia(origen.dia)
      : null
  const destino = control ?? document.querySelector('.dashboard-page__title')
  // El título no es enfocable por sí solo: se le permite recibir el foco por código.
  if (destino && !control) destino.setAttribute('tabindex', '-1')
  destino?.focus()
}

// Solo se recuerda el control que abrió el modo desde la vista general, no los cambios de día.
const recordarOrigen = (origen) => {
  if (!enModoDia.value) origenDeVista.value = origen
}
const elegirDia = (dia) => {
  recordarOrigen({ dia })
  return irALaVista({ dia })
}
const elegirRango = (rango) => {
  recordarOrigen({ rango })
  return irALaVista({ rango })
}
const volverALaVistaGeneral = () => irALaVista(null)

const ETIQUETAS_DE_RANGO = {
  vencidos: 'Vencidos',
  hoy: 'Vencen hoy',
  semana: 'Esta semana',
  entregas: 'Entregas',
}

const elementosDeLaVista = computed(() => {
  if (vista.value.dia) {
    const delDia = agruparDelDia(elementosVisibles.value, vista.value.dia)
    return [...delDia.casos, ...delDia.auditorias, ...delDia.entregas]
  }
  return vista.value.rango
    ? elementosDeRango(elementosVisibles.value, vista.value.rango, hoy.value)
    : []
})
const anuncioDeVista = computed(() => {
  if (!enModoDia.value) return ''
  const etiqueta = vista.value.dia
    ? etiquetaLargaDeDia(vista.value.dia)
    : ETIQUETAS_DE_RANGO[vista.value.rango]
  return resumenParaLector(etiqueta, elementosDeLaVista.value)
})
const tituloDeLaVista = computed(() =>
  vista.value.dia ? encabezadoDeDia(vista.value.dia) : tituloDeRango(vista.value.rango),
)
const etiquetaDeLaVista = computed(() =>
  vista.value.dia ? etiquetaCortaDeDia(vista.value.dia) : ETIQUETAS_DE_RANGO[vista.value.rango],
)

/** Contadores registrados, tal como los entrega el servicio (`{ id, nombre }`). */
const contadores = computed(() => contadoresStore.contadores)

/** Estado general de la pantalla: carga, error, vacío o contenido (RF-34 a RF-36). */
const estadoPantalla = computed(() => contadoresStore.estadoPantalla)

/** Estado del detalle: carga del contador elegido, vacío de casos o contenido (RF-13, RF-14). */
const estadoDetalle = computed(() => contadoresStore.estadoDetalle)

/** Contador cuyo detalle se está viendo, o null (RF-13). */
const contadorSeleccionado = computed(() => contadoresStore.contadorSeleccionado)

/** Búsqueda por nombre: solo oculta filas de la lista; el detalle abierto se conserva. */
const busqueda = ref('')

/*
 * Filtro de las tarjetas y de la dona del resumen: deja solo a los contadores con casos de ese
 * tipo, de más a menos, con su cifra en la fila. Se combina con la búsqueda; el detalle no cambia.
 */
const filtroKpi = ref(null)
const ETIQUETAS_KPI = Object.freeze({
  vencidos: 'Vencidos',
  abiertos: 'Abiertos',
  alta_abiertos: 'Alta sin finalizar',
  pendiente: 'Pendiente',
  en_proceso: 'En proceso',
  finalizado: 'Finalizado',
})
/** Tocar otra vez la tarjeta o el estado activo quita el filtro. */
const alternarFiltroKpi = (clave) => {
  filtroKpi.value = filtroKpi.value === clave ? null : clave
}
const vencidosDe = (contadorId) => resumen.value?.porContador?.[contadorId]?.vencidos ?? 0
const cifraKpi = (contadorId) => resumen.value?.porContador?.[contadorId]?.[filtroKpi.value] ?? 0

// Los auxiliares (despacho completo) se distinguen en la lista.
const filaDeCuenta = (cuenta) => {
  const fila = contadorAFila(cuenta)
  return cuenta.rol === 'auxiliar' ? { ...fila, name: `${fila.name} (auxiliar)` } : fila
}

const contadoresVisibles = computed(() =>
  contadoresPorKpi(
    filtrarContadores(contadores.value, busqueda.value),
    resumen.value?.porContador,
    filtroKpi.value,
  ),
)

/*
 * Filtro de estado del detalle. Los chips y los conteos del contador seleccionado comparten
 * este valor: tocar un conteo lo cambia y el chip correspondiente se marca, y al revés.
 */
const filtrosDetalle = ref({ ...FILTROS_INICIALES, estado: 'todos' })
const paginaDetalle = ref(1)
const POR_PAGINA_DETALLE = 10
/** Estado marcado en los conteos del contador seleccionado (null con «Todos»). */
const estadoConteoActivo = computed(() =>
  filtrosDetalle.value.estado === 'todos' ? null : filtrosDetalle.value.estado,
)

watch(filtrosDetalle, () => {
  paginaDetalle.value = 1
})

const paginacionDetalle = computed(() =>
  paginar(
    filtrarCasos(contadoresStore.casosDetalle, filtrosDetalle.value, hoyLocal()),
    paginaDetalle.value,
    POR_PAGINA_DETALLE,
  ),
)

/** Casos del detalle adaptados a las props de CasoItem (solo lectura). */
const filasDetalle = computed(() => paginacionDetalle.value.elementos.map(casoAFila))

/** Mensaje de tres partes del último error; si no llegó, se describe la carga (RNF-01). */
const mensajeError = computed(
  () => contadoresStore.error?.mensaje ?? 'la carga de los contadores y de sus conteos.',
)

/** Celular y tableta (menos de 1024 px): el detalle se abre en un diálogo en vez del panel. */
const $q = useQuasar()
const pantallaChica = computed(() => $q.screen.lt.md)
// Las dos columnas empiezan en 1280 px; por debajo el calendario es la tira de la semana.
const calendarioCompacto = computed(() => $q.screen.width < 1280)
const dialogoDetalle = ref(false)

// Sin contador seleccionado (falló la carga y se reintentó) no hay detalle que mostrar.
watch(contadorSeleccionado, (contador) => {
  if (!contador) dialogoDetalle.value = false
})

/** Selecciona un contador; por defecto, con todos sus casos importantes (RF-13, RF-15). */
const seleccionar = async (contadorId, estado = 'todos') => {
  filtrosDetalle.value = { ...filtrosDetalle.value, estado }
  // Se abre antes de cargar para que la carga se vea dentro del diálogo.
  if (pantallaChica.value) dialogoDetalle.value = true
  // Si ya era el seleccionado no se vuelve a pedir el detalle: solo cambia el filtro.
  if (contadorId !== contadoresStore.contadorSeleccionadoId) {
    await contadoresStore.seleccionarContador(contadorId)
  }
}

/** Tocar un conteo filtra por ese estado; tocar otra vez el conteo activo quita el filtro. */
const filtrarPorConteo = (contadorId, estado) => {
  const yaActivo =
    contadorId === contadoresStore.contadorSeleccionadoId && estadoConteoActivo.value === estado
  return seleccionar(contadorId, yaActivo ? 'todos' : estado)
}

/** Reintenta la carga completa; P-2 vuelve sin contador seleccionado (RF-36). */
const reintentar = () => contadoresStore.reintentar()

/** Reintenta solo el detalle del contador elegido; la lista no se toca. */
const reintentarDetalle = () =>
  contadoresStore.seleccionarContador(contadoresStore.contadorSeleccionadoId)

/** Mientras se guarda un cambio de prioridad no se aceptan otros. */
const guardandoPrioridad = ref(false)

/**
 * Pide confirmación y cambia la prioridad del caso. El backend avisa al contador
 * (el vencimiento no cambia); el detalle se actualiza sin recargarse y el resumen se vuelve a pedir.
 * @param {Object} caso - fila de CasoItem (`casoAFila`).
 * @param {string} prioridad - 'alta' | 'media' | 'baja'.
 */
const cambiarPrioridad = (caso, prioridad) => {
  if (prioridad === caso.priority || guardandoPrioridad.value) return

  const nombreContador = contadorSeleccionado.value?.nombre ?? 'el contador'
  $q.dialog({
    title: 'Cambiar prioridad',
    message:
      `La prioridad de «${caso.client}» pasará de ${PRIORITY_LABELS[caso.priority]} a ` +
      `${PRIORITY_LABELS[prioridad]} y se avisará a ${nombreContador}. La fecha de vencimiento no cambia.`,
    cancel: {
      label: 'Cancelar',
      flat: true,
      noCaps: true,
      class: 'control-touch boton-presionable',
    },
    ok: {
      label: 'Cambiar prioridad',
      color: 'primary',
      unelevated: true,
      noCaps: true,
      class: 'control-touch boton-presionable',
    },
    persistent: true,
    transitionShow: 'dialogo-entra',
    transitionHide: 'dialogo-sale',
    transitionDuration: 220,
  }).onOk(() => guardarPrioridad(caso, prioridad, nombreContador))
}

/** Guarda la prioridad ya confirmada; si falla, el aviso permite reintentar sin volver a confirmar. */
const guardarPrioridad = async (caso, prioridad, nombreContador) => {
  if (guardandoPrioridad.value) return
  guardandoPrioridad.value = true
  try {
    const actualizado = await cambiarPrioridadComoAdmin(caso.id, prioridad)
    contadoresStore.reemplazarCasoDetalle(actualizado)
    $q.notify({
      type: 'positive',
      message: `Prioridad actualizada. Se avisó a ${nombreContador}.`,
    })
    cargarResumen({ silencioso: true })
  } catch (fallo) {
    $q.notify({
      type: 'negative',
      message: fallo?.mensaje ?? 'No se pudo cambiar la prioridad. Inténtalo de nuevo.',
      timeout: 8000,
      actions: [
        {
          label: 'Reintentar',
          color: 'dg-texto-claro',
          noCaps: true,
          handler: () => guardarPrioridad(caso, prioridad, nombreContador),
        },
      ],
    })
  } finally {
    guardandoPrioridad.value = false
  }
}

// A quién puede pasar casos el contador con «Resumen del despacho» en edición: todos los contadores de la lista.
const destinosDespacho = computed(() =>
  editaDespacho.value ? destinosParaPasarDelDespacho(contadores.value, session.id, null) : [],
)

/** Texto de a quién se avisa: a quien recibe (si no eres tú) y a quien lo tenía (el dueño del detalle abierto). */
const avisoDePasarCaso = (destino) => {
  const dueno = contadorSeleccionado.value?.nombre ?? 'quien lo tenía'
  // El backend no avisa a quien hace el cambio: si eres el dueño, solo se avisa al destino.
  if (contadorSeleccionado.value?.id === Number(session.id))
    return `Se avisará a ${destino.nombre}.`
  return destino.esPropio
    ? `Se avisará a ${dueno}.`
    : `Se avisará a ${destino.nombre} y a ${dueno}.`
}

/** Pide confirmación y pasa el caso a otra persona (contador o auxiliar); el backend avisa a quien lo recibe y a quien lo pierde. */
const pedirPasarCaso = (caso, destino) => {
  if (guardandoPrioridad.value) return
  const nombreDestino = destino.esPropio ? 'tu lista' : destino.nombre
  $q.dialog({
    title: 'Pasar caso',
    message: `¿Pasar «${caso.client}» a ${nombreDestino}? ${avisoDePasarCaso(destino)}`,
    cancel: {
      label: 'Cancelar',
      flat: true,
      noCaps: true,
      class: 'control-touch boton-presionable',
    },
    ok: {
      label: 'Pasar caso',
      color: 'primary',
      unelevated: true,
      noCaps: true,
      class: 'control-touch boton-presionable',
    },
    persistent: true,
    transitionShow: 'dialogo-entra',
    transitionHide: 'dialogo-sale',
    transitionDuration: 220,
  }).onOk(() => guardarPasoDeCaso(caso, destino, nombreDestino))
}

const guardarPasoDeCaso = async (caso, destino, nombreDestino) => {
  if (guardandoPrioridad.value) return
  guardandoPrioridad.value = true
  try {
    await pasarCaso(caso.id, destino.id)
    $q.notify({ type: 'positive', message: `Caso pasado a ${nombreDestino}.` })
    cargarResumen({ silencioso: true })
    cargarCalendario({ silencioso: true })
    contadoresStore.refrescarEnSilencio()
  } catch (fallo) {
    $q.notify({
      type: 'negative',
      message: `No se pasó el caso de ${caso.client}.`,
      caption: fallo?.mensaje ?? 'Revisa tu conexión y vuelve a intentarlo.',
      timeout: 8000,
    })
    // Conflicto: el caso cambió mientras lo pasabas; se relee lo que se ve.
    if (fallo?.codigoHttp === 409) contadoresStore.refrescarEnSilencio()
  } finally {
    guardandoPrioridad.value = false
  }
}

/** Diálogo para registrar un caso a nombre de un contador (el backend le avisa). */
const dialogoAsignarAbierto = ref(false)

/**
 * Tras asignar: avisa y actualiza el resumen y la fila del contador sin esperar al tiempo real.
 * @param {Object} caso - caso asignado, ya traducido.
 */
const alAsignar = (caso) => {
  const nombreContador =
    contadores.value.find((contador) => contador.id === caso.contador_id)?.nombre ?? 'el contador'
  // El dashboard solo muestra casos importantes: si no lo es, se dice por qué no aparece.
  const nota = caso.importante
    ? ''
    : ' No aparece en el dashboard porque no está marcado como importante.'
  $q.notify({ type: 'positive', message: `Caso asignado. Se avisó a ${nombreContador}.${nota}` })
  cargarResumen({ silencioso: true })
  cargarCalendario({ silencioso: true })
  contadoresStore.refrescarEnSilencio(caso.contador_id)
}

/** Diálogo para registrar una auditoría y elegir a sus contadores (pestaña «Auditorías»). */
const dialogoAuditoriaAbierto = ref(false)
const tablero = ref(null)

/** Tras registrar la auditoría: avisa y vuelve a cargar el tablero con sus indicadores. */
const alAsignarAuditoria = (auditoria) => {
  const nombres = auditoria.contadores.map((c) => c.nombre).join(', ') || 'los contadores'
  $q.notify({ type: 'positive', message: `Auditoría asignada a ${nombres}.` })
  tablero.value?.cargar()
  cargarCalendario({ silencioso: true })
}

/*
 * Tarjetas KPI del equipo: se piden aparte de la lista y con su propio estado, así un fallo
 * del resumen no oculta la lista de contadores ni al revés.
 */
const resumen = ref(null)
const cargandoResumen = ref(false)
const errorResumen = ref(null)

// Número de la última petición del resumen: solo la más reciente cuenta y apaga el loader.
let ultimaCargaResumen = 0

// En silencio (eventos y al volver) no se muestra el loader y un fallo conserva las cifras;
// si todavía no hay cifras que conservar, el fallo sí se muestra.
const cargarResumen = async ({ silencioso = false } = {}) => {
  const actual = ++ultimaCargaResumen
  if (!silencioso) {
    cargandoResumen.value = true
    errorResumen.value = null
  }
  try {
    const datos = await getResumenEquipo(
      veDespacho.value ? { despacho: true } : { soloImportantes: true },
    )
    if (actual !== ultimaCargaResumen) return
    resumen.value = datos
    errorResumen.value = null
  } catch (fallo) {
    if (actual !== ultimaCargaResumen) return
    if (!silencioso || resumen.value === null) errorResumen.value = fallo
  } finally {
    if (actual === ultimaCargaResumen) cargandoResumen.value = false
  }
}

/*
 * Tiempo real: cuando un contador registra o edita un caso (o cambia una prioridad), el resumen
 * y ese contador se actualizan solos, sin parpadeo. Al reconectarse se refresca todo por si se
 * perdió algún aviso.
 */
const dejarDeEscuchar = [
  eventos.escuchar('caso-actualizado', ({ contadorId }) => {
    cargarResumen({ silencioso: true })
    contadoresStore.refrescarEnSilencio(contadorId)
  }),
  eventos.escuchar('reconectado', () => {
    cargarResumen({ silencioso: true })
    contadoresStore.refrescarEnSilencio()
  }),
]
onBeforeUnmount(() => dejarDeEscuchar.forEach((dejar) => dejar()))

// Al volver a la pestaña (por ejemplo, al día siguiente) se refrescan cifras y conteos sin loader.
const alVolver = () => {
  if (document.visibilityState !== 'visible') return
  hoy.value = hoyLocal()
  cargarResumen({ silencioso: true })
  cargarCalendario({ silencioso: true })
  contadoresStore.refrescarEnSilencio()
}
document.addEventListener('visibilitychange', alVolver)
onBeforeUnmount(() => document.removeEventListener('visibilitychange', alVolver))

onMounted(async () => {
  cargarResumen()
  cargarCalendario()
  // «Resumen del despacho» (105): la lista pide todas las cuentas con todos sus casos.
  contadoresStore.fijarModoDespacho(veDespacho.value)

  /*
   * RF-17: P-3 deja el contador elegido en el store antes de abrir P-2. La carga de P-2
   * reinicia la selección, así que se guarda aquí y se restablece al terminar, siempre que
   * el contador siga existiendo. Sin selección previa, P-2 se abre sin detalle (RF-13).
   */
  const seleccionPrevia = contadoresStore.contadorSeleccionadoId

  await contadoresStore.cargarContadores()

  if (seleccionPrevia === null) {
    return
  }

  const existe = contadoresStore.contadores.some((contador) => contador.id === seleccionPrevia)

  if (existe) {
    await contadoresStore.seleccionarContador(seleccionPrevia)
  }
})
</script>

<style scoped>
.dashboard-page {
  padding: 16px;
}

.dashboard-page__inner {
  width: 100%;
  min-width: 0;
}

.dashboard-page__tabs {
  margin-bottom: 4px;
}

.dashboard-page__paneles {
  background: transparent;
}

/* Sin el relleno propio del panel: el contenido conserva su acomodo de antes */
.dashboard-page__panel {
  padding: 12px 0 0;
}

.dashboard-page__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px 20px;
  margin-bottom: 20px;
}

.dashboard-page__title-area {
  flex: 1 1 300px;
  min-width: 0;
}

.dashboard-page__title {
  margin: 0 0 6px;
  color: var(--dg-texto);
  font-size: clamp(1.35rem, 3.5vw, 1.8rem);
  font-weight: 700;
  line-height: 1.25;
}

.dashboard-page__lead {
  margin: 0;
  color: var(--dg-texto-tenue);
  font-size: 0.95rem;
  line-height: 1.5;
}

/* El botón de Quasar trae la clase `no-outline`; el foco se refuerza a propósito (RNF-07). */
.dashboard-page__directory-btn:focus-visible,
.dashboard-page__asignar-btn:focus-visible {
  outline: 3px solid var(--dg-foco) !important;
  outline-offset: 2px;
}

.dashboard-page__progreso {
  margin-bottom: 16px;
}

.dashboard-page__aviso {
  margin-bottom: 16px;
  background: var(--dg-aviso-fondo);
  color: var(--dg-aviso-texto);
}

/* Móvil y tableta: calendario (tira de la semana) y, debajo, las pestañas o el modo día */
.dashboard-page__cuerpo {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
  min-width: 0;
}

.dashboard-page__principal {
  min-width: 0;
  container-type: inline-size;
}

.dashboard-page__grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
  min-width: 0;
}

.dashboard-page__dona {
  margin-top: 16px;
}

.dashboard-panel {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 12px;
  border: 1px solid var(--dg-borde);
  border-radius: 12px;
  background: var(--dg-fondo-panel);
}

.dashboard-panel__head {
  margin-bottom: 12px;
}

.dashboard-panel__title {
  margin: 0 0 6px;
  color: var(--dg-texto);
  font-size: 1.15rem;
  line-height: 1.25;
}

.dashboard-panel__help {
  margin: 0;
  color: var(--dg-texto-tenue);
  font-size: 0.85rem;
  line-height: 1.45;
}

.dashboard-panel__body {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}

/* La búsqueda queda fija arriba cuando la lista se desplaza dentro del panel (escritorio). */
.counter-search {
  position: sticky;
  top: 0;
  z-index: 1;
  background: var(--dg-fondo-panel);
}

.counter-search__resultado {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  margin: -4px 0 0;
  color: var(--dg-texto-secundario);
  font-size: 0.85rem;
}

.counter-search__filtro {
  margin: 0;
}

.dashboard-panel__prompt {
  margin: 0;
  padding: 20px 16px;
  border: 1px dashed var(--dg-borde-discontinuo);
  border-radius: 10px;
  background: var(--dg-superficie);
  color: var(--dg-texto-secundario);
  font-size: 0.95rem;
  line-height: 1.5;
  text-align: center;
}

.counter-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
  min-width: 0;
}

/* Diálogo del detalle (celular y tableta): sube desde abajo y deja ver la lista arriba. */
.detalle-dialogo {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 720px;
  max-height: 85vh;
  border-radius: 16px 16px 0 0;
  background: var(--dg-fondo-panel);
}

.detalle-dialogo__cabecera {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 8px 8px 16px;
}

.detalle-dialogo__titulo {
  flex: 1 1 auto;
  min-width: 0;
  margin: 0;
  color: var(--dg-texto);
  font-size: 1.1rem;
  font-weight: 600;
  line-height: 1.3;
  overflow-wrap: anywhere;
}

/* Solo los casos se desplazan; la cabecera con el botón de cerrar queda siempre a la vista. */
.detalle-dialogo__cuerpo {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
}

/* La columna derecha es más angosta: lista y detalle van lado a lado solo si caben */
@container (min-width: 820px) {
  .dashboard-page__grid {
    grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
    align-items: start;
  }
}

/* RNF-02: una columna con 720 px de ancho como máximo, centrada, entre 600 y 1023 px. */
@media (min-width: 600px) and (max-width: 1023px) {
  .dashboard-page__inner {
    max-width: 720px;
    margin: 0 auto;
  }
}

/*
 * RNF-09: desde 1024 px hay varias columnas y cada lista se recorre con desplazamiento
 * vertical propio, sin paginación y sin recortar filas.
 */
@media (min-width: 1024px) {
  .dashboard-page {
    padding: 20px 24px;
  }

  .dashboard-panel__body {
    max-height: 52vh;
    overflow-y: auto;
    padding-right: 4px;
  }
}

/* Dos columnas: calendario compacto a la izquierda; pestañas o modo día a la derecha */
@media (min-width: 1280px) {
  .dashboard-page__cuerpo {
    grid-template-columns: 320px minmax(0, 1fr);
    align-items: start;
  }

  .dashboard-page__cuerpo--una-columna {
    grid-template-columns: minmax(0, 1fr);
  }

  .dashboard-page__calendario {
    position: sticky;
    top: 16px;
  }
}

/* Con la columna derecha angosta el resumen del equipo baja la dona y las tarjetas a su propia fila */
@container (max-width: 1000px) {
  .dashboard-page__principal :deep(.resumen-equipo__contenido) {
    flex-wrap: wrap;
  }

  .dashboard-page__principal :deep(.resumen-equipo__tarjetas),
  .dashboard-page__principal :deep(.dona-estados) {
    flex: 1 1 100%;
  }
}
</style>
