<template>
  <section class="cumplimientos-equipo" aria-labelledby="cumplimientos-equipo-titulo">
    <div class="cumplimientos-equipo__barra">
      <div class="selector-pildora" role="group" aria-label="Elegir el mes">
        <q-btn
          flat
          round
          dense
          color="primary"
          icon="chevron_left"
          aria-label="Mes anterior"
          class="control-touch boton-presionable"
          @click="irAPeriodo(desplazarPeriodo(periodo, -1))"
        />
        <span class="cumplimientos-equipo__mes" aria-live="polite">
          {{ mesDePeriodo(periodo) }}
          <span class="cumplimientos-equipo__entrega">Se entrega en {{ mesDeEntrega }}</span>
        </span>
        <q-btn
          flat
          round
          dense
          color="primary"
          icon="chevron_right"
          aria-label="Mes siguiente"
          class="control-touch boton-presionable"
          @click="irAPeriodo(desplazarPeriodo(periodo, 1))"
        />
      </div>
      <q-btn
        v-if="persona"
        flat
        no-caps
        icon="arrow_back"
        label="Ver a todo el equipo"
        class="boton-tonal control-touch boton-presionable"
        @click="volver"
      />
    </div>

    <h2
      id="cumplimientos-equipo-titulo"
      ref="titulo"
      tabindex="-1"
      class="cumplimientos-equipo__titulo"
    >
      {{ textoDelTitulo }}
    </h2>

    <div v-if="cargando" role="status">
      <q-skeleton v-for="n in 4" :key="n" type="rect" height="64px" class="q-mb-sm" />
      <span class="sr-only">Cargando cumplimientos…</span>
    </div>

    <ErrorState v-else-if="errorCarga" :detail="errorCarga" @retry="cargar()" />

    <!-- Todo el equipo: las cifras del mes de cada quien. -->
    <template v-else-if="!persona">
      <p class="cumplimientos-equipo__ayuda">
        Las cifras son de los clientes asignados a cada persona. «Capturó» son las obligaciones del
        mes que esa persona guardó, de cualquier cliente. Elige un nombre para ver a sus clientes.
      </p>
      <div v-if="veTodos" class="cumplimientos-equipo__filtro">
        <q-btn
          flat
          no-caps
          label="Ver todos los vencidos"
          class="boton-tonal control-touch boton-presionable"
          :to="{ name: 'cumplimientos', query: { periodo, semaforo: 'vencido' } }"
        />
      </div>
      <section v-for="grupo in grupos" :key="grupo.nombre" :aria-label="grupo.nombre">
        <h3 class="cumplimientos-equipo__grupo">{{ grupo.nombre }}</h3>
        <q-list tag="ul" bordered separator class="cumplimientos-equipo__personas">
          <q-item v-for="p in grupo.personas" :key="p.id" tag="li" class="persona">
            <q-btn
              flat
              no-caps
              align="left"
              padding="4px 0"
              :ripple="false"
              class="persona__nombre control-touch boton-presionable"
              :aria-label="`Ver los cumplimientos de ${enFrase(p)}`"
              @click="elegir(p)"
            >
              <span>
                {{ p.nombre }}
                <span class="persona__clientes">{{ textoClientes(p.clientes) }}</span>
              </span>
            </q-btn>
            <dl class="persona__cifras">
              <div
                v-for="cifra in cifrasDe(p)"
                :key="cifra.clave"
                class="persona__cifra"
                :class="p[cifra.clave] > 0 ? cifra.clase : ''"
              >
                <dt>{{ cifra.titulo }}</dt>
                <dd>{{ p[cifra.clave] }}</dd>
              </div>
            </dl>
          </q-item>
        </q-list>
      </section>
      <p v-if="personas.length === 0" role="status">
        Todavía no hay contadores ni auxiliares registrados.
      </p>
    </template>

    <!-- Una persona: sus clientes, solo de consulta. -->
    <template v-else>
      <p v-if="persona.id === SIN_ASIGNAR" class="cumplimientos-equipo__ayuda">
        Estos clientes no tienen contador ni auxiliar. Un administrador puede asignarles un contador
        en Ajustes, pestaña «Clientes».
      </p>
      <CumplimientosTotales :totales="totales" :activa="semaforo" @seleccionar="filtrar" />
      <div v-if="semaforo" class="cumplimientos-equipo__filtro">
        <span role="status">{{
          semaforo === 'vencido'
            ? 'Mostrando solo los clientes con alguna obligación vencida.'
            : 'Mostrando solo los clientes con alguna obligación que vence hoy o en los próximos 3 días.'
        }}</span>
        <q-btn
          flat
          no-caps
          label="Quitar el filtro"
          class="boton-tonal control-touch boton-presionable"
          @click="quitarFiltro"
        />
      </div>
      <p v-if="clientes.length === 0" role="status" class="cumplimientos-equipo__ayuda">
        {{
          semaforo
            ? 'No hay clientes con ese filtro en este mes.'
            : persona.id === SIN_ASIGNAR
              ? 'Todos los clientes activos tienen contador o auxiliar.'
              : `${persona.nombre} no tiene clientes activos asignados.`
        }}
      </p>
      <q-card
        v-for="cliente in clientes"
        :key="cliente.id"
        flat
        bordered
        class="cumplimientos-equipo__cliente"
      >
        <q-card-section class="cumplimientos-equipo__cabecera">
          <div class="cumplimientos-equipo__identidad">
            <h3 class="cumplimientos-equipo__nombre">{{ cliente.nombre }}</h3>
            <p v-if="cliente.clave || cliente.dictaminada" class="cumplimientos-equipo__clave">
              {{
                [cliente.clave && `Clave ${cliente.clave}`, cliente.dictaminada && 'Dictaminada']
                  .filter(Boolean)
                  .join(' · ')
              }}
            </p>
          </div>
          <q-btn
            v-if="puedeNotificar"
            flat
            no-caps
            dense
            icon="mail"
            label="Notificar"
            :aria-label="`Notificar por correo a ${cliente.nombre}`"
            class="accion-tonal accion-tonal--info control-touch boton-presionable"
            @click="abrirNotificar(cliente)"
          />
        </q-card-section>
        <q-card-section class="q-pt-none">
          <p v-if="cliente.obligaciones.length === 0" class="cumplimientos-equipo__clave">
            {{ textoSinObligaciones(cliente, periodo) }}
          </p>
          <ul v-else class="cumplimientos-equipo__obligaciones">
            <li v-for="celda in cliente.obligaciones" :key="celda.obligacion_id">
              <span aria-hidden="true">{{ celda.nombre }}</span>
              <CumplimientoChip :celda="celda" :nombre="celda.nombre" />
            </li>
          </ul>
        </q-card-section>
      </q-card>
      <q-pagination
        v-if="totalPaginas > 1"
        v-model="pagina"
        :max="totalPaginas"
        :max-pages="5"
        direction-links
        color="primary"
        aria-label="Páginas de clientes"
        @update:model-value="recargarLista()"
      />
    </template>

    <NotificarClienteDialog
      v-model="notificarAbierto"
      :cliente="clienteANotificar"
      :periodo="periodo"
    />
  </section>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useQuasar } from 'quasar'

