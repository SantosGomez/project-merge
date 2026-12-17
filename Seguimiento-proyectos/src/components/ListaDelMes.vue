<template>
  <!-- Los proyectos especiales van arriba y solo se muestran si hay alguno activo (rebanada 129). -->
  <ProyectosTiempo :mes="mes" />

  <q-card flat bordered class="lista-mes" aria-labelledby="lista-mes-titulo">
    <q-card-section class="lista-mes__cabecera">
      <div class="lista-mes__navegacion">
        <q-btn
          flat
          round
          icon="chevron_left"
          color="primary"
          class="control-touch boton-presionable"
          aria-label="Mes anterior"
          @click="irAlMes(mesAnterior(mes))"
        >
        </q-btn>
        <h2 id="lista-mes-titulo" class="lista-mes__titulo" aria-live="polite">
          {{ etiquetaDeMes(mes) }}
        </h2>
        <q-btn
          flat
          round
          icon="chevron_right"
          color="primary"
          class="control-touch boton-presionable"
          aria-label="Mes siguiente"
          @click="irAlMes(mesSiguiente(mes))"
        >
        </q-btn>
        <q-btn
          outline
          no-caps
          icon="today"
          label="Hoy"
          color="primary"
          class="control-touch boton-presionable"
          :disable="mes === mesDeHoy"
          @click="irAlMes(mesDeHoy)"
        >
          <q-tooltip>{{
            mes === mesDeHoy ? 'Ya estás en el mes actual.' : 'Vuelve al mes actual.'
          }}</q-tooltip>
        </q-btn>
      </div>

      <!-- Las cifras del mes van solas y primero: es lo que se busca al entrar. Mientras carga otro mes no se muestran las del anterior. -->
      <p v-if="estado === SCREEN_STATES.content" class="lista-mes__totales">
        <strong class="lista-mes__avance">
          <q-icon name="task_alt" size="18px" aria-hidden="true" />
          {{ totales.hechas }} de {{ totales.total }} hechas este mes
        </strong>
        <span class="lista-mes__avance">
          <q-icon name="history" size="18px" aria-hidden="true" />
          Tiempo registrado: {{ formatearDuracion(minutosMes) }}
          <q-tooltip>Suma del tiempo de todos los renglones del mes.</q-tooltip>
        </span>
        <strong v-if="totalVencidas > 0" class="lista-mes__vencidas">
          <q-icon name="error_outline" size="18px" aria-hidden="true" />
          {{ totalVencidas === 1 ? '1 vencida' : `${totalVencidas} vencidas` }}
          <q-tooltip>Actividades pendientes cuya fecha de vencimiento ya pasó.</q-tooltip>
        </strong>
      </p>

      <p class="lista-mes__ayuda">
        Aquí ves lo que te toca hacer en el mes: un renglón por cada cliente y tipo de actividad de
        tu cartera. El mes es el mes en que haces el trabajo: en noviembre ves lo que haces en
        noviembre. Marca «Hecha» y se guarda al instante.
      </p>
    </q-card-section>

    <q-separator />

    <q-card-section class="lista-mes__cuerpo">
      <ScreenLoader v-if="estado === SCREEN_STATES.loading" text="Cargando tu lista del mes…" />

      <ErrorState
        v-else-if="estado === SCREEN_STATES.error"
        :detail="error?.mensaje ?? 'tu lista del mes.'"
        @retry="cargar()"
      />

      <EmptyState
        v-else-if="estado === SCREEN_STATES.empty"
        :title="textoVacio.titulo"
        :message="textoVacio.mensaje"
        :action-label="textoVacio.accion"
        @action="accionEstadoVacio"
      />

      <div v-else class="lista-mes__grupos">
        <q-expansion-item
          v-for="grupo in grupos"
          :key="grupo.tipo_id"
          default-opened
          class="lista-mes__grupo"
          header-class="lista-mes__grupo-cabecera"
          :toggle-aria-label="`Plegar o desplegar ${grupo.tipo}: ${grupo.hechas} de ${grupo.total} hechas`"
        >
          <template #header>
            <q-item-section class="lista-mes__grupo-texto">
              <q-item-label class="lista-mes__grupo-nombre">{{ grupo.tipo }}</q-item-label>
              <q-item-label v-if="!grupo.tipo_activo" caption>Tipo desactivado</q-item-label>
            </q-item-section>
            <!-- Una sola sección: en pantallas angostas las insignias se apilan y el nombre conserva su ancho. -->
            <q-item-section side class="lista-mes__grupo-insignias">
              <q-badge outline color="dg-texto-tenue" class="lista-mes__tiempo-grupo">
                <q-icon name="history" size="14px" aria-hidden="true" class="q-mr-xs" />
                {{ formatearDuracion(grupo.minutos) }}
                <q-tooltip>Tiempo registrado en las actividades de este tipo este mes.</q-tooltip>
              </q-badge>
              <q-badge
                v-if="grupo.hechas === grupo.total"
                color="dg-exito-fondo"
                text-color="dg-exito"
                :label="`${grupo.hechas} de ${grupo.total} hechas`"
              >
                <q-tooltip>Ya hiciste todas las actividades de este tipo en el mes.</q-tooltip>
              </q-badge>
              <q-badge
                v-else
                outline
                color="dg-texto-tenue"
                :label="`${grupo.hechas} de ${grupo.total} hechas`"
              >
                <q-tooltip>Actividades de este tipo que ya hiciste de las que te tocan.</q-tooltip>
              </q-badge>
            </q-item-section>
          </template>

          <q-list separator :aria-label="`Clientes de ${grupo.tipo}`">
            <q-item
              v-for="renglon in grupo.renglones"
              :key="renglon.cliente_id"
              class="lista-mes__fila"
              :class="{ 'lista-mes__fila--hecha': renglon.hecha }"
            >
              <q-item-section class="lista-mes__principal">
                <q-item-label class="lista-mes__cliente">{{ renglon.cliente }}</q-item-label>
                <q-item-label
                  v-if="renglon.vence || renglon.falta_rfc"
                  caption
                  class="lista-mes__vence"
                >
                  <span v-if="renglon.vence" class="lista-mes__fecha" tabindex="0">
                    <q-icon name="schedule" aria-hidden="true" />
                    {{ textoDeVencimiento(renglon.vence) }}
                    <q-tooltip
                      >Fecha límite de esta actividad en este mes, según la regla de su
                      tipo.</q-tooltip
                    >
                  </span>
                  <q-badge
                    v-if="estadoDeVencimiento(renglon, hoy) === 'vencida'"
                    color="dg-error-fondo"
                    text-color="dg-error"
                    class="lista-mes__etiqueta"
                  >
                    <q-icon name="error_outline" size="14px" aria-hidden="true" class="q-mr-xs" />
                    Vencida
                    <q-tooltip
                      >La fecha de vencimiento ya pasó y la actividad no está hecha.</q-tooltip
                    >
                  </q-badge>
                  <q-badge
                    v-else-if="estadoDeVencimiento(renglon, hoy) === 'pronto'"
                    color="dg-aviso-fondo"
                    text-color="dg-aviso-texto"
                    class="lista-mes__etiqueta"
                  >
                    <q-icon name="schedule" size="14px" aria-hidden="true" class="q-mr-xs" />
                    Vence pronto
                    <q-tooltip
                      >Vence hoy o en los próximos 3 días y la actividad no está hecha.</q-tooltip
                    >
                  </q-badge>
                  <q-badge
                    v-if="renglon.falta_rfc"
                    outline
                    color="dg-texto-tenue"
                    class="lista-mes__etiqueta"
                    label="Falta el RFC del cliente"
                  >
                    <q-tooltip
                      >Este tipo vence según el RFC y el cliente no lo tiene. Captúralo en «Clientes
                      y tipos», en «Mis clientes», con «Editar».</q-tooltip
                    >
                  </q-badge>
                </q-item-label>
                <q-item-label v-if="!renglon.cliente_activo || !renglon.tipo_activo" caption>
                  <q-badge outline color="dg-texto-tenue" :label="avisoDeInactivo(renglon)">
                    <q-tooltip
                      >Para cambiar este renglón, reactívalo en «Clientes y tipos».</q-tooltip
                    >
                  </q-badge>
                </q-item-label>
              </q-item-section>
              <q-item-section side class="lista-mes__lado">
                <RenglonActividad :renglon="renglon" :mes="mes" />
              </q-item-section>
              <q-item-section side class="lista-mes__lado">
                <q-checkbox
                  :model-value="renglon.hecha"
                  label="Hecha"
                  color="primary"
                  class="control-touch"
                  :aria-label="nombreAccesibleDeRenglon(renglon, hoy)"
                  :disable="
                    estaGuardando(renglon) || !renglon.cliente_activo || !renglon.tipo_activo
                  "
                  @update:model-value="(valor) => cambiarEstado(renglon, valor)"
                >
                  <q-tooltip>{{
                    renglon.hecha
                      ? 'Desmarca para dejarla pendiente otra vez.'
                      : 'Marca la actividad como hecha este mes. Se guarda al instante.'
                  }}</q-tooltip>
                </q-checkbox>
              </q-item-section>
            </q-item>
          </q-list>
        </q-expansion-item>
      </div>
    </q-card-section>
  </q-card>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useQuasar } from 'quasar'

