<template>
  <q-banner
    v-if="aviso"
    dense
    rounded
    :inline-actions="$q.screen.gt.sm"
    role="status"
    class="aviso-cumplimientos q-mb-md"
    :class="
      aviso.tono === 'vencido'
        ? 'bg-dg-error-fondo text-dg-error'
        : 'bg-dg-aviso-fondo text-dg-aviso-texto'
    "
    data-prueba="aviso-cumplimientos"
  >
    <template #avatar>
      <q-icon :name="aviso.tono === 'vencido' ? 'error' : 'schedule'" aria-hidden="true" />
    </template>
    {{ aviso.texto }}
    <template #action>
      <q-btn
        v-for="enlace in aviso.enlaces"
        :key="enlace.desplazamiento"
        flat
        no-caps
        :label="enlace.etiqueta"
        class="control-touch boton-presionable"
        :to="destinoDe(enlace)"
      />
    </template>
  </q-banner>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import { useQuasar } from 'quasar'

import { obtenerTablero } from '../services/cumplimientosService.js'
import { mesAnterior } from '../utils/honorarios.js'
import { avisoDeCumplimientos, mesDeTrabajo } from '../utils/semaforoCumplimiento.js'

const props = defineProps({
  // `true` en «Resumen del equipo»: las cifras son de todo el despacho, no de la cartera de quien lo ve.
  despacho: { type: Boolean, default: false },
})

/*
 * Aviso de «Mi resumen» y «Resumen del equipo» (118 y 119): cuántas obligaciones fiscales están vencidas o vencen
 * pronto este mes, y cuántas quedaron vencidas el mes anterior, con enlaces a «Cumplimientos» ya filtrado. Usa los
 * `totales` del tablero (sin endpoint nuevo). Si no hay nada que avisar, o la lectura falla, no se muestra; si solo
 * falla un mes, se avisa con el otro. «Este mes» es lo que se entrega este mes: las obligaciones del mes anterior (146).
 */

const $q = useQuasar()
const totales = ref(null)
const totalesAnterior = ref(null)
const aviso = computed(() =>
  avisoDeCumplimientos(totales.value, totalesAnterior.value, { despacho: props.despacho }),
)

// Un enlace con desplazamiento -1 abre el mes anterior; con 0 deja el mes de trabajo por omisión.
const destinoDe = (enlace) => ({
  name: 'cumplimientos',
  query: {
    semaforo: enlace.semaforo,
    ...(enlace.desplazamiento === 0 ? {} : { periodo: mesAnterior(mesDeTrabajo()) }),
  },
})

// Solo vale la respuesta de la última petición.
let ultimaPeticion = 0

// `limite: 1` porque aquí solo interesan los totales, no la lista de clientes.
const totalesDe = async (periodo) => {
  try {
    return (await obtenerTablero({ periodo, limite: 1 })).totales ?? null
  } catch {
    return null
  }
}

const cargar = async () => {
  const esta = ++ultimaPeticion
  const [actual, anterior] = await Promise.all([
    totalesDe(mesDeTrabajo()),
    totalesDe(mesAnterior(mesDeTrabajo())),
  ])
  if (esta !== ultimaPeticion) return
  totales.value = actual
  totalesAnterior.value = anterior
}

// Al volver a la pestaña se relee: el día o una captura en «Cumplimientos» pueden haber cambiado las cifras.
const alCambiarVisibilidad = () => {
  if (document.visibilityState === 'visible') cargar()
}

onMounted(() => {
  document.addEventListener('visibilitychange', alCambiarVisibilidad)
  cargar()
})

onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', alCambiarVisibilidad)
  ultimaPeticion += 1
})
</script>
