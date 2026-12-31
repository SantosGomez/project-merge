<template>
  <q-page class="monitoreo-sat">
    <header class="monitoreo-sat__encabezado">
      <div>
        <h2 class="monitoreo-sat__titulo">Monitoreo SAT</h2>
        <p class="monitoreo-sat__lead">
          Constancia de Situación Fiscal y Opinión del cumplimiento 32-D de cada cliente.
        </p>
      </div>
      <p class="monitoreo-sat__revision">
        <span class="text-weight-bold">Última revisión: {{ textoUltimaRevision }}</span>
        <span
          >{{ descargas.completos }} de {{ descargas.esperados }} clientes con constancia y opinión
          32-D de hoy<template v-if="descargas.sinDescarga">
            · {{ descargas.sinDescarga }} sin descarga</template
          ></span
        >
      </p>
    </header>

    <!-- En celular no: el motor corre en la PC del despacho y el visor está en la barra inferior. -->
    <q-card v-if="puedeEditar && !$q.screen.lt.sm" flat bordered class="monitoreo-sat__origen">
      <q-card-section class="monitoreo-sat__origen-cuerpo">
        <q-icon name="folder_open" size="24px" color="primary" aria-hidden="true" />
        <div class="monitoreo-sat__origen-texto">
          <div class="text-weight-bold">Cargar resultados del SAT</div>
          <div class="text-dg-texto-secundario" role="status" aria-live="polite">
            {{ textoEstadoCarga }}
          </div>
        </div>
        <div class="monitoreo-sat__origen-acciones">
          <input
            ref="selectorCarpeta"
            type="file"
            webkitdirectory
            multiple
            class="sr-only"
            tabindex="-1"
            aria-hidden="true"
            @change="alElegirCarpeta"
          />
          <q-btn
            v-if="motorEstado.disponible"
            unelevated
            no-caps
            color="dg-acento"
            :icon="motorEstado.enCurso ? undefined : 'play_arrow'"
            :label="motorEstado.enCurso ? undefined : 'Ejecutar descarga ahora'"
            class="control-touch boton-presionable monitoreo-sat__boton-descarga"
            :class="{ 'monitoreo-sat__boton-en-curso': motorEstado.enCurso }"
            :aria-disabled="motorEstado.enCurso"
            :disable="importando"
            @click="!motorEstado.enCurso && confirmarDescarga()"
          >
            <!-- Sin :loading: el spinner solo tapaba el texto; aquí se ve qué pasa y cuánto lleva -->
            <template v-if="motorEstado.enCurso">
              <q-spinner size="18px" class="q-mr-sm" aria-hidden="true" />
              <span>
                Descargando<span v-if="tiempoTranscurrido">
                  · <span class="monitoreo-sat__tiempo">{{ tiempoTranscurrido }}</span></span
                >
              </span>
            </template>
          </q-btn>
          <q-btn
            v-if="motorEstado.disponible && motorEstado.enCurso"
            outline
            no-caps
            color="dg-error"
            icon="stop"
            label="Detener"
            class="control-touch boton-presionable"
            :loading="deteniendo"
            @click="confirmarDetener"
          />
          <q-btn
            v-if="motorEstado.disponible"
            outline
            no-caps
            color="dg-acento"
            icon="badge"
            label="Clientes e.firma"
            class="control-touch boton-presionable"
            @click="mostrarMotorDialog = true"
          />
          <q-btn
            outline
            no-caps
            color="dg-acento"
            icon="picture_as_pdf"
            label="Visor de PDFs"
            class="control-touch boton-presionable"
            :to="{ name: 'sat-visor' }"
          />
          <!-- Sin motor aquí, se deja una orden que recoge la PC del despacho (rebanada 174) -->
          <q-btn
            v-if="mostrarBotonOrden"
            unelevated
            no-caps
            color="dg-acento"
            icon="cloud_download"
            label="Descargar del SAT ahora"
            class="control-touch boton-presionable"
            :loading="ordenando"
            :disable="ordenActiva(orden) || importando"
            @click="confirmarOrden"
          />
          <!-- Sin motor en este servidor (producción en Docker), los resultados se cargan desde la carpeta -->
          <q-btn
            v-if="!motorEstado.disponible"
            :unelevated="!mostrarBotonOrden"
            :outline="mostrarBotonOrden"
            no-caps
            color="dg-acento"
            icon="folder_open"
            label="Elegir carpeta"
            class="control-touch boton-presionable"
            :loading="importando"
            :disable="motorEstado.enCurso"
            @click="selectorCarpeta.click()"
          />
        </div>
      </q-card-section>
    </q-card>

    <q-card
      v-if="puedeVerSolicitudes"
      flat
      bordered
      class="monitoreo-sat__solicitudes"
      aria-labelledby="sat-solicitudes-titulo"
    >
      <q-card-section class="monitoreo-sat__solicitudes-encabezado">
        <q-icon name="vpn_key" size="24px" color="dg-texto-secundario" aria-hidden="true" />
        <div class="monitoreo-sat__origen-texto">
          <h3 id="sat-solicitudes-titulo" class="monitoreo-sat__solicitudes-titulo">
            {{ tituloSolicitudes }}
          </h3>
          <p
            class="q-ma-none"
            :class="resumenEfirmas.conError ? 'text-dg-error' : 'text-dg-texto-secundario'"
          >
            {{ resumenEfirmas.texto }}
          </p>
        </div>
        <div class="monitoreo-sat__origen-acciones">
          <q-btn
            outline
            no-caps
            color="dg-acento"
            icon="history"
            label="Ver solicitudes"
            class="control-touch boton-presionable"
            @click="abrirHistorial"
          />
          <q-btn
            v-if="puedeRegistrarEfirma"
            unelevated
            no-caps
            color="dg-acento"
            icon="vpn_key"
            label="Registrar e.firma"
            class="control-touch boton-presionable"
            :disable="!cifradoDisponible"
            @click="mostrarSolicitudDialog = true"
          />
        </div>
      </q-card-section>

      <q-card-section v-if="puedeRegistrarEfirma && !cifradoDisponible" class="q-pt-none">
        <q-banner dense rounded role="status" class="bg-dg-aviso-fondo text-dg-aviso-texto">
          <template #avatar><q-icon name="lock" aria-hidden="true" /></template>
          Para registrar una e.firma abre Delgrow Flow con https
        </q-banner>
      </q-card-section>
    </q-card>

    <ErrorState
      v-if="errorCarga"
      :detail="errorCarga.mensaje ?? 'el resumen del SAT.'"
      @retry="cargar"
    />
    <q-inner-loading :showing="cargando && !errorCarga" label="Cargando el resumen del SAT…" />

    <section v-if="!errorCarga" class="monitoreo-sat__tarjetas" aria-label="Resumen del monitoreo">
      <q-card
        v-for="tarjeta in tarjetas"
        :key="tarjeta.clave"
        flat
        bordered
        :tag="tarjeta.filtro ? 'button' : 'div'"
        :type="tarjeta.filtro ? 'button' : undefined"
        :aria-pressed="tarjeta.filtro ? String(tarjeta.activa) : undefined"
        class="monitoreo-sat__tarjeta"
        :class="{
          'monitoreo-sat__tarjeta--alerta': tarjeta.alerta,
          'monitoreo-sat__tarjeta--filtra boton-presionable': tarjeta.filtro,
          'monitoreo-sat__tarjeta--activa': tarjeta.activa,
        }"
        @click="tarjeta.filtro && filtrarPorTarjeta(tarjeta)"
      >
        <q-card-section tag="span" class="monitoreo-sat__tarjeta-cuerpo">
          <span class="monitoreo-sat__cifra">{{ tarjeta.valor }}</span>
          <span class="monitoreo-sat__etiqueta">{{ tarjeta.etiqueta }}</span>
          <span v-if="tarjeta.filtro" class="monitoreo-sat__tarjeta-accion">
            {{ tarjeta.activa ? 'Quitar filtro' : tarjeta.accion }}
          </span>
        </q-card-section>
      </q-card>
    </section>

    <div v-if="!errorCarga" class="monitoreo-sat__barra">
      <label for="sat-busqueda" class="sr-only">Buscar cliente</label>
      <q-input
        v-model="busqueda"
        for="sat-busqueda"
        type="search"
        outlined
        dense
        clearable
        placeholder="Buscar por RFC o nombre del cliente"
        class="input-moderno monitoreo-sat__busqueda"
      >
        <template #prepend><q-icon name="search" aria-hidden="true" /></template>
      </q-input>
      <q-btn
        outline
        no-caps
        color="dg-acento"
        icon="filter_alt"
        label="Filtros"
        :icon-right="mostrarFiltros ? 'expand_less' : 'expand_more'"
        class="control-touch boton-presionable"
        :aria-expanded="String(mostrarFiltros)"
        aria-controls="sat-filtros"
        @click="mostrarFiltros = !mostrarFiltros"
      />
      <q-toggle v-model="filtros.alerta" label="Solo clientes con alerta" />
      <span class="text-caption text-dg-texto-secundario">
        Alerta: opinión 32-D negativa o e.firma que vence en {{ DIAS_AVISO_EFIRMA }} días o menos.
        La e.firma va en verde de 90 a 61 días, amarillo de 60 a 31 y rojo de 30 a vencida.
      </span>
    </div>

    <div v-if="!errorCarga" v-show="mostrarFiltros" id="sat-filtros">
      <FiltrosSat v-model="filtros" :filas="filas" />
    </div>

    <div v-if="!errorCarga && hayFiltros" class="monitoreo-sat__activos">
      <span role="status" class="text-weight-bold tabular-nums">
        {{ filasVisibles.length }} de {{ filas.length }} clientes
      </span>
      <q-chip
        v-for="filtro in activos"
        :key="filtro.clave"
        clickable
        icon-right="close"
        color="dg-fondo-suave"
        text-color="dg-texto"
        :aria-label="`Quitar el filtro «${filtro.texto}»`"
        class="monitoreo-sat__activo boton-presionable"
        @click="quitarFiltro(filtro.clave)"
      >
        <span class="monitoreo-sat__activo-texto">{{ filtro.texto }}</span>
      </q-chip>
      <q-btn
        flat
        no-caps
        dense
        icon="filter_alt_off"
        label="Limpiar filtros"
        class="control-touch boton-presionable boton-tonal"
        @click="limpiarFiltros"
      />
    </div>

    <q-table
      v-if="!errorCarga"
      ref="tabla"
      flat
      bordered
      :rows="$q.screen.lt.sm ? paginaCelular.filas : filasVisibles"
      :columns="columnas"
      row-key="rfc"
      :grid="$q.screen.width < ANCHO_MINIMO_TABLA"
      hide-pagination
      :rows-per-page-options="[0]"
      :no-data-label="mensajeSinFilas"
      :no-results-label="mensajeSinFilas"
      class="monitoreo-sat__tabla"
    >
      <template #body-cell-constancia="props">
        <q-td :props="props">
          <q-chip dense square :class="constanciaDe(props.row).clase">
            <q-icon :name="constanciaDe(props.row).icono" size="14px" aria-hidden="true" />
            {{ constanciaDe(props.row).texto }}
            <q-tooltip v-if="props.row.sinDescarga">{{ MOTIVO_SIN_DESCARGA }}</q-tooltip>
          </q-chip>
        </q-td>
      </template>
      <template #body-cell-opinion="props">
        <q-td :props="props">
          <q-chip dense square :class="claseOpinion(opinionMostrada(props.row))">
            <q-icon v-if="fechaOpinionAnterior(props.row)" name="history" size="14px" />
            {{ etiquetaOpinion(opinionMostrada(props.row)) }}
            <q-tooltip v-if="fechaOpinionAnterior(props.row)">
              Resultado de la revisión del {{ fechaOpinionAnterior(props.row)
              }}{{ props.row.sinDescarga ? '; ya no se descarga' : '; falta la de hoy' }}
            </q-tooltip>
          </q-chip>
          <div
            v-if="fechaOpinionAnterior(props.row)"
            class="text-caption text-dg-texto-secundario tabular-nums"
          >
            del {{ fechaOpinionAnterior(props.row) }}
          </div>
        </q-td>
      </template>
      <template #body-cell-efirma="props">
        <q-td :props="props">
          <span
            :class="[
              claseEfirma(props.row.efirmaDias),
              { 'text-weight-bold': efirmaEnRiesgo(props.row.efirmaDias) },
            ]"
            class="monitoreo-sat__efirma-marca tabular-nums"
            >{{ textoEfirma(props.row.efirmaDias) }}</span
          >
        </q-td>
      </template>
      <template #body-cell-observaciones="props">
        <q-td :props="props" class="monitoreo-sat__observaciones">
          {{ props.row.observaciones }}
          <TooltipRecortado>{{ props.row.observaciones }}</TooltipRecortado>
        </q-td>
      </template>
      <template #body-cell-rfc="props">
        <q-td :props="props">
          {{ props.row.rfc }}
          <TooltipRecortado>{{ props.row.rfc }}</TooltipRecortado>
        </q-td>
      </template>
      <template #body-cell-nombre="props">
        <q-td :props="props">
          {{ props.row.nombre }}
          <TooltipRecortado>{{ props.row.nombre }}</TooltipRecortado>
          <div v-if="sinRevisionReciente(props.row)">
            <q-chip dense square class="bg-dg-aviso-fondo text-dg-aviso-texto">
              <q-icon name="history" size="14px" aria-hidden="true" />
              Sin revisión reciente · {{ fechaUltimaRevision(props.row) }}
            </q-chip>
          </div>
        </q-td>
      </template>
      <template #body-cell-acciones="props">
        <q-td :props="props" auto-width>
          <q-btn
            flat
            round
            icon="description"
            color="primary"
            aria-label="Ver la constancia vigente"
            class="control-touch boton-presionable"
            :disable="!props.row.tieneConstancia"
            @click="verPdf(props.row, 'constancia')"
          >
            <q-tooltip>Ver la constancia vigente</q-tooltip>
          </q-btn>
          <q-btn
            flat
            round
            icon="verified_user"
            color="primary"
            aria-label="Ver la opinión 32-D vigente"
            class="control-touch boton-presionable"
            :disable="!props.row.tieneOpinion"
            @click="verPdf(props.row, 'opinion')"
          >
            <q-tooltip>Ver la opinión 32-D vigente</q-tooltip>
          </q-btn>
        </q-td>
      </template>

      <!-- Menos de 1280 px: una tarjeta por cliente; las 8 columnas ya no caben sin recortar los datos. -->
      <template #item="props">
        <div class="col-12 col-sm-6">
          <q-card flat bordered class="monitoreo-sat__cliente">
            <q-card-section>
              <div class="text-weight-bold">{{ props.row.nombre }}</div>
              <div class="text-caption text-dg-texto-secundario">{{ props.row.rfc }}</div>
              <div v-if="sinRevisionReciente(props.row)">
                <q-chip dense square class="bg-dg-aviso-fondo text-dg-aviso-texto">
                  <q-icon name="history" size="14px" aria-hidden="true" />
                  Sin revisión reciente · {{ fechaUltimaRevision(props.row) }}
                </q-chip>
              </div>
              <div class="monitoreo-sat__cliente-chips">
                <q-chip dense square :class="constanciaDe(props.row).clase">
                  Constancia: {{ constanciaDe(props.row).texto.toLowerCase() }}
                </q-chip>
                <q-chip dense square :class="claseOpinion(opinionMostrada(props.row))">
                  32-D: {{ textoOpinion(props.row) }}
                </q-chip>
              </div>
              <div class="text-body2">Estatus: {{ etiquetaEstatus(props.row.estatus) }}</div>
              <div class="text-body2">
                e.firma:
                <span
                  :class="[
                    claseEfirma(props.row.efirmaDias),
                    { 'text-weight-bold': efirmaEnRiesgo(props.row.efirmaDias) },
                  ]"
                  class="monitoreo-sat__efirma-marca tabular-nums"
                  >{{ textoEfirma(props.row.efirmaDias) }}</span
                >
              </div>
              <div class="text-body2 text-dg-texto-secundario">{{ props.row.observaciones }}</div>
            </q-card-section>
            <q-card-actions>
              <q-btn
                flat
                no-caps
                color="primary"
                icon="description"
                label="Constancia"
                class="control-touch boton-presionable"
                :disable="!props.row.tieneConstancia"
                @click="verPdf(props.row, 'constancia')"
              />
              <q-btn
                flat
                no-caps
                color="primary"
                icon="verified_user"
                label="Opinión 32-D"
                class="control-touch boton-presionable"
                :disable="!props.row.tieneOpinion"
                @click="verPdf(props.row, 'opinion')"
              />
            </q-card-actions>
          </q-card>
        </div>
      </template>
    </q-table>

    <!-- En celular, 10 clientes por página: con todos juntos la lista medía unas 15 pantallas. -->
    <div
      v-if="$q.screen.lt.sm && !errorCarga && paginaCelular.total > 1"
      class="monitoreo-sat__paginas"
    >
      <p class="monitoreo-sat__conteo" role="status">{{ paginaCelular.texto }}</p>
      <q-pagination
        :model-value="paginaCelular.pagina"
        :max="paginaCelular.total"
        :max-pages="5"
        direction-links
        color="primary"
        aria-label="Páginas de clientes"
        @update:model-value="cambiarPagina"
      />
    </div>

    <SolicitudEfirmaDialog
      v-if="puedeRegistrarEfirma"
      v-model="mostrarSolicitudDialog"
      @creada="cargarSolicitudes({ silencioso: true })"
    />

    <SolicitudesEfirmaDialog
      v-if="puedeVerSolicitudes"
      v-model="mostrarHistorialDialog"
      :titulo="tituloSolicitudes"
      :solicitudes="solicitudes"
      :cargando="cargandoSolicitudes"
      :error="errorSolicitudes"
      :puede-cancelar="puedeRegistrarEfirma"
      :mostrar-autor="session.esAdministrador"
      @cancelar="confirmarCancelarSolicitud"
    />

    <MotorSatDialog
      v-if="puedeEditar"
      v-model="mostrarMotorDialog"
      :en-curso="motorEstado.enCurso"
      @probar-cliente="iniciarDescarga({ solo: $event, visible: true })"
    />
  </q-page>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useQuasar } from 'quasar'