import EmptyState from './EmptyState.vue'
import ErrorState from './ErrorState.vue'
import ProyectosTiempo from './ProyectosTiempo.vue'
import RenglonActividad from './RenglonActividad.vue'
import ScreenLoader from './ScreenLoader.vue'
import { guardarEstado, listarActividades } from '../services/actividadService.js'
import { listarClientes } from '../services/clienteService.js'
import { listarTipos } from '../services/tipoActividadService.js'
import { useCronometroStore } from '../stores/cronometro.js'
import {
  agruparPorTipo,
  contarVencidas,
  diagnosticoVacio,
  esMesValido,
  estadoDeVencimiento,
  etiquetaDeMes,
  formatearDuracion,
  mesActual,
  mesAnterior,
  mesSiguiente,
  minutosDelMes,
  nombreAccesibleDeRenglon,
  posicionesDeRenglones,
  textoDeVencimiento,
  totalesDelMes,
} from '../utils/actividades.js'
import { hoyLocal } from '../utils/filtrosCasos.js'
import { SCREEN_STATES, screenState } from '../utils/screenState.js'

/*
 * Lista del mes de «Mis actividades»: un renglón por cada cliente y tipo de tu cartera, agrupado por
 * tipo. El mes va en la dirección (?mes=AAAA-MM); sin parámetro, el mes actual. Marcar «Hecha» se
 * guarda al instante y, si falla, la casilla vuelve a como estaba.
 */
