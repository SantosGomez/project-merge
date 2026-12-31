<template>
  <q-page class="honorarios-page">
    <p class="honorarios-page__lead">
      Consulta los honorarios de cada mes del año, cómo se reparten y si ya se cobraron.
      <template v-if="!veTodo"
        >Solo ves los trabajos en los que eres la persona encargada.</template
      >
    </p>

    <div class="honorarios-page__controles">
      <div class="honorarios-page__anio">
        <div class="selector-pildora" role="group" aria-label="Elegir el año">
          <q-btn
            flat
            round
            dense
            color="primary"
            icon="chevron_left"
            aria-label="Año anterior"
            :disable="anio <= ANIO_MINIMO"
            class="control-touch boton-presionable"
            @click="irAAnio(anio - 1)"
          >
          </q-btn>

          <span class="honorarios-page__anio-texto" aria-live="polite">{{ anio }}</span>

          <q-btn
            flat
            round
            dense
            color="primary"
            icon="chevron_right"
            aria-label="Año siguiente"
            :disable="anio >= ANIO_MAXIMO"
            class="control-touch boton-presionable"
            @click="irAAnio(anio + 1)"
          >
          </q-btn>
        </div>

        <q-btn
          v-if="anio !== anioEnCurso()"
          flat
          no-caps
          label="Este año"
          class="boton-tonal control-touch boton-presionable"
          @click="irAAnio(anioEnCurso())"
        >
        </q-btn>
      </div>

      <!-- Filtros de presentación: se aplican a las filas ya cargadas del año y se conservan al cambiar de año. -->
      <div class="honorarios-page__filtros" role="group" aria-label="Filtrar los honorarios">
        <div v-if="veTodo" class="honorarios-page__filtro">
          <label for="honorarios-filtro-encargado" class="sr-only">Encargado</label>
          <q-select
            :model-value="filtroEncargado"
            for="honorarios-filtro-encargado"
            :options="encargadosFiltrados"
            outlined
            dense
            options-dense
            use-input
            hide-selected
            fill-input
            input-debounce="0"
            emit-value
            map-options
            prefix="Encargado:"
            dropdown-icon="expand_more"
            :hide-dropdown-icon="filtroEncargado !== 'todos'"
            popup-content-class="menu-seleccion-custom"
            transition-show="jump-down"
            transition-hide="jump-up"
            :transition-duration="180"
            class="filtro-pildora"
            :class="{ 'filtro-pildora--activo': filtroEncargado !== 'todos' }"
            @update:model-value="(valor) => (filtroEncargado = valor ?? 'todos')"
            @popup-show="menuEncargadoAbierto = true"
            @popup-hide="menuEncargadoAbierto = false"
            @filter="filtrarEncargados"
          >
            <template #prepend><q-icon name="person_search" /></template>
            <template #option="scope">
              <q-item
                v-bind="scope.itemProps"
                class="item-opcion-custom"
                :class="{ 'opcion-seleccionada': scope.selected }"
              >
                <q-item-section avatar>
                  <q-avatar size="28px" class="bg-dg-info-fondo text-dg-info-texto">
                    <q-icon v-if="scope.opt.value === 'todos'" name="groups" size="18px" />
                    <span v-else class="honorarios-page__iniciales">{{
                      inicialesDeNombre(scope.opt.label)
                    }}</span>
                  </q-avatar>
                </q-item-section>
                <q-item-section>{{ scope.opt.label }}</q-item-section>
                <q-item-section v-if="scope.selected" side>
                  <q-icon name="check" size="20px" aria-hidden="true" />
                </q-item-section>
              </q-item>
            </template>
            <template #no-option>
              <q-item>
                <q-item-section role="status">Sin coincidencias</q-item-section>
              </q-item>
            </template>
            <template #append>
              <q-btn
                v-if="filtroEncargado !== 'todos'"
                flat
                round
                dense
                icon="close"
                aria-label="Quitar el filtro de encargado"
                class="filtro-pildora__quitar control-touch boton-presionable"
                @click.stop.prevent="filtroEncargado = 'todos'"
                @mousedown.stop
                @touchstart.stop
              >
              </q-btn>
            </template>
            <q-tooltip v-if="!menuEncargadoAbierto" :delay="500"
              >Muestra solo los honorarios de una persona encargada.</q-tooltip
            >
          </q-select>
        </div>
        <div class="honorarios-page__filtro">
          <label for="honorarios-filtro-cobro" class="sr-only">Cobro</label>
          <q-select
            :model-value="filtroCobro"
            for="honorarios-filtro-cobro"
            :options="OPCIONES_FILTRO_COBRO"
            outlined
            dense
            options-dense
            emit-value
            map-options
            prefix="Cobro:"
            dropdown-icon="expand_more"
            :hide-dropdown-icon="filtroCobro !== 'todos'"
            popup-content-class="menu-seleccion-custom"
            transition-show="jump-down"
            transition-hide="jump-up"
            :transition-duration="180"
            class="filtro-pildora"
            :class="{ 'filtro-pildora--activo': filtroCobro !== 'todos' }"
            @update:model-value="(valor) => (filtroCobro = valor ?? 'todos')"
            @popup-show="menuCobroAbierto = true"
            @popup-hide="menuCobroAbierto = false"
          >
            <template #prepend><q-icon name="payments" /></template>
            <template #option="scope">
              <q-item
                v-bind="scope.itemProps"
                class="item-opcion-custom"
                :class="{ 'opcion-seleccionada': scope.selected }"
              >
                <q-item-section avatar>
                  <span
                    class="punto-estado-sm"
                    :style="{ '--dot-color': COLOR_PUNTO_COBRO[scope.opt.value] }"
                    aria-hidden="true"
                  ></span>
                </q-item-section>
                <q-item-section>{{ scope.opt.label }}</q-item-section>
                <q-item-section v-if="scope.selected" side>
                  <q-icon name="check" size="20px" aria-hidden="true" />
                </q-item-section>
              </q-item>
            </template>
            <template #append>
              <q-btn
                v-if="filtroCobro !== 'todos'"
                flat
                round
                dense
                icon="close"
                aria-label="Quitar el filtro de cobro"
                class="filtro-pildora__quitar control-touch boton-presionable"
                @click.stop.prevent="filtroCobro = 'todos'"
                @mousedown.stop
                @touchstart.stop
              >
              </q-btn>
            </template>
            <q-tooltip v-if="!menuCobroAbierto" :delay="500"
              >Muestra solo los honorarios cobrados o por cobrar.</q-tooltip
            >
          </q-select>
        </div>
      </div>
    </div>

    <!-- Recarga en silencio (85): la lista sigue a la vista; el hueco de la barra es fijo para no empujar nada. -->
    <div class="honorarios-page__barra">
      <q-linear-progress
        v-if="recargando"
        indeterminate
        color="primary"
        size="4px"
        role="status"
        aria-label="Actualizando honorarios…"
      />
    </div>

    <div :aria-busy="recargando ? 'true' : 'false'">
      <!-- Esqueleto con la forma de la lista; el texto se anuncia a los lectores de pantalla. -->
      <div v-if="cargando" class="honorarios-page__carga" role="status">
        <q-skeleton v-for="n in 3" :key="n" type="rect" height="64px" />
        <p class="honorarios-page__carga-texto">Cargando honorarios…</p>
      </div>

      <ErrorState v-else-if="errorCarga" :detail="mensajeError" @retry="cargar" />

      <q-card v-else-if="anioSinFilas" flat bordered class="honorarios-page__vacio" role="status">
        <q-card-section>{{ textoVacioAnio }}</q-card-section>
        <q-card-actions v-if="puedeAgregar" align="left">
          <q-btn
            unelevated
            no-caps
            color="primary"
            icon="add_circle"
            label="Agregar honorario"
            class="boton-moderno control-touch boton-presionable"
            @click="abrirAlta"
          >
          </q-btn>
        </q-card-actions>
      </q-card>

      <template v-else>
        <!-- Resumen del año: con filtros, las dos cifras salen de las filas visibles. -->
        <q-card flat bordered class="honorarios-page__resumen">
          <q-card-section>
            <div class="honorarios-page__resumen-cabecera">
              <h2 class="honorarios-page__resumen-titulo">{{ tituloResumen }}</h2>
              <q-btn
                v-if="puedeAgregar"
                unelevated
                no-caps
                color="primary"
                icon="add_circle"
                label="Agregar honorario"
                class="honorarios-page__agregar boton-moderno control-touch gt-xs boton-presionable"
                @click="abrirAlta"
              >
              </q-btn>
            </div>
            <div class="honorarios-page__resumen-cifras">
              <div>
                <div class="honorarios-page__resumen-etiqueta">Honorario total + IVA</div>
                <div class="honorarios-page__resumen-cifra">
                  {{ formatearMonto(totalesVisibles?.honorarios_total) }}
                </div>
              </div>
              <div>
                <div class="honorarios-page__resumen-etiqueta">Cobrado</div>
                <div class="honorarios-page__resumen-cifra">
                  {{ formatearMonto(centavosAMonto(cobradoVisible)) }}
                </div>
              </div>
              <q-btn
                v-if="porCobrarVisible > 0 && filtroCobro !== 'por_cobrar'"
                flat
                no-caps
                dense
                :aria-label="`Por cobrar ${formatearMonto(centavosAMonto(porCobrarVisible))}. Mostrar solo los honorarios por cobrar`"
                class="honorarios-page__resumen-boton control-touch boton-presionable"
                @click="mostrarSoloPorCobrar"
              >
                <div class="honorarios-page__resumen-boton-contenido">
                  <div class="honorarios-page__resumen-etiqueta">Por cobrar</div>
                  <div class="honorarios-page__resumen-cifra text-dg-aviso-texto">
                    {{ formatearMonto(centavosAMonto(porCobrarVisible)) }}
                  </div>
                </div>
                <q-tooltip :delay="500">Mostrar solo los honorarios por cobrar</q-tooltip>
              </q-btn>
              <div v-else>
                <div class="honorarios-page__resumen-etiqueta">Por cobrar</div>
                <div
                  class="honorarios-page__resumen-cifra"
                  :class="{ 'text-dg-aviso-texto': porCobrarVisible > 0 }"
                >
                  {{ formatearMonto(centavosAMonto(porCobrarVisible)) }}
                </div>
              </div>
            </div>
          </q-card-section>
          <q-card-actions v-if="hayFiltros && filasVisibles.length === 0" align="left">
            <q-btn
              flat
              no-caps
              label="Quitar filtros"
              class="boton-tonal control-touch boton-presionable"
              @click="quitarFiltros"
            >
            </q-btn>
          </q-card-actions>
        </q-card>

        <!-- Un panel por mes; se pueden abrir varios a la vez. Un mes sin filas visibles no se abre. -->
        <q-list bordered separator class="honorarios-page__meses">
          <q-expansion-item
            v-for="mes in mesesVisibles"
            :key="mes.periodo"
            :model-value="abiertos.includes(mes.periodo)"
            :disable="mes.filas.length === 0"
            :hide-expand-icon="mes.filas.length === 0"
            :class="{ 'honorarios-page__mes--vacio': mes.filas.length === 0 }"
            header-class="honorarios-page__mes-cabecera"
            @update:model-value="(abierto) => alCambiarMes(mes.periodo, abierto)"
          >
            <template #header>
              <q-item-section>
                <div class="honorarios-page__mes-titulo">
                  <span class="honorarios-page__mes-nombre">{{ mes.nombre }}</span>
                  <span class="honorarios-page__mes-detalle">· {{ mes.resumen }}</span>
                  <span
                    v-if="mes.porCobrar"
                    class="honorarios-page__mes-porcobrar bg-dg-aviso-fondo text-dg-aviso-texto"
                  >
                    <q-icon name="schedule" size="16px" aria-hidden="true" />
                    {{ mes.porCobrar }}
                  </span>
                </div>
              </q-item-section>
            </template>
            <HonorariosMes
              v-if="mes.filas.length > 0"
              :filas="mes.filas"
              :totales="mes.totales"
              :titulo-totales="tituloTotalesDe(mes)"
              :nombre-del-mes="mes.nombreCompleto"
              :usa-tarjetas="usaTarjetas"
              :id-resaltado="idResaltado"
              @ver="abrirDetalle"
              @editar="abrirEdicion"
              @cobrar="abrirCobro"
              @borrar="abrirBorrado"
            />
          </q-expansion-item>
        </q-list>
      </template>
    </div>

    <HonorarioDetalleDialog
      v-model="detalleAbierto"
      :honorario="filaDelDetalle"
      @editar="editarDesdeDetalle"
      @cobrar="cobrarDesdeDetalle"
    />

    <HonorarioFormDialog
      v-model="dialogoAbierto"
      :honorario="filaEnEdicion"
      :periodo="periodoAlta"
      @guardado="alGuardar"
    />

    <HonorarioCobroDialog
      v-model="cobroAbierto"
      :honorario="filaACobrar"
      @cambio="alCambiarCobro"
    />

    <!-- Confirmación de borrado: no se puede deshacer. -->
    <q-dialog
      class="dialogo-centrado"
      v-model="borradoAbierto"
      :persistent="borrando"
      transition-show="dialogo-entra"
      transition-hide="dialogo-sale"
      :transition-duration="220"
      aria-labelledby="honorarios-borrar-titulo"
    >
      <q-card class="honorarios-page__confirmar">
        <q-card-section>
          <h2 id="honorarios-borrar-titulo" class="honorarios-page__confirmar-titulo">
            ¿Borrar esta fila?
          </h2>
          <p v-if="filaABorrar" class="honorarios-page__confirmar-texto">
            {{ clienteDeFila(filaABorrar) }} · {{ filaABorrar.concepto }},
            {{ mesDePeriodo(filaABorrar.periodo.slice(0, 7)) }},
            {{ formatearMonto(filaABorrar.honorarios_total) }}.
            <strong>No se puede deshacer.</strong>
          </p>
          <ErrorState
            v-if="errorBorrado"
            title="No se pudo borrar la fila"
            :detail="errorBorrado.mensaje ?? 'el borrado de la fila.'"
            :nivel-titulo="3"
            @retry="confirmarBorrado"
          />
        </q-card-section>
        <q-card-actions align="right">
          <q-btn
            v-close-popup
            autofocus
            flat
            no-caps
            label="Cancelar"
            class="boton-tonal control-touch boton-presionable"
            :disable="borrando"
          >
          </q-btn>
          <q-btn
            color="dg-error"
            unelevated
            no-caps
            label="Borrar"
            class="boton-moderno control-touch boton-presionable"
            :loading="borrando"
            :disable="borrando"
            @click="confirmarBorrado"
          >
            <q-tooltip>Borra la fila de honorarios para siempre.</q-tooltip>
          </q-btn>
        </q-card-actions>
      </q-card>
    </q-dialog>

    <BotonFlotante v-if="puedeAgregar" etiqueta="Agregar honorario" @click="abrirAlta" />
  </q-page>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useQuasar } from 'quasar'

