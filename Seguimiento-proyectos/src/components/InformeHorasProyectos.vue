<template>
  <div class="horas-proyectos">
    <q-card
      flat
      bordered
      class="horas-proyectos__tarjeta"
      aria-labelledby="horas-proyectos-filtros"
    >
      <q-card-section>
        <h2 id="horas-proyectos-filtros" class="horas-proyectos__titulo">
          Horas por proyecto especial
        </h2>
        <p class="horas-proyectos__ayuda">
          Elige el periodo y, si quieres, un proyecto o una persona. Aquí se suma el tiempo que todo
          el equipo registró en proyectos especiales. Solo cuentan los bloques terminados: el
          cronómetro en marcha se suma cuando se detiene.
        </p>

        <q-form class="horas-proyectos__campos" @submit.prevent>
          <div class="horas-proyectos__campo">
            <label for="informe-proyectos-desde" class="form-label">Desde</label>
            <q-input
              v-model="periodoTexto.desde"
              for="informe-proyectos-desde"
              type="text"
              placeholder="DD-MM-AAAA"
              maxlength="10"
              outlined
              dense
              class="input-moderno"
              :error="!!periodo.errores.desde"
              :error-message="periodo.errores.desde"
            >
              <template #append>
                <q-btn
                  flat
                  round
                  dense
                  icon="event"
                  class="control-touch"
                  aria-label="Abrir calendario de la fecha Desde"
                >
                  <q-popup-proxy
                    :breakpoint="700"
                    transition-show="jump-down"
                    transition-hide="jump-up"
                    :transition-duration="180"
                  >
                    <q-date v-model="periodoTexto.desde" mask="DD-MM-YYYY" today-btn>
                      <div class="row justify-end">
                        <q-btn v-close-popup label="Listo" color="primary" flat no-caps />
                      </div>
                    </q-date>
                  </q-popup-proxy>
                </q-btn>
              </template>
            </q-input>
          </div>

          <div class="horas-proyectos__campo">
            <label for="informe-proyectos-hasta" class="form-label">Hasta</label>
            <q-input
              v-model="periodoTexto.hasta"
              for="informe-proyectos-hasta"
              type="text"
              placeholder="DD-MM-AAAA"
              maxlength="10"
              outlined
              dense
              class="input-moderno"
              :error="!!periodo.errores.hasta"
              :error-message="periodo.errores.hasta"
            >
              <template #append>
                <q-btn
                  flat
                  round
                  dense
                  icon="event"
                  class="control-touch"
                  aria-label="Abrir calendario de la fecha Hasta"
                >
                  <q-popup-proxy
                    :breakpoint="700"
                    transition-show="jump-down"
                    transition-hide="jump-up"
                    :transition-duration="180"
                  >
                    <q-date v-model="periodoTexto.hasta" mask="DD-MM-YYYY" today-btn>
                      <div class="row justify-end">
                        <q-btn v-close-popup label="Listo" color="primary" flat no-caps />
                      </div>
                    </q-date>
                  </q-popup-proxy>
                </q-btn>
              </template>
            </q-input>
          </div>

          <div class="horas-proyectos__campo horas-proyectos__campo--boton">
            <q-btn
              outline
              no-caps
              icon="today"
              label="Este mes"
              color="primary"
              class="control-touch boton-presionable"
              @click="irAEsteMes"
            />
          </div>

          <div class="horas-proyectos__campo">
            <label for="informe-proyectos-proyecto" class="form-label">Proyecto</label>
            <q-select
              v-model="proyectoElegido"
              for="informe-proyectos-proyecto"
              :options="opcionesDeProyectos"
              emit-value
              map-options
              outlined
              dense
              options-dense
              dropdown-icon="expand_more"
              popup-content-class="menu-seleccion-custom"
              transition-show="jump-down"
              transition-hide="jump-up"
              :transition-duration="180"
              class="selector-moderno"
            />
          </div>

          <div class="horas-proyectos__campo">
            <label for="informe-proyectos-persona" class="form-label">Persona</label>
            <q-select
              v-model="personaElegida"
              for="informe-proyectos-persona"
              :options="opcionesDePersonas"
              emit-value
              map-options
              outlined
              dense
              options-dense
              dropdown-icon="expand_more"
              popup-content-class="menu-seleccion-custom"
              transition-show="jump-down"
              transition-hide="jump-up"
              :transition-duration="180"
              class="selector-moderno"
            />
          </div>
        </q-form>
      </q-card-section>
    </q-card>

    <ScreenLoader v-if="estado === SCREEN_STATES.loading" text="Cargando las horas por proyecto…" />

    <ErrorState
      v-else-if="estado === SCREEN_STATES.error"
      :detail="error?.mensaje ?? 'el informe de horas por proyecto.'"
      @retry="cargar()"
    />

    <p v-else-if="!periodo.valido" class="horas-proyectos__aviso" role="status">
      Corrige las fechas del periodo para ver el informe.
    </p>

    <!-- Al cambiar un filtro el informe anterior se atenúa y una barra avisa que se está actualizando. -->
    <div
      v-else-if="informe"
      class="horas-proyectos__resultado"
      :class="{ 'horas-proyectos__resultado--actualizando': actualizando }"
      :aria-busy="actualizando"
    >
      <q-linear-progress
        v-if="actualizando"
        indeterminate
        color="primary"
        class="horas-proyectos__progreso"
        aria-label="Actualizando el informe"
      />

      <q-card
        flat
        bordered
        class="horas-proyectos__tarjeta"
        aria-labelledby="horas-proyectos-resumen"
      >
        <q-card-section>
          <div class="horas-proyectos__cabecera-seccion">
            <h2 id="horas-proyectos-resumen" class="horas-proyectos__titulo">Resumen</h2>
            <q-btn
              unelevated
              no-caps
              icon="download"
              label="Descargar CSV"
              color="primary"
              class="control-touch boton-presionable"
              :disable="informe.bloques.length === 0"
              @click="descargar"
            />
          </div>

          <ul class="horas-proyectos__cifras" aria-label="Resumen del periodo">
            <li v-for="cifra in cifras" :key="cifra.clave" class="horas-proyectos__cifra">
              <q-icon :name="cifra.icono" color="dg-acento" size="22px" aria-hidden="true" />
              <span class="horas-proyectos__cifra-valor">{{ cifra.valor }}</span>
              <span class="horas-proyectos__cifra-etiqueta">{{ cifra.etiqueta }}</span>
            </li>
          </ul>
        </q-card-section>
      </q-card>

      <EmptyState
        v-if="informe.bloques.length === 0"
        title="No hay horas registradas en proyectos en este periodo."
        message="Cambia las fechas o quita los filtros de proyecto y persona. El tiempo se registra desde «Mis actividades», en la parte de proyectos."
      />

      <template v-else>
        <q-card
          flat
          bordered
          class="horas-proyectos__tarjeta"
          aria-labelledby="horas-proyectos-por-proyecto"
        >
          <q-card-section>
            <h2 id="horas-proyectos-por-proyecto" class="horas-proyectos__titulo">
              Horas por proyecto
            </h2>
            <p class="horas-proyectos__ayuda">
              De mayor a menor tiempo. Toca un proyecto para ver cuánto dedicó cada persona.
            </p>
            <q-list class="horas-proyectos__lista" aria-label="Horas por proyecto">
              <template v-for="fila in filasDeProyectos" :key="fila.proyecto_id">
                <q-item
                  clickable
                  class="horas-proyectos__proyecto"
                  :aria-expanded="proyectoAbierto === fila.proyecto_id ? 'true' : 'false'"
                  @click="alternarProyecto(fila.proyecto_id)"
                >
                  <q-item-section>
                    <div class="horas-proyectos__barra-texto">
                      <span class="horas-proyectos__barra-nombre">
                        {{ fila.proyecto }}
                        <q-chip
                          dense
                          square
                          :class="CLASE_ESTADO[fila.estado]"
                          class="horas-proyectos__chip"
                          :label="ETIQUETA_ESTADO[fila.estado] ?? fila.estado"
                        />
                      </span>
                      <span class="horas-proyectos__barra-valor"
                        >{{ textoDeBarra(fila) }} · {{ textoDePersonas(fila.personas) }}</span
                      >
                    </div>
                    <q-linear-progress
                      :value="proporcion(fila.minutos, informe.resumen.minutos_total)"
                      rounded
                      size="10px"
                      color="dg-acento"
                      track-color="dg-fondo-seleccion"
                      :aria-label="`${fila.proyecto}: ${textoDeBarra(fila)}`"
                    />
                  </q-item-section>
                  <q-item-section side>
                    <q-icon
                      :name="proyectoAbierto === fila.proyecto_id ? 'expand_less' : 'expand_more'"
                      aria-hidden="true"
                    />
                  </q-item-section>
                </q-item>

                <div v-if="proyectoAbierto === fila.proyecto_id" class="horas-proyectos__desglose">
                  <h3 class="horas-proyectos__subtitulo">Por persona en este proyecto</h3>
                  <ul class="horas-proyectos__desglose-lista">
                    <li
                      v-for="persona in fila.por_persona"
                      :key="persona.usuario_id"
                      class="horas-proyectos__barra"
                    >
                      <div class="horas-proyectos__barra-texto">
                        <span class="horas-proyectos__barra-nombre">{{ persona.persona }}</span>
                        <span class="horas-proyectos__barra-valor">{{
                          textoDeBarra(persona)
                        }}</span>
                      </div>
                      <q-linear-progress
                        :value="proporcion(persona.minutos, fila.minutos)"
                        rounded
                        size="8px"
                        color="dg-acento"
                        track-color="dg-fondo-seleccion"
                        :aria-label="`${persona.persona}: ${textoDeBarra(persona)}`"
                      />
                    </li>
                  </ul>
                </div>
              </template>
            </q-list>
          </q-card-section>
        </q-card>

        <div class="horas-proyectos__barras">
          <q-card
            v-for="seccion in seccionesDeBarras"
            :key="seccion.clave"
            flat
            bordered
            class="horas-proyectos__tarjeta"
            :aria-labelledby="`horas-proyectos-${seccion.clave}`"
          >
            <q-card-section>
              <h2 :id="`horas-proyectos-${seccion.clave}`" class="horas-proyectos__titulo">
                {{ seccion.titulo }}
              </h2>
              <p class="horas-proyectos__ayuda">
                De mayor a menor tiempo. El porcentaje es sobre el total del periodo.
              </p>
              <q-list class="horas-proyectos__lista" :aria-label="seccion.titulo">
                <q-item v-for="fila in seccion.filas" :key="fila.id" class="horas-proyectos__barra">
                  <q-item-section>
                    <div class="horas-proyectos__barra-texto">
                      <span class="horas-proyectos__barra-nombre">{{ fila.nombre }}</span>
                      <span class="horas-proyectos__barra-valor">{{ textoDeBarra(fila) }}</span>
                    </div>
                    <q-linear-progress
                      :value="proporcion(fila.minutos, informe.resumen.minutos_total)"
                      rounded
                      size="10px"
                      color="dg-acento"
                      track-color="dg-fondo-seleccion"
                      :aria-label="`${fila.nombre}: ${textoDeBarra(fila)}`"
                    />
                  </q-item-section>
                </q-item>
              </q-list>
            </q-card-section>
          </q-card>
        </div>

        <q-card
          flat
          bordered
          class="horas-proyectos__tarjeta"
          aria-labelledby="horas-proyectos-detalle"
        >
          <q-card-section>
            <h2 id="horas-proyectos-detalle" class="horas-proyectos__titulo">Detalle de bloques</h2>
            <p class="horas-proyectos__ayuda">
              Cada bloque de tiempo del periodo, del más reciente al más antiguo. «A mano» marca el
              tiempo que la persona escribió ella misma: su hora de inicio es aproximada.
            </p>
            <q-table
              v-model:pagination="paginaBloques"
              flat
              :rows="filasDeBloques"
              :columns="COLUMNAS_BLOQUES"
              row-key="id"
              :grid="$q.screen.lt.md"
              :rows-per-page-options="[10, 20, 50]"
              aria-label="Detalle de bloques de tiempo en proyectos"
              no-data-label="Todavía no hay bloques de tiempo en este periodo."
              no-results-label="Ningún bloque coincide con lo que buscas. Prueba con otro filtro."
              class="horas-proyectos__tabla"
            >
              <template #body-cell-manual="props">
                <q-td :props="props">
                  <q-badge v-if="props.row.manual" outline color="dg-texto-tenue" label="A mano" />
                  <span v-else class="horas-proyectos__sin-dato">—</span>
                </q-td>
              </template>
              <template #item="props">
                <div class="horas-proyectos__bloque-columna">
                  <q-card flat bordered class="horas-proyectos__bloque">
                    <q-card-section>
                      <p class="horas-proyectos__bloque-fecha">
                        {{ props.row.fecha }} · {{ props.row.inicio }} a {{ props.row.fin }}
                      </p>
                      <p class="horas-proyectos__bloque-proyecto">{{ props.row.proyecto }}</p>
                      <p class="horas-proyectos__bloque-persona">{{ props.row.persona }}</p>
                      <div class="horas-proyectos__bloque-pie">
                        <strong>{{ props.row.duracion }}</strong>
                        <q-badge
                          v-if="props.row.manual"
                          outline
                          color="dg-texto-tenue"
                          label="A mano"
                        />
                      </div>
                    </q-card-section>
                  </q-card>
                </div>
              </template>
            </q-table>
          </q-card-section>
        </q-card>
      </template>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useQuasar } from 'quasar'

