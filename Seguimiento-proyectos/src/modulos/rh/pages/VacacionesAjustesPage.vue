<template>
  <q-page class="rh-pagina">
    <p class="rh-pagina__lead">
      <template v-if="puedeEditar">
        Captura la fecha de ingreso y el área de cada persona, define quién está a cargo de cada
        área y ajusta los días de vacaciones por antigüedad.
      </template>
      <template v-else
        >Consulta los datos de cada persona y los días por antigüedad. Solo puedes verlos.</template
      >
      {{ AVISO_DIAS_HABILES }}
    </p>

    <q-tabs
      v-model="pestana"
      no-caps
      inline-label
      mobile-arrows
      outside-arrows
      align="left"
      active-color="primary"
      indicator-color="primary"
      class="rh-pagina__pestanas"
    >
      <q-tab name="personas" icon="badge" label="Personas" />
      <q-tab name="equipos" icon="groups" label="Equipos" />
      <q-tab name="areas" icon="domain" label="Áreas" />
      <q-tab name="politica" icon="rule" label="Días por antigüedad" />
    </q-tabs>

    <ErrorState v-if="errorCarga" :detail="mensajeError" @retry="cargar" />

    <q-card v-else-if="pestana === 'personas'" flat bordered class="rh-pagina__tarjeta">
      <q-card-section>
        <div class="rh-pagina__herramientas">
          <q-input
            v-model="filtro"
            dense
            outlined
            clearable
            label="Buscar persona"
            class="input-moderno rh-pagina__buscar"
          >
            <template #prepend><q-icon name="search" aria-hidden="true" /></template>
          </q-input>
          <q-btn
            v-if="puedeEditar"
            flat
            no-caps
            icon="upload_file"
            label="Importar kardex"
            class="boton-tonal control-touch boton-presionable"
            :disable="cargando"
            @click="dialogoImportar = true"
          />
        </div>
        <p v-if="sinFecha > 0" class="rh-pagina__aviso">
          <q-icon name="warning" size="18px" aria-hidden="true" />
          {{ textoSinFecha }}
        </p>
      </q-card-section>
      <q-table
        :rows="empleados"
        :columns="columnasIngreso"
        row-key="id"
        :loading="cargando"
        :filter="filtro"
        :pagination="{ rowsPerPage: 10 }"
        no-data-label="Todavía no hay personas con acceso a Solicitud de Permisos"
        no-results-label="No hay personas que coincidan con la búsqueda"
        rows-per-page-label="Filas por página"
        flat
        class="rh-tabla"
      >
        <template #body-cell-nombre="fila">
          <q-td :props="fila" class="rh-tabla__texto">
            <span class="rh-tabla__recortado">
              {{ fila.row.nombre }}
              <TooltipRecortado>{{ fila.row.nombre }}</TooltipRecortado>
            </span>
            <!-- Área y encargado van bajo el nombre: como columnas desbordarían la tabla. -->
            <span v-if="fila.row.area_efectiva" class="rh-tabla__dato">
              Área: {{ fila.row.area_efectiva }}
            </span>
            <span v-if="fila.row.encargado" class="rh-tabla__dato">
              {{ textoDeEncargado(fila.row.encargado) }}
              <template v-if="!fila.row.encargado.con_acceso">
                (sin acceso al módulo: sus solicitudes van directo a Recursos Humanos)
              </template>
            </span>
            <span
              v-else-if="!fila.row.requiere_administrador"
              class="rh-tabla__dato rh-tabla__falta"
            >
              <q-icon name="person_off" size="16px" aria-hidden="true" /> Sin encargado
            </span>
            <span v-if="fila.row.requiere_administrador" class="rh-tabla__dato">
              La aprueba un administrador
            </span>
          </q-td>
        </template>
        <template #body-cell-fecha_ingreso="fila">
          <q-td :props="fila">
            <span v-if="fila.row.fecha_ingreso">{{
              fechaParaFormulario(fila.row.fecha_ingreso)
            }}</span>
            <span v-else class="rh-tabla__falta">
              <q-icon name="warning" size="16px" aria-hidden="true" /> Falta la fecha
            </span>
          </q-td>
        </template>
        <template #body-cell-acciones="fila">
          <q-td :props="fila" auto-width>
            <div class="rh-tabla__acciones">
              <q-btn
                flat
                round
                dense
                icon="receipt_long"
                color="primary"
                class="control-touch"
                :aria-label="`Ver kardex de ${fila.row.nombre}`"
                @click="verKardex(fila.row)"
              >
                <q-tooltip>Ver kardex</q-tooltip>
              </q-btn>
              <q-btn
                v-if="puedeEditar"
                flat
                round
                dense
                icon="edit"
                color="primary"
                class="control-touch"
                :aria-label="`Editar los datos de ${fila.row.nombre}`"
                @click="editarIngreso(fila.row)"
              >
                <q-tooltip>Editar ingreso, área y encargado</q-tooltip>
              </q-btn>
            </div>
          </q-td>
        </template>
      </q-table>
    </q-card>

    <EquiposRh v-else-if="pestana === 'equipos'" :empleados="empleados" :cargando="cargando" />

    <AreasRh
      v-else-if="pestana === 'areas'"
      :areas="areas"
      :personas="empleados"
      :cargando="cargando"
      :puede-editar="puedeEditar"
      @cambio="cargar(true)"
    />

    <q-card v-else flat bordered class="rh-pagina__tarjeta">
      <q-card-section>
        <p class="rh-pagina__nota">
          Son los días que se ganan en cada año de servicio. La ley marca un mínimo y el despacho
          puede dar más, nunca menos.
        </p>
      </q-card-section>
      <q-table
        :rows="filasPolitica"
        :columns="columnasPolitica"
        row-key="anios_desde"
        :loading="cargando"
        :pagination="{ rowsPerPage: 0 }"
        hide-bottom
        no-data-label="No hay tramos de antigüedad"
        no-results-label="No hay tramos que coincidan"
        flat
        class="rh-tabla"
      >
        <template #body-cell-acciones="fila">
          <q-td :props="fila" auto-width>
            <q-btn
              v-if="puedeEditar"
              flat
              round
              dense
              icon="edit"
              color="primary"
              class="control-touch"
              :aria-label="`Editar los días del tramo de ${fila.row.tramo}`"
              @click="editarTramo(fila.row)"
            >
              <q-tooltip>Editar días</q-tooltip>
            </q-btn>
          </q-td>
        </template>
      </q-table>
    </q-card>

    <KardexVacacionesDialog
      v-model="dialogoKardex"
      :persona="personaDelKardex"
      @cambio="cargar(true)"
    />

    <ImportarKardexDialog
      v-if="dialogoImportarUsado"
      v-model="dialogoImportar"
      :personas="empleados"
      @importado="cargar(true)"
    />

    <FechaIngresoDialog
      v-model="dialogoIngreso"
      :empleado="empleadoEditado"
      :personas="empleados"
      :areas="areas"
      @guardada="cargar(true)"
    />

    <q-dialog
      v-model="dialogoTramo"
      :persistent="guardandoTramo || tramoCambiado"
      transition-show="dialogo-entra"
      transition-hide="dialogo-sale"
      :transition-duration="220"
      aria-labelledby="tramo-titulo"
      @show="enfocarTramo"
      @shake="descartarTramo"
    >
      <q-card class="rh-tramo">
        <q-form novalidate aria-label="Días del tramo" @submit="guardarTramo">
          <q-card-section>
            <h2 id="tramo-titulo" class="rh-tramo__titulo">Días por antigüedad</h2>
            <p v-if="tramoEditado" class="rh-tramo__ayuda">
              Tramo de {{ tramoEditado.tramo }}. La ley da como mínimo
              {{ tramoEditado.minimo_ley }} días; puedes escribir hasta {{ DIAS_MAXIMOS_POR_ANIO }}.
            </p>
          </q-card-section>
          <q-card-section>
            <div class="form-group">
              <label for="tramo-dias" class="form-label">Días por año de servicio</label>
              <q-input
                v-model="diasTramo"
                for="tramo-dias"
                type="text"
                inputmode="numeric"
                maxlength="3"
                autocomplete="off"
                outlined
                dense
                class="input-moderno"
                :error="!!errorTramo"
                :error-message="errorTramo"
                :disable="guardandoTramo"
                @update:model-value="errorTramo = ''"
              />
            </div>
            <p v-if="errorGeneralTramo" class="error-banner" role="alert">
              {{ errorGeneralTramo }}
            </p>
          </q-card-section>
          <q-card-actions align="right">
            <q-btn
              flat
              no-caps
              label="Cancelar"
              class="boton-tonal control-touch boton-presionable"
              :disable="guardandoTramo"
              @click="cerrarTramo"
            />
            <q-btn
              type="submit"
              color="primary"
              label="Guardar días"
              no-caps
              unelevated
              class="boton-moderno control-touch boton-presionable"
              :loading="guardandoTramo"
              :disable="guardandoTramo"
            />
          </q-card-actions>
        </q-form>
      </q-card>
    </q-dialog>
  </q-page>