import { useRouter } from 'vue-router'
import ErrorState from '../../../components/ErrorState.vue'
import FiltrosSat from '../components/FiltrosSat.vue'
import MotorSatDialog from '../components/MotorSatDialog.vue'
import SolicitudEfirmaDialog from '../components/SolicitudEfirmaDialog.vue'
import SolicitudesEfirmaDialog from '../components/SolicitudesEfirmaDialog.vue'
import { useSessionStore } from '../../../stores/session.js'
import { nivelEn, tieneNivel } from '../../../utils/permisos.js'
import {
  cancelarSolicitudEfirma,
  ejecutarMotor,
  detenerMotor,
  importarPdf,
  importarRevisiones,
  listarClientesMotor,
  listarSolicitudesEfirma,
  obtenerEstadoMotor,
  obtenerOrdenDescarga,
  obtenerResumen,
  ordenarDescarga,
} from '../../../services/satService.js'
import {
  buscarPdf,
  completarConEstado,
  DIAS_POR_OMISION,
  revisionesDelHistorial,
  ubicarArchivos,
} from '../logica/leerCarpeta.js'
import { conEspera } from '../logica/reintentarPorLimite.js'
import { paginaDe } from '../logica/paginasSat.js'
import {
  FILTROS_SAT_INICIALES,
  esMismoFiltro,
  etiquetaEstatus,
  filtrarClientesSat,
  filtrosActivos,
} from '../logica/filtrosSat.js'
import {
  DIAS_AVISO_EFIRMA,
  claseEfirma,
  claseOpinion,
  efirmaEnRiesgo,
  textoEfirma,
  etiquetaOpinion,
  opinionMostrada,
  ordenarOpinion,
  ordenarPorUrgencia,
  resumenDescargas,
  sinRevisionReciente,
  tieneAlerta,
} from '../logica/urgenciaSat.js'
import {
  MENSAJE_CONFIRMAR_ORDEN,
  ordenActiva,
  puedeOrdenarDescarga,
  textoOrden,
} from '../logica/ordenDescarga.js'
import { hayCifradoDisponible } from '../logica/cifrarEfirma.js'
import {
  resumenSolicitudes,
  puedeRegistrarEfirma as reglaRegistrarEfirma,
} from '../logica/solicitudesEfirma.js'
import TooltipRecortado from '../../../components/TooltipRecortado.vue'

