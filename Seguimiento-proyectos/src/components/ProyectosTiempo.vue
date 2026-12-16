<template>
  <q-card
    v-if="proyectos.length > 0 || error"
    flat
    bordered
    class="proyectos-tiempo"
    aria-labelledby="proyectos-tiempo-titulo"
  >
    <q-card-section class="proyectos-tiempo__cabecera">
      <h2 id="proyectos-tiempo-titulo" class="proyectos-tiempo__titulo">Proyectos especiales</h2>
      <p class="proyectos-tiempo__ayuda">
        Trabajos del despacho que no son parte de tu lista del mes. Mide aquí el tiempo que les
        dedicas en {{ etiquetaDeMes(mes) }}. Solo tú ves tus horas.
      </p>
    </q-card-section>

    <q-separator />

    <q-card-section v-if="error && proyectos.length === 0" class="proyectos-tiempo__estado">
      <ErrorState :detail="error.mensaje" @retry="cargar()" />
    </q-card-section>

    <q-list v-else separator aria-label="Proyectos especiales activos">
      <q-item v-for="proyecto in proyectos" :key="proyecto.id" class="proyectos-tiempo__fila">
        <q-item-section class="proyectos-tiempo__principal">
          <q-item-label class="proyectos-tiempo__nombre">{{ proyecto.nombre }}</q-item-label>
          <q-item-label v-if="proyecto.cliente_nombre" caption class="proyectos-tiempo__cliente">
            {{ proyecto.cliente_nombre }}
          </q-item-label>
        </q-item-section>

        <q-item-section side class="proyectos-tiempo__lado">
          <div class="proyectos-tiempo__controles">
            <q-btn
              :outline="!enMarcha(proyecto)"
              :unelevated="enMarcha(proyecto)"
              no-caps
              dense
              :icon="enMarcha(proyecto) ? 'stop' : 'play_arrow'"
              :label="enMarcha(proyecto) ? 'Detener' : 'Iniciar'"
              :color="enMarcha(proyecto) ? 'dg-error' : 'primary'"
              class="proyectos-tiempo__boton control-touch boton-presionable"
              :loading="ocupadoId === proyecto.id"
              :disable="ocupadoId !== null"
              :aria-label="`${enMarcha(proyecto) ? 'Detener' : 'Iniciar'} el cronómetro del proyecto ${proyecto.nombre}`"
              @click="alternar(proyecto)"
            >
              <q-tooltip>{{ textoDelBoton(proyecto) }}</q-tooltip>
            </q-btn>

            <span
              v-if="enMarcha(proyecto)"
              class="proyectos-tiempo__reloj"
              role="timer"
              aria-label="Tiempo en marcha"
            >
              {{ formatearCronometro(cronometro.segundos) }}
              <q-tooltip>Tiempo que lleva en marcha el cronómetro de este proyecto.</q-tooltip>
            </span>

            <q-btn
              flat
              no-caps
              dense
              icon="history"
              :label="formatearDuracion(proyecto.minutos)"
              color="dg-texto-secundario"
              class="proyectos-tiempo__acumulado control-touch boton-presionable"
              aria-haspopup="dialog"
              :aria-label="`Tiempo registrado en el proyecto ${proyecto.nombre}: ${formatearDuracion(proyecto.minutos)}. Abrir el detalle`"
              @click="abrirDetalle(proyecto)"
            >
              <q-tooltip
                >Tu tiempo registrado en este proyecto este mes. Pulsa para ver los bloques, agregar
                tiempo a mano o borrar uno.</q-tooltip
              >
            </q-btn>
          </div>
        </q-item-section>
      </q-item>
    </q-list>

    <TiempoRegistradoDialog
      v-if="detalle"
      v-model="detalleAbierto"
      :renglon="detalle"
      :mes="mes"
      @hide="detalle = null"
    />
  </q-card>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useQuasar } from 'quasar'

import ErrorState from './ErrorState.vue'
import TiempoRegistradoDialog from './TiempoRegistradoDialog.vue'
import { listarProyectos } from '../services/tiempoService.js'
import { useCronometroStore } from '../stores/cronometro.js'
import {
  descripcionDeBloque,
  esDeProyecto,
  etiquetaDeMes,
  formatearCronometro,
  formatearDuracion,
} from '../utils/actividades.js'

/*
 * Tarjeta «Proyectos especiales» de la lista del mes: los proyectos activos con el tiempo propio del mes,
 * «Iniciar»/«Detener» el cronómetro y el detalle de bloques (agregar a mano y borrar). Sin proyectos
 * activos no se muestra. Se relee en silencio al cambiar el tiempo y al volver a la ventana.
 */
const props = defineProps({
  /** Mes de la lista (AAAA-MM). */
  mes: { type: String, required: true },
})

const $q = useQuasar()
const cronometro = useCronometroStore()

const proyectos = ref([])
const error = ref(null)
// Id del proyecto cuyo cronómetro se está iniciando o deteniendo: mientras tanto no se pulsa otro botón.
const ocupadoId = ref(null)
const detalle = ref(null)
const detalleAbierto = ref(false)

// Evita que una respuesta lenta de un mes anterior pise la del mes que se ve ahora.
let secuencia = 0