import CumplimientoChip from './CumplimientoChip.vue'
import CumplimientosTotales from './CumplimientosTotales.vue'
import ErrorState from './ErrorState.vue'
import NotificarClienteDialog from './NotificarClienteDialog.vue'
import {
  obtenerResumenPorPersona,
  obtenerTableroDePersona,
} from '../services/cumplimientosService.js'
import { textoSinObligaciones } from '../utils/datosCliente.js'
import { mesDePeriodo } from '../utils/honorarios.js'
import {
  SIN_ASIGNAR,
  agruparPersonas,
  desplazarPeriodo,
  mesDeTrabajo,
} from '../utils/semaforoCumplimiento.js'

/*
 * Pestaña «Cumplimientos» de «Resumen del despacho» (rebanada 147): las cifras del mes de cada auxiliar y contador, y al
 * elegir a alguien, sus clientes con sus obligaciones. Aquí no se captura nada: solo se consulta y se notifica al cliente.
 */
defineProps({
  /** Con edición en «Resumen del despacho» (o el administrador que edita Cumplimientos) se puede notificar. */
  puedeNotificar: { type: Boolean, default: false },
  /** El administrador puede abrir «Cumplimientos» con todos los clientes, también los que no tienen a nadie asignado. */
  veTodos: { type: Boolean, default: false },
})

const POR_PAGINA = 10
const CIFRAS = [
  { clave: 'vencidos', titulo: 'Vencidos', clase: 'persona__cifra--vencido' },
  { clave: 'porVencer', titulo: 'Vencen pronto', clase: 'persona__cifra--pronto' },
  { clave: 'pendientes', titulo: 'Pendientes', clase: '' },
  { clave: 'cumplidos', titulo: 'Cumplidos', clase: '' },
  { clave: 'capturadas', titulo: 'Capturó', clase: '' },
]

