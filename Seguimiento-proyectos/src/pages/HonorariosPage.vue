<template>
  <q-page class="honorarios-page">
    <p class="honorarios-page__lead">
      Consulta los honorarios de cada mes, cómo se reparten y si ya se cobraron.
      <template v-if="!veTodo"
        >Solo ves los trabajos en los que eres la persona encargada.</template
      >
    </p>

    <div class="honorarios-page__mes" role="group" aria-label="Elegir el mes">
      <q-btn
        outline
        no-caps
        dense
        color="primary"
        icon="chevron_left"
        aria-label="Mes anterior"
        class="control-touch boton-presionable"
        @click="periodo = mesAnterior(periodo)"
      >
        <q-tooltip :delay="500">Va al mes anterior.</q-tooltip>
      </q-btn>

      <q-btn
        outline
        no-caps
        color="primary"
        icon="calendar_month"
        :label="nombreDelMes"
        aria-haspopup="dialog"
        class="honorarios-page__mes-actual control-touch boton-presionable"
      >
        <q-tooltip :delay="500">Elige el mes y el año que quieres consultar.</q-tooltip>
        <q-menu
          v-model="menuMesAbierto"
          transition-show="jump-down"
          transition-hide="jump-up"
          :transition-duration="180"
          @before-show="anioDelMenu = anioDelPeriodo"
        >
          <div class="honorarios-page__selector" role="group" aria-label="Mes y año">
            <div class="honorarios-page__anio">
              <q-btn
                flat
                round
                dense
                icon="chevron_left"
                aria-label="Año anterior"
                class="control-touch boton-presionable"
                @click="anioDelMenu -= 1"
              >
                <q-tooltip :delay="500">Muestra los meses del año anterior.</q-tooltip>
              </q-btn>
              <span class="honorarios-page__anio-texto" aria-live="polite">{{ anioDelMenu }}</span>
              <q-btn
                flat
                round
                dense
                icon="chevron_right"
                aria-label="Año siguiente"
                class="control-touch boton-presionable"
                @click="anioDelMenu += 1"
              >
                <q-tooltip :delay="500">Muestra los meses del año siguiente.</q-tooltip>
              </q-btn>
            </div>
            <div class="honorarios-page__meses">
              <q-btn
                v-for="(nombre, indice) in NOMBRES_DE_MESES"
                :key="nombre"
                no-caps
                dense
                :unelevated="periodoDelMenu(indice) === periodo"
                :flat="periodoDelMenu(indice) !== periodo"
                :color="periodoDelMenu(indice) === periodo ? 'primary' : 'dg-texto'"
                :label="nombre"
                :aria-pressed="periodoDelMenu(indice) === periodo ? 'true' : 'false'"
                class="control-touch boton-presionable"
                @click="elegirMes(indice)"
              />
            </div>
          </div>
        </q-menu>
      </q-btn>

      <q-btn
        outline
        no-caps
        dense
        color="primary"
        icon="chevron_right"
        aria-label="Mes siguiente"
        class="control-touch boton-presionable"
        @click="periodo = mesSiguiente(periodo)"
      >
        <q-tooltip :delay="500">Va al mes siguiente.</q-tooltip>
      </q-btn>

      <q-btn
        v-if="periodo !== mesActual()"
        flat
        no-caps
        color="primary"
        label="Este mes"
        class="control-touch boton-presionable"
        @click="periodo = mesActual()"
      >
        <q-tooltip :delay="500">Vuelve al mes en curso.</q-tooltip>
      </q-btn>

      <q-btn
        v-if="puedeAgregar"
        unelevated
        no-caps
        color="primary"
        icon="add_circle"
        label="Agregar honorario"
        class="honorarios-page__agregar control-touch boton-presionable"
        @click="abrirAlta"
      >
        <q-tooltip :delay="500">Agrega una fila de honorarios al mes que estás viendo.</q-tooltip>
      </q-btn>
    </div>

    <!-- Filtros de presentación: se aplican a las filas ya cargadas y se conservan al cambiar de mes. -->
    <div class="honorarios-page__filtros" role="group" aria-label="Filtrar los honorarios">
      <div v-if="veTodo" class="honorarios-page__filtro">
        <label for="honorarios-filtro-encargado" class="honorarios-page__filtro-etiqueta"
          >Encargado</label
        >
        <q-select
          v-model="filtroEncargado"
          for="honorarios-filtro-encargado"
          :options="opcionesFiltroEncargado"
          outlined
          dense
          options-dense
          emit-value
          map-options
          dropdown-icon="expand_more"
          popup-content-class="menu-seleccion-custom"
          transition-show="jump-down"
          transition-hide="jump-up"
          :transition-duration="180"
          class="selector-moderno"
        >
          <template #prepend><q-icon name="person_search" /></template>
          <q-tooltip :delay="500">Muestra solo los honorarios de una persona encargada.</q-tooltip>
        </q-select>
      </div>
      <div class="honorarios-page__filtro">
        <label for="honorarios-filtro-cobro" class="honorarios-page__filtro-etiqueta">Cobro</label>
        <q-select
          v-model="filtroCobro"
          for="honorarios-filtro-cobro"
          :options="OPCIONES_FILTRO_COBRO"
          outlined
          dense
          options-dense
          emit-value
          map-options
          dropdown-icon="expand_more"
          popup-content-class="menu-seleccion-custom"
          transition-show="jump-down"
          transition-hide="jump-up"
          :transition-duration="180"
          class="selector-moderno"
        >
          <template #prepend><q-icon name="payments" /></template>
          <q-tooltip :delay="500">Muestra solo los honorarios cobrados o por cobrar.</q-tooltip>
        </q-select>
      </div>
    </div>

    <!-- Esqueleto con la forma de la lista; el texto se anuncia a los lectores de pantalla. -->
    <div v-if="cargando" class="honorarios-page__carga" role="status">
      <q-skeleton v-for="n in 3" :key="n" type="rect" height="64px" />
      <p class="honorarios-page__carga-texto">Cargando honorarios…</p>
    </div>

    <ErrorState v-else-if="errorCarga" :detail="mensajeError" @retry="cargar" />

    <template v-else>
      <!-- Celular, tableta y laptops angostas: una tarjeta por fila, en vez de la tabla ancha. -->
      <div v-if="usaTarjetas" class="honorarios-page__tarjetas">
        <q-card
          v-if="filasVisibles.length === 0"
          flat
          bordered
          class="honorarios-page__vacio"
          role="status"
        >
          <q-card-section>{{ textoVacio }}</q-card-section>
          <q-card-actions v-if="hayFiltros" align="left">
            <q-btn
              flat
              no-caps
              color="primary"
              label="Quitar filtros"
              class="control-touch boton-presionable"
              @click="quitarFiltros"
            >
              <q-tooltip :delay="500">Vuelve a mostrar todos los honorarios del mes.</q-tooltip>
            </q-btn>
          </q-card-actions>
        </q-card>

        <q-card
          v-for="fila in filasVisibles"
          :key="fila.id"
          flat
          bordered
          class="honorarios-page__tarjeta"
        >
          <q-card-section>
            <div class="honorarios-page__tarjeta-cabecera">
              <div class="honorarios-page__tarjeta-titulo">
                <div class="honorarios-page__cliente">{{ clienteDeFila(fila) }}</div>
                <div class="honorarios-page__concepto">{{ fila.concepto }}</div>
              </div>
              <div class="honorarios-page__cifra honorarios-page__total">
                {{ formatearMonto(fila.honorarios_total) }}
              </div>
            </div>
            <div class="honorarios-page__linea">
              <q-icon name="person" size="18px" aria-hidden="true" />
              <span>Encargado: {{ encargadoDeFila(fila, session.id) }}</span>
            </div>
            <div v-if="fila.caso_id" class="honorarios-page__linea">
              <q-icon name="link" size="18px" aria-hidden="true" />
              <span>Caso: {{ fila.caso_descripcion }}</span>
            </div>
            <dl class="honorarios-page__reparto">
              <div>
                <dt>Participación del encargado</dt>
                <dd class="honorarios-page__cifra">
                  {{ formatearMonto(fila.participacion_encargado) }}
                </dd>
              </div>
              <div>
                <dt>Participación del equipo</dt>
                <dd class="honorarios-page__cifra">
                  {{ formatearMonto(fila.participacion_equipo) }}
                </dd>
              </div>
              <div>
                <dt>Participación de Alex</dt>
                <dd class="honorarios-page__cifra">
                  {{ formatearMonto(fila.participacion_alex) }}
                </dd>
              </div>
              <div>
                <dt>Tiempo</dt>
                <dd class="honorarios-page__cifra">{{ formatearTiempo(fila.minutos_trabajo) }}</dd>
              </div>
            </dl>
            <q-chip
              dense
              square
              :icon="fila.fecha_cobro ? 'check_circle' : 'schedule'"
              :color="fila.fecha_cobro ? 'dg-exito-fondo' : 'dg-aviso-fondo'"
              :text-color="fila.fecha_cobro ? 'dg-exito' : 'dg-aviso-texto'"
            >
              {{ etiquetaCobro(fila.fecha_cobro) }}
            </q-chip>
          </q-card-section>
          <q-card-actions v-if="accionDeFila(session, fila)" align="right">
            <q-btn
              flat
              no-caps
              color="primary"
              :icon="accionDeFila(session, fila) === 'editar' ? 'edit' : 'schedule'"
              :label="etiquetaAccion(fila)"
              :aria-label="textoAccion(etiquetaAccion(fila), fila)"
              class="control-touch boton-presionable"
              @click="abrirEdicion(fila)"
            >
              <q-tooltip :delay="500">{{ tooltipAccion(fila) }}</q-tooltip>
            </q-btn>
            <q-btn
              v-if="admiteMarcarCobrado(session, fila)"
              flat
              no-caps
              color="primary"
              icon="check_circle"
              label="Marcar cobrado"
              :aria-label="textoAccion('Marcar cobrado', fila)"
              class="control-touch boton-presionable"
              @click="abrirCobro(fila)"
            >
              <q-tooltip :delay="500">Guarda la fecha en que se cobró esta fila.</q-tooltip>
            </q-btn>
            <q-btn
              v-if="veTodo"
              flat
              no-caps
              color="dg-error"
              icon="delete"
              label="Borrar"
              :aria-label="textoAccion('Borrar', fila)"
              class="control-touch boton-presionable"
              @click="abrirBorrado(fila)"
            >
              <q-tooltip :delay="500"
                >Borra esta fila de honorarios. No se puede deshacer.</q-tooltip
              >
            </q-btn>
          </q-card-actions>
        </q-card>

        <q-card
          v-if="filasVisibles.length > 0"
          flat
          bordered
          class="honorarios-page__totales-tarjeta"
        >
          <q-card-section>
            <div class="honorarios-page__totales-titulo">{{ tituloTotales }}</div>
            <dl class="honorarios-page__reparto">
              <div>
                <dt>Honorarios</dt>
                <dd class="honorarios-page__cifra">
                  {{ formatearMonto(totalesVisibles?.honorarios_total) }}
                </dd>
              </div>
              <div>
                <dt>Participación del encargado</dt>
                <dd class="honorarios-page__cifra">
                  {{ formatearMonto(totalesVisibles?.participacion_encargado) }}
                </dd>
              </div>
              <div>
                <dt>Participación del equipo</dt>
                <dd class="honorarios-page__cifra">
                  {{ formatearMonto(totalesVisibles?.participacion_equipo) }}
                </dd>
              </div>
              <div>
                <dt>Participación de Alex</dt>
                <dd class="honorarios-page__cifra">
                  {{ formatearMonto(totalesVisibles?.participacion_alex) }}
                </dd>
              </div>
              <div>
                <dt>Tiempo</dt>
                <dd class="honorarios-page__cifra">
                  {{ formatearTiempo(totalesVisibles?.minutos_trabajo) }}
                </dd>
              </div>
            </dl>
          </q-card-section>
        </q-card>
      </div>

      <!-- Escritorio: tabla con la fila de totales del mes al final. -->
      <q-table
        v-else
        class="honorarios-page__tabla"
        flat
        bordered
        :aria-label="`Honorarios de ${nombreDelMes}`"
        :rows="filasVisibles"
        :columns="columnas"
        row-key="id"
        hide-pagination
        :pagination="{ rowsPerPage: 0 }"
        :no-data-label="textoVacio"
        :no-results-label="textoVacio"
      >
        <template #no-data>
          <div class="honorarios-page__sin-filas" role="status">
            <span>{{ textoVacio }}</span>
            <q-btn
              v-if="hayFiltros"
              flat
              no-caps
              color="primary"
              label="Quitar filtros"
              class="control-touch boton-presionable"
              @click="quitarFiltros"
            >
              <q-tooltip :delay="500">Vuelve a mostrar todos los honorarios del mes.</q-tooltip>
            </q-btn>
          </div>
        </template>

        <template #body-cell-encargado="props">
          <q-td :props="props">{{ encargadoDeFila(props.row, session.id) }}</q-td>
        </template>

        <template #body-cell-cliente="props">
          <q-td :props="props" class="honorarios-page__celda-cliente">
            <div class="honorarios-page__cliente">{{ clienteDeFila(props.row) }}</div>
            <div class="honorarios-page__concepto">{{ props.row.concepto }}</div>
            <div v-if="props.row.caso_id" class="honorarios-page__linea">
              <q-icon name="link" size="16px" aria-hidden="true" />
              <span>Caso: {{ props.row.caso_descripcion }}</span>
            </div>
          </q-td>
        </template>

        <template #body-cell-cobro="props">
          <q-td :props="props">
            <q-chip
              dense
              square
              :icon="props.row.fecha_cobro ? 'check_circle' : 'schedule'"
              :color="props.row.fecha_cobro ? 'dg-exito-fondo' : 'dg-aviso-fondo'"
              :text-color="props.row.fecha_cobro ? 'dg-exito' : 'dg-aviso-texto'"
            >
              {{ etiquetaCobro(props.row.fecha_cobro) }}
            </q-chip>
          </q-td>
        </template>

        <template #body-cell-acciones="props">
          <q-td :props="props" auto-width>
            <div class="honorarios-page__acciones">
              <q-btn
                v-if="accionDeFila(session, props.row)"
                flat
                round
                dense
                color="primary"
                :icon="accionDeFila(session, props.row) === 'editar' ? 'edit' : 'schedule'"
                :aria-label="textoAccion(etiquetaAccion(props.row), props.row)"
                class="control-touch boton-presionable"
                @click="abrirEdicion(props.row)"
              >
                <q-tooltip :delay="500">{{ tooltipAccion(props.row) }}</q-tooltip>
              </q-btn>
              <q-btn
                v-if="admiteMarcarCobrado(session, props.row)"
                flat
                round
                dense
                color="primary"
                icon="check_circle"
                :aria-label="textoAccion('Marcar cobrado', props.row)"
                class="control-touch boton-presionable"
                @click="abrirCobro(props.row)"
              >
                <q-tooltip :delay="500">Marca la fila como cobrada.</q-tooltip>
              </q-btn>
              <!-- Fila ya cobrada: hueco del mismo ancho para que «Borrar» quede alineado en todas. -->
              <span v-else-if="veTodo" class="honorarios-page__hueco-accion" aria-hidden="true" />
              <q-btn
                v-if="veTodo"
                flat
                round
                dense
                color="dg-error"
                icon="delete"
                :aria-label="textoAccion('Borrar', props.row)"
                class="control-touch boton-presionable"
                @click="abrirBorrado(props.row)"
              >
                <q-tooltip :delay="500">Borra la fila. No se puede deshacer.</q-tooltip>
              </q-btn>
            </div>
          </q-td>
        </template>

        <template #bottom-row>
          <q-tr v-if="filasVisibles.length > 0" class="honorarios-page__totales">
            <q-td colspan="2" class="text-weight-bold">{{ tituloTotales }}</q-td>
            <q-td class="text-right honorarios-page__cifra">{{
              formatearMonto(totalesVisibles?.honorarios_total)
            }}</q-td>
            <q-td class="text-right honorarios-page__cifra">
              {{ formatearMonto(totalesVisibles?.participacion_encargado) }}
            </q-td>
            <q-td class="text-right honorarios-page__cifra">
              {{ formatearMonto(totalesVisibles?.participacion_equipo) }}
            </q-td>
            <q-td class="text-right honorarios-page__cifra">{{
              formatearMonto(totalesVisibles?.participacion_alex)
            }}</q-td>
            <q-td class="text-right honorarios-page__cifra">{{
              formatearTiempo(totalesVisibles?.minutos_trabajo)
            }}</q-td>
            <q-td />
            <q-td />
          </q-tr>
        </template>
      </q-table>
    </template>

    <HonorarioFormDialog
      v-model="dialogoAbierto"
      :honorario="filaEnEdicion"
      :periodo="periodo"
      :solo-tiempo="soloTiempo"
      @guardado="alGuardar"
    />

    <HonorarioCobroDialog v-model="cobroAbierto" :honorario="filaACobrar" @guardado="alCobrar" />

    <!-- Confirmación de borrado: no se puede deshacer. -->
    <q-dialog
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
            class="control-touch boton-presionable"
            :disable="borrando"
          >
            <q-tooltip>Cierra esta ventana sin borrar la fila.</q-tooltip>
          </q-btn>
          <q-btn
            color="dg-error"
            unelevated
            no-caps
            label="Borrar"
            class="control-touch boton-presionable"
            :loading="borrando"
            :disable="borrando"
            @click="confirmarBorrado"
          >
            <q-tooltip>Borra la fila de honorarios para siempre.</q-tooltip>
          </q-btn>
        </q-card-actions>
      </q-card>
    </q-dialog>
  </q-page>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useQuasar } from 'quasar'