import BotonFlotante from '../components/BotonFlotante.vue'
import ErrorState from '../components/ErrorState.vue'
import HonorarioCobroDialog from '../components/HonorarioCobroDialog.vue'
import HonorarioDetalleDialog from '../components/HonorarioDetalleDialog.vue'
import HonorarioFormDialog from '../components/HonorarioFormDialog.vue'
import HonorariosMes from '../components/HonorariosMes.vue'
import { borrar, listarAnio } from '../services/honorarioService.js'
import { useSessionStore } from '../stores/session.js'
import {
  NOMBRES_DE_MESES,
  centavosAMonto,
  clienteDeFila,
  filtrarFilas,
  filtrarOpcionesPorTexto,
  formatearMonto,
  hayFiltrosActivos,
  inicialesDeNombre,
  mesDePeriodo,
  mesesAbiertosPorOmision,
  mesesConPorCobrar,
  opcionesDeEncargado,
  partesDelDetalleDeMes,
  periodoParaAlta,
  cobradoEnCentavos,
  porCobrarEnCentavos,
  puedeAgregarHonorario,
  totalesDeFilas,
} from '../utils/honorarios.js'
import { nivelEn } from '../utils/permisos.js'

/*
 * «Honorarios» (66c, por año desde la 66f): un panel por mes con su tabla o tarjetas. Con acceso total salen todas
 * las filas; con acceso de lectura, solo las propias (lo decide el backend). Los montos llegan como texto.
 */

