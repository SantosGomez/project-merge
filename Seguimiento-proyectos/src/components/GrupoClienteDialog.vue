<template>
  <q-dialog
    v-model="dialogoAbierto"
    :persistent="guardando || hayDatosSinGuardar"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    :transition-duration="220"
    aria-labelledby="grupo-cliente-titulo"
    @show="enfocarNombre"
    @shake="pedirDescartar"
  >
    <q-card class="grupo-cliente">
      <q-form class="grupo-cliente__form" novalidate @submit="guardar">
        <q-card-section>
          <h2 id="grupo-cliente-titulo" class="grupo-cliente__titulo">
            {{ esNuevo ? 'Nuevo grupo de clientes' : `Editar el grupo «${grupo?.nombre}»` }}
          </h2>
          <p class="grupo-cliente__ayuda">
            Un grupo junta a las empresas que tienen el mismo dueño o patrón. Los clientes siguen
            existiendo por separado; un cliente solo puede estar en un grupo.
          </p>
        </q-card-section>

        <q-card-section class="grupo-cliente__cuerpo">
          <div class="form-group">
            <label for="grupo-cliente-nombre" class="form-label">
              Nombre del grupo <span aria-hidden="true">*</span>
            </label>
            <q-input
              id="grupo-cliente-nombre"
              ref="campoNombre"
              v-model="nombre"
              for="grupo-cliente-nombre"
              outlined
              dense
              maxlength="150"
              autocomplete="off"
              class="input-moderno"
              placeholder="Por ejemplo: Grupo Pérez S.A. de C.V."
              :error="!!errorNombre"
              :error-message="errorNombre"
              @update:model-value="errorNombre = null"
            >
              <template #prepend><q-icon name="workspaces" aria-hidden="true" /></template>
            </q-input>
          </div>

          <div class="form-group">
            <label for="grupo-cliente-selector" class="form-label">Empresas del grupo</label>
            <q-select
              for="grupo-cliente-selector"
              v-model="seleccion"
              :options="opcionesVisibles"
              multiple
              use-chips
              use-input
              input-debounce="0"
              emit-value
              map-options
              option-disable="ocupado"
              outlined
              dense
              options-dense
              dropdown-icon="expand_more"
              popup-content-class="menu-seleccion-custom"
              transition-show="jump-down"
              transition-hide="jump-up"
              :transition-duration="180"
              :placeholder="seleccion.length === 0 ? 'Sin empresas' : ''"
              class="selector-moderno"
              :error="!!errorClientes"
              :error-message="errorClientes"
              @filter="filtrar"
              @update:model-value="errorClientes = null"
            >
              <template #prepend><q-icon name="business" aria-hidden="true" /></template>
              <template #selected-item="scope">
                <q-chip
                  removable
                  dense
                  color="dg-info-fondo"
                  text-color="dg-info-texto"
                  :tabindex="scope.tabindex"
                  @remove="scope.removeAtIndex(scope.index)"
                >
                  {{ scope.opt.label }}
                </q-chip>
              </template>
              <template #option="scope">
                <q-item v-bind="scope.itemProps">
                  <q-item-section>
                    <q-item-label>{{ scope.opt.label }}</q-item-label>
                    <q-item-label v-if="scope.opt.ocupado" caption>
                      Ya está en el grupo «{{ scope.opt.grupo }}»: quítalo de ahí primero.
                    </q-item-label>
                  </q-item-section>
                </q-item>
              </template>
              <template #no-option>
                <q-item>
                  <q-item-section class="text-dg-texto-secundario">
                    No hay clientes que coincidan con la búsqueda.
                  </q-item-section>
                </q-item>
              </template>
              <q-tooltip v-if="!errorClientes" anchor="top middle" self="bottom middle">
                Escribe para buscar y elige todas las empresas del grupo.
              </q-tooltip>
            </q-select>
            <p class="form-help">Puedes dejar el grupo sin empresas y agregarlas después.</p>
          </div>

          <div v-if="!esNuevo && puedeCambiarEstado" class="form-group">
            <q-toggle v-model="activo" color="primary" label="Grupo activo" class="control-touch">
              <q-tooltip>
                Un grupo inactivo deja de ofrecerse en Recepción; sus empresas no cambian.
              </q-tooltip>
            </q-toggle>
          </div>

          <p v-if="errorGeneral" class="error-banner" role="alert">{{ errorGeneral }}</p>
        </q-card-section>

        <q-card-actions align="right">
          <q-btn
            flat
            no-caps
            label="Cancelar"
            color="primary"
            class="control-touch boton-presionable"
            :disable="guardando"
            @click="cerrar"
          >
            <q-tooltip>Cierra sin guardar.</q-tooltip>
          </q-btn>
          <q-btn
            type="submit"
            color="primary"
            :label="esNuevo ? 'Crear grupo' : 'Guardar grupo'"
            icon="save"
            no-caps
            unelevated
            class="control-touch boton-presionable"
            :loading="guardando"
            :disable="guardando"
          >
            <q-tooltip>Guarda el nombre y las empresas de este grupo.</q-tooltip>
          </q-btn>
        </q-card-actions>
      </q-form>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { useQuasar } from 'quasar'

