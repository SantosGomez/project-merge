<template>
  <q-page class="rh-pagina">
    <p class="rh-pagina__lead">
      <template v-if="puedeEditar">
        Aprueba o rechaza las solicitudes del equipo. Las que esperan a su encargado se ven aquí,
        pero solo puedes resolverlas cuando las autorice. Quien la pidió recibe un aviso con tu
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
            <p v-if="textoDeSaldo(solicitud)" class="rh-pagina__saldo">
              {{ textoDeSaldo(solicitud) }}
            </p>
            <q-btn
              v-if="puedoResolver(solicitud)"
              color="dg-exito"
              icon="check"
              label="Aprobar"
              no-caps
              unelevated
              class="boton-moderno control-touch boton-presionable"
              :loading="resolviendo === solicitud.id"
              :disable="resolviendo !== null"
              @click="pedirAprobacion(solicitud)"
            />
            <q-btn
              v-if="puedoResolver(solicitud)"
              flat
              color="dg-error"
              icon="block"
              label="Rechazar"
              no-caps
              class="control-touch boton-presionable"
              :disable="resolviendo !== null"
              @click="pedirRechazo(solicitud)"
            />
            <q-btn
              v-if="solicitud.paso === 'encargado' && !esSolicitudPropia(solicitud, session.id)"
              flat
              icon="manage_accounts"
              label="Cambiar encargado"
              no-caps
              class="boton-tonal control-touch boton-presionable"
              :disable="resolviendo !== null"
              @click="pedirCambioDeEncargado(solicitud)"
            />
            <q-btn
              v-if="veCalendario"
              flat
              icon="event_busy"
              label="Ver quién falta ese mes"
              no-caps
              class="boton-tonal control-touch boton-presionable"
              :to="{
                name: 'rh-calendario-ausencias',
                query: { mes: solicitud.fecha_inicio.slice(0, 7) },
              }"
            />
          </template>
        </SolicitudRhItem>
      </li>
    </ul>

    <FirmarSolicitudDialog
      v-model="dialogoFirma"
      titulo="¿Aprobar esta solicitud?"
      :mensaje="paraFirmar.mensaje"
      :enviar="paraFirmar.enviar"
      boton="Firmar y aprobar"
      @resuelta="alResolver"
    />
    <RechazarSolicitudDialog
      v-model="dialogoRechazo"
      :solicitud="solicitudARechazar"
      @resuelta="alResolver"
    />
    <CambiarEncargadoDialog
      v-model="dialogoEncargado"
      :solicitud="solicitudAReasignar"
      :personas="empleados"
      @cambiado="alResolver"
    />
  </q-page>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useQuasar } from 'quasar'

import EmptyState from '../../../components/EmptyState.vue'
import ErrorState from '../../../components/ErrorState.vue'
import CambiarEncargadoDialog from '../components/CambiarEncargadoDialog.vue'
import FirmarSolicitudDialog from '../components/FirmarSolicitudDialog.vue'
import RechazarSolicitudDialog from '../components/RechazarSolicitudDialog.vue'
import SolicitudRhItem from '../components/SolicitudRhItem.vue'
import {
  listarEmpleados,
  listarParaAprobar,
  resolverSolicitud,
} from '../../../services/rhService.js'
import { usarAvisoDeCampana } from '../../../utils/usarAvisoDeCampana.js'
import { esSolicitudPropia, resumenDeHoras, resumenDePeriodo } from '../logica/solicitudes.js'
import { textoDeSaldoAlAprobar, textoDiasHabiles } from '../logica/vacaciones.js'
import { puedeResolverEnRh } from '../logica/encargado.js'
import { useSessionStore } from '../../../stores/session.js'
import { nivelEn } from '../../../utils/permisos.js'

/*
 * Recursos Humanos · Aprobaciones (rebanadas 140 y 157): pestañas «Pendientes» e «Historial». Lo que espera a
 * su encargado no se resuelve aquí (salvo que sea quien consulta), pero se puede cambiar de encargado; el rechazo
 * pide motivo. Recarga en silencio al volver a la pestaña del navegador.
 */
const $q = useQuasar()
const session = useSessionStore()
const puedeEditar = computed(() => nivelEn(session, 'rh', 'aprobaciones') === 'edicion')

// El saldo sale de «Ajustes de vacaciones» y las ausencias, del calendario: cada dato pide su permiso.
const veSaldos = computed(() => nivelEn(session, 'rh', 'vacaciones_ajustes') !== 'sin_acceso')
const veCalendario = computed(() => nivelEn(session, 'rh', 'calendario_ausencias') !== 'sin_acceso')