const ANIO_MINIMO = 2000
const ANIO_MAXIMO = 2100

const $q = useQuasar()
const session = useSessionStore()

const anioEnCurso = () => new Date().getFullYear()
const anio = ref(anioEnCurso())
const meses = ref([])
const totalesAnio = ref(null)
const cargando = ref(true)
// Recarga en silencio (85): tras guardar, cobrar o borrar la lista sigue a la vista y solo se ve una barra fina.
const recargando = ref(false)
const errorCarga = ref(null)

// Fila que se resalta un momento tras guardarla o marcarla cobrada (85).
const DURACION_RESALTADO_MS = 1500
const idResaltado = ref(null)
let temporizadorResaltado = null

const resaltarFila = (id) => {
  clearTimeout(temporizadorResaltado)
  idResaltado.value = id
  temporizadorResaltado = setTimeout(() => {
    idResaltado.value = null
  }, DURACION_RESALTADO_MS)
}

onBeforeUnmount(() => clearTimeout(temporizadorResaltado))

// Meses abiertos (AAAA-MM) y el último que la persona abrió: es el mes por omisión del alta.
const abiertos = ref(mesesAbiertosPorOmision(anio.value))
const ultimoMesAbierto = ref(null)

const veTodo = computed(() => nivelEn(session, 'seguimiento', 'honorarios') === 'edicion')
const puedeAgregar = computed(() => puedeAgregarHonorario(session))

