<template>
  <q-card
    flat
    bordered
    tag="section"
    class="ajustes-obligaciones"
    aria-labelledby="ajustes-obligaciones-titulo"
  >
    <div class="ajustes-obligaciones__cabecera">
      <h2 id="ajustes-obligaciones-titulo" class="ajustes-obligaciones__titulo">
        Días límite de las obligaciones
      </h2>
      <p class="ajustes-obligaciones__ayuda">
        Es el día del mes siguiente en que vence la obligación. Si cae en sábado o domingo se
        recorre al lunes. Vacío significa que la fecha se captura a mano. A ISR, IVA, retenciones y
        DIOT se les suman de 1 a 5 días hábiles según el RFC del cliente, salvo a las empresas
        dictaminadas. El cambio aplica a las celdas que se creen desde ahora; las que ya existen
        conservan su fecha.
      </p>
    </div>

    <div v-if="estado === SCREEN_STATES.loading" class="ajustes-obligaciones__carga" role="status">
      <q-skeleton v-for="n in 4" :key="n" type="rect" height="64px" />
      <p class="ajustes-obligaciones__texto-carga">Cargando las obligaciones…</p>
    </div>

    <ErrorState
      v-else-if="estado === SCREEN_STATES.error"
      :detail="error?.mensaje ?? 'las obligaciones.'"
      @retry="cargar()"
    />

    <EmptyState
      v-else-if="estado === SCREEN_STATES.empty"
      title="Todavía no hay obligaciones"
      message="Cuando el catálogo de Cumplimientos tenga obligaciones, aparecerán en esta lista."
      action-label="Actualizar lista"
      @action="cargar()"
    />

    <q-list v-else class="ajustes-obligaciones__lista" separator aria-label="Obligaciones">
      <q-item v-for="fila in filas" :key="fila.id" class="ajustes-obligaciones__fila">
        <q-item-section class="ajustes-obligaciones__nombre">
          <q-item-label class="ajustes-obligaciones__etiqueta">{{ fila.nombre }}</q-item-label>
          <q-item-label v-if="fila.mesEntrega" caption>{{
            textoDeEntregaAnual(fila.mesEntrega)
          }}</q-item-label>
          <q-item-label v-if="fila.desde || fila.hasta" caption>{{
            textoDeVigencia(fila)
          }}</q-item-label>
          <q-item-label caption>{{ textoDelDia(fila) }}</q-item-label>
        </q-item-section>
        <q-item-section class="ajustes-obligaciones__campo-seccion">
          <q-form
            class="ajustes-obligaciones__formulario"
            novalidate
            @submit.prevent="guardar(fila)"
          >
            <q-input
              :id="`obligacion-dia-${fila.id}`"
              v-model="fila.texto"
              class="ajustes-obligaciones__campo input-moderno"
              label="Día del mes siguiente"
              type="number"
              inputmode="numeric"
              min="1"
              max="31"
              step="1"
              outlined
              dense
              clearable
              :for="`obligacion-dia-${fila.id}`"
              :error="!!fila.error"
              :error-message="fila.error"
              :disable="guardandoId !== null"
              @update:model-value="fila.error = null"
            />
            <q-btn
              :id="`obligacion-guardar-${fila.id}`"
              type="submit"
              color="primary"
              no-caps
              unelevated
              icon="save"
              label="Guardar"
              class="boton-moderno control-touch boton-presionable"
              :aria-label="`Guardar el día límite de ${fila.nombre}`"
              :loading="guardandoId === fila.id"
              :disable="guardandoId !== null || !hayCambio(fila)"
            />
          </q-form>
        </q-item-section>
      </q-item>
    </q-list>
  </q-card>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { useQuasar } from 'quasar'

import EmptyState from './EmptyState.vue'
import ErrorState from './ErrorState.vue'
import { cambiarDiaLimite, obtenerObligacionesConDia } from '../services/cumplimientosService.js'
import { SCREEN_STATES, screenState } from '../utils/screenState.js'
import { textoDeEntregaAnual, textoDeVigencia } from '../utils/semaforoCumplimiento.js'

/*
 * Pestaña «Obligaciones» de Ajustes (rebanada 121): cambia el día límite de cada obligación activa de
 * Cumplimientos (día del mes siguiente, 1–31; vacío = la fecha se captura a mano). Solo se edita el día: no se
 * crean ni se borran obligaciones. El cambio aplica a las celdas que se creen desde ahora.
 */
const $q = useQuasar()

const filas = ref([])
const cargando = ref(true)
const error = ref(null)
// Obligación que se está guardando; mientras tanto no se acepta otra acción (bandera de reentrada).
const guardandoId = ref(null)

const MENSAJE_DIA_INVALIDO =
  'Escribe un número entero del 1 al 31, o déjalo vacío para capturar la fecha a mano.'