// En silencio no se muestra el error: si falla, se queda lo que ya había.
const cargar = async ({ silencioso = false } = {}) => {
  const actual = ++secuencia
  try {
    const lista = await listarProyectos(props.mes)
    if (actual !== secuencia) return
    proyectos.value = lista
    error.value = null
  } catch (fallo) {
    if (actual !== secuencia || silencioso) return
    error.value = fallo
  }
}

watch(
  () => props.mes,
  () => cargar(),
)
watch(
  () => cronometro.cambios,
  () => cargar({ silencioso: true }),
)

const alVolverALaVentana = () => {
  if (document.visibilityState === 'visible') cargar({ silencioso: true })
}
onMounted(() => {
  cargar()
  document.addEventListener('visibilitychange', alVolverALaVentana)
})
onBeforeUnmount(() => document.removeEventListener('visibilitychange', alVolverALaVentana))

const enMarcha = (proyecto) =>
  esDeProyecto(cronometro.activo) &&
  cronometro.activo.proyecto_id === proyecto.id &&
  cronometro.activo.mes === props.mes

const textoDelBoton = (proyecto) => {
  if (enMarcha(proyecto)) return 'Detiene el cronómetro y guarda el tiempo en este proyecto.'
  return cronometro.activo
    ? 'Detiene el cronómetro que está en marcha e inicia el de este proyecto.'
    : 'Inicia un cronómetro para medir cuánto tiempo le dedicas a este proyecto.'
}

const avisarError = (mensaje, fallo) =>
  $q.notify({ type: 'negative', message: mensaje, caption: fallo.mensaje, timeout: 8000 })

const detener = async () => {
  const { ok, bloque, error: fallo } = await cronometro.detener()
  if (ok) {
    $q.notify({
      type: 'positive',
      message: `Cronómetro detenido: se guardaron ${formatearDuracion(bloque.minutos)} en ${descripcionDeBloque(bloque)}.`,
      timeout: 5000,
    })
  } else {
    avisarError('No se pudo detener el cronómetro.', fallo)
  }
}

const iniciar = async (proyecto) => {
  const {
    ok,
    detenido,
    error: fallo,
  } = await cronometro.iniciar({
    proyecto_id: proyecto.id,
    mes: props.mes,
  })
  if (!ok) {
    avisarError(`No se pudo iniciar el cronómetro del proyecto «${proyecto.nombre}».`, fallo)
    return
  }
  $q.notify({
    type: 'info',
    message: detenido
      ? `Se detuvo el cronómetro de ${descripcionDeBloque(detenido)} (${formatearDuracion(detenido.minutos)} guardados). Empezó el del proyecto «${proyecto.nombre}».`
      : `Cronómetro iniciado: proyecto «${proyecto.nombre}».`,
    timeout: detenido ? 8000 : 3000,
  })
}

const alternar = async (proyecto) => {
  if (ocupadoId.value !== null) return
  ocupadoId.value = proyecto.id
  try {
    await (enMarcha(proyecto) ? detener() : iniciar(proyecto))
  } finally {
    ocupadoId.value = null
  }
}

const abrirDetalle = (proyecto) => {
  detalle.value = { proyecto_id: proyecto.id, proyecto_nombre: proyecto.nombre }
  detalleAbierto.value = true
}
</script>

<style scoped>
.proyectos-tiempo {
  min-width: 0;
  margin-bottom: 16px;
  border-radius: 12px;
  border-color: var(--dg-borde);
}

.proyectos-tiempo__cabecera {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.proyectos-tiempo__titulo {
  margin: 0;
  color: var(--dg-texto);
  font-size: 1.15rem;
  line-height: 1.3;
}

.proyectos-tiempo__ayuda {
  margin: 0;
  color: var(--dg-texto-tenue);
  font-size: 0.85rem;
  line-height: 1.45;
}

.proyectos-tiempo__estado {
  padding: 16px;
}

.proyectos-tiempo__fila {
  flex-wrap: wrap;
  gap: 4px 12px;
  padding: 4px 16px;
}

.proyectos-tiempo__principal {
  flex: 1 1 220px;
  min-width: 0;
}

.proyectos-tiempo__nombre {
  color: var(--dg-texto);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.proyectos-tiempo__cliente {
  overflow-wrap: anywhere;
}

/* Cuando los controles bajan debajo del nombre (celular) quedan alineados con él. */
.proyectos-tiempo__lado {
  padding-left: 0;
}

.proyectos-tiempo__controles {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
}

/* `dense` deja el texto pegado al borde; `padding` como prop escribiría `min-height: 0` en línea. */
.proyectos-tiempo__boton {
  padding: 0 12px;
}

.proyectos-tiempo__reloj {
  color: var(--dg-error);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  cursor: help;
}

.proyectos-tiempo__acumulado {
  font-variant-numeric: tabular-nums;
}

@media (max-width: 599px) {
  .proyectos-tiempo__fila {
    padding: 4px 12px;
  }

  .proyectos-tiempo__controles {
    gap: 4px;
  }

  .proyectos-tiempo .proyectos-tiempo__boton {
    padding: 0 6px;
  }
}
</style>
