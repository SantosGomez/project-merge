<template>
  <q-dialog
    v-model="dialogoAbierto"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    :transition-duration="220"
    aria-labelledby="kardex-titulo"
  >
    <q-card class="kardex">
      <q-card-section class="kardex__cabecera">
        <div class="kardex__encabezado">
          <h2 id="kardex-titulo" class="kardex__titulo">
            {{ propio ? 'Mi kardex de vacaciones' : `Kardex de vacaciones de ${nombre}` }}
          </h2>
          <p v-if="kardex?.fecha_ingreso" class="kardex__datos">
            Fecha de ingreso: {{ fechaParaFormulario(kardex.fecha_ingreso) }} · Antigüedad:
            {{ textoAntiguedad(kardex.antiguedad) }} · Al {{ fechaParaFormulario(kardex.al) }}
          </p>
        </div>
        <q-btn
          v-close-popup
          flat
          round
          dense
          icon="close"
          aria-label="Cerrar el kardex"
          class="control-touch"
        />
      </q-card-section>

      <q-card-section v-if="errorCarga">
        <ErrorState :detail="errorCarga" @retry="cargar()" />
      </q-card-section>
      <q-card-section v-else-if="!kardex" aria-busy="true" aria-label="Cargando el kardex">
        <q-skeleton v-for="n in 4" :key="n" type="rect" height="32px" class="kardex__esqueleto" />
      </q-card-section>

      <q-card-section v-else-if="!kardex.fecha_ingreso">
        <p class="kardex__aviso">
          <q-icon name="warning" size="18px" aria-hidden="true" />
          {{
            propio
              ? 'Tu kardex aparecerá cuando Recursos Humanos capture tu fecha de ingreso.'
              : `Antes hay que capturar la fecha de ingreso de ${nombre} en Ajustes de vacaciones.`
          }}
        </p>
      </q-card-section>

      <template v-else>
        <q-card-section v-if="sinActualizar" class="kardex__sin-actualizar">
          <p class="kardex__aviso" role="status">
            No pudimos actualizar el kardex: lo que ves puede no estar al día.
          </p>
          <q-btn
            flat
            no-caps
            color="primary"
            label="Actualizar"
            class="control-touch boton-presionable"
            @click="releer"
          />
        </q-card-section>
        <q-card-section class="kardex__acciones">
          <q-btn
            v-if="kardex.puede_editar"
            color="primary"
            icon="add"
            label="Registrar vacaciones anteriores"
            no-caps
            unelevated
            class="boton-moderno control-touch boton-presionable"
            @click="dialogoHistorial = true"
          />
          <KardexImprimir :kardex="kardex" />
        </q-card-section>

        <q-table
          :rows="filas"
          :columns="COLUMNAS_KARDEX"
          row-key="clave"
          :grid="$q.screen.lt.md"
          :pagination="{ rowsPerPage: 0 }"
          hide-bottom
          no-data-label="Todavía no hay movimientos"
          no-results-label="No hay movimientos que coincidan"
          flat
          class="kardex__tabla"
        >
          <template #body-cell-concepto="celda">
            <q-td :props="celda" class="kardex__concepto">
              {{ celda.row.concepto }}
              <span v-if="celda.row.detalle" class="kardex__detalle">{{ celda.row.detalle }}</span>
              <q-btn
                v-if="kardex.puede_editar && celda.row.anulable"
                flat
                dense
                no-caps
                color="dg-error"
                label="Anular"
                class="control-touch boton-presionable"
                :aria-label="`Anular las vacaciones del ${celda.row.inicio} al ${celda.row.fin}`"
                :loading="anulando === celda.row.id"
                :disable="anulando !== null"
                @click="pedirAnular(celda.row)"
              />
            </q-td>
          </template>
          <template #item="celda">
            <div class="col-12">
              <q-card flat bordered class="kardex__renglon">
                <p class="kardex__renglon-concepto">{{ celda.row.concepto }}</p>
                <p v-if="celda.row.detalle" class="kardex__detalle">{{ celda.row.detalle }}</p>
                <dl class="kardex__campos">
                  <template v-for="columna in COLUMNAS_KARDEX.slice(1)" :key="columna.name">
                    <div v-if="celda.row[columna.field]">
                      <dt>{{ columna.label }}</dt>
                      <dd>{{ celda.row[columna.field] }}</dd>
                    </div>
                  </template>
                </dl>
                <q-btn
                  v-if="kardex.puede_editar && celda.row.anulable"
                  flat
                  no-caps
                  color="dg-error"
                  label="Anular"
                  class="control-touch boton-presionable"
                  :aria-label="`Anular las vacaciones del ${celda.row.inicio} al ${celda.row.fin}`"
                  :loading="anulando === celda.row.id"
                  :disable="anulando !== null"
                  @click="pedirAnular(celda.row)"
                />
              </q-card>
            </div>
          </template>
        </q-table>

        <q-card-section>
          <dl class="kardex__totales">
            <div v-for="total in totales" :key="total.etiqueta">
              <dt>{{ total.etiqueta }}</dt>
              <dd>{{ total.valor }}</dd>
            </div>
          </dl>
          <p v-if="adelantados" class="kardex__aviso">
            <q-icon name="info" size="18px" aria-hidden="true" /> {{ adelantados }}
          </p>

          <h3 class="kardex__subtitulo">Informativo</h3>
          <dl class="kardex__totales">
            <div v-for="cifra in informativosDelKardex(kardex.informativos)" :key="cifra.etiqueta">
              <dt>{{ cifra.etiqueta }}</dt>
              <dd>{{ cifra.valor }}</dd>
            </div>
          </dl>
          <p class="kardex__nota">{{ NOTA_INFORMATIVOS }}</p>
        </q-card-section>
      </template>

      <HistorialVacacionesDialog
        v-if="kardex"
        v-model="dialogoHistorial"
        :persona="kardex.persona"
        :fecha-ingreso="kardex.fecha_ingreso"
        @guardada="alCambiar"
      />
    </q-card>
  </q-dialog>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { useQuasar } from 'quasar'