import EmptyState from './EmptyState.vue'
import ErrorState from './ErrorState.vue'
import ScreenLoader from './ScreenLoader.vue'
import { obtenerProyectos } from '../services/informeService.js'
import { listar as listarProyectos } from '../services/proyectoService.js'
import { formatearDuracion } from '../utils/actividades.js'
import { fechaParaFormulario } from '../utils/fechasCaso.js'
import {
  armarCsvProyectos,
  descargarCsv,
  horasDelBloque,
  nombreArchivoCsvProyectos,
  periodoDelMes,
  proporcion,
  textoDeBarra,
  validarPeriodo,
} from '../utils/informes.js'
import { SCREEN_STATES } from '../utils/screenState.js'

/*
 * Pestaña «Horas» de «Proyectos especiales» (130): cuánto tiempo registró cada persona en cada proyecto, por
 * periodo, para gerencia. La agregación la hace el servidor; aquí solo se pintan sus resultados. Sin tarifas ni
 * costos. Se ve con la sección «proyectos» en lectura o edición.
 */

const ETIQUETA_ESTADO = { activo: 'Activo', en_pausa: 'En pausa', terminado: 'Terminado' }
const CLASE_ESTADO = {
  activo: 'bg-dg-info-fondo text-dg-info-texto',
  en_pausa: 'bg-dg-aviso-fondo text-dg-aviso-texto',
  terminado: 'bg-dg-exito-fondo text-dg-exito',
}