const alCambiarMes = (periodo, abierto) => {
  if (abierto) {
    if (!abiertos.value.includes(periodo)) abiertos.value = [...abiertos.value, periodo]
    ultimoMesAbierto.value = periodo
  } else {
    abiertos.value = abiertos.value.filter((p) => p !== periodo)
    if (ultimoMesAbierto.value === periodo) ultimoMesAbierto.value = null
  }
}

// Cambiar de año reinicia qué meses están abiertos (o abre el que se pida, como el de una fila guardada).
// Solo la primera lectura de un año abre, además, los meses con algo por cobrar; las recargas conservan `abiertos`.
let abrirMesesConPendientes = true

const irAAnio = (nuevo, mesAAbrir = null) => {
  anio.value = nuevo
  abrirMesesConPendientes = !mesAAbrir
  abiertos.value = mesAAbrir ? [mesAAbrir] : mesesAbiertosPorOmision(nuevo)
  ultimoMesAbierto.value = mesAAbrir
  cargar()
}

// Diálogo de alta y edición (66d): sin fila es alta.
const dialogoAbierto = ref(false)
const filaEnEdicion = ref(null)
const periodoAlta = ref(periodoParaAlta(anio.value, null))

const abrirAlta = () => {
  filaEnEdicion.value = null
  periodoAlta.value = periodoParaAlta(anio.value, ultimoMesAbierto.value)
  dialogoAbierto.value = true
}