/*
 * «Monitoreo SAT»: última revisión de cada cliente (constancia, opinión 32-D y e.firma). Los datos y los PDFs
 * los envía el programa de descarga que corre en la PC del despacho; aquí solo se consultan.
 * Recarga en silencio al volver a la pestaña, porque el resultado del día llega cuando termina la corrida.
 */
const $q = useQuasar()
const router = useRouter()
const session = useSessionStore()
const puedeEditar = computed(() => nivelEn(session, 'sat', 'monitoreo') === 'edicion')
const selectorCarpeta = ref(null)
const importando = ref(false)
const progreso = ref('')
const mostrarMotorDialog = ref(false)
const motorEstado = ref({
  disponible: false,
  motivo: null,
  enCurso: false,
  ultimoCodigo: null,
  ultimoMensaje: null,
})
// «Registrar e.firma» (133d): solo donde no hay motor en el servidor (producción) y con la sección «efirma».
const cifradoDisponible = hayCifradoDisponible()
const motorConsultado = ref(false)
// Solo si la consulta respondió: sin saber si hay motor aquí no se ofrece dejar una orden que nadie recogería.
const motorConocido = ref(false)
const puedeRegistrarEfirma = computed(() =>
  reglaRegistrarEfirma({
    permisoEfirma: tieneNivel(session, 'sat', 'efirma', 'edicion'),
    consultaMotor: puedeEditar.value,
    motorConsultado: motorConsultado.value,
    motorDisponible: motorEstado.value.disponible,
  }),
)
const mostrarBotonOrden = computed(() =>
  puedeOrdenarDescarga({
    puedeEditar: puedeEditar.value,
    motorConocido: motorConocido.value,
    motorDisponible: motorEstado.value.disponible,
  }),
)
const orden = ref(null)
const ordenando = ref(false)
let temporizadorOrden = null
let desmontado = false
const puedeLeerSolicitudes = computed(() => tieneNivel(session, 'sat', 'efirma', 'lectura'))
const mostrarSolicitudDialog = ref(false)
const solicitudes = ref([])
const cargandoSolicitudes = ref(false)
const errorSolicitudes = ref('')
// Con motor en este servidor las e.firmas se registran en «Clientes e.firma»: la lista solo sale si tiene algo.
const puedeVerSolicitudes = computed(
  () =>
    puedeLeerSolicitudes.value && (!motorEstado.value.disponible || solicitudes.value.length > 0),
)
const mostrarHistorialDialog = ref(false)
const tituloSolicitudes = computed(() =>
  session.esAdministrador ? 'Solicitudes de e.firma' : 'Mis solicitudes de e.firma',
)
const resumenEfirmas = computed(() => {
  if (solicitudes.value.length === 0) {
    if (cargandoSolicitudes.value) return { texto: 'Cargando las solicitudes…', conError: false }
    if (errorSolicitudes.value) return { texto: errorSolicitudes.value, conError: true }
  }
  return resumenSolicitudes(solicitudes.value)
})
let temporizadorMotor = null
const LOTE = 100