const $q = useQuasar()

const TODOS = 'todos'

const periodoTexto = ref(periodoDelMes())
const proyectoElegido = ref(TODOS)
const personaElegida = ref(TODOS)
const proyectos = ref([])
// Quien aparece en un informe se recuerda aunque después se filtre por otra persona: no hay un catálogo de
// personas que gerencia pueda consultar, así que la lista de «Persona» sale de las personas con horas vistas.
const personasConocidas = ref(new Map())

const informe = ref(null)
const cargando = ref(true)
const error = ref(null)
// Periodo con el que se pidió el informe que se muestra (el nombre del CSV sale de aquí, no de lo que se está escribiendo).
const periodoDelInforme = ref(null)
const proyectoAbierto = ref(null)

const paginaBloques = ref({ page: 1, rowsPerPage: 10 })

const periodo = computed(() => validarPeriodo(periodoTexto.value))
const filtroDe = (valor) => (valor === TODOS ? null : valor)

const estado = computed(() => {
  if (error.value) return SCREEN_STATES.error
  if (cargando.value && !informe.value) return SCREEN_STATES.loading
  return SCREEN_STATES.content
})

// Ya hay un informe a la vista y se está pidiendo otro (cambió el periodo o un filtro).
const actualizando = computed(() => cargando.value && Boolean(informe.value))