const emit = defineEmits(['ir-a-catalogos'])

const $q = useQuasar()
const cronometro = useCronometroStore()
const route = useRoute()
const router = useRouter()

// «Hoy» se recalcula al volver a la ventana: si la app queda abierta de un día para otro, cambia el mes.
const mesDeHoy = ref(mesActual())
// Fecha de hoy (AAAA-MM-DD) para «Vencida» y «Vence pronto»; también se refresca al volver a la ventana.
const hoy = ref(hoyLocal())
const mes = computed(() => (esMesValido(route.query.mes) ? route.query.mes : mesDeHoy.value))

const actividades = ref([])
const clientes = ref([])
const tipos = ref([])
const cargando = ref(true)
const error = ref(null)
// Renglones que se están guardando (clave `tipo-cliente`): solo esas casillas quedan ocupadas.
const guardandoClaves = reactive(new Set())

// Lugar de cada renglón en la última carga con orden nuevo: marcar «Hecha» o detener el cronómetro no
// reordena la lista bajo el cursor. Lo hecho baja al final al cambiar de mes o al volver a la ventana.
const posiciones = ref(null)

const grupos = computed(() => agruparPorTipo(actividades.value, posiciones.value))
const totales = computed(() => totalesDelMes(grupos.value))
const minutosMes = computed(() => minutosDelMes(grupos.value))
const totalVencidas = computed(() => contarVencidas(actividades.value, hoy.value))
const estado = computed(() =>
  screenState({ loading: cargando.value, error: error.value, rows: actividades.value }),
)