// Reloj de un segundo solo mientras corre la descarga, para el tiempo transcurrido del botón.
const ahora = ref(Date.now())
let temporizadorReloj = null
watch(
  () => motorEstado.value.enCurso,
  (enCurso) => {
    clearInterval(temporizadorReloj)
    temporizadorReloj = null
    if (enCurso) {
      ahora.value = Date.now()
      temporizadorReloj = setInterval(() => {
        ahora.value = Date.now()
      }, 1000)
    }
  },
)

const tiempoTranscurrido = computed(() => {
  const inicio = Date.parse(motorEstado.value.iniciadoEn || '')
  if (!motorEstado.value.enCurso || Number.isNaN(inicio)) return ''
  const segundos = Math.max(0, Math.floor((ahora.value - inicio) / 1000))
  const minutos = Math.floor(segundos / 60)
  const resto = String(segundos % 60).padStart(2, '0')
  return minutos ? `${minutos} min ${resto} s` : `${segundos} s`
})

const filas = ref([])
const ultimaRevision = ref(null)
const cargando = ref(false)
const errorCarga = ref(null)
const busqueda = ref('')
const filtros = ref({ ...FILTROS_SAT_INICIALES })
const mostrarFiltros = ref(false)
const activos = computed(() => filtrosActivos(filtros.value))
const hayFiltros = computed(
  () => activos.value.length > 0 || Boolean((busqueda.value ?? '').trim()),
)
const quitarFiltro = (clave) => {
  filtros.value = { ...filtros.value, [clave]: FILTROS_SAT_INICIALES[clave] }
}
const limpiarFiltros = () => {
  filtros.value = { ...FILTROS_SAT_INICIALES }
  busqueda.value = ''
}
// La tarjeta quita los demás filtros y la búsqueda: así la lista tiene los mismos clientes que su número.
const filtrarPorTarjeta = (tarjeta) => {
  const quitar = tarjeta.activa
  limpiarFiltros()
  if (!quitar) filtros.value = { ...FILTROS_SAT_INICIALES, ...tarjeta.filtro }
}

/** Fecha DD-MM-AAAA de la revisión cuando la opinión que se muestra no es de hoy; si es de hoy, null. */
const fechaOpinionAnterior = (fila) => {
  if (fila.opinion !== 'pendiente' || !fila.opinionResultado) return null
  // Llega como ISO en UTC (o `AAAA-MM-DD HH:mm:ss` local): se lee completa para no cambiar de día por la zona.
  // La opinión puede ser de una revisión anterior a la última: su fecha es la propia.
  const f = new Date(String(fila.fechaOpinion ?? fila.fechaRevision ?? '').replace(' ', 'T'))
  if (Number.isNaN(f.getTime())) return null
  const dos = (n) => String(n).padStart(2, '0')
  return `${dos(f.getDate())}-${dos(f.getMonth() + 1)}-${f.getFullYear()}`
}

/** Fecha DD-MM-AAAA de la última revisión del cliente; vacío si no hay una fecha válida. */
const fechaUltimaRevision = (fila) => {
  const f = new Date(String(fila.fechaRevision ?? '').replace(' ', 'T'))
  if (Number.isNaN(f.getTime())) return ''
  const dos = (n) => String(n).padStart(2, '0')
  return `${dos(f.getDate())}-${dos(f.getMonth() + 1)}-${f.getFullYear()}`
}

const textoOpinion = (fila) => {
  const fecha = fechaOpinionAnterior(fila)
  const etiqueta = etiquetaOpinion(opinionMostrada(fila))
  return fecha ? `${etiqueta} · ${fecha}` : etiqueta
}

