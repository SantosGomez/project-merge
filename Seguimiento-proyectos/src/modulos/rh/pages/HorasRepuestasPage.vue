<template>
  <q-page class="rh-pagina">
    <p class="rh-pagina__lead">
      Marca a quienes ya repusieron las horas de su permiso. Puedes hacerlo desde el día de la
      reposición y quitar la marca si te equivocas. Tus propios permisos no salen aquí.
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
      <q-tab name="pendiente" icon="hourglass_top" label="Por confirmar" />
      <q-tab name="historial" icon="task_alt" label="Confirmadas" />
    </q-tabs>

    <div
      v-if="cargando"
      class="rh-pagina__lista"
      aria-busy="true"
      aria-label="Cargando las horas por reponer"
    >
      <q-skeleton v-for="n in 3" :key="n" type="rect" height="140px" />
    </div>

    <ErrorState v-else-if="errorCarga" :detail="mensajeError" @retry="cargar" />

    <EmptyState
      v-else-if="solicitudes.length === 0"
      :title="enPendientes ? 'No hay horas por confirmar' : 'Todavía no hay horas confirmadas'"
      :message="
        enPendientes
          ? 'Cuando se apruebe un permiso con horas por reponer, aparecerá aquí.'
          : 'Aquí verás los permisos cuyas horas ya se confirmaron.'
      "
    />

    <ul
      v-else
      class="rh-pagina__lista"
      :aria-label="enPendientes ? 'Horas por confirmar' : 'Horas confirmadas'"
    >
      <li v-for="solicitud in solicitudes" :key="solicitud.id">
        <SolicitudRhItem
          :solicitud="solicitud"
          mostrar-solicitante
          confirma-reposicion
          sin-pase
          @cambio="alCambiar(solicitud)"
        />
      </li>
    </ul>
  </q-page>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useQuasar } from 'quasar'

import EmptyState from '../../../components/EmptyState.vue'
import ErrorState from '../../../components/ErrorState.vue'
import SolicitudRhItem from '../components/SolicitudRhItem.vue'
import { listarReposiciones } from '../../../services/rhService.js'

/*
 * Solicitud de Permisos · Horas repuestas (rebanada 166): para quien confirma las horas sin aprobar solicitudes. El
 * servidor no manda el motivo del permiso. Recarga en silencio al volver a la pestaña del navegador.
 */
const $q = useQuasar()
const pestana = ref('pendiente')
const solicitudes = ref([])
const cargando = ref(true)
const errorCarga = ref(null)
const enPendientes = computed(() => pestana.value === 'pendiente')
const mensajeError = computed(() => errorCarga.value?.mensaje ?? 'las horas por reponer.')

// Solo vale la respuesta de la última lectura (al cambiar de pestaña puede haber una vieja en camino).
let ultimaLectura = 0

/** Lee la pestaña actual. En silencio un fallo no reemplaza lo que ya se ve; si aún no se veía nada, sí se muestra. */
const cargar = async (silencioso = false) => {
  const esta = ++ultimaLectura
  if (silencioso !== true) {
    cargando.value = true
    errorCarga.value = null
  }
  try {
    const lista = await listarReposiciones(pestana.value)
    if (esta !== ultimaLectura) return
    solicitudes.value = lista
    errorCarga.value = null
  } catch (error) {
    if (esta !== ultimaLectura) return
    if (cargando.value) errorCarga.value = error
  } finally {
    if (esta === ultimaLectura) cargando.value = false
  }
}

/** Al marcar o desmarcar, la ficha cambia de pestaña: se avisa a dónde pasó. */
const alCambiar = async (solicitud) => {
  const origen = pestana.value
  await cargar(true)
  if (pestana.value !== origen || solicitudes.value.some((s) => s.id === solicitud.id)) return
  const destino = origen === 'pendiente' ? 'Confirmadas' : 'Por confirmar'
  $q.notify({
    type: 'positive',
    message: `El permiso de ${solicitud.nombre_solicitante} pasó a «${destino}».`,
  })
}

watch(pestana, () => {
  solicitudes.value = []
  cargar()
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