import ErrorState from '../components/ErrorState.vue'
import HonorarioCobroDialog from '../components/HonorarioCobroDialog.vue'
import HonorarioFormDialog from '../components/HonorarioFormDialog.vue'
import { borrar, listar } from '../services/honorarioService.js'
import { useSessionStore } from '../stores/session.js'
import {
  NOMBRES_DE_MESES,
  accionDeFila,
  admiteMarcarCobrado,
  clienteDeFila,
  encargadoDeFila,
  etiquetaCobro,
  formatearMonto,
  filtrarFilas,
  formatearTiempo,
  hayFiltrosActivos,
  mesActual,
  mesAnterior,
  mesDePeriodo,
  mesSiguiente,
  opcionesDeEncargado,
  puedeAgregarHonorario,
  totalesDeFilas,
} from '../utils/honorarios.js'
import { nivelEn } from '../utils/permisos.js'

/*
 * «Honorarios» (66c): consulta por mes. Con acceso total salen todas las filas; con acceso de lectura, solo
 * las propias (lo decide el backend). Los montos llegan como texto y los totales los suma el servidor.
 */

const $q = useQuasar()
const session = useSessionStore()

const periodo = ref(mesActual())
const filas = ref([])
const totales = ref(null)
const cargando = ref(true)
const errorCarga = ref(null)