const textoUltimaRevision = computed(() => {
  if (!ultimaRevision.value) return 'sin revisiones todavía'
  const f = new Date(String(ultimaRevision.value).replace(' ', 'T'))
  if (Number.isNaN(f.getTime())) return 'sin dato'
  const dos = (n) => String(n).padStart(2, '0')
  return `${dos(f.getDate())}-${dos(f.getMonth() + 1)}-${f.getFullYear()}, ${dos(f.getHours())}:${dos(f.getMinutes())}`
})

const descargas = computed(() => resumenDescargas(filas.value))

const tarjetas = computed(() => {
  const lista = filas.value
  const conAlerta = lista.filter(tieneAlerta).length
  const efirma = lista.filter((f) => efirmaEnRiesgo(f.efirmaDias)).length
  const { esperados, sinConstancia, sinOpinion } = descargas.value
  const verFaltantes = (n) => (n === 1 ? 'Ver la que falta' : `Ver las ${n} que faltan`)
  const verClientes = (n) => (n === 1 ? 'Ver el cliente' : 'Ver los clientes')
  // Una tarjeta sin clientes que mostrar no lleva filtro: no se puede pulsar.
  return [
    { clave: 'clientes', valor: lista.length, etiqueta: 'Clientes' },
    {
      clave: 'constancias',
      valor: `${esperados - sinConstancia}/${esperados}`,
      etiqueta: 'Constancias de hoy',
      filtro: sinConstancia > 0 && { falta: 'constancia' },
      accion: verFaltantes(sinConstancia),
    },
    {
      clave: 'opiniones',
      valor: `${esperados - sinOpinion}/${esperados}`,
      etiqueta: 'Opiniones 32-D de hoy',
      filtro: sinOpinion > 0 && { falta: 'opinion' },
      accion: verFaltantes(sinOpinion),
    },
    {
      clave: 'alertas',
      valor: conAlerta,
      etiqueta: 'Con alerta',
      alerta: conAlerta > 0,
      filtro: conAlerta > 0 && { alerta: true },
      accion: verClientes(conAlerta),
    },
    {
      clave: 'efirma',
      valor: efirma,
      etiqueta: 'e.firma vencida o por vencer',
      alerta: efirma > 0,
      filtro: efirma > 0 && { efirma: 'riesgo' },
      accion: verClientes(efirma),
    },
  ].map((t) => ({ ...t, activa: Boolean(t.filtro) && esMismoFiltro(filtros.value, t.filtro) }))
})

// Lo urgente primero; al pulsar el encabezado de una columna, la tabla reordena por esa columna.
const filasVisibles = computed(() =>
  ordenarPorUrgencia(filtrarClientesSat(filas.value, filtros.value, busqueda.value)),
)

const tabla = ref(null)
const pagina = ref(1)
const paginaCelular = computed(() => paginaDe(filasVisibles.value, pagina.value))
// Al cambiar lo que se ve se vuelve a la primera página.
watch([filtros, busqueda], () => (pagina.value = 1), { deep: true })
/** Cambia de página y sube al inicio de la lista: el control está al final. */
const cambiarPagina = async (nueva) => {
  pagina.value = nueva
  await nextTick()
  tabla.value?.$el.scrollIntoView({ block: 'start' })
}

const mensajeSinFilas = computed(() =>
  filas.value.length > 0
    ? 'Ningún cliente coincide con la búsqueda o los filtros.'
    : 'Todavía no hay revisiones. Aparecerán después de la primera descarga del SAT.',
)

// Días de e.firma de menos a más; «Sin dato» al final (`rawSort`: Quasar pondría los vacíos primero).
const ordenarDiasEfirma = (a, b) => {
  if (a === null || a === undefined) return b === null || b === undefined ? 0 : 1
  if (b === null || b === undefined) return -1
  return a - b
}

// Debajo de este ancho de ventana la tabla se muestra como tarjetas.
const ANCHO_MINIMO_TABLA = 1280

// Ancho por columna (la tabla usa `table-layout: fixed`); «Cliente» se queda con el resto.
const ancho = (valor) => ({ style: `width: ${valor}`, headerStyle: `width: ${valor}` })

const columnas = [
  { name: 'rfc', label: 'RFC', field: 'rfc', align: 'left', sortable: true, ...ancho('12%') },
  { name: 'nombre', label: 'Cliente', field: 'nombre', align: 'left', sortable: true },
  {
    name: 'constancia',
    label: 'Constancia',
    field: 'constancia',
    align: 'center',
    ...ancho('12%'),
  },
  {
    name: 'estatus',
    label: 'Estatus',
    field: 'estatus',
    align: 'center',
    format: (valor) => etiquetaEstatus(valor),
    ...ancho('10%'),
  },
  {
    name: 'opinion',
    label: 'Opinión 32-D',
    field: 'opinion',
    align: 'center',
    sortable: true,
    sort: (_a, _b, filaA, filaB) => ordenarOpinion(filaA, filaB),
    ...ancho('156px'),
  },
  {
    name: 'efirma',
    label: 'e.firma vence',
    field: 'efirmaDias',
    align: 'center',
    sortable: true,
    rawSort: ordenarDiasEfirma,
    classes: 'monitoreo-sat__celda-ajustable',
    ...ancho('12%'),
  },
  {
    name: 'observaciones',
    label: 'Observaciones',
    field: 'observaciones',
    align: 'left',
    ...ancho('12%'),
  },
  { name: 'acciones', label: 'Acciones', field: 'rfc', align: 'right', ...ancho('120px') },
]

const MOTIVO_SIN_DESCARGA =
  'Se eligió no descargar su constancia ni su 32-D: datos del cliente, pestaña «Portales»'
const CONSTANCIAS = {
  hoy: { texto: 'Hoy', icono: 'check', clase: 'bg-dg-exito-fondo text-dg-exito' },
  pendiente: {
    texto: 'Pendiente',
    icono: 'schedule',
    clase: 'bg-dg-aviso-fondo text-dg-aviso-texto',
  },
  sinDescarga: {
    texto: 'Sin descarga',
    icono: 'block',
    clase: 'bg-dg-neutro-fondo text-dg-texto',
  },
}
const constanciaDe = (fila) =>
  CONSTANCIAS[fila.sinDescarga ? 'sinDescarga' : fila.constancia === 'hoy' ? 'hoy' : 'pendiente']

const cargar = async ({ silencioso = false } = {}) => {
  if (!silencioso) cargando.value = true
  try {
    const resumen = await obtenerResumen()
    filas.value = resumen.revisiones
    ultimaRevision.value = resumen.ultimaRevision
    errorCarga.value = null
  } catch (error) {
    // Un fallo al releer en silencio no tapa los datos que ya se ven.
    if (!silencioso || filas.value.length === 0) errorCarga.value = error
  } finally {
    cargando.value = false
  }
}