const TEXTOS_VACIO = {
  'sin-clientes': {
    titulo: 'Todavía no tienes clientes',
    mensaje: 'Para armar tu lista del mes primero vincula tus clientes desde «Mi perfil».',
    accion: 'Ir a Mi perfil',
  },
  'sin-tipos': {
    titulo: 'Todavía no tienes tipos de actividad',
    mensaje:
      'Agrega las actividades que repites cada mes en «Clientes y tipos», en la sección «Mis tipos de actividad».',
    accion: 'Ir a Clientes y tipos',
  },
  'sin-cartera': {
    titulo: 'Tus tipos de actividad todavía no tienen clientes',
    mensaje:
      'En «Clientes y tipos», pulsa el botón «Clientes» de cada tipo de actividad y marca a qué clientes se la haces. Con eso aparecerá aquí tu lista de cada mes.',
    accion: 'Ir a Clientes y tipos',
  },
  'sin-renglones': {
    titulo: 'No hay actividades este mes',
    mensaje:
      'No hay renglones por mostrar en este mes. Revisa tus clientes y tipos en «Clientes y tipos».',
    accion: 'Ir a Clientes y tipos',
  },
}
const motivoVacio = computed(() =>
  diagnosticoVacio({ clientes: clientes.value, tipos: tipos.value }),
)
const textoVacio = computed(() => TEXTOS_VACIO[motivoVacio.value])
const accionEstadoVacio = () => {
  if (motivoVacio.value === 'sin-clientes') {
    router.push('/perfil')
    return
  }
  emit('ir-a-catalogos')
}

const claveDe = (renglon) => `${renglon.tipo_id}-${renglon.cliente_id}`
const estaGuardando = (renglon) => guardandoClaves.has(claveDe(renglon))

const avisoDeInactivo = (renglon) =>
  !renglon.cliente_activo && !renglon.tipo_activo
    ? 'Cliente y tipo desactivados'
    : !renglon.cliente_activo
      ? 'Cliente desactivado'
      : 'Tipo desactivado'

// Evita que una respuesta lenta de un mes anterior pise la del mes que se ve ahora.
let secuencia = 0

// En silencio no se muestra la carga ni el error: si falla, se queda lo que ya había.
// `conservarOrden`: los renglones se quedan donde estaban (relectura por el cronómetro).
const cargar = async ({ silencioso = false, conservarOrden = false } = {}) => {
  const actual = ++secuencia
  if (!silencioso) {
    cargando.value = true
    error.value = null
  }
  try {
    const [resultado, listaClientes, listaTipos] = await Promise.all([
      listarActividades(mes.value),
      listarClientes(),
      listarTipos(),
    ])
    if (actual !== secuencia) return
    if (!conservarOrden || !posiciones.value) {
      posiciones.value = posicionesDeRenglones(agruparPorTipo(resultado.actividades))
    }
    actividades.value = resultado.actividades
    clientes.value = listaClientes
    tipos.value = listaTipos
    error.value = null
  } catch (fallo) {
    if (actual !== secuencia || silencioso) return
    error.value = fallo
  } finally {
    if (actual === secuencia) cargando.value = false
  }
}

const irAlMes = (nuevo) => {
  const consulta = { ...route.query }
  if (nuevo === mesDeHoy.value) delete consulta.mes
  else consulta.mes = nuevo
  router.replace({ query: consulta })
}

watch(mes, () => cargar())

// Al iniciar o detener un cronómetro o cambiar bloques de tiempo se releen los minutos sin pantalla de carga.
watch(
  () => cronometro.cambios,
  () => cargar({ silencioso: true, conservarOrden: true }),
)

const cambiarEstado = async (renglon, hecha) => {
  const clave = claveDe(renglon)
  if (guardandoClaves.has(clave)) return
  const anterior = { hecha: renglon.hecha, hecha_en: renglon.hecha_en }
  const mesDelCambio = mes.value
  guardandoClaves.add(clave)
  renglon.hecha = hecha
  try {
    const guardada = await guardarEstado({
      cliente_id: renglon.cliente_id,
      tipo_id: renglon.tipo_id,
      mes: mesDelCambio,
      hecha,
    })
    renglon.hecha_en = guardada.hecha_en
  } catch (fallo) {
    renglon.hecha = anterior.hecha
    renglon.hecha_en = anterior.hecha_en
    $q.notify({
      type: 'negative',
      message: `No se pudo guardar «${renglon.cliente}» en ${renglon.tipo}. La casilla quedó como estaba.`,
      caption: fallo?.mensaje ?? 'Revisa tu conexión y vuelve a intentarlo.',
      timeout: 8000,
    })
  } finally {
    guardandoClaves.delete(clave)
  }
}