/** Obligación de la API adaptada a una fila editable (`texto` es lo que se ve en el campo). */
const aFila = (obligacion) =>
  reactive({
    id: obligacion.id,
    nombre: obligacion.nombre,
    mesEntrega: obligacion.mes_entrega ?? null,
    desde: obligacion.desde ?? null,
    hasta: obligacion.hasta ?? null,
    guardado: obligacion.dia_limite ?? null,
    texto: obligacion.dia_limite === null ? '' : String(obligacion.dia_limite),
    error: null,
  })

/**
 * Día escrito en el campo: null si está vacío, el entero si es válido o `undefined` si no lo es.
 * @param {string|number|null} texto
 * @returns {number|null|undefined}
 */
const leerDia = (texto) => {
  const limpio = String(texto ?? '').trim()
  if (limpio === '') return null
  if (!/^\d+$/.test(limpio)) return undefined
  const dia = Number(limpio)
  return dia >= 1 && dia <= 31 ? dia : undefined
}

// Hay algo por guardar si lo escrito difiere de lo guardado (un valor no válido cuenta como cambio y se avisa al guardar).
const hayCambio = (fila) => leerDia(fila.texto) !== fila.guardado

const textoDelDia = (fila) =>
  fila.guardado === null
    ? 'Ahora: la fecha se captura a mano.'
    : `Ahora: día ${fila.guardado} del mes siguiente.`

const estado = computed(() =>
  screenState({ loading: cargando.value, error: error.value, rows: filas.value }),
)

const cargar = async () => {
  cargando.value = true
  error.value = null
  try {
    filas.value = (await obtenerObligacionesConDia()).map(aFila)
  } catch (fallo) {
    error.value = fallo
  } finally {
    cargando.value = false
  }
}

const guardar = async (fila) => {
  if (guardandoId.value !== null) return
  const dia = leerDia(fila.texto)
  if (dia === undefined) {
    fila.error = MENSAJE_DIA_INVALIDO
    return
  }
  if (dia === fila.guardado) return
  guardandoId.value = fila.id
  try {
    const obligacion = await cambiarDiaLimite(fila.id, dia)
    fila.guardado = obligacion.dia_limite ?? null
    fila.texto = fila.guardado === null ? '' : String(fila.guardado)
    $q.notify({
      type: 'positive',
      message: 'Día límite guardado',
      caption: fila.nombre,
    })
  } catch (fallo) {
    $q.notify({
      type: 'negative',
      message: `No se pudo guardar el día límite de ${fila.nombre}.`,
      caption: fallo?.mensaje ?? 'Revisa tu conexión y vuelve a intentarlo.',
      timeout: 8000,
    })
  } finally {
    guardandoId.value = null
  }
}

onMounted(cargar)
</script>

<style scoped>
.ajustes-obligaciones {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 12px;
  border-color: var(--dg-borde);
  border-radius: 12px;
  background: var(--dg-fondo-panel);
}

.ajustes-obligaciones__cabecera {
  margin-bottom: 12px;
}

.ajustes-obligaciones__titulo {
  margin: 0 0 6px;
  color: var(--dg-texto);
  font-size: 1.15rem;
  line-height: 1.25;
}

.ajustes-obligaciones__ayuda {
  margin: 0;
  color: var(--dg-texto-tenue);
  font-size: 0.85rem;
  line-height: 1.45;
}

.ajustes-obligaciones__carga {
  display: grid;
  gap: 8px;
}

.ajustes-obligaciones__texto-carga {
  margin: 0;
  color: var(--dg-texto-tenue);
  font-size: 0.85rem;
}

.ajustes-obligaciones__lista {
  min-width: 0;
}

/* En celular el nombre y el formulario se apilan; en pantalla ancha van en una sola fila. */
.ajustes-obligaciones__fila {
  flex-direction: column;
  align-items: stretch;
  gap: 8px;
  padding: 12px 0;
}

.ajustes-obligaciones__nombre,
.ajustes-obligaciones__campo-seccion {
  flex: 0 0 auto;
}

.ajustes-obligaciones__etiqueta {
  color: var(--dg-texto);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.ajustes-obligaciones__campo-seccion {
  min-width: 0;
}

.ajustes-obligaciones__formulario {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 8px 12px;
}

.ajustes-obligaciones__campo {
  flex: 1 1 200px;
  min-width: 0;
}

@media (min-width: 768px) {
  .ajustes-obligaciones__fila {
    flex-direction: row;
    align-items: flex-start;
    gap: 16px;
  }

  .ajustes-obligaciones__nombre {
    flex: 1 1 40%;
  }

  .ajustes-obligaciones__campo-seccion {
    flex: 1 1 60%;
  }

  .ajustes-obligaciones__formulario {
    flex-wrap: nowrap;
  }

  .ajustes-obligaciones__campo {
    flex: 0 1 240px;
  }
}
</style>
