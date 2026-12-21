<template>
  <q-page class="rh-pagina">
    <p class="rh-pagina__lead">
      <template v-if="puedeEditar">
        Aprueba o rechaza las solicitudes del equipo. Quien la pidió recibe un aviso con tu
        decisión. No puedes resolver tus propias solicitudes.
      </template>
      <template v-else>Consulta las solicitudes del equipo. Solo puedes verlas.</template>
    </p>

    <q-tabs
      v-model="pestana"
      no-caps
      inline-label
      align="left"
      active-color="primary"
      indicator-color="primary"
      class="rh-pagina__pestanas"
    >
      <q-tab name="pendiente" icon="hourglass_top" label="Pendientes" />
      <q-tab name="historial" icon="history" label="Historial" />
    </q-tabs>

    <div
      v-if="cargando"
      class="rh-pagina__lista"
      aria-busy="true"
      aria-label="Cargando las solicitudes"
    >
      <q-skeleton v-for="n in 3" :key="n" type="rect" height="140px" />
    </div>

    <ErrorState v-else-if="errorCarga" :detail="mensajeError" @retry="cargar" />

    <EmptyState
      v-else-if="solicitudes.length === 0"
      :title="
        pestana === 'pendiente' ? 'No hay solicitudes pendientes' : 'Todavía no hay historial'
      "
      :message="
        pestana === 'pendiente'
          ? 'Cuando alguien pida un permiso, aparecerá aquí para que lo resuelvas.'
          : 'Aquí verás las solicitudes ya aprobadas, rechazadas o canceladas.'
      "
    />

    <ul
      v-else
      class="rh-pagina__lista"
      :aria-label="pestana === 'pendiente' ? 'Solicitudes pendientes' : 'Historial de solicitudes'"
    >
      <li v-for="solicitud in solicitudes" :key="solicitud.id">
        <SolicitudRhItem :solicitud="solicitud" mostrar-solicitante>
          <template v-if="puedeEditar && solicitud.estado === 'pendiente'" #acciones>
            <p v-if="esSolicitudPropia(solicitud, session.id)" class="rh-pagina__propia">
              Es tu solicitud. Otra persona de RH debe resolverla.
            </p>
            <q-btn
              v-if="!esSolicitudPropia(solicitud, session.id)"
              color="dg-exito"
              icon="check"
              label="Aprobar"
              no-caps
              unelevated
              class="boton-moderno control-touch boton-presionable"
              :loading="resolviendo === solicitud.id"
              :disable="resolviendo !== null"
              @click="aprobar(solicitud)"
            />
            <q-btn
              v-if="!esSolicitudPropia(solicitud, session.id)"
              flat
              color="dg-error"
              icon="block"
              label="Rechazar"
              no-caps
              class="control-touch boton-presionable"
              :disable="resolviendo !== null"
              @click="pedirRechazo(solicitud)"
            />
          </template>
        </SolicitudRhItem>
      </li>
    </ul>

    <RechazarSolicitudDialog
      v-model="dialogoRechazo"
      :solicitud="solicitudARechazar"
      @resuelta="alResolver"
    />
  </q-page>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useQuasar } from 'quasar'

import EmptyState from '../../../components/EmptyState.vue'
import ErrorState from '../../../components/ErrorState.vue'
import RechazarSolicitudDialog from '../components/RechazarSolicitudDialog.vue'
import SolicitudRhItem from '../components/SolicitudRhItem.vue'
import { listarParaAprobar, resolverSolicitud } from '../../../services/rhService.js'
import { esSolicitudPropia } from '../logica/solicitudes.js'
import { useSessionStore } from '../../../stores/session.js'
import { nivelEn } from '../../../utils/permisos.js'

/*
 * Recursos Humanos · Aprobaciones (rebanada 140): pestañas «Pendientes» e «Historial». Solo RH aprueba o
 * rechaza; el rechazo pide motivo. Recarga en silencio al volver a la pestaña del navegador.
 */
const $q = useQuasar()
const session = useSessionStore()
const puedeEditar = computed(() => nivelEn(session, 'rh', 'aprobaciones') === 'edicion')

const pestana = ref('pendiente')
const solicitudes = ref([])
const cargando = ref(true)
const errorCarga = ref(null)
const resolviendo = ref(null)
const dialogoRechazo = ref(false)
const solicitudARechazar = ref(null)
const mensajeError = computed(() => errorCarga.value?.mensaje ?? 'las solicitudes.')

// Solo vale la respuesta de la última lectura (al cambiar de pestaña puede haber una vieja en camino).
let ultimaLectura = 0

/** Lee la pestaña actual. En silencio (al volver a la pestaña) un fallo no reemplaza lo que ya se ve. */
const cargar = async (silencioso = false) => {
  const esta = ++ultimaLectura
  if (silencioso !== true) {
    cargando.value = true
    errorCarga.value = null
  }
  try {
    const lista = await listarParaAprobar(pestana.value)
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

watch(pestana, () => {
  solicitudes.value = []
  cargar()
})

const aprobar = async (solicitud) => {
  if (resolviendo.value !== null) return
  resolviendo.value = solicitud.id
  try {
    await resolverSolicitud(solicitud.id, { decision: 'aprobar' })
    $q.notify({
      type: 'positive',
      message: 'La solicitud se aprobó y se avisó a la persona.',
      timeout: 4000,
    })
  } catch (error) {
    $q.notify({
      type: 'negative',
      message: error?.mensaje ?? 'No se pudo aprobar la solicitud. Intenta de nuevo.',
      timeout: 6000,
    })
  } finally {
    resolviendo.value = null
    // Se relee siempre: si otra persona ya la resolvió, la lista debe mostrar su estado real.
    await cargar(true)
  }
}

const pedirRechazo = (solicitud) => {
  solicitudARechazar.value = solicitud
  dialogoRechazo.value = true
}

const alResolver = () => cargar(true)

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

.rh-pagina__lead {
  margin: 0 0 12px;
  color: var(--dg-texto-secundario);
}

.rh-pagina__propia {
  margin: 0;
  padding: 4px 8px;
  color: var(--dg-texto-secundario);
}

.rh-pagina__pestanas {
  margin-bottom: 16px;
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
}
</style>