const abrirEdicion = (fila) => {
  filaEnEdicion.value = fila
  dialogoAbierto.value = true
}

// Tras guardar se avisa y se vuelve a leer el año; si la fila quedó en otro año, se va a ese año. Su mes queda abierto.
const alGuardar = (guardado) => {
  const mensaje = filaEnEdicion.value ? 'Cambios guardados.' : 'Honorario agregado.'
  $q.notify({ type: 'positive', message: mensaje })
  const periodoGuardado = guardado.periodo.slice(0, 7)
  const anioGuardado = Number(periodoGuardado.slice(0, 4))
  if (anioGuardado !== anio.value) {
    irAAnio(anioGuardado, periodoGuardado)
    return
  }
  alCambiarMes(periodoGuardado, true)
  resaltarFila(guardado.id)
  cargar({ enSilencio: true })
}

// Registrar cobro (66e, 111) y borrado: cada acción vuelve a leer el año al terminar.
const cobroAbierto = ref(false)
const filaACobrar = ref(null)
const borradoAbierto = ref(false)
const filaABorrar = ref(null)
const borrando = ref(false)
const errorBorrado = ref(null)

const abrirCobro = (fila) => {
  filaACobrar.value = fila
  cobroAbierto.value = true
}

// Cada cobro agregado, editado o quitado en el diálogo ya está guardado: se avisa y se relee el año en silencio.
const alCambiarCobro = ({ mensaje }) => {
  $q.notify({ type: 'positive', message: mensaje })
  resaltarFila(filaACobrar.value.id)
  cargar({ enSilencio: true })
}

