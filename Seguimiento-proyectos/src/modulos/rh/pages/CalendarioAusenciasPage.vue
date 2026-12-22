<template>
  <q-page class="rh-pagina">
    <p class="rh-pagina__lead">Mira quién falta cada día por vacaciones y permisos aprobados.</p>

    <div class="rh-pagina__barra">
      <div class="rh-pagina__navegacion">
        <q-btn
          flat
          round
          dense
          icon="chevron_left"
          color="primary"
          class="control-touch"
          aria-label="Mes anterior"
          @click="irAMes(-1)"
        />
        <h2 class="rh-pagina__mes" aria-live="polite">{{ etiquetaDelMes(mes) }}</h2>
        <q-btn
          flat
          round
          dense
          icon="chevron_right"
          color="primary"
          class="control-touch"
          aria-label="Mes siguiente"
          @click="irAMes(1)"
        />
      </div>
      <q-btn
        outline
        no-caps
        color="primary"
        label="Hoy"
        class="control-touch boton-presionable"
        :disable="mes === mesDeHoy"
        @click="irAHoy"
      />
    </div>

    <q-linear-progress v-if="cargando" indeterminate color="primary" class="rh-pagina__progreso" />

    <ErrorState v-if="errorCarga" :detail="mensajeError" @retry="cargar()" />

    <template v-else>
      <q-card
        v-if="pantallaChica && mes === mesDeHoy && !cargando"
        flat
        bordered
        class="resumen-hoy"
      >
        <q-card-section class="resumen-hoy__cuerpo">
          <q-icon name="event_busy" size="24px" color="dg-acento" aria-hidden="true" />
          <span class="resumen-hoy__texto" aria-live="polite">{{
            resumenDeHoy(personasAusentesEn(grupo, hoyISO))
          }}</span>
        </q-card-section>
      </q-card>

      <q-card v-if="!cargando && diasConGente.length === 0" flat bordered class="rh-pagina__vacio">
        <q-card-section class="rh-pagina__vacio-cuerpo">
          <q-icon name="event_available" size="40px" color="dg-acento" aria-hidden="true" />
          <p class="rh-pagina__vacio-titulo">Nadie falta en este mes</p>
          <p class="rh-pagina__vacio-texto">
            Cuando se apruebe una ausencia en este mes, aparecerá aquí.
          </p>
        </q-card-section>
      </q-card>

      <!-- Escritorio y tableta: cuadrícula del mes, lunes primero. -->
      <q-card
        v-else-if="!pantallaChica && !cargando"
        flat
        bordered
        class="cuadricula"
        role="grid"
        :aria-label="`Ausencias de ${etiquetaDelMes(mes)}`"
      >
        <div class="cuadricula__semana cuadricula__semana--cabecera" role="row">
          <div v-for="d in DIAS_CORTOS" :key="d" class="cuadricula__dia-nombre" role="columnheader">
            {{ d }}
          </div>
        </div>
        <div v-for="(semana, i) in semanas" :key="i" class="cuadricula__semana" role="row">
          <div
            v-for="celda in semana"
            :key="celda.fecha"
            :class="[
              'cuadricula__celda',
              {
                'cuadricula__celda--fuera': !celda.delMes,
                'cuadricula__celda--hoy': celda.fecha === hoyISO,
              },
            ]"
            role="gridcell"
            :aria-current="celda.fecha === hoyISO ? 'date' : undefined"
          >
            <span class="cuadricula__numero">
              {{ celda.dia }}<span v-if="celda.fecha === hoyISO" class="sr-only"> (hoy)</span>
            </span>
            <template v-if="celda.delMes && grupo[celda.fecha]">
              <div class="cuadricula__ausencias" role="list">
                <AusenciaBloque
                  v-for="(a, j) in visiblesYRestantes(grupo[celda.fecha]).visibles"
                  :key="j"
                  :ausencia="a"
                  compacta
                />
              </div>
              <q-btn
                v-if="visiblesYRestantes(grupo[celda.fecha]).restantes > 0"
                flat
                dense
                no-caps
                color="primary"
                class="cuadricula__mas"
                :label="`+${visiblesYRestantes(grupo[celda.fecha]).restantes} más`"
                :aria-label="`Ver las ${grupo[celda.fecha].length} ausencias del ${etiquetaDelDia(celda.fecha)}`"
                @click="abrirDia(celda.fecha)"
              />
            </template>
          </div>
        </div>
      </q-card>

      <!-- Celular: agenda con solo los días que tienen ausencias. -->
      <div v-else-if="pantallaChica && !cargando" class="agenda">
        <q-card v-for="dia in diasConGente" :key="dia.fecha" flat bordered class="agenda__dia">
          <q-card-section>
            <h3 class="agenda__titulo">
              {{ etiquetaDelDia(dia.fecha) }}<span v-if="dia.fecha === hoyISO"> · Hoy</span>
            </h3>
            <div class="agenda__lista" role="list">
              <AusenciaBloque v-for="(a, j) in dia.ausencias" :key="j" :ausencia="a" />
            </div>
          </q-card-section>
        </q-card>
      </div>
    </template>

    <DiaAusenciasDialog
      v-model="dialogoAbierto"
      :fecha="diaAbierto"
      :ausencias="grupo[diaAbierto] ?? []"
    />
  </q-page>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useQuasar } from 'quasar'
