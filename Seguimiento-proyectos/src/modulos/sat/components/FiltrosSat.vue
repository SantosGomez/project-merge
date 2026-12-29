<template>
  <q-card flat bordered class="filtros-sat" role="group" aria-label="Filtros de clientes">
    <q-card-section class="filtros-sat__campos">
      <q-select
        v-for="campo in campos"
        :key="campo.clave"
        :model-value="filtros[campo.clave]"
        :options="campo.opciones"
        :label="campo.etiqueta"
        :disable="campo.opciones.length === 0"
        emit-value
        map-options
        clearable
        dense
        outlined
        options-dense
        dropdown-icon="expand_more"
        popup-content-class="menu-seleccion-custom"
        popup-content-style="width: 0"
        transition-show="jump-down"
        transition-hide="jump-up"
        :transition-duration="180"
        class="selector-moderno filtros-sat__campo"
        @update:model-value="(valor) => cambiar({ [campo.clave]: valor ?? null })"
      />
      <q-toggle
        :model-value="filtros.sinRevision"
        label="Sin revisión reciente"
        class="filtros-sat__interruptor"
        @update:model-value="(valor) => cambiar({ sinRevision: valor })"
      />
    </q-card-section>
  </q-card>
</template>

<script setup>
import { computed } from 'vue'
import {
  OPCIONES_EFIRMA,
  OPCIONES_FALTA,
  OPCIONES_OPINION,
  etiquetaEstatus,
  opcionesDe,
} from '../logica/filtrosSat.js'

/*
 * Panel «Filtros» de «Monitoreo SAT». Solo edita el objeto de filtros; la tabla se filtra en la página con
 * `filtrarClientesSat`. Estatus y régimen ofrecen lo que hay en los datos.
 * Quasar da al menú el ancho del campo como mínimo: con `width: 0` no lo rebasa y un régimen largo usa más renglones.
 */
const filtros = defineModel({ type: Object, required: true })
const props = defineProps({
  /** Clientes sin filtrar, para saber qué estatus y regímenes existen. */
  filas: { type: Array, required: true },
})

const campos = computed(() => [
  { clave: 'falta', etiqueta: 'Falta de hoy', opciones: OPCIONES_FALTA },
  { clave: 'opinion', etiqueta: 'Opinión 32-D', opciones: OPCIONES_OPINION },
  { clave: 'efirma', etiqueta: 'e.firma', opciones: OPCIONES_EFIRMA },
  {
    clave: 'estatus',
    etiqueta: 'Estatus',
    opciones: opcionesDe(props.filas, 'estatus').map((valor) => ({
      value: valor,
      label: etiquetaEstatus(valor),
    })),
  },
  {
    clave: 'regimen',
    etiqueta: 'Régimen fiscal',
    opciones: opcionesDe(props.filas, 'regimenes').map((valor) => ({ value: valor, label: valor })),
  },
])

const cambiar = (cambio) => {
  filtros.value = { ...filtros.value, ...cambio }
}
</script>

<style scoped>
.filtros-sat {
  border-color: var(--dg-borde);
  border-radius: 12px;
}

.filtros-sat__campos {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
  align-items: center;
  gap: 12px;
}

.filtros-sat__campo {
  min-width: 0;
}

/* Un régimen largo se recorta en el campo; completo se lee en la lista y en la etiqueta del filtro. */
.filtros-sat__campo :deep(.q-field__native > span) {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.filtros-sat__interruptor {
  min-height: 44px;
}
</style>
