<template>
  <q-page class="rh-pagina">
    <div class="rh-pagina__cabecera">
      <p class="rh-pagina__lead">
        Aquí ves tus solicitudes y su estado.
        <template v-if="puedeEditar">
          Recursos Humanos aprueba o rechaza cada una y te avisamos con una notificación.
        </template>
        <template v-else>Solo puedes consultarlas.</template>
      </p>
      <q-btn
        v-if="puedeEditar"
        color="primary"
        icon="add"
        label="Pedir permiso"
        no-caps
        unelevated
        class="boton-moderno control-touch boton-presionable"
        @click="dialogoAbierto = true"
      />
    </div>

    <div
      v-if="cargando"
      class="rh-pagina__lista"
      aria-busy="true"
      aria-label="Cargando tus solicitudes"
    >
      <q-skeleton v-for="n in 3" :key="n" type="rect" height="120px" />
    </div>

    <ErrorState v-else-if="errorCarga" :detail="mensajeError" @retry="cargar" />

    <EmptyState
      v-else-if="solicitudes.length === 0"
      title="Todavía no tienes solicitudes"
      :message="
        puedeEditar
          ? 'Cuando pidas un permiso, aparecerá aquí con su estado.'
          : 'Cuando haya solicitudes tuyas, aparecerán aquí con su estado.'
      "
      :action-label="puedeEditar ? 'Pedir permiso' : ''"
      @action="dialogoAbierto = true"
    />

    <ul v-else class="rh-pagina__lista" aria-label="Tus solicitudes">
      <li v-for="solicitud in solicitudes" :key="solicitud.id">
        <SolicitudRhItem :solicitud="solicitud">
          <template v-if="puedeEditar && solicitud.estado === 'pendiente'" #acciones>
            <q-btn
              flat
              no-caps
              icon="cancel"
              label="Cancelar solicitud"
              color="dg-error"
              class="control-touch boton-presionable"
              :disable="cancelando === solicitud.id"
              :loading="cancelando === solicitud.id"
              @click="pedirCancelar(solicitud)"
            />
          </template>
        </SolicitudRhItem>
      </li>
    </ul>

    <SolicitudPermisoDialog v-model="dialogoAbierto" @creada="cargar" />
  </q-page>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useQuasar } from 'quasar'

import EmptyState from '../../../components/EmptyState.vue'
import ErrorState from '../../../components/ErrorState.vue'
import SolicitudPermisoDialog from '../components/SolicitudPermisoDialog.vue'
import SolicitudRhItem from '../components/SolicitudRhItem.vue'
import { cancelarSolicitud, listarMias } from '../../../services/rhService.js'
import { useSessionStore } from '../../../stores/session.js'
import { nivelEn } from '../../../utils/permisos.js'
import { resumenDePeriodo } from '../logica/solicitudes.js'

/*
 * Recursos Humanos · Mis solicitudes (rebanada 140): lista de mis permisos con su estado, «Pedir permiso» y
 * «Cancelar solicitud» (solo las pendientes). Recarga en silencio al volver a la pestaña.
 */
const $q = useQuasar()
const session = useSessionStore()
const puedeEditar = computed(() => nivelEn(session, 'rh', 'mis_solicitudes') === 'edicion')

const solicitudes = ref([])
const cargando = ref(true)
const errorCarga = ref(null)
const dialogoAbierto = ref(false)
const cancelando = ref(null)
const mensajeError = computed(() => errorCarga.value?.mensaje ?? 'tus solicitudes.')

// Solo vale la respuesta de la última lectura.
let ultimaLectura = 0

/** Lee la lista. En silencio (al volver a la pestaña) un fallo no reemplaza lo que ya se ve. */
const cargar = async (silencioso = false) => {
  const esta = ++ultimaLectura
  if (silencioso !== true) {
    cargando.value = true
    errorCarga.value = null
  }
  try {
    const lista = await listarMias()
    if (esta !== ultimaLectura) return
    solicitudes.value = lista
    errorCarga.value = null
  } catch (error) {
    if (esta !== ultimaLectura) return
    if (silencioso !== true) errorCarga.value = error
  } finally {
    if (esta === ultimaLectura) cargando.value = false
  }
}

const cancelar = async (solicitud) => {
  if (cancelando.value !== null) return
  cancelando.value = solicitud.id
  try {
    await cancelarSolicitud(solicitud.id)
    $q.notify({ type: 'positive', message: 'Tu solicitud se canceló.', timeout: 4000 })
  } catch (error) {
    $q.notify({
      type: 'negative',
      message: error?.mensaje ?? 'No se pudo cancelar la solicitud. Intenta de nuevo.',
      timeout: 6000,
    })
  } finally {
    cancelando.value = null
    // Se relee siempre: si ya la habían resuelto, la lista debe mostrar su estado real.
    await cargar(true)
  }
}

const pedirCancelar = (solicitud) => {
  $q.dialog({
    transitionShow: 'dialogo-entra',
    transitionHide: 'dialogo-sale',
    transitionDuration: 220,
    title: '¿Cancelar esta solicitud?',
    message: `Se cancelará tu permiso del ${resumenDePeriodo(solicitud)} y Recursos Humanos ya no lo verá como pendiente. No se puede deshacer.`,
    cancel: {
      label: 'Mantener solicitud',
      flat: true,
      noCaps: true,
      class: 'control-touch boton-presionable',
    },
    ok: {
      label: 'Cancelar solicitud',
      color: 'dg-error',
      noCaps: true,
      unelevated: true,
      class: 'control-touch boton-presionable',
    },
    focus: 'cancel',
  }).onOk(() => cancelar(solicitud))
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
  max-width: 820px;
  margin: 0 auto;
  padding: 20px;
}

.rh-pagina__cabecera {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px 16px;
  margin-bottom: 16px;
}

.rh-pagina__lead {
  margin: 0;
  min-width: 0;
  color: var(--dg-texto-secundario);
}

.rh-pagina__lista {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}

@media (max-width: 599px) {
  .rh-pagina {
    padding: 12px;
  }

  .rh-pagina__cabecera {
    flex-direction: column;
    align-items: stretch;
  }
}
</style>