import { useRoute } from 'vue-router'

import ErrorState from '../../../components/ErrorState.vue'
import AusenciaBloque from '../components/AusenciaBloque.vue'
import DiaAusenciasDialog from '../components/DiaAusenciasDialog.vue'
import { listarAusencias } from '../../../services/rhService.js'
import {
  agruparPorDia,
  diasConAusencias,
  etiquetaDelDia,
  etiquetaDelMes,
  mesDe,
  mesDesplazado,
  personasAusentesEn,
  resumenDeHoy,
  semanasDelMes,
  visiblesYRestantes,
} from '../logica/calendario.js'

/*
 * Recursos Humanos · Calendario de ausencias (rebanada 143): quién falta cada día del mes, con vacaciones y permisos
 * aprobados y, solo para quien ve la sección de incapacidades, las incapacidades (sin tipo ni datos de salud).
 * El backend decide qué recibe cada persona. Recarga en silencio al volver a la pestaña.
 */
const DIAS_CORTOS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']

const $q = useQuasar()
const pantallaChica = computed(() => $q.screen.lt.sm)

const isoDeHoy = () => {
  const d = new Date()
  return `${mesDe(d)}-${String(d.getDate()).padStart(2, '0')}`
}
const hoyISO = ref(isoDeHoy())
const mesDeHoy = computed(() => hoyISO.value.slice(0, 7))
// Aprobaciones abre esta pantalla con `?mes=AAAA-MM`; cualquier otro valor se ignora.
const route = useRoute()
const mes = ref(/^\d{4}-(0[1-9]|1[0-2])$/.test(route.query.mes) ? route.query.mes : mesDeHoy.value)

const ausencias = ref([])
const cargando = ref(true)
const errorCarga = ref(null)
const mensajeError = computed(() => errorCarga.value?.mensaje ?? 'el calendario de ausencias.')

const grupo = computed(() => agruparPorDia(ausencias.value, mes.value))
const diasConGente = computed(() => diasConAusencias(grupo.value))
const semanas = computed(() => semanasDelMes(mes.value))

const dialogoAbierto = ref(false)
const diaAbierto = ref('')
const abrirDia = (fecha) => {
  diaAbierto.value = fecha
  dialogoAbierto.value = true
}

// Solo vale la respuesta de la última lectura.
let ultimaLectura = 0

/** Lee el mes mostrado. En silencio un fallo no reemplaza lo que ya se ve. */
const cargar = async (silencioso = false) => {
  const esta = ++ultimaLectura
  if (silencioso !== true) {
    cargando.value = true
    errorCarga.value = null
  }
  try {
    const lista = await listarAusencias(mes.value)
    if (esta !== ultimaLectura) return
    ausencias.value = lista
    errorCarga.value = null
  } catch (error) {
    if (esta !== ultimaLectura) return
    if (silencioso !== true) errorCarga.value = error
  } finally {
    if (esta === ultimaLectura) cargando.value = false
  }
}