const opcionesDeProyectos = computed(() => [
  { label: 'Todos los proyectos', value: TODOS },
  ...proyectos.value.map((proyecto) => ({
    label: proyecto.estado === 'terminado' ? `${proyecto.nombre} (terminado)` : proyecto.nombre,
    value: proyecto.id,
  })),
])

const opcionesDePersonas = computed(() => [
  { label: 'Todas las personas', value: TODOS },
  ...[...personasConocidas.value.entries()]
    .map(([id, nombre]) => ({ label: nombre, value: id }))
    .sort((a, b) => a.label.localeCompare(b.label, 'es')),
])

const textoDePersonas = (cantidad) => (cantidad === 1 ? '1 persona' : `${cantidad} personas`)

const cifras = computed(() => {
  const resumen = informe.value.resumen
  return [
    {
      clave: 'total',
      icono: 'schedule',
      valor: formatearDuracion(resumen.minutos_total),
      etiqueta: 'Horas totales',
    },
    {
      clave: 'proyectos',
      icono: 'folder_special',
      valor: String(resumen.proyectos_con_horas),
      etiqueta: 'Proyectos con horas',
    },
    {
      clave: 'personas',
      icono: 'groups',
      valor: String(resumen.personas_con_horas),
      etiqueta: 'Personas con horas',
    },
    {
      clave: 'dias',
      icono: 'event_available',
      valor: String(resumen.dias_con_tiempo),
      etiqueta: resumen.dias_con_tiempo === 1 ? 'Día con tiempo' : 'Días con tiempo',
    },
  ]
})