const menuMesAbierto = ref(false)
const anioDelMenu = ref(Number(periodo.value.slice(0, 4)))

const veTodo = computed(() => nivelEn(session, 'seguimiento', 'honorarios') === 'edicion')
const puedeAgregar = computed(() => puedeAgregarHonorario(session))

// Diálogo de alta y edición (66d): sin fila es alta; con `soloTiempo` el contador captura únicamente su tiempo.
const dialogoAbierto = ref(false)
const filaEnEdicion = ref(null)
const soloTiempo = ref(false)

const etiquetaAccion = (fila) =>
  accionDeFila(session, fila) === 'editar' ? 'Editar' : 'Capturar tiempo'
const tooltipAccion = (fila) =>
  accionDeFila(session, fila) === 'editar'
    ? 'Cambia los datos de esta fila de honorarios.'
    : 'Captura el tiempo que te llevó este trabajo.'

const abrirAlta = () => {
  filaEnEdicion.value = null
  soloTiempo.value = false
  dialogoAbierto.value = true
}

const abrirEdicion = (fila) => {
  filaEnEdicion.value = fila
  soloTiempo.value = accionDeFila(session, fila) === 'capturar_tiempo'
  dialogoAbierto.value = true
}

// Tras guardar se avisa y se vuelve a leer el mes; si la fila quedó en otro mes, se va a ese mes.
const alGuardar = (guardado) => {
  const mensaje = soloTiempo.value
    ? 'Tiempo guardado.'
    : filaEnEdicion.value
      ? 'Cambios guardados.'
      : 'Honorario agregado.'
  $q.notify({ type: 'positive', message: mensaje })
  const periodoGuardado = guardado.periodo.slice(0, 7)
  if (periodoGuardado === periodo.value) cargar()
  else periodo.value = periodoGuardado
}
// Marcar cobrado (66e) y borrado: cada acción vuelve a leer el mes al terminar.
const cobroAbierto = ref(false)
const filaACobrar = ref(null)
const borradoAbierto = ref(false)
const filaABorrar = ref(null)
const borrando = ref(false)
const errorBorrado = ref(null)

