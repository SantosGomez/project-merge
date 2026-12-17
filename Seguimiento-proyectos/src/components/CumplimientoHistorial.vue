<template>
  <q-expansion-item
    v-model="abierto"
    icon="history"
    label="Historial de cambios"
    header-class="cumplimiento-historial__cabecera"
    class="cumplimiento-historial"
    @after-show="cargar"
  >
    <div class="cumplimiento-historial__cuerpo" :aria-busy="cargando ? 'true' : 'false'">
      <q-linear-progress
        v-if="cargando"
        indeterminate
        color="primary"
        size="4px"
        role="status"
        aria-label="Cargando el historial…"
      />
      <p v-else-if="error" class="error-banner" role="alert">{{ error }}</p>
      <p v-else-if="entradas.length === 0" class="cumplimiento-historial__vacio" role="status">
        Todavía no hay cambios registrados.
      </p>
      <q-list v-else separator class="cumplimiento-historial__lista">
        <q-item v-for="entrada in entradas" :key="entrada.id" class="cumplimiento-historial__item">
          <q-item-section>
            <q-item-label class="cumplimiento-historial__quien">
              {{ entrada.usuario_nombre }}
              <q-badge
                v-if="entrada.origen === 'masivo'"
                outline
                color="dg-acento"
                label="Edición masiva"
                class="cumplimiento-historial__origen"
              />
            </q-item-label>
            <q-item-label caption>{{ fechaHoraLegible(entrada.creado_en) }}</q-item-label>
            <q-item-label
              v-for="linea in lineasDeCambio(entrada)"
              :key="linea"
              class="cumplimiento-historial__cambio"
            >
              {{ linea }}
            </q-item-label>
          </q-item-section>
        </q-item>
      </q-list>
      <q-btn
        v-if="error && !cargando"
        flat
        no-caps
        label="Reintentar"
        class="boton-tonal control-touch boton-presionable"
        @click="cargar"
      />
    </div>
  </q-expansion-item>
</template>

<script setup>
import { ref, watch } from 'vue'

import { obtenerHistorial } from '../services/cumplimientosService.js'
import { fechaHoraLegible, lineasDeCambio } from '../utils/cumplimientosHistorial.js'

/*
 * «Historial de cambios» de una celda del tablero (rebanada 124): lista colapsable que se lee al abrirla. Muestra quién,
 * cuándo y qué cambió; vuelve a leer cada vez que se abre, para no mostrar datos viejos.
 */
const props = defineProps({
  clienteId: { type: [Number, String], default: null },
  obligacionId: { type: [Number, String], default: null },
  periodo: { type: String, default: '' },
})

const abierto = ref(false)
const entradas = ref([])
const cargando = ref(false)
const error = ref('')
let ultimaPeticion = 0

const cargar = async () => {
  if (!props.clienteId || !props.obligacionId || !props.periodo) return
  const esta = ++ultimaPeticion
  cargando.value = true
  error.value = ''
  try {
    const lista = await obtenerHistorial(props.clienteId, props.obligacionId, props.periodo)
    if (esta === ultimaPeticion) entradas.value = lista
  } catch (fallo) {
    if (esta !== ultimaPeticion) return
    entradas.value = []
    error.value =
      fallo?.mensaje ?? 'No se pudo cargar el historial. Revisa tu conexión e intenta de nuevo.'
  } finally {
    if (esta === ultimaPeticion) cargando.value = false
  }
}

// Otra celda u otro mes: se descarta lo cargado y se cierra la lista.
watch(
  () => [props.clienteId, props.obligacionId, props.periodo],
  () => {
    ultimaPeticion += 1
    abierto.value = false
    entradas.value = []
    error.value = ''
    cargando.value = false
  },
)
</script>

<style scoped>
.cumplimiento-historial {
  border: 1px solid var(--dg-borde);
  border-radius: 12px;
  overflow: hidden;
}

.cumplimiento-historial__cuerpo {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  max-height: 260px;
  overflow-y: auto;
  padding: 4px 12px 12px;
}

.cumplimiento-historial__vacio {
  margin: 0;
  color: var(--dg-texto-secundario);
}

.cumplimiento-historial__item {
  padding-inline: 0;
}

.cumplimiento-historial__quien {
  color: var(--dg-texto);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.cumplimiento-historial__origen {
  margin-left: 6px;
}

.cumplimiento-historial__cambio {
  color: var(--dg-texto);
  overflow-wrap: anywhere;
}
</style>
