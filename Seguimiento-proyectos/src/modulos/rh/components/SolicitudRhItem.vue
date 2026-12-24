<template>
  <q-card flat bordered class="solicitud-rh" :aria-label="etiquetaAccesible">
    <q-card-section class="solicitud-rh__cabecera">
      <div class="solicitud-rh__titulo">
        <p v-if="mostrarSolicitante" class="solicitud-rh__nombre">
          {{ solicitud.nombre_solicitante }}
        </p>
        <p class="solicitud-rh__tipo">{{ textoDelTipo }}</p>
        <p class="solicitud-rh__periodo">
          <q-icon name="event" size="18px" aria-hidden="true" />
          <span>{{ resumenDePeriodo(solicitud) }}</span>
        </p>
        <p v-if="!esVacaciones" class="solicitud-rh__horas">
          <q-icon name="schedule" size="18px" aria-hidden="true" />
          <span>{{ resumenDeHoras(solicitud) }}{{ duracion ? ` (${duracion})` : '' }}</span>
        </p>
      </div>
      <q-chip
        square
        dense
        :label="etiquetaEstadoSolicitud(solicitud.estado)"
        :class="['solicitud-rh__estado', CLASE_DE_ESTADO[solicitud.estado]]"
      />
    </q-card-section>

    <q-card-section class="solicitud-rh__cuerpo">
      <template v-if="motivoElegido">
        <p class="solicitud-rh__etiqueta">Motivo</p>
        <p class="solicitud-rh__texto">{{ motivoElegido }}</p>
      </template>
      <template v-if="solicitud.motivo">
        <p class="solicitud-rh__etiqueta">{{ esVacaciones ? 'Motivo' : 'Descripción' }}</p>
        <p class="solicitud-rh__texto">{{ solicitud.motivo }}</p>
      </template>
      <template v-if="reposicion">
        <p class="solicitud-rh__etiqueta">Reposición de horas</p>
        <p class="solicitud-rh__texto">{{ reposicion }}</p>
        <template v-if="confirmacion">
          <CasillaReposicion
            v-if="confirmaReposicion"
            :solicitud-id="solicitud.id"
            :cumplida="confirmacion.cumplida"
            :disponible="confirmacion.disponible"
            @cambio="emit('cambio')"
          />
          <p class="solicitud-rh__confirmacion">{{ confirmacion.texto }}</p>
        </template>
      </template>
      <template v-if="solicitud.estado === 'rechazada' && solicitud.motivo_rechazo">
        <p class="solicitud-rh__etiqueta">Motivo del rechazo</p>
        <p class="solicitud-rh__texto solicitud-rh__texto--rechazo">
          {{ solicitud.motivo_rechazo }}
        </p>
      </template>
      <p v-if="vistoBueno" class="solicitud-rh__resolucion">{{ vistoBueno }}</p>
      <p v-if="espera" class="solicitud-rh__espera">
        <q-icon name="hourglass_top" size="18px" aria-hidden="true" />
        <span>{{ espera }}</span>
      </p>
      <p v-if="resolucion" class="solicitud-rh__resolucion">{{ resolucion }}</p>
    </q-card-section>

    <q-card-actions v-if="$slots.acciones || conPase" class="solicitud-rh__acciones">
      <PaseSalidaImprimir v-if="conPase" :solicitud="solicitud" />
      <slot name="acciones" />
    </q-card-actions>
  </q-card>
</template>

<script setup>
import { computed } from 'vue'

import {
  CLASE_DE_ESTADO,
  confirmacionDeReposicion,
  etiquetaDeMotivo,
  etiquetaEstadoSolicitud,
  resumenDeHoras,
  resumenDePeriodo,
  resumenDeReposicion,
  textoDeDuracion,
  textoDeResolucion,
} from '../logica/solicitudes.js'
import { textoDeEspera, textoDeVistoBueno } from '../logica/encargado.js'
import { puedeDescargarPase } from '../logica/pase.js'
import CasillaReposicion from './CasillaReposicion.vue'
import PaseSalidaImprimir from './PaseSalidaImprimir.vue'
import { etiquetaTipoSolicitud, textoDiasHabiles } from '../logica/vacaciones.js'

/*
 * Una solicitud de permiso o de vacaciones: fechas, horario, motivo, descripción, reposición y estado (texto visible en la etiqueta). Con
 * `mostrarSolicitante` también dice de quién es (pantalla de Aprobaciones). Dice a quién espera y quién dio el
 * visto bueno, y si se repusieron las horas (con `confirmaReposicion`, con su casilla); en los permisos aprobados ofrece «Ver pase». Los demás botones van en la ranura `acciones`.
 */
