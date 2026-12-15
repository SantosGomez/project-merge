<template>
  <q-banner
    v-if="aviso"
    dense
    rounded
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
        flat
        no-caps
        label="Ver cumplimientos"
        class="control-touch boton-presionable"
        :to="{ name: 'cumplimientos', query: { semaforo: aviso.semaforo } }"
      />
    </template>
  </q-banner>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import { obtenerTablero } from '../services/cumplimientosService.js'
import { mesActual } from '../utils/honorarios.js'
import { avisoDeCumplimientos } from '../utils/semaforoCumplimiento.js'

/*
 * Aviso de «Mi resumen» (rebanada 118): cuántas obligaciones fiscales del mes están vencidas o vencen pronto en la
 * cartera de quien lo ve, con un enlace a «Cumplimientos» ya filtrado. Usa los `totales` del tablero del mes actual
 * (sin endpoint nuevo). Si no hay nada que avisar, o la lectura falla, no se muestra: «Mi resumen» sigue igual.
 */

const totales = ref(null)
const aviso = computed(() => avisoDeCumplimientos(totales.value))

// Solo vale la respuesta de la última petición.
let ultimaPeticion = 0

const cargar = async () => {
  const esta = ++ultimaPeticion
  try {
    // `limite: 1` porque aquí solo interesan los totales, no la lista de clientes.
    const tablero = await obtenerTablero({ periodo: mesActual(), limite: 1 })
    if (esta === ultimaPeticion) totales.value = tablero.totales ?? null
  } catch {
    if (esta === ultimaPeticion) totales.value = null
  }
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
