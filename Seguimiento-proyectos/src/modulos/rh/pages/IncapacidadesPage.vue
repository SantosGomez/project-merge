<template>
  <q-page class="rh-pagina">
    <div class="rh-pagina__cabecera">
      <p class="rh-pagina__lead">
        <template v-if="puedeEditar">
          Registra las incapacidades del equipo: tipo, fechas y folio del IMSS.
        </template>
        <template v-else>Consulta las incapacidades del equipo. Solo puedes verlas.</template>
        {{ AVISO_DATOS_DE_SALUD }}
      </p>
      <q-btn
        v-if="puedeEditar"
        color="primary"
        icon="add"
        label="Registrar incapacidad"
        no-caps
        unelevated
        class="boton-moderno control-touch boton-presionable"
        @click="abrirAlta"
      />
    </div>

    <div class="rh-pagina__filtros">
      <q-select
        v-model="filtroPersona"
        :options="personasFiltradas"
        option-value="id"
        option-label="nombre"
        emit-value
        map-options
        use-input
        input-debounce="0"
        clearable
        outlined
        dense
        label="Persona"
        class="input-moderno rh-pagina__filtro"
        transition-show="jump-down"
        transition-hide="jump-up"
        :transition-duration="180"
        @filter="filtrarPersonas"
        @update:model-value="cargar()"
      >
        <template #no-option>
          <q-item>
            <q-item-section class="text-dg-texto-tenue"
              >No hay personas que coincidan</q-item-section
            >
          </q-item>
        </template>
      </q-select>
      <q-select
        v-model="filtroAnio"
        :options="opcionesAnio"
        emit-value
        map-options
        outlined
        dense
        label="Año"
        class="input-moderno rh-pagina__filtro rh-pagina__filtro--anio"
        transition-show="jump-down"
        transition-hide="jump-up"
        :transition-duration="180"
        @update:model-value="cargar()"
      />
    </div>

    <ErrorState v-if="errorCarga" :detail="mensajeError" @retry="cargar()" />

    <q-card v-else flat bordered class="rh-pagina__tarjeta">
      <q-table
        :rows="incapacidades"
        :columns="columnas"
        row-key="id"
        :loading="cargando"
        :pagination="{ rowsPerPage: 10 }"
        no-data-label="No hay incapacidades registradas con estos filtros"
        no-results-label="No hay incapacidades que coincidan"
        rows-per-page-label="Filas por página"
        flat
        class="rh-tabla"
      >
        <template #body-cell-persona="fila">
          <q-td :props="fila">
            <span class="rh-tabla__recortado">
              {{ fila.row.nombre_persona }}
              <TooltipRecortado>{{ fila.row.nombre_persona }}</TooltipRecortado>
            </span>
            <q-chip
              square
              dense
              :label="etiquetaTipoIncapacidad(fila.row.tipo)"
              :class="['incapacidad-tipo', 'lt-sm', CLASE_DE_TIPO[fila.row.tipo]]"
            />
          </q-td>
        </template>
        <template #body-cell-tipo="fila">
          <q-td :props="fila">
            <q-chip
              square
              dense
              :label="etiquetaTipoIncapacidad(fila.row.tipo)"
              :class="['incapacidad-tipo', CLASE_DE_TIPO[fila.row.tipo]]"
            />
          </q-td>
        </template>
        <template #body-cell-periodo="fila">
          <q-td :props="fila">
            <span class="rh-tabla__periodo">{{ resumenDePeriodo(fila.row) }}</span>
            <span class="rh-tabla__dias-movil lt-sm">{{ textoDias(fila.row.dias) }}</span>
          </q-td>
        </template>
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
              :aria-label="`Editar la incapacidad de ${fila.row.nombre_persona}`"
              @click="abrirEdicion(fila.row)"
            >
              <q-tooltip>Editar incapacidad</q-tooltip>
            </q-btn>
          </q-td>
        </template>
      </q-table>
    </q-card>

    <IncapacidadDialog
      v-model="dialogoAbierto"
      :incapacidad="incapacidadEditada"
      :personas="personas"
      @guardada="cargar(true)"
    />
  </q-page>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import ErrorState from '../../../components/ErrorState.vue'
import TooltipRecortado from '../../../components/TooltipRecortado.vue'
import IncapacidadDialog from '../components/IncapacidadDialog.vue'
import { listarIncapacidades, listarPersonasIncapacidades } from '../../../services/rhService.js'
import { useSessionStore } from '../../../stores/session.js'
import { nivelEn } from '../../../utils/permisos.js'
import {
  AVISO_DATOS_DE_SALUD,
  CLASE_DE_TIPO,
  aniosParaFiltro,
  etiquetaTipoIncapacidad,
  textoDias,
} from '../logica/incapacidades.js'
import { resumenDePeriodo } from '../logica/solicitudes.js'

/*
 * Recursos Humanos · Incapacidades (rebanada 142): RH registra, corrige y consulta las incapacidades del equipo.
 * Es un registro, sin aprobación. Con nivel «lectura» solo consulta. Recarga en silencio al volver a la pestaña.
 */