const textoEstadoCarga = computed(() => {
  if (progreso.value) return progreso.value
  if (motorEstado.value.enCurso)
    return motorEstado.value.ultimoMensaje || 'Ejecutando descarga del SAT…'
  if (motorEstado.value.disponible) {
    return (
      motorEstado.value.ultimoMensaje ||
      'Ejecuta la descarga automática del SAT para actualizar constancias y opiniones 32-D.'
    )
  }
  if (orden.value) return textoOrden(orden.value)
  if (mostrarBotonOrden.value)
    return 'Pide la descarga a la PC del despacho, o elige la carpeta con los resultados si ya los tienes.'
  return `Elige la carpeta donde el programa de descarga deja sus resultados (la que contiene «Clientes» y «Resúmenes»). Se cargan los últimos ${DIAS_POR_OMISION} días.`
})

// Antes de subir nada, la persona ve cuánto se va a cargar y confirma (el navegador pide además su propio permiso).
const confirmarCarga = (revisiones, pdfs) =>
  new Promise((resolve) => {
    $q.dialog({
      title: '¿Cargar los resultados del SAT?',
      message: `Se guardarán ${revisiones} ${revisiones === 1 ? 'revisión' : 'revisiones'} y ${pdfs} ${pdfs === 1 ? 'PDF' : 'PDFs'} de los últimos ${DIAS_POR_OMISION} días. Si ya estaban cargados, se actualizan sin duplicarse.`,
      persistent: true,
      transitionShow: 'dialogo-entra',
      transitionHide: 'dialogo-sale',
      transitionDuration: 220,
      cancel: { label: 'Cancelar', flat: true, noCaps: true, class: 'control-touch' },
      ok: { label: 'Cargar', color: 'dg-acento', unelevated: true, noCaps: true },
    })
      .onOk(() => resolve(true))
      .onCancel(() => resolve(false))
      .onDismiss(() => resolve(false))
  })

// Cuando la carpeta elegida no sirve, el aviso es un diálogo (no desaparece solo) que dice qué se encontró.
const avisarCarpeta = (mensaje) =>
  $q.dialog({
    title: 'No se pudo cargar esa carpeta',
    message: mensaje,
    persistent: true,
    transitionShow: 'dialogo-entra',
    transitionHide: 'dialogo-sale',
    transitionDuration: 220,
    ok: { label: 'Entendido', color: 'dg-acento', unelevated: true, noCaps: true },
  })

const alElegirCarpeta = async (evento) => {
  const archivos = Array.from(evento.target.files ?? [])
  evento.target.value = ''
  if (importando.value || archivos.length === 0) return
  const { historial, estado, pdfs } = ubicarArchivos(archivos)
  if (!historial) {
    const nombre = (archivos[0].webkitRelativePath || '').split('/')[0] || 'la carpeta elegida'
    avisarCarpeta(
      `«${nombre}» tiene ${archivos.length} ${archivos.length === 1 ? 'archivo' : 'archivos'}, pero no está el historial del programa («Resúmenes\\Historial de revisiones.csv»). Elige la carpeta donde el programa de descarga deja sus resultados: la que contiene «Clientes» y «Resúmenes».`,
    )
    return
  }
  importando.value = true
  try {
    progreso.value = 'Leyendo el historial…'
    const filas = completarConEstado(
      revisionesDelHistorial(await historial.text()),
      estado ? await estado.text() : '',
    )
    if (filas.length === 0) {
      progreso.value = ''
      avisarCarpeta(
        `El historial de esa carpeta no tiene revisiones de los últimos ${DIAS_POR_OMISION} días. Revisa que el programa de descarga haya corrido esta semana.`,
      )
      return
    }
    const tareas = []
    // La copia VIGENTE del motor v2 solo corresponde a la revisión más reciente de cada RFC.
    const ultimaPorRfc = new Map()
    for (const { revision, momento } of filas) {
      if (!(ultimaPorRfc.get(revision.rfc) >= momento)) ultimaPorRfc.set(revision.rfc, momento)
    }
    filas.forEach(({ revision, momento }, indice) => {
      const esLaMasReciente = ultimaPorRfc.get(revision.rfc) === momento
      for (const [tipo, marca, ok] of [
        ['csf', 'CSF', revision.csf_ok],
        ['32d', '32D', revision.opinion_ok],
      ]) {
        const archivo = ok
          ? buscarPdf(pdfs, revision.rfc, marca, momento, { esLaMasReciente })
          : undefined
        if (archivo) tareas.push({ indice, tipo, archivo })
      }
    })
    progreso.value = ''
    if (!(await confirmarCarga(filas.length, tareas.length))) return
    const guardadas = []
    const alEsperar = () => {
      const pausa = '. Pausa de un minuto por el límite del servidor; no cierres esta página.'
      if (!progreso.value.endsWith(pausa)) progreso.value += pausa
    }
    for (let i = 0; i < filas.length; i += LOTE) {
      progreso.value = `Guardando revisiones… ${Math.min(i + LOTE, filas.length)} de ${filas.length}`
      const lote = filas.slice(i, i + LOTE).map((f) => f.revision)
      guardadas.push(...(await conEspera(() => importarRevisiones(lote), { alEsperar })))
    }
    let subidos = 0
    for (const t of tareas) {
      progreso.value = `Subiendo PDFs… ${subidos} de ${tareas.length}`
      const { id } = guardadas[t.indice]
      await conEspera(() => importarPdf(id, t.tipo, t.archivo), { alEsperar })
      subidos += 1
    }
    progreso.value = ''
    await cargar({ silencioso: true })
    $q.notify({
      type: 'positive',
      message: `Listo: ${filas.length} revisiones y ${subidos} PDFs cargados.`,
    })
  } catch (e) {
    progreso.value = ''
    $q.notify({
      type: 'negative',
      message: e?.mensaje ?? 'No se pudo cargar la carpeta: inténtalo de nuevo.',
    })
  } finally {
    importando.value = false
  }
}

const verPdf = (fila, tipo) => {
  router.push({ name: 'sat-visor', query: { rfc: fila.rfc, tipo } })
}

const detenerPollingMotor = () => {
  if (temporizadorMotor) {
    clearInterval(temporizadorMotor)
    temporizadorMotor = null
  }
}

const consultarEstadoMotor = async () => {
  if (!puedeEditar.value) return
  try {
    const estabaEnCurso = motorEstado.value.enCurso
    const mensajeAnterior = motorEstado.value.ultimoMensaje
    const estado = await obtenerEstadoMotor()
    motorEstado.value = estado
    motorConocido.value = true
    if (estado.enCurso) {
      if (!temporizadorMotor) {
        temporizadorMotor = setInterval(consultarEstadoMotor, 2500)
      }
      if (estado.ultimoMensaje !== mensajeAnterior) {
        cargar({ silencioso: true })
      }
    } else if (!estado.enCurso && estabaEnCurso) {
      detenerPollingMotor()
      await cargar({ silencioso: true })
      $q.notify({
        // 1 = terminó, pero algunos clientes tuvieron error: no se presenta como éxito.
        type: { 0: 'positive', detenida: 'info' }[estado.ultimoCodigo] ?? 'warning',
        message: estado.ultimoMensaje || 'Corrida del SAT terminada.',
      })
    } else if (!estado.enCurso) {
      detenerPollingMotor()
    }
  } catch {
    detenerPollingMotor()
  } finally {
    motorConsultado.value = true
  }
}