const abrirBorrado = (fila) => {
  filaABorrar.value = fila
  errorBorrado.value = null
  borradoAbierto.value = true
}

const confirmarBorrado = async () => {
  if (borrando.value) return
  borrando.value = true
  errorBorrado.value = null
  try {
    await borrar(filaABorrar.value.id)
    borradoAbierto.value = false
    $q.notify({ type: 'positive', message: 'Fila borrada.' })
    cargar({ enSilencio: true })
  } catch (error) {
    errorBorrado.value = error
  } finally {
    borrando.value = false
  }
}

// Detalle de solo lectura (115): guarda el id y busca la fila en el año cargado, así una recarga muestra la versión nueva.
const detalleAbierto = ref(false)
const idDelDetalle = ref(null)
const filaDelDetalle = computed(
  () =>
    meses.value
      .flatMap((mes) => mes.honorarios)
      .find((fila) => String(fila.id) === String(idDelDetalle.value)) ?? null,
)

const abrirDetalle = (fila) => {
  idDelDetalle.value = fila.id
  detalleAbierto.value = true
}

const editarDesdeDetalle = (fila) => {
  detalleAbierto.value = false
  abrirEdicion(fila)
}

const cobrarDesdeDetalle = (fila) => {
  detalleAbierto.value = false
  abrirCobro(fila)
}

// Si tras releer el año el honorario ya no está (lo borraron o cambió de año), el detalle se cierra con aviso.
watch(meses, () => {
  if (!detalleAbierto.value || filaDelDetalle.value || errorCarga.value) return
  detalleAbierto.value = false
  $q.notify({ type: 'warning', message: 'Ese honorario ya no existe.' })
})

// Filtros (66e): solo de presentación, sobre las filas cargadas del año; se conservan al cambiar de año.
const OPCIONES_FILTRO_COBRO = [
  { value: 'todos', label: 'Todos' },
  { value: 'por_cobrar', label: 'Por cobrar' },
  { value: 'cobrados', label: 'Cobrados' },
]
// Color del punto de cada opción del filtro de cobro: el de las etiquetas de la tabla (ámbar y verde).
const COLOR_PUNTO_COBRO = {
  todos: 'var(--dg-texto-tenue)',
  por_cobrar: 'var(--dg-aviso-borde)',
  cobrados: 'var(--dg-exito)',
}
// El tooltip del filtro se oculta con su menú abierto para no tapar la primera opción.
const menuEncargadoAbierto = ref(false)
const menuCobroAbierto = ref(false)
const filtroEncargado = ref('todos')
const filtroCobro = ref('todos')
const filtros = computed(() => ({ encargado: filtroEncargado.value, cobro: filtroCobro.value }))
const hayFiltros = computed(() => hayFiltrosActivos(filtros.value))

const todasLasFilas = computed(() => meses.value.flatMap((mes) => mes.honorarios))
const anioSinFilas = computed(() => todasLasFilas.value.length === 0)

// Cada mes con sus filas visibles y el texto de su encabezado.
const mesesVisibles = computed(() =>
  meses.value.map((mes) => {
    const filasDelMes = filtrarFilas(mes.honorarios, filtros.value)
    return {
      periodo: mes.periodo,
      nombre: NOMBRES_DE_MESES[Number(mes.periodo.slice(5, 7)) - 1],
      nombreCompleto: mesDePeriodo(mes.periodo),
      filas: filasDelMes,
      // Con filtros se suman solo las filas visibles; sin ellos valen los totales del servidor.
      totales: hayFiltros.value ? totalesDeFilas(filasDelMes) : mes.totales,
      ...partesDelDetalleDeMes(filasDelMes, hayFiltros.value),
    }
  }),
)
const filasVisibles = computed(() => mesesVisibles.value.flatMap((mes) => mes.filas))

