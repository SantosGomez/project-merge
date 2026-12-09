<template>
  <q-dialog
    v-model="dialogoAbierto"
    :maximized="$q.screen.lt.sm"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    :transition-duration="220"
    aria-labelledby="grupos-clientes-titulo"
  >
    <q-card class="grupos-clientes">
      <q-card-section class="row items-start no-wrap">
        <div class="col">
          <h2 id="grupos-clientes-titulo" class="grupos-clientes__titulo">Grupos de clientes</h2>
          <p class="grupos-clientes__ayuda">
            Junta a las empresas que tienen el mismo dueño o patrón. Los clientes siguen existiendo
            por separado; un cliente solo puede estar en un grupo.
          </p>
        </div>
        <q-btn
          flat
          round
          dense
          icon="close"
          aria-label="Cerrar los grupos de clientes"
          class="control-touch boton-presionable"
          @click="dialogoAbierto = false"
        >
          <q-tooltip>Cerrar los grupos de clientes</q-tooltip>
        </q-btn>
      </q-card-section>

      <q-card-section class="grupos-clientes__barra">
        <q-btn
          color="primary"
          no-caps
          unelevated
          icon="add"
          label="Nuevo grupo"
          class="boton-moderno control-touch boton-presionable"
          aria-haspopup="dialog"
          @click="abrirNuevo"
        >
          <q-tooltip>Crea un grupo y elige las empresas que lo forman.</q-tooltip>
        </q-btn>
      </q-card-section>

      <q-card-section class="grupos-clientes__cuerpo">
        <div v-if="cargando" class="grupos-clientes__carga" role="status" aria-busy="true">
          <q-skeleton v-for="n in 3" :key="n" type="rect" height="56px" />
          <span class="sr-only">Cargando los grupos…</span>
        </div>

        <p v-else-if="errorCarga" class="error-banner" role="alert">
          {{ errorCarga.mensaje ?? 'No se pudo cargar la lista de grupos.' }}
          <q-btn
            flat
            dense
            no-caps
            icon="refresh"
            label="Reintentar"
            color="primary"
            class="control-touch boton-presionable"
            @click="cargar"
          />
        </p>

        <p v-else-if="grupos.length === 0" class="grupos-clientes__vacio">
          Todavía no hay grupos. Pulsa «Nuevo grupo» para crear el primero.
        </p>

        <q-list v-else separator bordered class="grupos-clientes__lista">
          <q-item v-for="grupo in grupos" :key="grupo.id" class="grupos-clientes__item">
            <q-item-section avatar>
              <q-icon name="workspaces" aria-hidden="true" />
            </q-item-section>
            <q-item-section>
              <q-item-label class="grupos-clientes__nombre">{{ grupo.nombre }}</q-item-label>
              <q-item-label caption class="grupos-clientes__empresas">
                {{ textoEmpresas(grupo) }}
              </q-item-label>
            </q-item-section>
            <q-item-section side>
              <div class="row items-center no-wrap q-gutter-xs">
                <q-chip
                  dense
                  square
                  :color="grupo.activo ? 'dg-exito-fondo' : 'dg-neutro-fondo'"
                  :text-color="grupo.activo ? 'dg-exito' : 'dg-texto-secundario'"
                  :label="grupo.activo ? 'Activo' : 'Inactivo'"
                />
                <q-btn
                  flat
                  round
                  icon="edit"
                  class="accion-tonal accion-tonal--info control-touch boton-presionable"
                  :aria-label="`Editar el grupo ${grupo.nombre}`"
                  @click="abrirEdicion(grupo)"
                >
                  <q-tooltip>Editar el nombre y las empresas de este grupo</q-tooltip>
                </q-btn>
              </div>
            </q-item-section>
          </q-item>
        </q-list>
      </q-card-section>
    </q-card>
  </q-dialog>

  <GrupoClienteDialog
    v-model="formularioAbierto"
    :grupo="grupoEnFormulario"
    :clientes="clientes"
    :puede-cambiar-estado="puedeCambiarEstado"
    @guardado="alGuardar"
  />
</template>

<script setup>
import { ref, watch } from 'vue'
import { useQuasar } from 'quasar'

import GrupoClienteDialog from './GrupoClienteDialog.vue'
import { listarGrupos } from '../services/ajustesService.js'

/*
 * Lista de grupos de clientes (Ajustes > Clientes > Grupos). Cada alta o edición se hace en
 * `GrupoClienteDialog`; al guardar, la lista se relee y se emite `cambio` para que el catálogo de
 * clientes (columna «Grupo») también se actualice.
 */
const dialogoAbierto = defineModel({ type: Boolean, default: false })

defineProps({
  /** Catálogo de clientes tal como llega de la API, para elegir las empresas de un grupo. */
  clientes: { type: Array, default: () => [] },
  /** Solo administrador y sistemas activan o desactivan grupos. */
  puedeCambiarEstado: { type: Boolean, default: false },
})

const emit = defineEmits(['cambio'])

const $q = useQuasar()

const grupos = ref([])
const cargando = ref(false)
const errorCarga = ref(null)
const formularioAbierto = ref(false)
// Grupo que se edita en el formulario (null en el alta).
const grupoEnFormulario = ref(null)

const textoEmpresas = (grupo) => {
  const n = grupo.clientes.length
  if (n === 0) return 'Sin empresas'
  const nombres = grupo.clientes.map((c) => c.nombre).join(', ')
  return `${n} ${n === 1 ? 'empresa' : 'empresas'}: ${nombres}`
}

const cargar = async () => {
  cargando.value = true
  errorCarga.value = null
  try {
    grupos.value = await listarGrupos()
  } catch (fallo) {
    errorCarga.value = fallo
  } finally {
    cargando.value = false
  }
}

watch(dialogoAbierto, (abierto) => {
  if (abierto) cargar()
})

const abrirNuevo = () => {
  grupoEnFormulario.value = null
  formularioAbierto.value = true
}

const abrirEdicion = (grupo) => {
  grupoEnFormulario.value = grupo
  formularioAbierto.value = true
}

const alGuardar = async () => {
  try {
    grupos.value = await listarGrupos()
  } catch {
    // Un fallo al releer no se presenta como fallo del guardado.
    $q.notify({
      type: 'warning',
      message: 'Se guardó, pero no se pudo actualizar la lista de grupos.',
      caption: 'Cierra y vuelve a abrir los grupos para verla al día.',
    })
  }
  emit('cambio')
}
</script>

<style scoped>
.grupos-clientes {
  width: 100%;
  max-width: 720px;
  min-width: 0;
  border-radius: 12px;
}

.grupos-clientes__titulo {
  margin: 0 0 6px;
  color: var(--dg-texto);
  font-size: 1.15rem;
  line-height: 1.25;
}

.grupos-clientes__ayuda {
  margin: 0;
  color: var(--dg-texto-tenue);
  font-size: 0.85rem;
  line-height: 1.45;
}

.grupos-clientes__barra {
  padding-top: 0;
  padding-bottom: 8px;
}

.grupos-clientes__cuerpo {
  min-width: 0;
  padding-top: 0;
}

.grupos-clientes__carga {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.grupos-clientes__vacio {
  margin: 0;
  color: var(--dg-texto-secundario);
}

.grupos-clientes__lista {
  border-radius: 8px;
}

.grupos-clientes__item {
  min-width: 0;
}

.grupos-clientes__nombre {
  font-weight: 600;
  overflow-wrap: anywhere;
}

/* Los nombres de las empresas se recortan a dos líneas para que la fila no crezca sin control. */
.grupos-clientes__empresas {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

/* .error-banner vive en app.scss. */
</style>
