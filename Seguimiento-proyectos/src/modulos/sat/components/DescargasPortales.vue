<template>
  <q-card v-if="descargas" flat bordered tag="section" class="descargas" aria-label="Descargas">
    <div v-for="portal in PORTALES" :key="portal.tipo" class="descargas__portal">
      <q-btn
        outline
        no-caps
        color="primary"
        icon="cloud_download"
        :label="portal.etiqueta"
        :loading="pidiendo === portal.tipo"
        :disable="!puedePedirse(descargas[portal.tipo]) || pidiendo !== null"
        class="control-touch boton-presionable"
        @click="confirmar(portal)"
      />
      <p
        class="descargas__estado"
        :class="{ 'text-dg-error': conProblema(descargas[portal.tipo].orden) }"
        role="status"
      >
        {{ textoDescarga(portal, descargas[portal.tipo]) }}
      </p>
    </div>
  </q-card>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useQuasar } from 'quasar'
import {
  mensajeConfirmar,
  PORTALES,
  puedePedirse,
  terminaron,
  textoDescarga,
} from '../logica/descargaPortal.js'
import { ordenActiva } from '../logica/ordenDescarga.js'
import { obtenerDescargasPortal, pedirDescargaPortal } from '../../../services/satService.js'

/* Botones para descargar el REPSE y la opinión del IMSS de los marcados «Sí» (rebanada 206). Emite `terminada` para releer la tabla. */
const emit = defineEmits(['terminada'])
const $q = useQuasar()
const descargas = ref(null)
const pidiendo = ref(null)
let temporizador = null
let desmontado = false

const conProblema = (orden) => ['error', 'sin_respuesta'].includes(orden?.estado)

const vigilar = () => {
  const activa = PORTALES.some(({ tipo }) => ordenActiva(descargas.value?.[tipo].orden))
  if (desmontado || !activa) {
    clearInterval(temporizador)
    temporizador = null
  } else if (!temporizador) temporizador = setInterval(consultar, 10000)
}

// Si la consulta falla se conserva lo que ya se ve; sin la primera respuesta no se ofrecen los botones.
const consultar = async () => {
  try {
    const nuevas = await obtenerDescargasPortal()
    const releer = terminaron(descargas.value, nuevas)
    descargas.value = nuevas
    if (releer && !desmontado) emit('terminada')
  } catch {
    // Se vuelve a intentar en la siguiente consulta.
  }
  vigilar()
}

const pedir = async ({ tipo }) => {
  if (pidiendo.value) return
  pidiendo.value = tipo
  try {
    const orden = await pedirDescargaPortal(tipo)
    descargas.value = { ...descargas.value, [tipo]: { ...descargas.value[tipo], orden } }
  } catch (error) {
    $q.notify({
      type: 'negative',
      message: error?.mensaje || 'No se pudo pedir la descarga: inténtalo de nuevo.',
    })
    await consultar()
  } finally {
    pidiendo.value = null
    vigilar()
  }
}

const confirmar = (portal) =>
  $q
    .dialog({
      title: portal.titulo,
      message: mensajeConfirmar(portal, {
        clientes: descargas.value[portal.tipo].clientes,
        motorAqui: descargas.value.motorAqui,
      }),
      cancel: { label: 'Cancelar', flat: true, noCaps: true },
      ok: { label: 'Descargar', color: 'primary', unelevated: true, noCaps: true },
    })
    .onOk(() => pedir(portal))

const alVolverALaPestana = () => {
  if (document.visibilityState === 'visible') consultar()
}

onMounted(() => {
  consultar()
  document.addEventListener('visibilitychange', alVolverALaPestana)
})
onBeforeUnmount(() => {
  desmontado = true
  clearInterval(temporizador)
  document.removeEventListener('visibilitychange', alVolverALaPestana)
})
</script>

<style scoped>
.descargas {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
  gap: 16px;
  padding: 16px;
  border-color: var(--dg-borde);
  border-radius: 12px;
}

.descargas__estado {
  margin: 8px 0 0;
  color: var(--dg-texto-secundario);
  overflow-wrap: anywhere;
}
</style>
