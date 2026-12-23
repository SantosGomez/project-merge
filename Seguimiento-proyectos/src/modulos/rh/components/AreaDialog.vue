<template>
  <q-dialog
    v-model="dialogoAbierto"
    :persistent="guardando || hayCambios"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    :transition-duration="220"
    aria-labelledby="area-titulo"
    @show="enfocarNombre"
    @shake="pedirDescartar"
  >
    <q-card class="area-form">
      <q-form novalidate aria-label="Datos del área" @submit="guardar">
        <q-card-section>
          <h2 id="area-titulo" class="area-form__titulo">
            {{ area ? 'Editar área' : 'Agregar área' }}
          </h2>
        </q-card-section>
        <q-card-section class="area-form__cuerpo">
          <div class="form-group">
            <label for="area-nombre" class="form-label">
              Nombre del área <span aria-hidden="true">*</span>
            </label>
            <q-input
              v-model="nombre"
              for="area-nombre"
              type="text"
              :maxlength="AREA_MAXIMA"
              autocomplete="off"
              outlined
              dense
              class="input-moderno"
              :error="!!errorNombre"
              :error-message="errorNombre"
              :disable="guardando"
              @update:model-value="errorNombre = ''"
            />
          </div>
          <div class="form-group">
            <label for="area-encargado" class="form-label">Encargado</label>
            <SelectorPersona
              :model-value="encargado ?? NINGUNO"
              id-campo="area-encargado"
              :opciones="opciones"
              :disable="guardando"
              @update:model-value="encargado = $event === NINGUNO ? null : $event"
            />
            <p class="area-form__ayuda">
              Autoriza las solicitudes de las personas del área. Las solicitudes del encargado las
              aprueba un administrador.
            </p>
          </div>
          <p v-if="errorGeneral" class="error-banner" role="alert">{{ errorGeneral }}</p>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn
            flat
            no-caps
            label="Cancelar"
            class="boton-tonal control-touch boton-presionable"
            :disable="guardando"
            @click="cerrar"
          />
          <q-btn
            type="submit"
            color="primary"
            label="Guardar área"
            no-caps
            unelevated
            class="boton-moderno control-touch boton-presionable"
            :loading="guardando"
            :disable="guardando"
          />
        </q-card-actions>
      </q-form>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { useQuasar } from 'quasar'

import SelectorPersona from './SelectorPersona.vue'
import { AREA_MAXIMA, opcionesDePersonas, validarArea } from '../logica/encargado.js'
import { crearArea, editarArea } from '../../../services/rhService.js'

/* Agregar o editar un área: nombre y encargado (rebanada 163). Al guardar avisa con `guardada`. */
const NINGUNO = 'ninguno'

const dialogoAbierto = defineModel({ type: Boolean, default: false })
const props = defineProps({
  /** Área a editar, o null para agregar. */
  area: { type: Object, default: null },
  /** Personas del módulo: [{ id, nombre }]. */
  personas: { type: Array, default: () => [] },
})
const emit = defineEmits(['guardada'])

const $q = useQuasar()
const nombre = ref('')
const encargado = ref(null)
const errorNombre = ref('')
const errorGeneral = ref('')
const guardando = ref(false)

const hayCambios = computed(
  () =>
    nombre.value.trim() !== (props.area?.nombre ?? '') ||
    encargado.value !== (props.area?.encargado_id ?? null),
)

// El actual se muestra aunque ya no tenga acceso al módulo.
const opciones = computed(() => {
  const lista = opcionesDePersonas(props.personas)
  const id = props.area?.encargado_id
  if (id != null && !lista.some((o) => o.value === id)) {
    lista.push({ value: id, label: props.area.nombre_encargado })
  }
  return [{ value: NINGUNO, label: 'Sin encargado' }, ...lista]
})

watch(dialogoAbierto, (abierto) => {
  if (!abierto) return
  nombre.value = props.area?.nombre ?? ''
  encargado.value = props.area?.encargado_id ?? null
  errorNombre.value = ''
  errorGeneral.value = ''
})

const pedirDescartar = () => {
  if (guardando.value) return
  $q.dialog({
    transitionShow: 'dialogo-entra',
    transitionHide: 'dialogo-sale',
    transitionDuration: 220,
    title: '¿Descartar los cambios?',
    message: 'Lo que cambiaste no se guardará.',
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
    dialogoAbierto.value = false
  })
}

const cerrar = () => {
  if (guardando.value) return
  if (hayCambios.value) pedirDescartar()
  else dialogoAbierto.value = false
}

const enfocarNombre = () => nextTick(() => document.getElementById('area-nombre')?.focus())

const guardar = async () => {
  if (guardando.value) return
  errorGeneral.value = ''
  const datos = validarArea({ nombre: nombre.value, encargado_id: encargado.value })
  errorNombre.value = datos.error
  if (!datos.valido) {
    enfocarNombre()
    return
  }
  if (props.area && !hayCambios.value) {
    dialogoAbierto.value = false
    return
  }
  guardando.value = true
  try {
    const area = { nombre: datos.nombre, encargado_id: datos.encargado_id }
    if (props.area) await editarArea(props.area.id, area)
    else await crearArea(area)
    dialogoAbierto.value = false
    $q.notify({ type: 'positive', message: 'El área se guardó.', timeout: 4000 })
    emit('guardada')
  } catch (error) {
    errorGeneral.value = error?.mensaje ?? 'No se pudo guardar el área. Intenta de nuevo.'
  } finally {
    guardando.value = false
  }
}
</script>

<style scoped>
.area-form {
  width: 100%;
  max-width: 440px;
  min-width: 0;
}

.area-form__cuerpo {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.area-form__titulo {
  margin: 0;
  color: var(--dg-texto);
  font-size: 1.15rem;
  line-height: 1.25;
}

.area-form__ayuda {
  margin: 4px 0 0;
  color: var(--dg-texto-tenue);
  font-size: 0.85rem;
  line-height: 1.45;
}
</style>
