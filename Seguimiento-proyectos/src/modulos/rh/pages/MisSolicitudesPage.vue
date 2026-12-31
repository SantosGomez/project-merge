<template>
  <q-page class="rh-pagina">
    <q-tabs
      v-if="mostrarPestanas"
      :model-value="vista"
      no-caps
      align="left"
      mobile-arrows
      outside-arrows
      active-color="primary"
      indicator-color="primary"
      class="rh-pagina__pestanas"
      @update:model-value="cambiarVista"
    >
      <q-tab name="mias" label="Mis solicitudes" />
      <q-tab
        v-if="equipo.esEncargado || errorEquipo"
        name="autorizar"
        :label="etiquetaPorAutorizar"
      />
      <q-tab v-if="miGente.length > 0" name="equipo" label="Mi equipo" />
    </q-tabs>

    <template v-if="vista === 'equipo'">
      <p class="rh-pagina__lead rh-pagina__lead--equipo">
        Las personas cuyas solicitudes autorizas. Si falta alguien, avisa a Recursos Humanos.
      </p>
      <q-card flat bordered class="rh-pagina__equipo">
        <q-list separator aria-label="Mi equipo">
          <q-item v-for="persona in miGente" :key="persona.id">
            <q-item-section class="rh-pagina__persona">
              <q-item-label>{{ persona.nombre }}</q-item-label>
              <q-item-label caption>{{ persona.area ?? 'Sin área' }}</q-item-label>
            </q-item-section>
          </q-item>
        </q-list>
      </q-card>
    </template>

    <template v-if="vista === 'autorizar'">
      <ErrorState
        v-if="errorEquipo"
        detail="las solicitudes por autorizar."
        @retry="cargar(true)"
      />
      <PorAutorizar
        v-else
        :pendientes="equipo.pendientes"
        :historial="equipo.historial"
        :puede-editar="puedeEditar"
        @cambio="cargar(true)"
      />
    </template>

    <div v-if="vista === 'mias'" class="rh-pagina__cabecera">
      <p class="rh-pagina__lead">
        Aquí ves tus solicitudes y su estado.
        <template v-if="!puedeEditar">Solo puedes consultarlas.</template>
        <template v-else-if="mio?.requiere_administrador"
          >Te avisamos con una notificación.</template
        >
        <template v-else>
          Si tienes un encargado, la autoriza primero y después Recursos Humanos la aprueba o
          rechaza; te avisamos con una notificación.
        </template>
        <span v-if="mio" class="rh-pagina__encargado">{{ textoDeMiEncargado(mio) }}</span>
      </p>
      <div v-if="puedeEditar" class="rh-pagina__botones">
        <q-btn
          color="primary"
          icon="add"
          label="Pedir permiso"
          no-caps
          unelevated
          class="boton-moderno control-touch gt-xs boton-presionable"
          @click="dialogoAbierto = true"
        />
        <q-btn
          v-if="saldo || !cargando"
          color="primary"
          outline
          icon="beach_access"
          label="Pedir vacaciones"
          no-caps
          class="control-touch boton-presionable"
          :disable="!saldo?.fecha_ingreso"
          @click="dialogoVacaciones = true"
        />
      </div>
    </div>
    <template v-if="vista === 'mias'">
      <p v-if="puedeEditar && saldo && !saldo.fecha_ingreso" class="rh-pagina__sin-ingreso">
        «Pedir vacaciones» no está disponible porque RH aún no captura tu fecha de ingreso.
      </p>
      <p
        v-else-if="puedeEditar && !saldo && !cargando && !errorCarga"
        class="rh-pagina__sin-ingreso"
        role="status"
      >
        «Pedir vacaciones» no está disponible porque no pudimos consultar tu saldo. Recarga la
        página para intentarlo de nuevo.
      </p>

      <SaldoVacacionesCard
        v-if="saldo"
        :saldo="saldo"
        class="rh-pagina__saldo"
        @ver-kardex="dialogoKardex = true"
      />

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
    </template>

    <SolicitudPermisoDialog v-model="dialogoAbierto" @creada="cargar(true)" />
    <KardexVacacionesDialog v-model="dialogoKardex" />
    <SolicitudVacacionesDialog
      v-model="dialogoVacaciones"
      :disponibles="saldo?.disponibles ?? 0"
      :periodos="saldo?.periodos ?? null"
      @creada="cargar(true)"
    />
    <BotonFlotante
      v-if="puedeEditar"
      etiqueta="Pedir permiso"
      con-texto
      @click="dialogoAbierto = true"
    />
  </q-page>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useQuasar } from 'quasar'
