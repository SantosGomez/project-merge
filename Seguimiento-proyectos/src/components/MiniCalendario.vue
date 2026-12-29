<template>
  <CalendarioAdministrador
    titulo="Tu calendario"
    nombre-del-mes="Días del mes: elige uno para ver qué tienes"
    :con-filtro="false"
    :leyenda="leyenda"
    :marcas="marcas"
    :dia-elegido="elegido"
    :hoy="hoy"
    :compacto="compacto"
    class="mini-calendario"
    @elegir-dia="(dia) => (elegido = dia)"
    @cambiar-mes="({ year, month }) => (elegido = fechaEnMes(elegido, year, month))"
  >
    <p v-if="textoOcultos" class="mini-calendario__apagado">{{ textoOcultos }}</p>

    <div v-if="conError" class="mini-calendario__error" role="status">
      <span>No se pudo cargar todo tu calendario. Lo que ves puede estar incompleto.</span>
      <q-btn
        flat
        no-caps
        label="Reintentar"
        class="control-touch boton-presionable"
        @click="reintentar"
      />
    </div>

    <q-separator />

    <div class="mini-calendario__detalle">
      <h3 class="mini-calendario__fecha" aria-live="polite">
        {{ textoPeriodo('dia', elegido) }}
      </h3>
      <p v-if="cargando" class="mini-calendario__vacio">Cargando…</p>
      <p v-else-if="lista.length === 0" class="mini-calendario__vacio">{{ textoVacio }}</p>
      <!-- El 17 puede juntar muchos vencimientos: la lista se desplaza por dentro (con Tab también se llega a ella). -->
      <ul v-else class="mini-calendario__lista" tabindex="0" aria-label="Lo que tienes este día">
        <li v-for="elemento in lista" :key="elemento.clave" class="mini-calendario__elemento">
          <q-icon
            :name="elemento.icono"
            size="18px"
            class="mini-calendario__icono"
            :class="`mini-calendario__icono--${elemento.tipo}`"
            aria-hidden="true"
          />
          <div class="mini-calendario__textos">
            <span class="mini-calendario__texto">{{ elemento.texto }}</span>
            <span v-if="elemento.detalle" class="mini-calendario__nota">{{
              elemento.detalle
            }}</span>
          </div>
        </li>
      </ul>
      <q-btn
        flat
        no-caps
        color="primary"
        icon-right="arrow_forward"
        label="Abrir en Mi Calendario"
        class="control-touch boton-presionable"
        :to="{ name: 'juntas', query: { vista: 'dia', fecha: elegido } }"
      />
    </div>
  </CalendarioAdministrador>
</template>

<script setup>
import { useQuasar } from 'quasar'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import CalendarioAdministrador from './CalendarioAdministrador.vue'
import { listarAuditorias } from '../services/auditoriaService.js'
import { obtenerVencimientosDeCumplimientos } from '../services/cumplimientosService.js'
import { listar } from '../services/juntaService.js'
import { useSessionStore } from '../stores/session.js'
import { TIPOS_DE_CALENDARIO, leerTiposOcultos } from '../utils/filtrosCalendario.js'
import { textoPeriodo } from '../utils/juntas.js'
import {
  elementosDelDia,
  fechaEnMes,
  marcasDelCalendario,
  rangoParaPedir,
} from '../utils/miniCalendario.js'
import { nivelEn } from '../utils/permisos.js'
import {
  puedeVerVencimientos,
  vencimientosDeAuditorias,
  vencimientosDeCasos,
  vencimientosDeCumplimientos,
} from '../utils/vencimientosEnCalendario.js'

/*
 * Mini calendario de «Mi resumen» (rebanada 181): el mismo calendario del dashboard del administrador, con un punto por
 * lo más urgente de cada día, y la lista del día elegido. Los casos llegan de la página, que ya los tiene; juntas,
 * auditorías y cumplimientos se piden aquí con los mismos servicios y permisos de «Mi Calendario», y se respetan los
 * tipos que ocultaste en sus filtros (el cliente elegido allá no se recuerda y aquí no aplica).
 * Si algo falla, lo demás se sigue viendo con un aviso para reintentar.
 */
const props = defineProps({
  /** Casos del store, con los de los auxiliares si eres contador. */
  casos: { type: Array, default: () => [] },
  /** La página no pudo cargar los casos: aquí también faltan y hay que decirlo. */
  casosConError: { type: Boolean, default: false },
  /** Fecha local de hoy en AAAA-MM-DD. */
  hoy: { type: String, required: true },
})

const emit = defineEmits(['reintentar-casos'])

const $q = useQuasar()
const session = useSessionStore()

// Lo que esta persona puede ver aquí; de eso, sus filtros de «Mi Calendario» pueden ocultar una parte.
const disponible = {
  juntas: true,
  casos: puedeVerVencimientos(session.rol),
  auditorias: session.esContador && nivelEn(session, 'seguimiento', 'auditorias') !== 'sin_acceso',
  cumplimientos:
    puedeVerVencimientos(session.rol) &&
    nivelEn(session, 'seguimiento', 'cumplimientos') !== 'sin_acceso',
}
const tiposOcultos = leerTiposOcultos(session.id)
const seVe = (tipo) => disponible[tipo] && !tiposOcultos.includes(tipo)
const nombresOcultos = TIPOS_DE_CALENDARIO.filter(
  ({ valor }) => disponible[valor] && tiposOcultos.includes(valor),
).map(({ etiqueta }) => etiqueta.toLocaleLowerCase('es'))
const textoOcultos = nombresOcultos.length
  ? `Ocultaste ${new Intl.ListFormat('es').format(nombresOcultos)} en los filtros de «Mi Calendario»: aquí tampoco salen.`
  : ''