const cambiarMes = (nuevo) => {
  mes.value = nuevo
  ausencias.value = []
  cargar()
}
const irAMes = (n) => cambiarMes(mesDesplazado(mes.value, n))
const irAHoy = () => {
  hoyISO.value = isoDeHoy()
  cambiarMes(mesDeHoy.value)
}

const alCambiarVisibilidad = () => {
  if (document.visibilityState !== 'visible') return
  hoyISO.value = isoDeHoy()
  cargar(true)
}

onMounted(() => {
  document.addEventListener('visibilitychange', alCambiarVisibilidad)
  cargar()
})

onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', alCambiarVisibilidad)
  ultimaLectura += 1
})
</script>

<style scoped lang="scss">
.rh-pagina {
  width: 100%;
  max-width: 1200px;
  min-width: 0;
  margin: 0 auto;
  padding: 20px;
}

.rh-pagina__lead {
  margin: 0 0 12px;
  color: var(--dg-texto-secundario);
}

.rh-pagina__barra {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 12px;
}

.rh-pagina__navegacion {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}

.rh-pagina__mes {
  min-width: 0;
  margin: 0;
  color: var(--dg-texto);
  font-size: 1.25rem;
  line-height: 1.2;
}

.rh-pagina__progreso {
  margin-bottom: 8px;
}

.resumen-hoy,
.rh-pagina__vacio {
  border-radius: 12px;
}

.resumen-hoy {
  margin-bottom: 12px;
}

.resumen-hoy__cuerpo {
  display: flex;
  align-items: center;
  gap: 12px;
}

.resumen-hoy__texto {
  font-weight: 600;
  color: var(--dg-texto);
}

.rh-pagina__vacio-cuerpo {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 32px 16px;
  text-align: center;
}

.rh-pagina__vacio-titulo {
  margin: 0;
  font-weight: 600;
  color: var(--dg-texto);
}

.rh-pagina__vacio-texto {
  margin: 0;
  color: var(--dg-texto-tenue);
}

.cuadricula {
  border-radius: 12px;
  min-width: 0;
  overflow: hidden;
}

.cuadricula__semana {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
}

.cuadricula__semana--cabecera {
  background: var(--dg-fondo-panel);
  border-bottom: 1px solid var(--dg-borde);
}

.cuadricula__dia-nombre {
  padding: 8px;
  color: var(--dg-texto-secundario);
  font-size: 0.8rem;
  font-weight: 600;
  text-align: center;
}

.cuadricula__celda {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  min-height: 112px;
  padding: 6px;
  border-right: 1px solid var(--dg-borde);
  border-bottom: 1px solid var(--dg-borde);
}

.cuadricula__celda:nth-child(7n) {
  border-right: 0;
}

.cuadricula__celda--fuera {
  background: var(--dg-fondo-suave);
  color: var(--dg-texto-tenue);
}

.cuadricula__celda--hoy {
  background: var(--dg-fondo-seleccion);
}

.cuadricula__numero {
  font-size: 0.85rem;
  font-weight: 600;
}

.cuadricula__celda--hoy .cuadricula__numero {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  align-self: flex-start;
  min-width: 26px;
  height: 26px;
  padding: 0 6px;
  border-radius: 13px;
  background: var(--dg-acento);
  color: var(--dg-superficie);
}

.cuadricula__ausencias {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.cuadricula__mas {
  align-self: flex-start;
  min-height: 24px;
  padding: 0 6px;
  font-size: 0.75rem;
}

.agenda {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.agenda__dia {
  border-radius: 12px;
}

.agenda__titulo {
  margin: 0 0 8px;
  color: var(--dg-texto);
  font-size: 1rem;
  line-height: 1.25;
}

.agenda__lista {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

@media (max-width: 599px) {
  .rh-pagina {
    padding: 12px;
  }
}
</style>