import { crearGrupo, editarGrupo, reemplazarClientesDeGrupo } from '../services/ajustesService.js'

/*
 * Alta y edición de un grupo de clientes (Ajustes > Clientes > Grupos): nombre, empresas del grupo y,
 * solo para administrador y sistemas, si está activo. Guarda lo que cambió y emite `guardado`.
 */
const dialogoAbierto = defineModel({ type: Boolean, default: false })

const props = defineProps({
  /** Grupo que se edita: `{ id, nombre, activo, clientes }`; null para crear uno nuevo. */
  grupo: { type: Object, default: null },
  /** Catálogo de clientes tal como llega de la API (con `grupo_id` y `grupo_nombre`). */
  clientes: { type: Array, default: () => [] },
  /** Solo administrador y sistemas activan o desactivan grupos. */
  puedeCambiarEstado: { type: Boolean, default: false },
})

const emit = defineEmits(['guardado'])

const $q = useQuasar()
const campoNombre = ref(null)

const esNuevo = computed(() => props.grupo === null)
const nombre = ref('')
const activo = ref(true)
const seleccion = ref([])
// Valores con los que se abrió: sirven para saber qué cambió y si hay algo sin guardar.
const inicial = ref({ nombre: '', activo: true, clientes: [] })
const filtro = ref('')
const errorNombre = ref(null)
const errorClientes = ref(null)
const errorGeneral = ref('')
const guardando = ref(false)