const session = useSessionStore()
const puedeEditar = computed(() => nivelEn(session, 'rh', 'incapacidades') === 'edicion')

const incapacidades = ref([])
const personas = ref([])
const cargando = ref(true)
const errorCarga = ref(null)
const mensajeError = computed(() => errorCarga.value?.mensaje ?? 'las incapacidades.')

const filtroPersona = ref(null)
const filtroAnio = ref(null)
const textoBusqueda = ref('')
const personasFiltradas = computed(() => {
  const texto = textoBusqueda.value.trim().toLowerCase()
  return texto
    ? personas.value.filter((p) => p.nombre.toLowerCase().includes(texto))
    : personas.value
})
const filtrarPersonas = (texto, actualizar) => {
  actualizar(() => {
    textoBusqueda.value = texto
  })
}
const opcionesAnio = [
  { value: null, label: 'Todos los años' },
  ...aniosParaFiltro().map((anio) => ({ value: anio, label: String(anio) })),
]

const dialogoAbierto = ref(false)
const incapacidadEditada = ref(null)

// Las columnas con `classes: 'gt-xs'` se ocultan en pantallas muy angostas (ahí el tipo va bajo el nombre).
const columnas = [
  { name: 'persona', label: 'Persona', field: 'nombre_persona', align: 'left' },
  {
    name: 'tipo',
    label: 'Tipo',
    field: 'tipo',
    align: 'left',
    classes: 'gt-xs',
    headerClasses: 'gt-xs',
  },
  { name: 'periodo', label: 'Periodo', field: 'fecha_inicio', align: 'left' },
  {
    name: 'dias',
    label: 'Días',
    field: (fila) => textoDias(fila.dias),
    align: 'right',
    classes: 'gt-xs',
    headerClasses: 'gt-xs',
  },
  {
    name: 'folio',
    label: 'Folio',
    field: (fila) => fila.folio ?? 'Sin folio',
    align: 'left',
    classes: 'gt-sm',
    headerClasses: 'gt-sm',
  },
  { name: 'acciones', label: 'Acciones', field: 'id', align: 'right' },
]

// Solo vale la respuesta de la última lectura.
let ultimaLectura = 0

/** Lee la lista (y las personas la primera vez). En silencio un fallo no reemplaza lo que ya se ve. */
const cargar = async (silencioso = false) => {
  const esta = ++ultimaLectura
  if (silencioso !== true) {
    cargando.value = true
    errorCarga.value = null
  }
  try {
    const [lista, lasPersonas] = await Promise.all([
      listarIncapacidades({
        usuarioId: filtroPersona.value ?? undefined,
        anio: filtroAnio.value ?? undefined,
      }),
      personas.value.length > 0 && silencioso === true ? null : listarPersonasIncapacidades(),
    ])
    if (esta !== ultimaLectura) return
    incapacidades.value = lista
    if (lasPersonas) personas.value = lasPersonas
    errorCarga.value = null
  } catch (error) {
    if (esta !== ultimaLectura) return
    if (silencioso !== true) errorCarga.value = error
  } finally {
    if (esta === ultimaLectura) cargando.value = false
  }
}

const abrirAlta = () => {
  incapacidadEditada.value = null
  dialogoAbierto.value = true
}

const abrirEdicion = (incapacidad) => {
  incapacidadEditada.value = incapacidad
  dialogoAbierto.value = true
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

.rh-pagina__cabecera {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}

.rh-pagina__lead {
  flex: 1 1 320px;
  min-width: 0;
  margin: 0;
  color: var(--dg-texto-secundario);
}

.rh-pagina__filtros {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 12px;
}

.rh-pagina__filtro {
  flex: 1 1 240px;
  max-width: 320px;
  min-width: 0;
}

.rh-pagina__filtro--anio {
  flex: 0 1 180px;
}

.rh-pagina__tarjeta {
  border-radius: 12px;
  min-width: 0;
}

.rh-tabla__recortado {
  display: block;
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rh-tabla__dias-movil {
  display: block;
  color: var(--dg-texto-tenue);
  font-size: 0.8rem;
}

.incapacidad-tipo {
  border: 1px solid transparent;
  font-weight: 600;
}

.incapacidad-tipo--general {
  background: var(--dg-info-fondo);
  color: var(--dg-info-texto);
  border-color: var(--dg-info-borde);
}

.incapacidad-tipo--riesgo {
  background: var(--dg-aviso-fondo);
  color: var(--dg-aviso-texto);
  border-color: var(--dg-aviso-borde);
}

.incapacidad-tipo--maternidad {
  background: var(--dg-neutro-fondo);
  color: var(--dg-texto-secundario);
  border-color: var(--dg-neutro-borde);
}

@media (max-width: 599px) {
  .rh-pagina {
    padding: 12px;
  }

  .rh-pagina__filtro,
  .rh-pagina__filtro--anio {
    flex: 1 1 100%;
    max-width: none;
  }

  .rh-tabla__recortado {
    max-width: 100px;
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
  .rh-tabla__recortado {
    max-width: 72px;
  }

  :deep(.q-table th),
  :deep(.q-table td) {
    padding: 8px 4px;
  }
}
</style>