const conVencimientos = seVe('casos') || seVe('auditorias') || seVe('cumplimientos')
const leyenda = conVencimientos ? ['vencido', 'pronto', 'a-tiempo', 'junta'] : ['junta']

// Mismo corte que el dashboard del administrador: con menos ancho, la tira de la semana y «Ver mes».
const compacto = computed(() => $q.screen.width < 1280)

// El día elegido también dice qué mes se ve. Si la app queda abierta de un día para otro, «hoy» lo arrastra.
const elegido = ref(props.hoy)
watch(
  () => props.hoy,
  (nuevo, anterior) => {
    if (elegido.value === anterior) elegido.value = nuevo
  },
)

// --- datos ----------------------------------------------------------------------------------------

const juntas = ref([])
const auditorias = ref([])
const cumplimientos = ref([])
const cargando = ref(true)
const falloCarga = ref(false)
const conError = computed(() => falloCarga.value || (seVe('casos') && props.casosConError))
// Solo vale la última petición: una respuesta lenta de otro mes se descarta.
let peticionActual = 0

/** Pide el mes visible. En silencio (al volver a la ventana) un fallo conserva lo que ya se veía. */
const cargar = async ({ silencioso = false } = {}) => {
  const numero = ++peticionActual
  // Si había una carga pendiente, esta la reemplaza: su fallo sí debe avisarse.
  const enSilencio = silencioso && !cargando.value
  if (!enSilencio) cargando.value = true
  const { desde, hasta } = rangoParaPedir(elegido.value)
  const respuestas = await Promise.allSettled([
    seVe('juntas') ? listar({ desde, hasta }) : [],
    seVe('auditorias') ? listarAuditorias({ propias: true }) : [],
    seVe('cumplimientos') ? obtenerVencimientosDeCumplimientos(desde, hasta) : [],
  ])
  if (numero !== peticionActual) return
  ;[juntas, auditorias, cumplimientos].forEach((destino, indice) => {
    const { status, value } = respuestas[indice]
    if (status === 'fulfilled') destino.value = value
    else if (!enSilencio) destino.value = []
  })
  const fallo = respuestas.some(({ status }) => status === 'rejected')
  if (!fallo || !enSilencio) falloCarga.value = fallo
  cargando.value = false
}

const reintentar = () => {
  cargar()
  if (props.casosConError) emit('reintentar-casos')
}

const alVolverALaVentana = () => {
  if (document.visibilityState === 'visible') cargar({ silencioso: true })
}

watch(
  () => elegido.value.slice(0, 7),
  () => cargar(),
)
onMounted(() => {
  cargar()
  document.addEventListener('visibilitychange', alVolverALaVentana)
})
onBeforeUnmount(() => document.removeEventListener('visibilitychange', alVolverALaVentana))

// --- lo que se pinta --------------------------------------------------------------------------------

const vencimientos = computed(() => [
  ...(seVe('casos') ? vencimientosDeCasos(props.casos) : []),
  ...vencimientosDeAuditorias(auditorias.value),
  ...vencimientosDeCumplimientos(cumplimientos.value, { hoy: props.hoy }),
])
const marcas = computed(() => marcasDelCalendario(juntas.value, vencimientos.value, props.hoy))
const lista = computed(() =>
  elementosDelDia(juntas.value, vencimientos.value, elegido.value, session.id),
)

// Un día vacío solo dice «nada» si todo cargó: con un fallo podría tener algo que no llegó.
const textoVacio = computed(() => {
  if (conError.value) return 'No se pudo comprobar si tienes algo este día.'
  return textoOcultos ? 'No hay nada que mostrar este día.' : 'No tienes nada agendado este día.'
})
</script>

<style scoped>
.mini-calendario__fecha {
  margin: 0;
  color: var(--dg-texto);
  font-size: 1rem;
  font-weight: 600;
  line-height: 1.3;
}

.mini-calendario__lista:focus-visible {
  outline: 3px solid var(--dg-foco);
  outline-offset: 2px;
}

.mini-calendario__apagado {
  margin: 0;
  padding: 0 16px 12px;
  color: var(--dg-texto-tenue);
  font-size: 0.85rem;
}

.mini-calendario__error {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  margin: 0 16px 12px;
  padding: 4px 12px;
  border-radius: 8px;
  background: var(--dg-aviso-fondo);
  color: var(--dg-aviso-texto);
  font-size: 0.85rem;
}

.mini-calendario__detalle {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  padding: 12px 16px 8px;
}

.mini-calendario__vacio {
  margin: 0;
  color: var(--dg-texto-tenue);
}

.mini-calendario__lista {
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: 100%;
  max-height: 264px;
  margin: 0;
  padding: 0;
  overflow-y: auto;
  list-style: none;
}

.mini-calendario__elemento {
  display: flex;
  gap: 8px;
}

.mini-calendario__icono {
  flex: none;
  margin-top: 1px;
}

.mini-calendario__icono--caso {
  color: var(--dg-importante);
}

.mini-calendario__icono--auditoria {
  color: var(--dg-auditoria);
}

.mini-calendario__icono--cumplimiento {
  color: var(--dg-acento);
}

.mini-calendario__textos {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.3;
  overflow-wrap: anywhere;
}

.mini-calendario__texto {
  font-weight: 600;
}

.mini-calendario__nota {
  color: var(--dg-texto-tenue);
  font-size: 0.85rem;
}
</style>