import ErrorState from '../../../components/ErrorState.vue'
import HistorialVacacionesDialog from './HistorialVacacionesDialog.vue'
import KardexImprimir from './KardexImprimir.vue'
import {
  COLUMNAS_KARDEX,
  NOTA_INFORMATIVOS,
  filaDeRenglon,
  informativosDelKardex,
  textoAntiguedad,
  textoDeAdelantados,
  totalesDelKardex,
} from '../logica/kardex.js'
import { anularHistorial, obtenerKardex } from '../../../services/rhService.js'
import { useSessionStore } from '../../../stores/session.js'
import { fechaParaFormulario } from '../../../utils/fechasCaso.js'

/*
 * Kardex de vacaciones (rebanada 165): el propio, o el de `persona` desde Ajustes de vacaciones. Con `puede_editar`
 * (lo decide el servidor) se registran y anulan vacaciones anteriores al sistema; entonces avisa con `cambio`.
 */
const dialogoAbierto = defineModel({ type: Boolean, default: false })
const props = defineProps({
  /** Persona (`{ id, nombre }`); null para ver el propio. */
  persona: { type: Object, default: null },
})
const emit = defineEmits(['cambio'])

const $q = useQuasar()
const session = useSessionStore()

const kardex = ref(null)
const errorCarga = ref('')
const sinActualizar = ref(false)
const dialogoHistorial = ref(false)
const anulando = ref(null)

const propio = computed(() => !props.persona || Number(props.persona.id) === Number(session.id))
const nombre = computed(() => props.persona?.nombre ?? '')
const filas = computed(() => (kardex.value?.renglones ?? []).map(filaDeRenglon))
const adelantados = computed(() => textoDeAdelantados(kardex.value.totales.saldo, propio.value))
const totales = computed(() => totalesDelKardex(kardex.value.totales))

// Solo vale la respuesta de la última lectura: una tardía no pinta el kardex de otra persona.
let ultimaLectura = 0