// Al volver a la ventana se actualiza «hoy» y se relee la lista sin avisos ni pantalla de carga.
const alVolverALaVentana = () => {
  if (document.visibilityState !== 'visible') return
  mesDeHoy.value = mesActual()
  hoy.value = hoyLocal()
  cargar({ silencioso: true })
}

onMounted(() => {
  cargar()
  document.addEventListener('visibilitychange', alVolverALaVentana)
})
onBeforeUnmount(() => document.removeEventListener('visibilitychange', alVolverALaVentana))
</script>

<style scoped>
.lista-mes {
  border-radius: 12px;
  border-color: var(--dg-borde);
  min-width: 0;
}

.lista-mes__cabecera {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.lista-mes__navegacion {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
}

.lista-mes__titulo {
  min-width: 10ch;
  margin: 0;
  color: var(--dg-texto);
  font-size: 1.15rem;
  line-height: 1.3;
  text-align: center;
}

.lista-mes__ayuda {
  margin: 0;
  color: var(--dg-texto-tenue);
  font-size: 0.85rem;
  line-height: 1.45;
}

.lista-mes__totales {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 20px;
  margin: 0;
  font-size: 0.95rem;
  line-height: 1.4;
}

.lista-mes__avance,
.lista-mes__vencidas {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.lista-mes__avance {
  color: var(--dg-texto);
}

span.lista-mes__avance {
  color: var(--dg-texto-secundario);
  cursor: help;
}

.lista-mes__vencidas {
  color: var(--dg-error);
  cursor: help;
}

.lista-mes__cuerpo {
  padding: 0;
}

/* Los estados vacío, de carga y de error llevan su propio margen. */
.lista-mes__cuerpo > :not(.lista-mes__grupos) {
  margin: 16px;
}

.lista-mes__grupo + .lista-mes__grupo {
  border-top: 1px solid var(--dg-borde);
}

.lista-mes__grupo-texto {
  min-width: 0;
}

.lista-mes__grupo-nombre {
  color: var(--dg-texto);
  font-weight: 600;
  /* `break-word` y no `anywhere`: solo parte una palabra cuando sola no cabe en la línea. */
  overflow-wrap: break-word;
}

.lista-mes__grupo-insignias {
  flex-direction: row;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 4px 8px;
}

/* En celular las insignias van una sobre otra para no quitarle ancho al nombre del tipo. */
@media (max-width: 599px) {
  .lista-mes__grupo-insignias {
    flex-direction: column;
    align-items: flex-end;
  }
}

.lista-mes__fila {
  flex-wrap: wrap;
  gap: 4px 12px;
  padding: 4px 16px 4px 32px;
}

/* En celular (también a 360 px) «Iniciar», el tiempo y «Hecha» caben en una sola línea. */
@media (max-width: 599px) {
  .lista-mes__fila {
    gap: 4px 8px;
    padding-left: 24px;
  }
}

.lista-mes__principal {
  flex: 1 1 220px;
  min-width: 0;
}

/* Cuando la casilla baja debajo del nombre (móvil) queda alineada con él. */
.lista-mes__lado {
  padding-left: 0;
}

.lista-mes__cliente {
  color: var(--dg-texto);
  overflow-wrap: anywhere;
}

/* Lo hecho se atenúa para que lo pendiente destaque; la casilla marcada sigue siendo el indicador. */
.lista-mes__fila--hecha .lista-mes__cliente {
  color: var(--dg-texto-tenue);
}

/* Quasar pinta la etiqueta de la casilla en un gris propio; aquí va el texto secundario de la paleta. */
.lista-mes__fila :deep(.q-checkbox__label) {
  color: var(--dg-texto-secundario);
}

/* Fecha y etiquetas en una línea que baja de renglón en pantallas angostas. */
.lista-mes__vence {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
}

.lista-mes__fecha {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  cursor: help;
}

.lista-mes__fecha:focus-visible {
  outline: 3px solid var(--dg-foco);
  outline-offset: 2px;
}

.lista-mes__etiqueta {
  padding: 2px 8px;
  font-size: 0.75rem;
  font-weight: 700;
}
</style>