const pestana = ref('pendiente')
const solicitudes = ref([])
const empleados = ref([])
const cargando = ref(true)
const errorCarga = ref(null)
const resolviendo = ref(null)
const dialogoRechazo = ref(false)
const solicitudARechazar = ref(null)
const dialogoFirma = ref(false)
const paraFirmar = ref({ mensaje: '', enviar: null })
const dialogoEncargado = ref(false)
const solicitudAReasignar = ref(null)
const mensajeError = computed(() => errorCarga.value?.mensaje ?? 'las solicitudes.')

// Solo vale la respuesta de la última lectura (al cambiar de pestaña puede haber una vieja en camino).
let ultimaLectura = 0

/** El saldo es un complemento: la lista no lo espera y, si falla, se ve sin él. */
const cargarSaldos = async (lectura) => {
  if (!veSaldos.value) return
  const personas = await listarEmpleados().catch(() => [])
  if (lectura === ultimaLectura) empleados.value = personas
}

/** Lee la pestaña actual. En silencio (al volver a la pestaña) un fallo no reemplaza lo que ya se ve. */
const cargar = async (silencioso = false) => {
  const esta = ++ultimaLectura
  if (silencioso !== true) {
    cargando.value = true
    errorCarga.value = null
  }
  try {
    if (pestana.value === 'pendiente') cargarSaldos(esta)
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

/** Nadie resuelve la propia, y lo que espera a su encargado solo lo resuelve ese encargado. */
const puedoResolver = (solicitud) =>
  !esSolicitudPropia(solicitud, session.id) && puedeResolverEnRh(solicitud, session.id)

const textoDeSaldo = (solicitud) =>
  solicitud.tipo === 'vacaciones' && !esSolicitudPropia(solicitud, session.id)
    ? textoDeSaldoAlAprobar(empleados.value.find((e) => e.id === solicitud.usuario_id))
    : ''

watch(pestana, () => {
  solicitudes.value = []
  cargar()
})

/** `firma` solo va en los permisos (rebanada 160); en vacaciones no se envía. */
const enviarAprobacion = async (solicitud, firma) => {
  await resolverSolicitud(solicitud.id, { decision: 'aprobar', firma })
  $q.notify({
    type: 'positive',
    message: 'La solicitud se aprobó y se avisó a la persona.',
    timeout: 4000,
  })
}

const aprobar = async (solicitud) => {
  if (resolviendo.value !== null) return
  resolviendo.value = solicitud.id
  try {
    await enviarAprobacion(solicitud)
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

// Aprobar no tiene marcha atrás: se confirma con los datos de la solicitud a la vista.
const pedirAprobacion = (solicitud) => {
  const [queEs, detalle] =
    solicitud.tipo === 'vacaciones'
      ? ['Se aprobarán las vacaciones', textoDiasHabiles(solicitud.dias_habiles ?? 0)]
      : ['Se aprobará el permiso', resumenDeHoras(solicitud).toLowerCase()]
  const mensaje = `${queEs} de ${solicitud.nombre_solicitante}: ${resumenDePeriodo(solicitud)} (${detalle}). Esa persona recibirá un aviso. No se puede deshacer.`
  if (solicitud.tipo !== 'vacaciones') {
    paraFirmar.value = { mensaje, enviar: (firma) => enviarAprobacion(solicitud, firma) }
    dialogoFirma.value = true
    return
  }
  $q.dialog({
    transitionShow: 'dialogo-entra',
    transitionHide: 'dialogo-sale',
    transitionDuration: 220,
    title: '¿Aprobar esta solicitud?',
    message: mensaje,
    cancel: {
      label: 'Volver',
      flat: true,
      noCaps: true,
      class: 'control-touch boton-presionable',
    },
    ok: {
      label: 'Aprobar solicitud',
      color: 'dg-exito',
      noCaps: true,
      unelevated: true,
      class: 'control-touch boton-presionable',
    },
    focus: 'cancel',
  }).onOk(() => aprobar(solicitud))
}

const pedirRechazo = (solicitud) => {
  solicitudARechazar.value = solicitud
  dialogoRechazo.value = true
}

const pedirCambioDeEncargado = (solicitud) => {
  solicitudAReasignar.value = solicitud
  dialogoEncargado.value = true
}

const alResolver = () => cargar(true)

// El aviso es de una solicitud pendiente: si se está en «Historial», cambiar de pestaña ya relee.
usarAvisoDeCampana(() => {
  if (pestana.value === 'pendiente') cargar(true)
  else pestana.value = 'pendiente'
})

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

.rh-pagina__saldo {
  flex: 1 1 100%;
  margin: 0;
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