import { useRoute, useRouter } from 'vue-router'

import BotonFlotante from '../../../components/BotonFlotante.vue'
import EmptyState from '../../../components/EmptyState.vue'
import PorAutorizar from '../components/PorAutorizar.vue'
import ErrorState from '../../../components/ErrorState.vue'
import KardexVacacionesDialog from '../components/KardexVacacionesDialog.vue'
import SolicitudPermisoDialog from '../components/SolicitudPermisoDialog.vue'
import SaldoVacacionesCard from '../components/SaldoVacacionesCard.vue'
import SolicitudRhItem from '../components/SolicitudRhItem.vue'
import SolicitudVacacionesDialog from '../components/SolicitudVacacionesDialog.vue'
import {
  cancelarSolicitud,
  listarMias,
  listarMiEquipo,
  obtenerEquipo,
  obtenerSaldo,
} from '../../../services/rhService.js'
import { useSessionStore } from '../../../stores/session.js'
import { nivelEn } from '../../../utils/permisos.js'
import { usarAvisoDeCampana } from '../../../utils/usarAvisoDeCampana.js'
import { resumenDePeriodo } from '../logica/solicitudes.js'
import { textoDeMiEncargado } from '../logica/encargado.js'

/*
 * Recursos Humanos · Mis solicitudes (rebanadas 140 y 141): mi saldo de vacaciones, lista de mis permisos y
 * vacaciones con su estado, «Pedir permiso», «Pedir vacaciones» y «Cancelar solicitud» (solo las pendientes).
 * Quien es encargado de alguien ve además «Por autorizar» (157, `?tab=autorizar`) y «Mi equipo» (163, `?tab=equipo`,
 * solo lectura). Recarga en silencio al volver a la pestaña.
 */
const $q = useQuasar()
const session = useSessionStore()
const puedeEditar = computed(() => nivelEn(session, 'rh', 'mis_solicitudes') === 'edicion')

const solicitudes = ref([])
const cargando = ref(true)
const errorCarga = ref(null)
const dialogoAbierto = ref(false)
const dialogoVacaciones = ref(false)
const dialogoKardex = ref(false)
const saldo = ref(null)
const cancelando = ref(null)
const route = useRoute()
const router = useRouter()

// Lo de mi equipo (rebanada 157). El historial solo se pide si soy encargado.
const equipo = ref({ esEncargado: false, pendientes: [], historial: [] })
const errorEquipo = ref(false)
let equipoLeido = false

// Mi encargado y mi gente (rebanada 163); null mientras no se lee.
const mio = ref(null)
const miGente = computed(() => mio.value?.personas ?? [])

// Si no se pudo leer y se pidió «Por autorizar», se muestra el fallo en vez de ignorar la petición.
const vista = computed(() => {
  if (route.query.tab === 'autorizar' && (equipo.value.esEncargado || errorEquipo.value)) {
    return 'autorizar'
  }
  return route.query.tab === 'equipo' && miGente.value.length > 0 ? 'equipo' : 'mias'
})
const mostrarPestanas = computed(
  () => equipo.value.esEncargado || miGente.value.length > 0 || vista.value === 'autorizar',
)
const etiquetaPorAutorizar = computed(() => {
  const cuantas = equipo.value.pendientes.length
  return cuantas > 0 ? `Por autorizar (${cuantas})` : 'Por autorizar'
})
const cambiarVista = (nueva) =>
  router.replace({ query: { ...route.query, tab: nueva === 'mias' ? undefined : nueva } })