const props = defineProps({
  /** Solicitud como la devuelve la API. */
  solicitud: { type: Object, required: true },
  /** Muestra el nombre de quien la pidió. */
  mostrarSolicitante: { type: Boolean, default: false },
  /** Muestra la casilla «Sí repuso las horas». */
  confirmaReposicion: { type: Boolean, default: false },
  /** Oculta «Ver pase» a quien no puede abrirlo. */
  sinPase: { type: Boolean, default: false },
})
const emit = defineEmits(['cambio'])

const resolucion = computed(() => textoDeResolucion(props.solicitud))
const vistoBueno = computed(() => textoDeVistoBueno(props.solicitud))
const espera = computed(() => textoDeEspera(props.solicitud))
const conPase = computed(() => !props.sinPase && puedeDescargarPase(props.solicitud))
const esVacaciones = computed(() => props.solicitud.tipo === 'vacaciones')
const motivoElegido = computed(() => etiquetaDeMotivo(props.solicitud.tipo_motivo))
const duracion = computed(() =>
  textoDeDuracion(props.solicitud.hora_inicio, props.solicitud.hora_fin),
)
const reposicion = computed(() => resumenDeReposicion(props.solicitud))
const confirmacion = computed(() => confirmacionDeReposicion(props.solicitud))
// «Vacaciones · 5 días hábiles» o «Permiso».
const textoDelTipo = computed(() => {
  const tipo = etiquetaTipoSolicitud(props.solicitud.tipo)
  return esVacaciones.value
    ? `${tipo} · ${textoDiasHabiles(props.solicitud.dias_habiles ?? 0)}`
    : tipo
})

const etiquetaAccesible = computed(() => {
  const s = props.solicitud
  const de = props.mostrarSolicitante ? ` de ${s.nombre_solicitante}` : ''
  const queEs = esVacaciones.value ? 'Solicitud de vacaciones' : 'Solicitud de permiso'
  return `${queEs}${de}, ${resumenDePeriodo(s)}, ${etiquetaEstadoSolicitud(s.estado)}`
})
</script>

<style scoped lang="scss">
.solicitud-rh {
  border-radius: 12px;
  min-width: 0;
}

.solicitud-rh__cabecera {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  min-width: 0;
}

.solicitud-rh__titulo {
  min-width: 0;
}

.solicitud-rh__titulo p {
  margin: 0;
}

.solicitud-rh__nombre {
  font-size: 1rem;
  font-weight: 700;
  color: var(--dg-texto);
  overflow-wrap: anywhere;
}

.solicitud-rh__tipo {
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--dg-texto-tenue);
}

.solicitud-rh__periodo,
.solicitud-rh__horas {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--dg-texto-secundario);
  font-size: 0.95rem;
}

.solicitud-rh__periodo {
  font-weight: 600;
  color: var(--dg-texto);
}

.solicitud-rh__estado {
  flex: none;
  margin: 0;
  font-weight: 600;
  border: 1px solid transparent;
}

.solicitud-estado--pendiente {
  background: var(--dg-aviso-fondo);
  color: var(--dg-aviso-texto);
  border-color: var(--dg-aviso-borde);
}

.solicitud-estado--aprobada {
  background: var(--dg-exito-fondo);
  color: var(--dg-exito);
  border-color: var(--dg-exito-borde);
}

.solicitud-estado--rechazada {
  background: var(--dg-error-fondo);
  color: var(--dg-error-oscuro);
  border-color: var(--dg-prioridad-alta-borde);
}

.solicitud-estado--cancelada {
  background: var(--dg-neutro-fondo);
  color: var(--dg-texto-secundario);
  border-color: var(--dg-neutro-borde);
}

.solicitud-rh__cuerpo {
  padding-top: 0;
  border-top: 0;
}

.solicitud-rh__etiqueta {
  margin: 8px 0 2px;
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--dg-texto-tenue);
}

.solicitud-rh__texto {
  margin: 0;
  color: var(--dg-texto);
  white-space: pre-line;
  overflow-wrap: anywhere;
}

.solicitud-rh__confirmacion {
  margin: 2px 0 0;
  font-size: 0.85rem;
  color: var(--dg-texto-secundario);
  overflow-wrap: anywhere;
}

.solicitud-rh__texto--rechazo {
  color: var(--dg-error-oscuro);
}

.solicitud-rh__resolucion {
  margin: 10px 0 0;
  font-size: 0.85rem;
  color: var(--dg-texto-tenue);
  overflow-wrap: anywhere;
}

.solicitud-rh__espera {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 10px 0 0;
  font-weight: 600;
  color: var(--dg-texto-secundario);
  overflow-wrap: anywhere;
}

.solicitud-rh__acciones {
  padding: 0 16px 12px;
  gap: 8px;
  flex-wrap: wrap;
}

@media (max-width: 599px) {
  .solicitud-rh__cabecera {
    flex-direction: column-reverse;
    align-items: flex-start;
  }
}
</style>