const MENSAJE_FALLO_LISTA =
  'No se pudo actualizar la lista de cumplimientos. Revisa tu conexión e intenta de nuevo.'

const $q = useQuasar()
const periodo = ref(mesDeTrabajo())
const personas = ref([])
// Cifras de los clientes que no lleva nadie (154); null si el servidor no las manda.
const sinAsignar = ref(null)
const persona = ref(null)
const clientes = ref([])
const totales = ref(null)
const total = ref(0)
const pagina = ref(1)
const semaforo = ref(null)
const cargando = ref(true)
const errorCarga = ref('')
const titulo = ref(null)

const mesDeEntrega = computed(() => mesDePeriodo(desplazarPeriodo(periodo.value, 1)).toLowerCase())
const grupos = computed(() => agruparPersonas(personas.value, sinAsignar.value))
// Nadie «captura» como «sin asignar»: esa fila va sin esa cifra.
const cifrasDe = (p) => CIFRAS.filter((cifra) => p[cifra.clave] !== undefined)
const enFrase = (p) => (p.id === SIN_ASIGNAR ? 'los clientes sin asignar' : p.nombre)
const textoDelTitulo = computed(() =>
  persona.value ? `Cumplimientos de ${enFrase(persona.value)}` : 'Cumplimientos por persona',
)
const totalPaginas = computed(() => Math.max(1, Math.ceil(total.value / POR_PAGINA)))
const textoClientes = (cantidad) =>
  cantidad === 0
    ? 'Sin clientes asignados'
    : `${cantidad} ${cantidad === 1 ? 'cliente' : 'clientes'}`

// Si cambia el mes o la persona mientras llega una respuesta, solo vale la última petición.
let ultimaPeticion = 0

/**
 * Lee el equipo o a la persona elegida. En silencio no muestra esqueleto ni pisa lo visible si falla; solo avisa
 * cuando se da `mensajeFallo`.
 */
const cargar = async ({ enSilencio = false, mensajeFallo = null } = {}) => {
  const esta = ++ultimaPeticion
  if (!enSilencio) {
    cargando.value = true
    errorCarga.value = ''
  }
  try {
    if (persona.value) {
      const datos = await obtenerTableroDePersona(persona.value.id, {
        periodo: periodo.value,
        pagina: pagina.value,
        limite: POR_PAGINA,
        semaforo: semaforo.value,
      })
      if (esta !== ultimaPeticion) return
      // Si la página quedó vacía (le quitaron clientes), se vuelve a la última que tiene.
      const ultima = Math.max(1, Math.ceil(datos.total / POR_PAGINA))
      if (pagina.value > ultima) {
        pagina.value = ultima
        return cargar({ enSilencio, mensajeFallo })
      }
      clientes.value = datos.clientes
      total.value = datos.total
      totales.value = datos.totales
    } else {
      const resumen = await obtenerResumenPorPersona(periodo.value)
      if (esta !== ultimaPeticion) return
      personas.value = resumen.personas
      sinAsignar.value = resumen.sinAsignar
    }
    errorCarga.value = ''
  } catch (fallo) {
    if (esta === ultimaPeticion && !enSilencio) {
      errorCarga.value = fallo?.mensaje ?? 'los cumplimientos del equipo.'
    } else if (esta === ultimaPeticion && mensajeFallo) {
      $q.notify({ type: 'warning', message: mensajeFallo })
    }
  } finally {
    if (esta === ultimaPeticion) cargando.value = false
  }
}

// La lista sigue a la vista: con el esqueleto se perdía el foco de la tarjeta o la página pulsada.
const recargarLista = () => cargar({ enSilencio: true, mensajeFallo: MENSAJE_FALLO_LISTA })

const irAPeriodo = (nuevo) => {
  periodo.value = nuevo
  pagina.value = 1
  cargar()
}

// Al cambiar de vista el botón pulsado desaparece: el foco pasa al título.
const mostrar = (nueva) => {
  persona.value = nueva
  pagina.value = 1
  semaforo.value = null
  clientes.value = []
  totales.value = null
  cargar()
  nextTick(() => titulo.value?.focus())
}
const elegir = (p) => mostrar(p)
const volver = () => mostrar(null)