const textoAccion = (accion, fila) => `${accion}: ${clienteDeFila(fila)}, ${fila.concepto}`

const abrirCobro = (fila) => {
  filaACobrar.value = fila
  cobroAbierto.value = true
}

const alCobrar = () => {
  $q.notify({ type: 'positive', message: 'Marcado como cobrado.' })
  cargar()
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
    cargar()
  } catch (error) {
    errorBorrado.value = error
  } finally {
    borrando.value = false
  }
}

// Filtros (66e): solo de presentación, sobre las filas cargadas; se conservan al cambiar de mes.
const OPCIONES_FILTRO_COBRO = [
  { value: 'todos', label: 'Todos' },
  { value: 'por_cobrar', label: 'Por cobrar' },
  { value: 'cobrados', label: 'Cobrados' },
]
const filtroEncargado = ref('todos')
const filtroCobro = ref('todos')
const filtros = computed(() => ({ encargado: filtroEncargado.value, cobro: filtroCobro.value }))
const hayFiltros = computed(() => hayFiltrosActivos(filtros.value))
const filasVisibles = computed(() => filtrarFilas(filas.value, filtros.value))

// Si el encargado elegido no tiene filas en este mes, sigue en la lista con su nombre (no se borra el filtro solo).
const nombresDeEncargados = {}
const encargadosDelMes = computed(() => opcionesDeEncargado(filas.value, session.id))
watch(
  encargadosDelMes,
  (opciones) => {
    for (const opcion of opciones) nombresDeEncargados[opcion.value] = opcion.label
  },
  { immediate: true },
)
const opcionesFiltroEncargado = computed(() => {
  const opciones = [...encargadosDelMes.value]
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

const quitarFiltros = () => {
  filtroEncargado.value = 'todos'
  filtroCobro.value = 'todos'
}

// Con filtros se suman solo las filas visibles; sin ellos valen los totales del servidor.
const totalesVisibles = computed(() =>
  hayFiltros.value ? totalesDeFilas(filasVisibles.value) : totales.value,
)
const tituloTotales = computed(() =>
  hayFiltros.value
    ? `Totales de ${nombreDelMes.value} con los filtros`
    : `Totales de ${nombreDelMes.value}`,
)

// La tabla tiene nueve columnas: por debajo de este ancho no cabe sin desbordar y se usan tarjetas.
const ANCHO_MINIMO_TABLA = 1340
const usaTarjetas = computed(() => $q.screen.width < ANCHO_MINIMO_TABLA)
const nombreDelMes = computed(() => mesDePeriodo(periodo.value))
const anioDelPeriodo = computed(() => Number(periodo.value.slice(0, 4)))
const textoVacio = computed(() =>
  hayFiltros.value
    ? `Ningún honorario de ${nombreDelMes.value.toLowerCase()} coincide con los filtros.`
    : `No hay honorarios registrados en ${nombreDelMes.value.toLowerCase()}`,
)
const mensajeError = computed(() => errorCarga.value?.mensaje ?? 'los honorarios.')

const columnas = [
  { name: 'encargado', label: 'Encargado', align: 'left', field: 'encargado_nombre' },
  { name: 'cliente', label: 'Cliente y concepto', align: 'left', field: 'cliente_nombre' },
  {
    name: 'total',
    label: 'Honorarios',
    align: 'right',
    field: (f) => formatearMonto(f.honorarios_total),
    classes: 'honorarios-page__cifra',
  },
  {
    name: 'part_encargado',
    label: 'Part. encargado',
    align: 'right',
    field: (f) => formatearMonto(f.participacion_encargado),
    classes: 'honorarios-page__cifra',
  },
  {
    name: 'part_equipo',
    label: 'Part. equipo',
    align: 'right',
    field: (f) => formatearMonto(f.participacion_equipo),
    classes: 'honorarios-page__cifra',
  },
  {
    name: 'part_alex',
    label: 'Part. Alex',
    align: 'right',
    field: (f) => formatearMonto(f.participacion_alex),
    classes: 'honorarios-page__cifra',
  },
  {
    name: 'tiempo',
    label: 'Tiempo',
    align: 'right',
    field: (f) => formatearTiempo(f.minutos_trabajo),
    classes: 'honorarios-page__cifra',
  },
  { name: 'cobro', label: 'Cobro', align: 'left', field: 'fecha_cobro' },
  // «Editar» (acceso total) o «Capturar tiempo» (filas propias): quien entra a la vista siempre tiene una.
  { name: 'acciones', label: 'Acciones', align: 'center', field: 'id' },
]

/** AAAA-MM del mes `indice` (0 a 11) del año que muestra el menú. */
const periodoDelMenu = (indice) => `${anioDelMenu.value}-${String(indice + 1).padStart(2, '0')}`

const elegirMes = (indice) => {
  periodo.value = periodoDelMenu(indice)
  menuMesAbierto.value = false
}

// Si el mes cambia mientras llega una respuesta, solo vale la de la última petición.
let ultimaPeticion = 0

const cargar = async () => {
  const esta = ++ultimaPeticion
  cargando.value = true
  errorCarga.value = null
  try {
    const respuesta = await listar(periodo.value)
    if (esta !== ultimaPeticion) return
    filas.value = respuesta.honorarios
    totales.value = respuesta.totales
  } catch (error) {
    if (esta !== ultimaPeticion) return
    filas.value = []
    totales.value = null
    errorCarga.value = error
  } finally {
    if (esta === ultimaPeticion) cargando.value = false
  }
}

watch(periodo, cargar)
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

.honorarios-page__mes {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 16px;
}

.honorarios-page__filtros {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 16px;
}

.honorarios-page__filtro {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 0 1 220px;
  min-width: 0;
}

.honorarios-page__filtro-etiqueta {
  font-weight: 600;
  font-size: 0.9rem;
  color: var(--dg-texto);
}

@media (max-width: 599px) {
  .honorarios-page__filtro {
    flex: 1 1 100%;
  }
}

.honorarios-page__acciones {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
}

.honorarios-page__hueco-accion {
  width: 44px;
  flex-shrink: 0;
}

.honorarios-page__sin-filas {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  width: 100%;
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

.honorarios-page__agregar {
  margin-left: auto;
}

.honorarios-page__mes-actual {
  min-width: 170px;
}

.honorarios-page__selector {
  padding: 12px;
  width: 280px;
  max-width: 90vw;
}

.honorarios-page__anio {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}

.honorarios-page__anio-texto {
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: var(--dg-texto);
}

.honorarios-page__meses {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 4px;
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

.honorarios-page__cifra,
.honorarios-page__tabla :deep(.honorarios-page__cifra) {
  font-variant-numeric: tabular-nums;
}

.honorarios-page__cliente {
  font-weight: 700;
  color: var(--dg-texto);
}

.honorarios-page__concepto {
  color: var(--dg-texto-secundario);
}

.honorarios-page__linea {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 4px;
  color: var(--dg-texto-tenue);
  font-size: 0.875rem;
}

.honorarios-page__celda-cliente {
  white-space: normal;
  min-width: 220px;
  max-width: 340px;
}

.honorarios-page__tabla {
  background: var(--dg-superficie);
}

/* Celdas más angostas: con la columna de acciones, la tabla de nueve columnas no cabía a 1340 px. */
.honorarios-page__tabla :deep(th),
.honorarios-page__tabla :deep(td) {
  padding-left: 10px;
  padding-right: 10px;
}

.honorarios-page__totales td {
  background: var(--dg-fondo-suave);
  color: var(--dg-texto);
  font-weight: 700;
}

.honorarios-page__tarjetas {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.honorarios-page__tarjeta,
.honorarios-page__totales-tarjeta,
.honorarios-page__vacio {
  background: var(--dg-superficie);
  border-color: var(--dg-borde);
  border-radius: 12px;
}

.honorarios-page__totales-tarjeta {
  background: var(--dg-fondo-suave);
}

.honorarios-page__tarjeta-cabecera {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.honorarios-page__tarjeta-titulo {
  min-width: 0;
  overflow-wrap: anywhere;
}

.honorarios-page__total {
  flex-shrink: 0;
  font-weight: 700;
  color: var(--dg-texto);
}

.honorarios-page__totales-titulo {
  margin-bottom: 8px;
  font-weight: 700;
  color: var(--dg-texto);
}

.honorarios-page__reparto {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 12px;
  margin: 12px 0 8px;
}

.honorarios-page__reparto dt {
  font-size: 0.8125rem;
  color: var(--dg-texto-tenue);
}

.honorarios-page__reparto dd {
  margin: 0;
  font-weight: 600;
  color: var(--dg-texto);
}
</style>