</template>

<script setup>
import {
  computed,
  defineAsyncComponent,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from 'vue'
import { useQuasar } from 'quasar'

import ErrorState from '../../../components/ErrorState.vue'
import TooltipRecortado from '../../../components/TooltipRecortado.vue'
import AreasRh from '../components/AreasRh.vue'
import EquiposRh from '../components/EquiposRh.vue'
import FechaIngresoDialog from '../components/FechaIngresoDialog.vue'
import KardexVacacionesDialog from '../components/KardexVacacionesDialog.vue'
import { textoDeEncargado } from '../logica/encargado.js'
import {
  fijarTramo,
  listarAreas,
  listarEmpleados,
  listarPolitica,
} from '../../../services/rhService.js'
import { useSessionStore } from '../../../stores/session.js'
import { fechaParaFormulario } from '../../../utils/fechasCaso.js'
import { nivelEn } from '../../../utils/permisos.js'
import {
  AVISO_DIAS_HABILES,
  DIAS_MAXIMOS_POR_ANIO,
  errorDeDiasDeTramo,
  etiquetaDeTramo,
  textoAniosCumplidos,
} from '../logica/vacaciones.js'

/*
 * Recursos Humanos · Ajustes de vacaciones (rebanadas 141, 156, 157 y 163): fecha de ingreso, área y encargado de
 * cada persona, equipos, áreas y días de vacaciones por antigüedad (nunca menos que la ley). Con nivel «lectura» solo
 * se consulta. Recarga en silencio al volver a la pestaña del navegador.
 */
const $q = useQuasar()
const session = useSessionStore()
const puedeEditar = computed(() => nivelEn(session, 'rh', 'vacaciones_ajustes') === 'edicion')

const pestana = ref('personas')
const empleados = ref([])
const politica = ref([])
const areas = ref([])
const cargando = ref(true)
const errorCarga = ref(null)
const filtro = ref('')
const mensajeError = computed(() => errorCarga.value?.mensaje ?? 'los ajustes de vacaciones.')

const dialogoIngreso = ref(false)
const empleadoEditado = ref(null)

const dialogoKardex = ref(false)
const personaDelKardex = ref(null)

// Se carga al abrirlo la primera vez: los lectores de PDF y Excel pesan.
const ImportarKardexDialog = defineAsyncComponent(
  () => import('../components/ImportarKardexDialog.vue'),
)
const dialogoImportar = ref(false)
const dialogoImportarUsado = ref(false)
watch(dialogoImportar, (abierto) => {
  if (abierto) dialogoImportarUsado.value = true
})

const dialogoTramo = ref(false)
const tramoEditado = ref(null)
const diasTramo = ref('')
const errorTramo = ref('')
const errorGeneralTramo = ref('')
const guardandoTramo = ref(false)
const tramoCambiado = computed(
  () => tramoEditado.value !== null && diasTramo.value.trim() !== String(tramoEditado.value.dias),
)

const sinFecha = computed(() => empleados.value.filter((e) => !e.fecha_ingreso).length)
const textoSinFecha = computed(() =>
  sinFecha.value === 1
    ? '1 persona no tiene fecha de ingreso y no puede pedir vacaciones.'
    : `${sinFecha.value} personas no tienen fecha de ingreso y no pueden pedir vacaciones.`,
)

const filasPolitica = computed(() =>
  politica.value.map((t, i) => ({ ...t, tramo: etiquetaDeTramo(politica.value, i) })),
)

// Las columnas con `classes: 'gt-xs'` se ocultan en pantallas muy angostas.
const columnasIngreso = [
  { name: 'nombre', label: 'Persona', field: 'nombre', align: 'left', sortable: true },
  { name: 'fecha_ingreso', label: 'Fecha de ingreso', field: 'fecha_ingreso', align: 'left' },
  {
    name: 'antiguedad',
    label: 'Antigüedad',
    field: (fila) => textoAniosCumplidos(fila.anios_cumplidos),
    align: 'left',
    classes: 'gt-sm',
    headerClasses: 'gt-sm',
  },
  {
    name: 'ganados',
    label: 'Le corresponden',
    field: 'ganados',
    align: 'right',
    classes: 'gt-xs',
    headerClasses: 'gt-xs',
  },
  {
    name: 'disponibles',
    label: 'Disponibles',
    field: 'disponibles',
    align: 'right',
    classes: 'gt-xs',
    headerClasses: 'gt-xs',
  },
  { name: 'acciones', label: 'Acciones', field: 'id', align: 'right' },
]

const columnasPolitica = [
  { name: 'tramo', label: 'Años de servicio', field: 'tramo', align: 'left' },
  { name: 'dias', label: 'Días por año', field: 'dias', align: 'right' },
  {
    name: 'minimo_ley',
    label: 'Mínimo de ley',
    field: 'minimo_ley',
    align: 'right',
    classes: 'gt-xs',
    headerClasses: 'gt-xs',
  },
  { name: 'acciones', label: 'Acciones', field: 'anios_desde', align: 'right' },
]

// Solo vale la respuesta de la última lectura.
let ultimaLectura = 0

/** Lee las tres listas. En silencio un fallo no reemplaza lo que ya se ve. */
const cargar = async (silencioso = false) => {
  const esta = ++ultimaLectura
  if (silencioso !== true) {
    cargando.value = true
    errorCarga.value = null
  }
  try {
    const [personas, tramos, lasAreas] = await Promise.all([
      listarEmpleados(),
      listarPolitica(),
      listarAreas(),
    ])
    if (esta !== ultimaLectura) return
    empleados.value = personas
    politica.value = tramos
    areas.value = lasAreas
    errorCarga.value = null
  } catch (error) {
    if (esta !== ultimaLectura) return
    if (silencioso !== true) errorCarga.value = error
  } finally {
    if (esta === ultimaLectura) cargando.value = false
  }
}

const editarIngreso = (empleado) => {
  empleadoEditado.value = empleado
  dialogoIngreso.value = true
}

const verKardex = (empleado) => {
  personaDelKardex.value = empleado
  dialogoKardex.value = true
}

const editarTramo = (tramo) => {
  tramoEditado.value = tramo
  diasTramo.value = String(tramo.dias)
  errorTramo.value = ''
  errorGeneralTramo.value = ''
  dialogoTramo.value = true
}

const enfocarTramo = () => nextTick(() => document.getElementById('tramo-dias')?.focus())

const descartarTramo = () => {
  if (guardandoTramo.value) return
  $q.dialog({
    transitionShow: 'dialogo-entra',
    transitionHide: 'dialogo-sale',
    transitionDuration: 220,
    title: '¿Descartar los cambios?',
    message: 'Los días que escribiste no se guardarán.',
    cancel: {
      label: 'Seguir editando',
      flat: true,
      noCaps: true,
      class: 'control-touch boton-presionable',
    },
    ok: {
      label: 'Descartar',
      color: 'dg-error',
      noCaps: true,
      unelevated: true,
      class: 'control-touch boton-presionable',
    },
    focus: 'cancel',
  }).onOk(() => {
    dialogoTramo.value = false
  })
}

const cerrarTramo = () => {
  if (guardandoTramo.value) return
  if (tramoCambiado.value) descartarTramo()
  else dialogoTramo.value = false
}

const guardarTramo = async () => {
  if (guardandoTramo.value || !tramoEditado.value) return
  errorGeneralTramo.value = ''
  errorTramo.value = errorDeDiasDeTramo(diasTramo.value, tramoEditado.value.minimo_ley)
  if (errorTramo.value) {
    enfocarTramo()
    return
  }
  guardandoTramo.value = true
  try {
    await fijarTramo(tramoEditado.value.anios_desde, Number(diasTramo.value))
    dialogoTramo.value = false
    $q.notify({ type: 'positive', message: 'Los días se guardaron.', timeout: 4000 })
    await cargar(true)
  } catch (error) {
    errorGeneralTramo.value = error?.mensaje ?? 'No se pudieron guardar los días. Intenta de nuevo.'
  } finally {
    guardandoTramo.value = false
  }
}

const alCambiarVisibilidad = () => {
  if (document.visibilityState === 'visible') cargar(true)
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
  max-width: 960px;
  min-width: 0;
  margin: 0 auto;
  padding: 20px;
}

.rh-pagina__lead,
.rh-pagina__nota {
  margin: 0 0 12px;
  color: var(--dg-texto-secundario);
}

.rh-pagina__nota {
  font-size: 0.9rem;
}

.rh-pagina__pestanas {
  margin-bottom: 12px;
}

.rh-pagina__tarjeta {
  border-radius: 12px;
  min-width: 0;
}

.rh-pagina__herramientas {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
}

.rh-pagina__buscar {
  flex: 1 1 220px;
  max-width: 360px;
}

.rh-pagina__aviso {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 12px 0 0;
  font-weight: 600;
  color: var(--dg-aviso-texto);
}

.rh-tabla__acciones {
  display: flex;
  justify-content: flex-end;
}

.rh-tabla__recortado {
  display: block;
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rh-tabla__dato {
  display: block;
  max-width: 220px;
  font-size: 0.8rem;
  color: var(--dg-texto-tenue);
  white-space: normal;
  overflow-wrap: anywhere;
}

.rh-tabla__dato.rh-tabla__falta {
  display: flex;
  color: var(--dg-aviso-texto);
}

.rh-tabla__falta {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-weight: 600;
  color: var(--dg-aviso-texto);
}

.rh-tramo {
  width: 100%;
  max-width: 440px;
  min-width: 0;
}

.rh-tramo__titulo {
  margin: 0 0 6px;
  color: var(--dg-texto);
  font-size: 1.15rem;
  line-height: 1.25;
}

.rh-tramo__ayuda {
  margin: 0;
  color: var(--dg-texto-tenue);
  font-size: 0.85rem;
  line-height: 1.45;
}

/* Con dos botones por fila la tabla desbordaría en tableta. */
@media (max-width: 1100px) {
  .rh-tabla__recortado,
  .rh-tabla__dato {
    max-width: 190px;
  }
}

@media (max-width: 599px) {
  .rh-pagina {
    padding: 12px;
  }

  .rh-tabla__dato {
    max-width: 120px;
  }

  .rh-tabla__recortado {
    max-width: 120px;
    white-space: normal;
    overflow-wrap: anywhere;
  }

  :deep(.q-table th),
  :deep(.q-table td) {
    padding: 8px;
    white-space: normal;
  }
}

@media (max-width: 400px) {
  .rh-tabla__dato,
  .rh-tabla__recortado {
    max-width: 84px;
  }

  /* Los dos botones van uno bajo el otro: en fila la tabla desbordaría. */
  .rh-tabla__acciones {
    flex-direction: column;
    align-items: flex-end;
  }
}
</style>