const normalizar = (texto) =>
  String(texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()

// Un cliente de otro grupo se muestra, pero no se puede elegir (un cliente solo está en un grupo).
const opciones = computed(() =>
  props.clientes.map((cliente) => {
    const enOtroGrupo = cliente.grupo_id != null && cliente.grupo_id !== props.grupo?.id
    return {
      value: cliente.id,
      label: cliente.clave ? `${cliente.clave} · ${cliente.nombre}` : cliente.nombre,
      ocupado: enOtroGrupo,
      grupo: cliente.grupo_nombre,
    }
  }),
)
// Con la búsqueda activa, las empresas ya elegidas se conservan: sin ellas el campo perdería los chips.
const opcionesVisibles = computed(() =>
  filtro.value === ''
    ? opciones.value
    : opciones.value.filter(
        (o) =>
          seleccion.value.includes(o.value) ||
          normalizar(o.label).includes(normalizar(filtro.value)),
      ),
)

const clavesDeSeleccion = (ids) => [...ids].sort((a, b) => a - b).join(',')
const hayDatosSinGuardar = computed(
  () =>
    nombre.value.trim() !== inicial.value.nombre ||
    activo.value !== inicial.value.activo ||
    clavesDeSeleccion(seleccion.value) !== clavesDeSeleccion(inicial.value.clientes),
)

const filtrar = (texto, actualizar) => {
  actualizar(() => {
    filtro.value = texto
  })
}

const DIALOGO = {
  transitionShow: 'dialogo-entra',
  transitionHide: 'dialogo-sale',
  transitionDuration: 220,
}

// Esc, clic fuera o «Cancelar» con cambios: se pregunta antes de perderlos.
const pedirDescartar = () => {
  if (guardando.value) return
  $q.dialog({
    ...DIALOGO,
    title: '¿Descartar los cambios?',
    message: 'Los cambios que hiciste al grupo se perderán.',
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
  if (hayDatosSinGuardar.value) pedirDescartar()
  else dialogoAbierto.value = false
}

const enfocarNombre = () => {
  nextTick(() => campoNombre.value?.focus())
}

// Cada apertura parte de los datos actuales del grupo y sin errores de la vez anterior.
watch(dialogoAbierto, (abierto) => {
  if (!abierto) return
  nombre.value = props.grupo?.nombre ?? ''
  activo.value = props.grupo ? props.grupo.activo : true
  seleccion.value = (props.grupo?.clientes ?? []).map((cliente) => cliente.id)
  inicial.value = {
    nombre: nombre.value,
    activo: activo.value,
    clientes: [...seleccion.value],
  }
  filtro.value = ''
  errorNombre.value = null
  errorClientes.value = null
  errorGeneral.value = ''
})

// Los errores del backend traen «… sobre X: …»: el del nombre y el de clientes van junto a su campo.
const mostrarError = (fallo) => {
  const mensaje = fallo?.mensaje ?? 'No se pudo guardar el grupo. Intenta de nuevo.'
  if (/ sobre nombre:/i.test(mensaje)) errorNombre.value = mensaje
  else if (/ sobre clientes:/i.test(mensaje)) errorClientes.value = mensaje
  else errorGeneral.value = mensaje
}

const guardar = async () => {
  if (guardando.value) return
  errorNombre.value = null
  errorClientes.value = null
  errorGeneral.value = ''
  const nombreLimpio = nombre.value.trim()
  if (nombreLimpio === '') {
    errorNombre.value = 'Escribe el nombre del grupo.'
    enfocarNombre()
    return
  }
  guardando.value = true
  // El grupo se crea o renombra primero: si luego fallan las empresas, el grupo ya existe y el aviso
  // lo dice para no crearlo dos veces.
  let grupo = props.grupo
  let creadoAhora = false
  try {
    if (esNuevo.value) {
      grupo = await crearGrupo(nombreLimpio)
      creadoAhora = true
    } else {
      const cambios = {}
      if (nombreLimpio !== inicial.value.nombre) cambios.nombre = nombreLimpio
      if (props.puedeCambiarEstado && activo.value !== inicial.value.activo) {
        cambios.activo = activo.value
      }
      if (Object.keys(cambios).length > 0) grupo = await editarGrupo(props.grupo.id, cambios)
    }
    if (
      clavesDeSeleccion(seleccion.value) !== clavesDeSeleccion(inicial.value.clientes) ||
      (esNuevo.value && seleccion.value.length > 0)
    ) {
      grupo = await reemplazarClientesDeGrupo(grupo.id, seleccion.value)
    }
    dialogoAbierto.value = false
    emit('guardado', grupo)
  } catch (fallo) {
    if (creadoAhora) {
      // El grupo ya existe: se cierra para no crearlo dos veces y se avisa qué falta.
      dialogoAbierto.value = false
      emit('guardado', grupo)
      $q.notify({
        type: 'warning',
        message: `Se creó el grupo «${grupo.nombre}», pero no se guardaron sus empresas.`,
        caption: `${fallo?.mensaje ?? 'Ábrelo con «Editar» y vuelve a elegirlas.'}`,
        timeout: 8000,
      })
    } else {
      mostrarError(fallo)
    }
  } finally {
    guardando.value = false
  }
}
</script>

<style scoped>
.grupo-cliente {
  width: 100%;
  max-width: 560px;
  min-width: 0;
  border-radius: 12px;
}

.grupo-cliente__form,
.grupo-cliente__cuerpo {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.grupo-cliente__titulo {
  margin: 0 0 6px;
  color: var(--dg-texto);
  font-size: 1.15rem;
  line-height: 1.25;
  overflow-wrap: anywhere;
}

.grupo-cliente__ayuda {
  margin: 0;
  color: var(--dg-texto-tenue);
  font-size: 0.85rem;
  line-height: 1.45;
}

/* .form-group, .form-label, .form-help y .error-banner viven en app.scss. */
</style>