const mensajeError = computed(() => errorCarga.value?.mensaje ?? 'tus solicitudes.')

// Solo vale la respuesta de la última lectura.
let ultimaLectura = 0

const cargarEquipo = async (lectura) => {
  try {
    const pendientes = await listarMiEquipo('pendiente')
    const historial = pendientes.es_encargado ? (await listarMiEquipo('historial')).solicitudes : []
    if (lectura !== ultimaLectura) return
    equipo.value = {
      esEncargado: pendientes.es_encargado,
      pendientes: pendientes.solicitudes,
      historial,
    }
    equipoLeido = true
    errorEquipo.value = false
  } catch {
    // Si ya se había leído, se conserva lo que se ve.
    if (lectura === ultimaLectura && !equipoLeido) errorEquipo.value = true
  }
}

/** Es un complemento: si falla, se conserva lo leído y la página se ve sin él. */
const cargarMio = async (lectura) => {
  const leido = await obtenerEquipo().catch(() => null)
  if (leido && lectura === ultimaLectura) mio.value = leido
}

/** Lee la lista. En silencio (al volver a la pestaña) un fallo no reemplaza lo que ya se ve. */
const cargar = async (silencioso = false) => {
  const esta = ++ultimaLectura
  if (silencioso !== true) {
    cargando.value = true
    errorCarga.value = null
  }
  try {
    cargarEquipo(esta)
    cargarMio(esta)
    // El saldo es un complemento: si falla, la lista se ve igual y solo se oculta la tarjeta.
    const [lista, saldoLeido] = await Promise.all([
      listarMias(),
      obtenerSaldo().catch(() => saldo.value),
    ])
    if (esta !== ultimaLectura) return
    solicitudes.value = lista
    saldo.value = saldoLeido
    errorCarga.value = null
  } catch (error) {
    if (esta !== ultimaLectura) return
    // Con el esqueleto a la vista no hay lista que conservar: el fallo se muestra aunque la relectura sea silenciosa.
    if (cargando.value) errorCarga.value = error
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
    message: `Se cancelará tu ${solicitud.tipo === 'vacaciones' ? 'solicitud de vacaciones' : 'permiso'} del ${resumenDePeriodo(solicitud)} y ya no quedará pendiente de autorización. No se puede deshacer.`,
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

// Al entrar a «Por autorizar» (también desde un aviso estando ya aquí) se relee.
watch(
  () => route.query.tab,
  () => cargar(true),
)

usarAvisoDeCampana(() => cargar(true))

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
  width: 100%;
  max-width: 820px;
  min-width: 0;
  margin: 0 auto;
  padding: 20px;
}

.rh-pagina__pestanas {
  margin-bottom: 16px;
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

.rh-pagina__encargado {
  display: block;
  margin-top: 4px;
  font-weight: 600;
  color: var(--dg-texto);
  overflow-wrap: anywhere;
}

.rh-pagina__lead--equipo {
  margin-bottom: 12px;
}

.rh-pagina__equipo {
  border-radius: 12px;
}

.rh-pagina__persona {
  min-width: 0;
  overflow-wrap: anywhere;
}

.rh-pagina__botones {
  display: flex;
  flex-shrink: 0;
  flex-wrap: wrap;
  gap: 8px;
}

.rh-pagina__sin-ingreso {
  margin: -8px 0 16px;
  font-size: 0.85rem;
  color: var(--dg-texto-secundario);
}

.rh-pagina__saldo {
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

  .rh-pagina__cabecera {
    flex-direction: column;
    align-items: stretch;
  }

  .rh-pagina__botones > .q-btn {
    flex: 1 1 100%;
  }
}
</style>