// Pulsar la tarjeta que ya filtra quita el filtro.
const filtrar = (clave) => {
  semaforo.value = semaforo.value === clave ? null : clave
  pagina.value = 1
  recargarLista()
}
// El botón desaparece al quitar el filtro: el foco pasa al título.
const quitarFiltro = () => {
  filtrar(semaforo.value)
  titulo.value?.focus()
}

const notificarAbierto = ref(false)
const clienteANotificar = ref(null)
const abrirNotificar = (cliente) => {
  clienteANotificar.value = cliente
  notificarAbierto.value = true
}

const alCambiarVisibilidad = () => {
  if (document.visibilityState === 'visible' && !cargando.value && !errorCarga.value) {
    cargar({ enSilencio: true })
  }
}

onMounted(() => {
  document.addEventListener('visibilitychange', alCambiarVisibilidad)
  cargar()
})
onBeforeUnmount(() => document.removeEventListener('visibilitychange', alCambiarVisibilidad))
</script>

<style scoped>
.cumplimientos-equipo {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.cumplimientos-equipo__barra {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
}

.cumplimientos-equipo__mes {
  min-width: 128px;
  text-align: center;
  font-size: 1.05rem;
  font-weight: 700;
  color: var(--dg-texto);
}

.cumplimientos-equipo__entrega {
  display: block;
  color: var(--dg-texto-secundario);
  font-size: 0.75rem;
  font-weight: 500;
}

.cumplimientos-equipo__titulo {
  margin: 0;
  color: var(--dg-texto);
  font-size: 1.15rem;
  font-weight: 700;
  line-height: 1.3;
  outline: none;
  overflow-wrap: anywhere;
}

.cumplimientos-equipo__ayuda,
.cumplimientos-equipo__clave {
  margin: 0;
  color: var(--dg-texto-secundario);
}

.cumplimientos-equipo__clave {
  font-size: 0.8125rem;
}

.cumplimientos-equipo__grupo {
  margin: 4px 0 8px;
  color: var(--dg-texto-secundario);
  font-size: 0.875rem;
  font-weight: 700;
  line-height: 1.3;
}

.cumplimientos-equipo__personas {
  margin: 0;
  padding: 0;
  border-color: var(--dg-borde);
  border-radius: 12px;
  background: var(--dg-superficie);
  list-style: none;
}

.persona {
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 4px 16px;
}

.persona__nombre {
  flex: 1 1 180px;
  min-width: 0;
  color: var(--dg-acento);
  font-weight: 600;
  text-align: left;
  overflow-wrap: anywhere;
}

/* Quasar centra el contenido del botón: un nombre de dos líneas quedaba centrado. */
.persona__nombre :deep(.q-btn__content) {
  text-align: left;
}

.persona__clientes {
  display: block;
  color: var(--dg-texto-secundario);
  text-align: left;
  font-size: 0.8125rem;
  font-weight: 400;
}

.persona__cifras {
  display: grid;
  flex: 0 1 420px;
  grid-template-columns: repeat(auto-fit, minmax(76px, 1fr));
  gap: 4px 8px;
  margin: 0;
}

.persona__cifra {
  display: flex;
  flex-direction: column-reverse;
  align-items: center;
  justify-content: flex-end;
  color: var(--dg-texto);
}

.persona__cifra dt {
  color: var(--dg-texto-secundario);
  font-size: 0.75rem;
  text-align: center;
}

.persona__cifra dd {
  margin: 0;
  font-size: 1.1rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.persona__cifra--vencido dd {
  color: var(--dg-error);
}

.persona__cifra--pronto dd {
  color: var(--dg-aviso-texto);
}

.cumplimientos-equipo__filtro {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 12px;
  color: var(--dg-texto-secundario);
}

.cumplimientos-equipo__cliente {
  border-color: var(--dg-borde);
  border-radius: 12px;
  background: var(--dg-superficie);
}

.cumplimientos-equipo__cabecera {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px 12px;
}

.cumplimientos-equipo__identidad {
  flex: 1 1 180px;
  min-width: 0;
}

.cumplimientos-equipo__nombre {
  margin: 0;
  color: var(--dg-texto);
  font-size: 1rem;
  font-weight: 700;
  line-height: 1.3;
  overflow-wrap: anywhere;
}

.cumplimientos-equipo__obligaciones {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(260px, 100%), 1fr));
  gap: 8px 24px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.cumplimientos-equipo__obligaciones li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  color: var(--dg-texto);
}

.cumplimientos-equipo__obligaciones :deep(.cumplimiento-chip) {
  flex-shrink: 0;
}
</style>