const filasDeProyectos = computed(() => informe.value?.por_proyecto ?? [])

// «Mes» de un periodo de varios meses: «Noviembre 2026».
const nombreDelMes = (mes) => {
  const texto = new Date(
    Number(mes.slice(0, 4)),
    Number(mes.slice(5, 7)) - 1,
    1,
  ).toLocaleDateString('es-MX', { month: 'long', year: 'numeric' })
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}

// «Por mes» solo aporta con más de un mes: con uno repetiría el total.
const seccionesDeBarras = computed(() => {
  const secciones = [
    {
      clave: 'por-persona',
      titulo: 'Horas por persona',
      filas: informe.value.por_persona.map((fila) => ({
        id: fila.usuario_id,
        nombre: fila.persona,
        minutos: fila.minutos,
        porcentaje: fila.porcentaje,
      })),
    },
  ]
  if (informe.value.por_mes.length > 1) {
    secciones.push({
      clave: 'por-mes',
      titulo: 'Horas por mes',
      filas: informe.value.por_mes.map((fila) => ({
        id: fila.mes,
        nombre: nombreDelMes(fila.mes),
        minutos: fila.minutos,
        porcentaje: fila.porcentaje,
      })),
    })
  }
  return secciones
})

const COLUMNAS_BLOQUES = [
  { name: 'fecha', label: 'Fecha', field: 'fecha', align: 'left' },
  {
    name: 'proyecto',
    label: 'Proyecto',
    field: 'proyecto',
    align: 'left',
    style: 'min-width: 140px; max-width: 240px; white-space: normal; overflow-wrap: anywhere',
  },
  {
    name: 'persona',
    label: 'Persona',
    field: 'persona',
    align: 'left',
    style: 'min-width: 120px; max-width: 220px; white-space: normal; overflow-wrap: anywhere',
  },
  { name: 'inicio', label: 'Inicio', field: 'inicio', align: 'left' },
  { name: 'fin', label: 'Fin', field: 'fin', align: 'left' },
  { name: 'duracion', label: 'Duración', field: 'duracion', align: 'left' },
  { name: 'manual', label: 'A mano', field: 'manual', align: 'left' },
]

const filasDeBloques = computed(() =>
  (informe.value?.bloques ?? []).map((bloque) => ({
    ...bloque,
    ...horasDelBloque(bloque),
    fecha: fechaParaFormulario(bloque.fecha),
    duracion: formatearDuracion(bloque.minutos),
  })),
)

