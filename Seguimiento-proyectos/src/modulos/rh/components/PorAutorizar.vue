<template>
  <p class="por-autorizar__lead">
    <template v-if="puedeEditar">
      Solicitudes de las personas a tu cargo.
      {{
        puedeAprobarEnRh
          ? 'Como también apruebas en Recursos Humanos, lo que autorices queda aprobado de una vez.'
          : 'Lo que autorices pasa a Recursos Humanos para su aprobación.'
      }}
    </template>
    <template v-else>Solicitudes de las personas a tu cargo. Solo puedes consultarlas.</template>
  </p>

  <p v-if="pendientes.length === 0" class="por-autorizar__vacio" role="status">
    No tienes solicitudes por autorizar.
  </p>
  <ul v-else class="por-autorizar__lista" aria-label="Solicitudes por autorizar">
    <li v-for="solicitud in pendientes" :key="solicitud.id">
      <SolicitudRhItem :solicitud="solicitud" mostrar-solicitante>
        <template v-if="puedeEditar" #acciones>
          <q-btn
            color="dg-exito"
            icon="check"
            label="Autorizar"
            no-caps
            unelevated
            class="boton-moderno control-touch boton-presionable"
            :loading="autorizando === solicitud.id"
            :disable="autorizando !== null"
            @click="pedirAutorizacion(solicitud)"
          />
          <q-btn
            flat
            color="dg-error"
            icon="block"
            label="Rechazar"
            no-caps
            class="control-touch boton-presionable"
            :disable="autorizando !== null"
            @click="pedirRechazo(solicitud)"
          />
        </template>
      </SolicitudRhItem>
    </li>
  </ul>

  <h2 class="por-autorizar__titulo">Historial</h2>
  <p v-if="historial.length === 0" class="por-autorizar__vacio">
    Todavía no hay solicitudes en el historial.
  </p>
  <ul v-else class="por-autorizar__lista" aria-label="Historial de mi equipo">
    <li v-for="solicitud in historial" :key="solicitud.id">
      <SolicitudRhItem :solicitud="solicitud" mostrar-solicitante />
    </li>
  </ul>

  <FirmarSolicitudDialog
    v-model="dialogoFirma"
    titulo="¿Autorizar esta solicitud?"
    :mensaje="paraFirmar.mensaje"
    :enviar="paraFirmar.enviar"
    boton="Firmar y autorizar"
    @resuelta="emit('cambio')"
  />

  <RechazarSolicitudDialog
    v-model="dialogoRechazo"
    :solicitud="solicitudARechazar"
    :enviar="darVistoBueno"
    @resuelta="emit('cambio')"
  />
</template>

<script setup>
import { computed, ref } from 'vue'
import { useQuasar } from 'quasar'

import FirmarSolicitudDialog from './FirmarSolicitudDialog.vue'
import RechazarSolicitudDialog from './RechazarSolicitudDialog.vue'
import SolicitudRhItem from './SolicitudRhItem.vue'
import { resumenDeHoras, resumenDePeriodo } from '../logica/solicitudes.js'
import { textoDiasHabiles } from '../logica/vacaciones.js'
import { darVistoBueno } from '../../../services/rhService.js'
import { useSessionStore } from '../../../stores/session.js'
import { nivelEn } from '../../../utils/permisos.js'

/*
 * Pestaña «Por autorizar» de Mis solicitudes (rebanada 157): el visto bueno del encargado. Las listas las lee
 * la página; al autorizar o rechazar avisa con `cambio` para que las relea.
 */
defineProps({
  pendientes: { type: Array, required: true },
  historial: { type: Array, required: true },
  puedeEditar: { type: Boolean, default: false },
})
const emit = defineEmits(['cambio'])

const $q = useQuasar()
const session = useSessionStore()
const puedeAprobarEnRh = computed(() => nivelEn(session, 'rh', 'aprobaciones') === 'edicion')

const autorizando = ref(null)
const dialogoRechazo = ref(false)
const solicitudARechazar = ref(null)
const dialogoFirma = ref(false)
const paraFirmar = ref({ mensaje: '', enviar: null })

/** `firma` solo va en los permisos (rebanada 160); en vacaciones no se envía. */
const enviarAutorizacion = async (solicitud, firma) => {
  const resultado = await darVistoBueno(solicitud.id, { decision: 'aprobar', firma })
  $q.notify({
    type: 'positive',
    message:
      resultado?.estado === 'aprobada'
        ? 'La solicitud quedó aprobada y se avisó a la persona.'
        : 'Autorizaste la solicitud. Ahora la revisa Recursos Humanos.',
    timeout: 4000,
  })
}

const autorizar = async (solicitud) => {
  if (autorizando.value !== null) return
  autorizando.value = solicitud.id
  try {
    await enviarAutorizacion(solicitud)
  } catch (error) {
    $q.notify({
      type: 'negative',
      message: error?.mensaje ?? 'No se pudo autorizar la solicitud. Intenta de nuevo.',
      timeout: 6000,
    })
  } finally {
    autorizando.value = null
    // Se relee siempre: si la cancelaron o cambió de encargado, la lista debe mostrarlo.
    emit('cambio')
  }
}

const pedirAutorizacion = (solicitud) => {
  const detalle =
    solicitud.tipo === 'vacaciones'
      ? textoDiasHabiles(solicitud.dias_habiles ?? 0)
      : resumenDeHoras(solicitud).toLowerCase()
  const queEs = solicitud.tipo === 'vacaciones' ? 'Vacaciones' : 'Permiso'
  const despues = puedeAprobarEnRh.value
    ? 'Quedará aprobada de una vez'
    : 'Después la revisa Recursos Humanos'
  const mensaje = `${queEs} de ${solicitud.nombre_solicitante}: ${resumenDePeriodo(solicitud)} (${detalle}). ${despues}. No se puede deshacer.`
  if (solicitud.tipo !== 'vacaciones') {
    paraFirmar.value = { mensaje, enviar: (firma) => enviarAutorizacion(solicitud, firma) }
    dialogoFirma.value = true
    return
  }
  $q.dialog({
    transitionShow: 'dialogo-entra',
    transitionHide: 'dialogo-sale',
    transitionDuration: 220,
    title: '¿Autorizar esta solicitud?',
    message: mensaje,
    cancel: {
      label: 'Volver',
      flat: true,
      noCaps: true,
      class: 'control-touch boton-presionable',
    },
    ok: {
      label: 'Autorizar solicitud',
      color: 'dg-exito',
      noCaps: true,
      unelevated: true,
      class: 'control-touch boton-presionable',
    },
    focus: 'cancel',
  }).onOk(() => autorizar(solicitud))
}

const pedirRechazo = (solicitud) => {
  solicitudARechazar.value = solicitud
  dialogoRechazo.value = true
}
</script>

<style scoped>
.por-autorizar__lead {
  margin: 0 0 12px;
  color: var(--dg-texto-secundario);
}

.por-autorizar__titulo {
  margin: 24px 0 12px;
  color: var(--dg-texto);
  font-size: 1.05rem;
  font-weight: 700;
  line-height: 1.3;
}

.por-autorizar__vacio {
  margin: 0;
  color: var(--dg-texto-tenue);
}

.por-autorizar__lista {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}
</style>
