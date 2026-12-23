<template>
  <section class="areas" aria-label="Áreas">
    <p class="areas__lead">
      El encargado de un área autoriza las solicitudes de sus personas, salvo que apoyen a un
      contador o que Recursos Humanos les haya elegido otro encargado.
    </p>
    <div v-if="puedeEditar">
      <q-btn
        color="primary"
        icon="add"
        label="Agregar área"
        no-caps
        unelevated
        class="boton-moderno control-touch boton-presionable"
        @click="abrir(null)"
      />
    </div>

    <q-skeleton v-if="cargando" type="rect" height="160px" />

    <p v-else-if="areas.length === 0" class="areas__lead" role="status">Todavía no hay áreas.</p>

    <q-card v-else flat bordered class="areas__tarjeta">
      <q-list separator>
        <q-item v-for="area in areas" :key="area.id">
          <q-item-section class="areas__datos">
            <q-item-label class="areas__nombre">{{ area.nombre }}</q-item-label>
            <q-item-label caption>
              {{ area.personas === 1 ? '1 persona' : `${area.personas} personas` }}
            </q-item-label>
            <q-item-label v-if="area.encargado_id === null" class="areas__aviso">
              <q-icon name="person_off" size="16px" aria-hidden="true" /> Sin encargado
            </q-item-label>
            <q-item-label v-else>Encargado: {{ area.nombre_encargado }}</q-item-label>
            <q-item-label
              v-if="area.encargado_id !== null && !area.encargado_con_acceso"
              class="areas__aviso"
            >
              <q-icon name="warning" size="16px" aria-hidden="true" /> Su encargado no tiene acceso
              a Solicitud de Permisos: las solicitudes van directo a Recursos Humanos.
            </q-item-label>
          </q-item-section>
          <q-item-section v-if="puedeEditar" side class="areas__acciones">
            <q-btn
              flat
              round
              icon="edit"
              color="primary"
              class="control-touch"
              :aria-label="`Editar el área ${area.nombre}`"
              @click="abrir(area)"
            >
              <q-tooltip>Editar nombre y encargado</q-tooltip>
            </q-btn>
            <!-- Las que se asignan solas según el rol no se pueden borrar. -->
            <q-btn
              v-if="area.clave === null"
              flat
              round
              icon="delete"
              color="dg-error"
              class="control-touch"
              :aria-label="`Borrar el área ${area.nombre}`"
              :loading="borrando === area.id"
              :disable="borrando !== null"
              @click="pedirBorrar(area)"
            >
              <q-tooltip>Borrar área</q-tooltip>
            </q-btn>
          </q-item-section>
        </q-item>
      </q-list>
    </q-card>

    <AreaDialog
      v-model="dialogoAbierto"
      :area="areaEditada"
      :personas="personas"
      @guardada="emit('cambio')"
    />
  </section>
</template>

<script setup>
import { ref } from 'vue'
import { useQuasar } from 'quasar'

import AreaDialog from './AreaDialog.vue'
import { borrarArea } from '../../../services/rhService.js'

/* Ajustes de vacaciones · Áreas (rebanada 163). Al cambiar algo avisa con `cambio` para que la página relea. */
defineProps({
  /** De `GET /rh/areas`. */
  areas: { type: Array, required: true },
  /** Personas del módulo, para elegir encargado. */
  personas: { type: Array, required: true },
  cargando: { type: Boolean, default: false },
  puedeEditar: { type: Boolean, default: false },
})
const emit = defineEmits(['cambio'])

const $q = useQuasar()
const dialogoAbierto = ref(false)
const areaEditada = ref(null)
const borrando = ref(null)

const abrir = (area) => {
  areaEditada.value = area
  dialogoAbierto.value = true
}

const borrar = async (area) => {
  if (borrando.value !== null) return
  borrando.value = area.id
  try {
    await borrarArea(area.id)
    $q.notify({ type: 'positive', message: 'El área se borró.', timeout: 4000 })
  } catch (error) {
    $q.notify({
      type: 'negative',
      message: error?.mensaje ?? 'No se pudo borrar el área. Intenta de nuevo.',
      timeout: 6000,
    })
  } finally {
    borrando.value = null
    emit('cambio')
  }
}

const pedirBorrar = (area) => {
  $q.dialog({
    transitionShow: 'dialogo-entra',
    transitionHide: 'dialogo-sale',
    transitionDuration: 220,
    title: `¿Borrar el área «${area.nombre}»?`,
    message: 'No se puede deshacer.',
    cancel: {
      label: 'Volver',
      flat: true,
      noCaps: true,
      class: 'control-touch boton-presionable',
    },
    ok: {
      label: 'Borrar área',
      color: 'dg-error',
      noCaps: true,
      unelevated: true,
      class: 'control-touch boton-presionable',
    },
    focus: 'cancel',
  }).onOk(() => borrar(area))
}
</script>

<style scoped>
.areas {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.areas__lead {
  margin: 0;
  color: var(--dg-texto-secundario);
}

.areas__tarjeta {
  border-radius: 12px;
  min-width: 0;
}

.areas__datos {
  min-width: 0;
  overflow-wrap: anywhere;
}

.areas__nombre {
  font-weight: 700;
}

.areas__aviso {
  font-weight: 600;
  color: var(--dg-aviso-texto);
}

.areas__acciones {
  flex-direction: row;
  align-items: center;
}
</style>