const alternarProyecto = (id) => {
  proyectoAbierto.value = proyectoAbierto.value === id ? null : id
}

// Evita que una respuesta lenta de un periodo anterior pise la del que se ve ahora.
let secuencia = 0

// En silencio no se muestra la carga ni el error: si falla, se queda lo que ya había.
const cargar = async ({ silencioso = false } = {}) => {
  if (!periodo.value.valido) return
  const actual = ++secuencia
  const pedido = { desde: periodo.value.desde, hasta: periodo.value.hasta }
  if (!silencioso) {
    cargando.value = true
    error.value = null
  }
  try {
    const resultado = await obtenerProyectos({
      ...pedido,
      proyecto_id: filtroDe(proyectoElegido.value),
      usuario_id: filtroDe(personaElegida.value),
    })
    if (actual !== secuencia) return
    for (const fila of resultado.por_persona)
      personasConocidas.value.set(fila.usuario_id, fila.persona)
    informe.value = resultado
    periodoDelInforme.value = pedido
    error.value = null
  } catch (fallo) {
    if (actual !== secuencia || silencioso) return
    error.value = fallo
  } finally {
    if (actual === secuencia) cargando.value = false
  }
}

const cargarProyectos = async () => {
  try {
    proyectos.value = await listarProyectos()
  } catch {
    // Sin la lista solo falta ese filtro; el informe sigue disponible y su propio error se muestra aparte.
  }
}

const irAEsteMes = () => {
  periodoTexto.value = periodoDelMes()
}

// Cambiar el periodo (ya válido) o un filtro vuelve a pedir el informe.
watch(
  () => [periodo.value.desde, periodo.value.hasta, proyectoElegido.value, personaElegida.value],
  () => cargar(),
)
watch(informe, () => {
  paginaBloques.value = { ...paginaBloques.value, page: 1 }
  // Si el proyecto abierto ya no está en el informe, se cierra su desglose.
  if (!informe.value?.por_proyecto.some((fila) => fila.proyecto_id === proyectoAbierto.value)) {
    proyectoAbierto.value = null
  }
})

const alVolverALaVentana = () => {
  if (document.visibilityState === 'visible') cargar({ silencioso: true })
}

const descargar = () => {
  if (!informe.value || !periodoDelInforme.value) return
  const { desde, hasta } = periodoDelInforme.value
  const nombre = nombreArchivoCsvProyectos(desde, hasta)
  try {
    descargarCsv(armarCsvProyectos(informe.value.bloques), nombre)
    $q.notify({ type: 'positive', message: `Se descargó ${nombre}.` })
  } catch {
    $q.notify({
      type: 'negative',
      message: 'No se pudo descargar el archivo CSV.',
      caption: 'Vuelve a intentarlo; si sigue fallando, recarga la página.',
      timeout: 8000,
    })
  }
}

onMounted(() => {
  cargarProyectos()
  cargar()
  document.addEventListener('visibilitychange', alVolverALaVentana)
})
onBeforeUnmount(() => document.removeEventListener('visibilitychange', alVolverALaVentana))
</script>