const tituloTotalesDe = (mes) =>
  hayFiltros.value
    ? `Totales de ${mes.nombreCompleto} con los filtros`
    : `Totales de ${mes.nombreCompleto}`

// Resumen del año.
const totalesVisibles = computed(() =>
  hayFiltros.value ? totalesDeFilas(filasVisibles.value) : totalesAnio.value,
)
const porCobrarVisible = computed(() => porCobrarEnCentavos(filasVisibles.value))
const cobradoVisible = computed(() => cobradoEnCentavos(filasVisibles.value))
const tituloResumen = computed(() =>
  hayFiltros.value ? `Honorarios de ${anio.value} con los filtros` : `Honorarios de ${anio.value}`,
)
const textoVacioAnio = computed(() => `No hay honorarios registrados en ${anio.value}.`)

// Si el encargado elegido no tiene filas en este año, sigue en la lista con su nombre (no se borra el filtro solo).
const nombresDeEncargados = {}
const encargadosDelAnio = computed(() => opcionesDeEncargado(todasLasFilas.value, session.id))
watch(
  encargadosDelAnio,
  (opciones) => {
    for (const opcion of opciones) nombresDeEncargados[opcion.value] = opcion.label
  },
  { immediate: true },
)
const opcionesFiltroEncargado = computed(() => {
  const opciones = [...encargadosDelAnio.value]
  if (
    filtroEncargado.value !== 'todos' &&
    !opciones.some((opcion) => opcion.value === filtroEncargado.value)
  ) {
    opciones.push({
      value: filtroEncargado.value,
      label: nombresDeEncargados[filtroEncargado.value] ?? 'Persona elegida',
    })
  }
  return opciones
})

// Lista que se ve en el filtro mientras se escribe para buscar a la persona (sin acentos ni mayúsculas).
const encargadosFiltrados = ref([])
watch(opcionesFiltroEncargado, (opciones) => (encargadosFiltrados.value = opciones), {
  immediate: true,
})
const filtrarEncargados = (texto, update) => {
  update(() => {
    encargadosFiltrados.value = filtrarOpcionesPorTexto(opcionesFiltroEncargado.value, texto)
  })
}

// Desde el resumen: deja solo lo por cobrar y abre los meses que quedan con filas.
const mostrarSoloPorCobrar = () => {
  filtroCobro.value = 'por_cobrar'
  const conPendientes = mesesConPorCobrar(meses.value, {
    encargado: filtroEncargado.value,
    cobro: 'por_cobrar',
  })
  abiertos.value = [...new Set([...abiertos.value, ...conPendientes])]
}

const quitarFiltros = () => {
  filtroEncargado.value = 'todos'
  filtroCobro.value = 'todos'
}

// La tabla tiene doce columnas (109 y 110), compactas desde la 112: por debajo de este ancho no cabe sin desbordar y se usan tarjetas.
const ANCHO_MINIMO_TABLA = 1280
const usaTarjetas = computed(() => $q.screen.width < ANCHO_MINIMO_TABLA)
const mensajeError = computed(() => errorCarga.value?.mensaje ?? 'los honorarios.')

// Si el año cambia mientras llega una respuesta, solo vale la de la última petición.
let ultimaPeticion = 0

// `enSilencio`: recarga tras una acción; no cambia la lista por el esqueleto y, si falla, solo avisa.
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
    const respuesta = await listarAnio(anio.value)
    if (esta !== ultimaPeticion) return
    meses.value = respuesta.meses
    totalesAnio.value = respuesta.totales
    if (abrirMesesConPendientes) {
      abrirMesesConPendientes = false
      const conPendientes = mesesConPorCobrar(respuesta.meses, filtros.value)
      abiertos.value = [...new Set([...abiertos.value, ...conPendientes])]
    }
  } catch (error) {
    if (esta !== ultimaPeticion) return
    if (enSilencio) {
      $q.notify({
        type: 'warning',
        message:
          'No se pudo actualizar la lista de honorarios. Tu cambio sí quedó guardado. Recarga la página para ver los cambios.',
      })
      return
    }
    meses.value = []
    totalesAnio.value = null
    errorCarga.value = error
  } finally {
    if (esta === ultimaPeticion) {
      cargando.value = false
      recargando.value = false
    }
  }
}