const iniciarDescarga = async (opciones = {}) => {
  try {
    const estado = await ejecutarMotor(opciones)
    motorEstado.value = estado
    if (!temporizadorMotor) {
      temporizadorMotor = setInterval(consultarEstadoMotor, 2500)
    }
    $q.notify({
      type: 'info',
      message: opciones.solo
        ? `Iniciando descarga de prueba para ${opciones.solo}…`
        : 'Descarga del SAT iniciada en segundo plano.',
    })
  } catch (error) {
    $q.notify({
      type: 'negative',
      message: error.message || 'No se pudo iniciar la descarga del SAT.',
    })
  }
}

const detenerPollingOrden = () => {
  clearInterval(temporizadorOrden)
  temporizadorOrden = null
}

// Consulta cada 15 s mientras la orden está en espera o descargando.
const vigilarOrden = () => {
  if (desmontado || !ordenActiva(orden.value)) detenerPollingOrden()
  else if (!temporizadorOrden) temporizadorOrden = setInterval(consultarOrden, 15000)
}

const consultarOrden = async () => {
  if (!mostrarBotonOrden.value) return
  const estabaActiva = ordenActiva(orden.value)
  try {
    orden.value = await obtenerOrdenDescarga()
  } catch {
    // Un fallo al consultar no borra lo que se ve; la siguiente vuelta lo intenta otra vez.
    return
  }
  vigilarOrden()
  if (estabaActiva && orden.value?.estado === 'terminada') await cargar({ silencioso: true })
}

watch(mostrarBotonOrden, consultarOrden)

const pedirDescarga = async () => {
  if (ordenando.value) return
  ordenando.value = true
  try {
    orden.value = await ordenarDescarga()
    vigilarOrden()
  } catch (error) {
    $q.notify({
      type: 'negative',
      message: error.mensaje || error.message || 'No se pudo pedir la descarga del SAT.',
    })
    consultarOrden()
  } finally {
    ordenando.value = false
  }
}

const confirmarOrden = () =>
  $q
    .dialog({
      title: '¿Descargar del SAT ahora?',
      message: MENSAJE_CONFIRMAR_ORDEN,
      persistent: true,
      transitionShow: 'dialogo-entra',
      transitionHide: 'dialogo-sale',
      transitionDuration: 220,
      ok: { label: 'Descargar', color: 'dg-acento', unelevated: true, noCaps: true },
      cancel: { label: 'Cancelar', color: 'dg-acento', flat: true, noCaps: true },
    })
    .onOk(pedirDescarga)

// Antes de una corrida completa se dice cuántos clientes se revisarán: cada uno consulta el SAT de verdad.
const confirmandoDescarga = ref(false)
const confirmarDescarga = async () => {
  if (confirmandoDescarga.value) return
  confirmandoDescarga.value = true
  let activos = null
  try {
    const { clientes } = await listarClientesMotor()
    activos = (clientes ?? []).filter((c) => c.activo).length
  } catch {
    // Sin la lista se confirma igual, solo que sin el número.
  } finally {
    confirmandoDescarga.value = false
  }
  if (activos === 0) {
    $q.notify({
      type: 'warning',
      message:
        'No hay clientes activos en el motor. Actívalos en «Clientes e.firma» para descargar.',
    })
    return
  }
  const cuantos =
    activos === null
      ? 'todos los clientes activos'
      : activos === 1
        ? '1 cliente activo'
        : `${activos} clientes activos`
  $q.dialog({
    title: '¿Descargar del SAT ahora?',
    message: `Se consultarán en el SAT ${cuantos} del motor. Puede tardar varios minutos; puedes detenerla en cualquier momento.`,
    persistent: true,
    transitionShow: 'dialogo-entra',
    transitionHide: 'dialogo-sale',
    transitionDuration: 220,
    ok: { label: 'Descargar', color: 'dg-acento', unelevated: true, noCaps: true },
    cancel: { label: 'Cancelar', color: 'dg-acento', flat: true, noCaps: true },
  }).onOk(() => iniciarDescarga())
}

const deteniendo = ref(false)

const detener = async () => {
  if (deteniendo.value) return
  deteniendo.value = true
  try {
    motorEstado.value = await detenerMotor()
  } catch (error) {
    $q.notify({
      type: 'negative',
      message: error.message || 'No se pudo detener la descarga del SAT.',
    })
  } finally {
    deteniendo.value = false
    consultarEstadoMotor()
  }
}

const confirmarDetener = () =>
  $q
    .dialog({
      title: '¿Detener la descarga?',
      message:
        'Los clientes que ya terminaron se conservan. El que se está descargando ahora queda sin descargar y tendrás que volver a ejecutarlo.',
      persistent: true,
      transitionShow: 'dialogo-entra',
      transitionHide: 'dialogo-sale',
      transitionDuration: 220,
      ok: { label: 'Detener', color: 'dg-error', unelevated: true, noCaps: true },
      cancel: { label: 'Seguir descargando', color: 'dg-acento', flat: true, noCaps: true },
    })
    .onOk(detener)

const cargarSolicitudes = async ({ silencioso = false } = {}) => {
  if (!puedeLeerSolicitudes.value) return
  if (!silencioso) cargandoSolicitudes.value = true
  try {
    solicitudes.value = await listarSolicitudesEfirma()
    errorSolicitudes.value = ''
  } catch (error) {
    // Un fallo al releer en silencio no tapa la lista que ya se ve.
    if (!silencioso || solicitudes.value.length === 0) {
      errorSolicitudes.value =
        error?.mensaje || 'No se pudieron cargar tus solicitudes. Vuelve a abrir la pantalla.'
    }
  } finally {
    cargandoSolicitudes.value = false
  }
}

const abrirHistorial = () => {
  mostrarHistorialDialog.value = true
  cargarSolicitudes({ silencioso: true })
}

const cancelandoSolicitud = ref(false)
const confirmarCancelarSolicitud = (solicitud) =>
  $q
    .dialog({
      title: `¿Cancelar la solicitud de ${solicitud.rfc}?`,
      message:
        'Se borra la e.firma que subiste y el equipo del SAT ya no la registrará. No se puede deshacer.',
      persistent: true,
      transitionShow: 'dialogo-entra',
      transitionHide: 'dialogo-sale',
      transitionDuration: 220,
      cancel: { label: 'Conservar', flat: true, noCaps: true, class: 'control-touch' },
      ok: { label: 'Cancelar solicitud', color: 'dg-error', unelevated: true, noCaps: true },
    })
    .onOk(async () => {
      if (cancelandoSolicitud.value) return
      cancelandoSolicitud.value = true
      try {
        await cancelarSolicitudEfirma(solicitud.id)
        $q.notify({ type: 'positive', message: `Se canceló la solicitud de ${solicitud.rfc}.` })
      } catch (error) {
        $q.notify({
          type: 'negative',
          message: error?.mensaje || 'No se pudo cancelar la solicitud. Inténtalo de nuevo.',
        })
      } finally {
        cancelandoSolicitud.value = false
        await cargarSolicitudes({ silencioso: true })
      }
    })