<style scoped>
.horas-proyectos {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.horas-proyectos__resultado {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.horas-proyectos__resultado > .horas-proyectos__tarjeta,
.horas-proyectos__resultado > .horas-proyectos__barras {
  transition: opacity 150ms var(--dg-curva-salida);
}

.horas-proyectos__resultado--actualizando > .horas-proyectos__tarjeta,
.horas-proyectos__resultado--actualizando > .horas-proyectos__barras {
  opacity: 0.55;
}

/* Sobre el hueco entre tarjetas: no empuja el contenido al aparecer. */
.horas-proyectos__progreso {
  position: absolute;
  top: -10px;
  right: 0;
  left: 0;
  border-radius: 2px;
}

.horas-proyectos__tarjeta {
  border-radius: 12px;
  border-color: var(--dg-borde);
  min-width: 0;
}

.horas-proyectos__titulo {
  margin: 0 0 4px;
  color: var(--dg-texto);
  font-size: 1.15rem;
  font-weight: 600;
  line-height: 1.3;
}

.horas-proyectos__subtitulo {
  margin: 0 0 8px;
  color: var(--dg-texto-secundario);
  font-size: 0.9rem;
  font-weight: 600;
}

.horas-proyectos__ayuda {
  margin: 0 0 12px;
  color: var(--dg-texto-tenue);
  font-size: 0.85rem;
  line-height: 1.45;
}

.horas-proyectos__aviso {
  margin: 0;
  color: var(--dg-texto-secundario);
  font-size: 0.95rem;
  line-height: 1.5;
}

/* Filtros: una columna en celular y varias en pantallas anchas. */
.horas-proyectos__campos {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  align-items: start;
}

@media (min-width: 600px) {
  .horas-proyectos__campos {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (min-width: 1024px) {
  .horas-proyectos__campos {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

.horas-proyectos__campo {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.horas-proyectos__campo--boton {
  justify-content: flex-start;
}

/* Junto a «Desde» y «Hasta»: baja lo que mide la etiqueta para quedar a la altura de los campos, sin estirarse. */
@media (min-width: 600px) {
  .horas-proyectos__campo--boton {
    align-items: flex-start;
    padding-top: 24px;
  }
}

.horas-proyectos__cabecera-seccion {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  margin-bottom: 8px;
}

.horas-proyectos__cabecera-seccion .horas-proyectos__titulo {
  margin: 0;
}

.horas-proyectos__cifras {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

@media (min-width: 900px) {
  .horas-proyectos__cifras {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}

.horas-proyectos__cifra {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 12px;
  border: 1px solid var(--dg-borde);
  border-radius: 8px;
  background: var(--dg-fondo-panel);
}

.horas-proyectos__cifra-valor {
  color: var(--dg-texto);
  font-size: 1.25rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.horas-proyectos__cifra-etiqueta {
  color: var(--dg-texto-secundario);
  font-size: 0.85rem;
}

.horas-proyectos__barras {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
  align-items: start;
}

@media (min-width: 1024px) {
  .horas-proyectos__barras {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.horas-proyectos__lista {
  padding: 0;
}

.horas-proyectos__barra {
  padding-right: 0;
  padding-left: 0;
}

.horas-proyectos__proyecto {
  padding-right: 8px;
  padding-left: 8px;
  border-radius: 8px;
}

.horas-proyectos__barra-texto {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 2px 12px;
  margin-bottom: 4px;
}

.horas-proyectos__barra-nombre {
  min-width: 0;
  color: var(--dg-texto);
  overflow-wrap: anywhere;
}

.horas-proyectos__barra-valor {
  color: var(--dg-texto-secundario);
  font-variant-numeric: tabular-nums;
}

.horas-proyectos__chip {
  margin: 0 0 0 6px;
  font-weight: 600;
}

/* Desglose del proyecto elegido: sangrado para que se lea como parte de su fila. */
.horas-proyectos__desglose {
  margin: 0 0 8px 8px;
  padding: 8px 0 8px 16px;
  border-left: 3px solid var(--dg-borde);
}

.horas-proyectos__desglose-lista {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.horas-proyectos__tabla {
  background: transparent;
}

.horas-proyectos__sin-dato {
  color: var(--dg-texto-tenue);
}

/* Tarjetas del detalle en pantallas angostas (el q-table en modo cuadrícula). */
.horas-proyectos__bloque-columna {
  width: 100%;
  padding: 4px 0;
}

.horas-proyectos__bloque {
  border-radius: 8px;
  border-color: var(--dg-borde);
}

.horas-proyectos__bloque-fecha {
  margin: 0 0 4px;
  color: var(--dg-texto-secundario);
  font-size: 0.85rem;
  font-variant-numeric: tabular-nums;
}

.horas-proyectos__bloque-proyecto {
  margin: 0;
  color: var(--dg-texto);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.horas-proyectos__bloque-persona {
  margin: 0 0 8px;
  color: var(--dg-texto-secundario);
  overflow-wrap: anywhere;
}

.horas-proyectos__bloque-pie {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 12px;
  color: var(--dg-texto);
}
</style>