onMounted(cargar)
</script>

<style scoped>
.honorarios-page {
  padding: 16px;
}

.honorarios-page__lead {
  margin: 0 0 12px;
  color: var(--dg-texto-secundario);
}

.honorarios-page__controles {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  margin-bottom: 16px;
}

.honorarios-page__anio {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.honorarios-page__anio-texto {
  min-width: 64px;
  text-align: center;
  font-size: 1.15rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: var(--dg-texto);
}

/* min-width: 0 deja que la fila se encoja en pantallas angostas (320 px); sin él, como ítem de .controles, no baja de su contenido y desborda 9 px. */
.honorarios-page__filtros {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  min-width: 0;
}

.honorarios-page__filtro {
  position: relative;
  flex: 0 1 auto;
  min-width: 0;
  max-width: 100%;
}

.honorarios-page__iniciales {
  font-size: 0.7rem;
  font-weight: 600;
}

.honorarios-page__confirmar {
  width: min(420px, calc(100vw - 32px));
}

.honorarios-page__confirmar-titulo {
  margin: 0 0 8px;
  color: var(--dg-texto);
  font-size: 1.15rem;
  font-weight: 600;
  line-height: 1.3;
}

.honorarios-page__confirmar-texto {
  margin: 0;
  color: var(--dg-texto-secundario);
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.honorarios-page__resumen-cabecera {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
  margin-bottom: 8px;
}

.honorarios-page__agregar {
  margin-left: auto;
}

.honorarios-page__barra {
  height: 4px;
  margin-bottom: 8px;
}

.honorarios-page__carga {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.honorarios-page__carga-texto {
  margin: 0;
  color: var(--dg-texto-secundario);
}

.honorarios-page__vacio,
.honorarios-page__resumen {
  background: var(--dg-superficie);
  border-color: var(--dg-borde);
  border-radius: 12px;
}

.honorarios-page__resumen {
  margin-bottom: 16px;
}

.honorarios-page__resumen-titulo {
  margin: 0;
  color: var(--dg-texto);
  font-size: 1.15rem;
  font-weight: 600;
  line-height: 1.3;
}

.honorarios-page__resumen-cifras {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 32px;
}

.honorarios-page__resumen-etiqueta {
  font-size: 0.8125rem;
  color: var(--dg-texto-tenue);
}

.honorarios-page__resumen-boton {
  padding: 0 8px;
  text-align: left;
}

.honorarios-page__resumen-boton-contenido {
  text-align: left;
}

.honorarios-page__resumen-cifra {
  font-size: 1.35rem;
  font-weight: 700;
  color: var(--dg-texto);
}

.honorarios-page__meses {
  background: var(--dg-superficie);
  border-color: var(--dg-borde);
  border-radius: 12px;
  overflow: hidden;
}

/* El encabezado se parte en dos líneas en pantallas angostas, sin desbordar. */
.honorarios-page__mes-titulo {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 8px;
  min-width: 0;
}

.honorarios-page__mes-nombre {
  font-weight: 700;
  color: var(--dg-texto);
}

.honorarios-page__mes-detalle {
  color: var(--dg-texto-secundario);
  overflow-wrap: anywhere;
}

.honorarios-page__mes-porcobrar {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 8px;
  border: 1px solid var(--dg-aviso-borde);
  border-radius: 12px;
  font-weight: 600;
}

/* Un mes sin filas no se abre, pero su texto se sigue leyendo con el contraste de la paleta. */
.honorarios-page__mes--vacio :deep(.q-item.disabled),
.honorarios-page__mes--vacio :deep(.q-item.disabled *) {
  opacity: 1 !important;
  cursor: default !important;
}
</style>