const alVolverALaPestana = () => {
  if (document.visibilityState === 'visible') {
    cargar({ silencioso: true })
    consultarEstadoMotor()
    cargarSolicitudes({ silencioso: true })
    consultarOrden()
  }
}

onMounted(() => {
  cargar()
  consultarEstadoMotor()
  cargarSolicitudes()
  document.addEventListener('visibilitychange', alVolverALaPestana)
})
onBeforeUnmount(() => {
  desmontado = true
  detenerPollingOrden()
  detenerPollingMotor()
  clearInterval(temporizadorReloj)
  document.removeEventListener('visibilitychange', alVolverALaPestana)
})
</script>

<style scoped>
.monitoreo-sat {
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.monitoreo-sat__encabezado {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 8px 24px;
}

.monitoreo-sat__efirma-marca {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 4px;
}

.monitoreo-sat__titulo {
  margin: 0;
  font-size: 1.6rem;
  font-weight: 700;
  color: var(--dg-texto);
}

.monitoreo-sat__lead {
  margin: 4px 0 0;
  color: var(--dg-texto-secundario);
}

.monitoreo-sat__revision {
  display: flex;
  flex-direction: column;
  margin: 0;
  color: var(--dg-texto-secundario);
  text-align: right;
}

.monitoreo-sat__origen {
  border-color: var(--dg-borde);
  border-radius: 12px;
}

.monitoreo-sat__origen-cuerpo {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 16px;
}

.monitoreo-sat__origen-texto {
  flex: 1 1 260px;
  min-width: 0;
}

.monitoreo-sat__ruta {
  overflow-wrap: anywhere;
}

.monitoreo-sat__boton-descarga {
  /* El tiempo crece de «59 s» a «1 min 00 s»: con el mismo ancho mínimo en reposo y en curso, no empuja a los de al lado. */
  min-width: 15rem;
}

.monitoreo-sat__boton-en-curso {
  cursor: progress;
}

.monitoreo-sat__tiempo {
  font-variant-numeric: tabular-nums;
}

.monitoreo-sat__origen-acciones {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.monitoreo-sat__solicitudes {
  border-color: var(--dg-borde);
  border-radius: 12px;
}

.monitoreo-sat__solicitudes-encabezado {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 16px;
}

.monitoreo-sat__solicitudes-titulo {
  margin: 0 0 4px;
  font-size: 1.1rem;
  font-weight: 700;
  color: var(--dg-texto);
}

.monitoreo-sat__tarjetas {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 12px;
}

.monitoreo-sat__tarjeta {
  border-color: var(--dg-borde);
  border-radius: 12px;
}

.monitoreo-sat__tarjeta--alerta {
  border-color: var(--dg-error-borde-suave);
  background: var(--dg-error-fondo-suave);
}

.monitoreo-sat__tarjeta-cuerpo {
  display: flex;
  flex-direction: column;
}

/* Tarjeta que filtra la tabla: es un botón, así que se le quita el aspecto propio del navegador. */
.monitoreo-sat__tarjeta--filtra {
  padding: 0;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.monitoreo-sat__tarjeta--filtra:focus-visible {
  outline: 2px solid var(--dg-acento);
  outline-offset: 2px;
}

.monitoreo-sat__tarjeta--activa {
  border-color: var(--dg-acento);
  box-shadow: inset 0 0 0 1px var(--dg-acento);
}

.monitoreo-sat__tarjeta-accion {
  margin-top: 4px;
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--dg-acento);
}

.monitoreo-sat__activos {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

/* La etiqueta se ve de 32 px, pero su área táctil llega a 44 px. */
.monitoreo-sat__activo {
  position: relative;
  max-width: 100%;
  margin: 6px 0;
}

.monitoreo-sat__activo::after {
  content: '';
  position: absolute;
  inset: -6px 0;
}

.monitoreo-sat__activo-texto {
  overflow: hidden;
  text-overflow: ellipsis;
}

.monitoreo-sat__cifra {
  font-size: 1.9rem;
  font-weight: 700;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
  color: var(--dg-texto);
}

.monitoreo-sat__etiqueta {
  color: var(--dg-texto-secundario);
}

.monitoreo-sat__paginas {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}

.monitoreo-sat__conteo {
  margin: 0;
  color: var(--dg-texto-secundario);
  font-variant-numeric: tabular-nums;
}

/* En celular, cifra y etiqueta en el mismo renglón: el buscador y los filtros entran en la primera pantalla. */
@media (max-width: 599px) {
  .monitoreo-sat__tarjetas {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }

  .monitoreo-sat__tarjeta:first-child {
    grid-column: 1 / -1;
  }

  .monitoreo-sat__tarjeta-cuerpo {
    flex-flow: row wrap;
    align-items: baseline;
    gap: 0 8px;
    padding: 8px 12px;
  }

  .monitoreo-sat__cifra {
    font-size: 1.25rem;
  }

  .monitoreo-sat__tarjeta-accion {
    flex-basis: 100%;
    margin-top: 0;
  }

  /* La barra superior es fija: al cambiar de página, la lista no queda debajo de ella. */
  .monitoreo-sat__tabla {
    scroll-margin-top: 72px;
  }
}

.monitoreo-sat__barra {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
}

.monitoreo-sat__busqueda {
  flex: 1 1 260px;
  max-width: 420px;
}

.monitoreo-sat__tabla {
  background: var(--dg-superficie);
  border-color: var(--dg-borde);
  border-radius: 12px;
}

.monitoreo-sat__tabla :deep(table) {
  width: 100%;
  table-layout: fixed;
}

.monitoreo-sat__tabla :deep(td),
.monitoreo-sat__tabla :deep(th) {
  overflow: hidden;
  text-overflow: ellipsis;
}

.monitoreo-sat__tabla :deep(td.monitoreo-sat__celda-ajustable) {
  white-space: normal;
}

.monitoreo-sat__observaciones {
  max-width: 220px;
}

/* En tarjetas, cada cliente ya lleva su borde: el contenedor de la tabla no pinta otra superficie. */
.monitoreo-sat__tabla.q-table--grid {
  background: transparent;
  border: none;
}

.monitoreo-sat__cliente {
  border-color: var(--dg-borde);
  border-radius: 12px;
}

.monitoreo-sat__cliente-chips {
  display: flex;
  flex-wrap: wrap;
  margin: 8px 0;
}
</style>