/** Lee el kardex. Con `silencioso` (tras guardar) conserva lo que se ve y avisa si no pudo actualizarlo. */
const cargar = async (silencioso = false) => {
  const esta = ++ultimaLectura
  errorCarga.value = ''
  try {
    const leido = await obtenerKardex(props.persona?.id)
    if (esta !== ultimaLectura) return
    kardex.value = leido
    sinActualizar.value = false
  } catch (error) {
    if (esta !== ultimaLectura) return
    // Sin nada en pantalla (se abrió el de otra persona mientras se releía) el fallo se muestra con «Reintentar».
    if (silencioso && kardex.value) sinActualizar.value = true
    else errorCarga.value = error?.mensaje ?? 'el kardex de vacaciones.'
  }
}

const releer = () => cargar(true)

const alCambiar = () => {
  emit('cambio')
  releer()
}

watch(
  dialogoAbierto,
  (abierto) => {
    ultimaLectura += 1
    if (!abierto) return
    kardex.value = null
    sinActualizar.value = false
    dialogoHistorial.value = false
    cargar()
  },
  { immediate: true },
)

const anular = async (fila) => {
  if (anulando.value) return
  anulando.value = fila.id
  try {
    await anularHistorial(fila.id)
    $q.notify({ type: 'positive', message: 'El registro se anuló.', timeout: 4000 })
  } catch (error) {
    $q.notify({
      type: 'negative',
      message: error?.mensaje ?? 'No se pudo anular el registro. Intenta de nuevo.',
      timeout: 6000,
    })
  } finally {
    anulando.value = null
    // Se relee siempre: si ya lo habían anulado, se ve su estado real.
    alCambiar()
  }
}

const pedirAnular = (fila) => {
  $q.dialog({
    transitionShow: 'dialogo-entra',
    transitionHide: 'dialogo-sale',
    transitionDuration: 220,
    title: '¿Anular este registro?',
    message: `Las vacaciones del ${fila.inicio} al ${fila.fin} dejarán de contar y sus días (${fila.tomadas}) vuelven al saldo. No se puede deshacer.`,
    cancel: {
      label: 'Mantener',
      flat: true,
      noCaps: true,
      class: 'control-touch boton-presionable',
    },
    ok: {
      label: 'Anular registro',
      color: 'dg-error',
      noCaps: true,
      unelevated: true,
      class: 'control-touch boton-presionable',
    },
    focus: 'cancel',
  }).onOk(() => anular(fila))
}
</script>

<style scoped>
.kardex {
  width: 100%;
  max-width: 920px;
  min-width: 0;
}

.kardex__cabecera {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.kardex__encabezado {
  min-width: 0;
}

.kardex__titulo {
  margin: 0 0 6px;
  color: var(--dg-texto);
  font-size: 1.15rem;
  line-height: 1.25;
  overflow-wrap: anywhere;
}

.kardex__datos,
.kardex__nota {
  margin: 0;
  color: var(--dg-texto-tenue);
  font-size: 0.85rem;
  line-height: 1.45;
}

.kardex__aviso {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  font-weight: 600;
  color: var(--dg-aviso-texto);
}

.kardex__acciones {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.kardex__sin-actualizar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.kardex__esqueleto {
  margin-bottom: 8px;
}

.kardex__concepto {
  white-space: normal;
}

.kardex__detalle {
  display: block;
  margin: 0;
  color: var(--dg-texto-tenue);
  font-size: 0.8rem;
}

.kardex__renglon {
  margin: 0 12px 8px;
  padding: 12px;
}

.kardex__renglon-concepto {
  margin: 0;
  font-weight: 700;
  color: var(--dg-texto);
}

.kardex__campos,
.kardex__totales {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: 8px 12px;
  margin: 8px 0 0;
}

.kardex__campos dt,
.kardex__totales dt {
  color: var(--dg-texto-tenue);
  font-size: 0.8rem;
  font-weight: 700;
}

.kardex__campos dd,
.kardex__totales dd {
  margin: 0;
  color: var(--dg-texto);
  font-variant-numeric: tabular-nums;
}

.kardex__totales dd {
  font-size: 1.2rem;
  font-weight: 700;
}

.kardex__subtitulo {
  margin: 16px 0 0;
  color: var(--dg-texto);
  font-size: 0.95rem;
  line-height: 1.25;
}
</style>
