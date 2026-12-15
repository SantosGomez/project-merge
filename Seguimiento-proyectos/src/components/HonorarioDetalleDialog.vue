<template>
  <q-dialog
    v-model="dialogoAbierto"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    :transition-duration="220"
    aria-labelledby="honorario-detalle-titulo"
  >
    <q-card v-if="honorario" class="honorario-detalle">
      <q-card-section class="honorario-detalle__cabecera">
        <div class="honorario-detalle__cabecera-fila">
          <span class="honorario-detalle__icono" aria-hidden="true">
            <q-icon name="visibility" size="18px" />
          </span>
          <div class="honorario-detalle__cabecera-texto">
            <h2 id="honorario-detalle-titulo" class="honorario-detalle__titulo">
              {{ clienteDeFila(honorario) }}
            </h2>
            <p class="honorario-detalle__concepto">{{ honorario.concepto }}</p>
            <div class="honorario-detalle__chips">
              <q-chip
                dense
                square
                :icon="chipDeCobro(honorario).icon"
                :color="chipDeCobro(honorario).color"
                :text-color="chipDeCobro(honorario).textColor"
              >
                {{ chipDeCobro(honorario).etiqueta }}
              </q-chip>
              <q-chip
                dense
                square
                :icon="honorario.factura ? 'receipt_long' : 'block'"
                :color="honorario.factura ? 'dg-info-fondo' : 'dg-neutro-fondo'"
                :text-color="honorario.factura ? 'dg-info-texto' : 'dg-texto-secundario'"
              >
                {{ etiquetaFactura(honorario.factura) }}
              </q-chip>
            </div>
          </div>
          <q-btn
            flat
            round
            dense
            icon="close"
            aria-label="Cerrar el detalle del honorario"
            class="honorario-detalle__equis control-touch boton-presionable"
            @click="cerrar"
          >
          </q-btn>
        </div>
      </q-card-section>

      <q-separator />

      <q-card-section class="honorario-detalle__cuerpo">
        <section class="honorario-detalle__seccion">
          <h3 class="honorario-detalle__seccion-titulo">Datos</h3>
          <div class="honorario-detalle__campo">
            <div class="honorario-detalle__etiqueta">
              <q-icon name="calendar_month" size="16px" aria-hidden="true" />
              <span>Periodo</span>
            </div>
            <div class="honorario-detalle__valor">
              {{ mesDePeriodo(honorario.periodo.slice(0, 7)) }}
            </div>
          </div>
          <div class="honorario-detalle__campo">
            <div class="honorario-detalle__etiqueta">
              <q-icon name="person" size="16px" aria-hidden="true" />
              <span>Encargado</span>
            </div>
            <div class="honorario-detalle__valor">
              {{ encargadoDeFila(honorario, session.id) }}
            </div>
          </div>
          <div v-if="honorario.caso_id" class="honorario-detalle__campo">
            <div class="honorario-detalle__etiqueta">
              <q-icon name="link" size="16px" aria-hidden="true" />
              <span>Caso</span>
            </div>
            <div class="honorario-detalle__valor">{{ honorario.caso_descripcion }}</div>
          </div>
          <div class="honorario-detalle__campo">
            <div class="honorario-detalle__etiqueta">
              <q-icon name="event" size="16px" aria-hidden="true" />
              <span>Fecha de inicio</span>
            </div>
            <div class="honorario-detalle__valor">{{ fechaDeTrabajo(honorario.fecha_inicio) }}</div>
          </div>
          <div class="honorario-detalle__campo">
            <div class="honorario-detalle__etiqueta">
              <q-icon name="event_available" size="16px" aria-hidden="true" />
              <span>Fecha final</span>
            </div>
            <div class="honorario-detalle__valor">{{ fechaDeTrabajo(honorario.fecha_fin) }}</div>
          </div>
        </section>

        <q-separator class="honorario-detalle__separador" />

        <section class="honorario-detalle__seccion">
          <h3 class="honorario-detalle__seccion-titulo">Honorario</h3>
          <div class="honorario-detalle__campo">
            <div class="honorario-detalle__etiqueta">
              <q-icon name="payments" size="16px" aria-hidden="true" />
              <span>Honorario total + IVA</span>
            </div>
            <div class="honorario-detalle__valor honorario-detalle__valor--fuerte">
              {{ formatearMonto(honorario.honorarios_total) }}
            </div>
          </div>
          <div v-for="parte in reparto" :key="parte.etiqueta" class="honorario-detalle__campo">
            <div class="honorario-detalle__etiqueta">
              <q-icon :name="parte.icono" size="16px" aria-hidden="true" />
              <span>{{ parte.etiqueta }}</span>
            </div>
            <div class="honorario-detalle__valor">
              {{ parte.porcentaje }}
              <span class="honorario-detalle__secundario">{{ parte.monto }}</span>
            </div>
          </div>
          <div v-if="sinAsignar" class="honorario-detalle__campo">
            <div class="honorario-detalle__etiqueta">
              <q-icon name="pie_chart" size="16px" aria-hidden="true" />
              <span>Sin asignar</span>
            </div>
            <div class="honorario-detalle__valor">
              {{ sinAsignar.porcentaje }}
              <span class="honorario-detalle__secundario">{{
                formatearMonto(sinAsignar.monto)
              }}</span>
            </div>
          </div>
        </section>

        <q-separator class="honorario-detalle__separador" />

        <section class="honorario-detalle__seccion">
          <h3 class="honorario-detalle__seccion-titulo">Tiempo de trabajo</h3>
          <div class="honorario-detalle__campo">
            <div class="honorario-detalle__etiqueta">
              <q-icon name="timer" size="16px" aria-hidden="true" />
              <span>Tiempo</span>
            </div>
            <div
              class="honorario-detalle__valor"
              :class="{ 'honorario-detalle__vacio': !hayTiempo }"
            >
              {{ hayTiempo ? formatearTiempo(honorario.minutos_trabajo) : 'Sin tiempo registrado' }}
            </div>
          </div>
        </section>

        <q-separator class="honorario-detalle__separador" />

        <section class="honorario-detalle__seccion">
          <h3 class="honorario-detalle__seccion-titulo">Cobros</h3>
          <div class="honorario-detalle__campo">
            <div class="honorario-detalle__etiqueta">
              <q-icon name="splitscreen" size="16px" aria-hidden="true" />
              <span>Cobros pactados</span>
            </div>
            <div class="honorario-detalle__valor">
              {{ cobrosPactados === 1 ? '1 cobro' : `${cobrosPactados} cobros` }}
            </div>
          </div>
          <div class="honorario-detalle__campo">
            <div class="honorario-detalle__etiqueta">
              <q-icon name="check_circle" size="16px" aria-hidden="true" />
              <span>Cobrado</span>
            </div>
            <div class="honorario-detalle__valor">
              {{ formatearMonto(centavosAMonto(cobrado)) }}
            </div>
          </div>
          <div class="honorario-detalle__campo">
            <div class="honorario-detalle__etiqueta">
              <q-icon name="schedule" size="16px" aria-hidden="true" />
              <span>Falta por cobrar</span>
            </div>
            <div class="honorario-detalle__valor">{{ formatearMonto(centavosAMonto(falta)) }}</div>
          </div>
          <ul v-if="cobrosRegistrados.length > 0" class="honorario-detalle__cobros">
            <li v-for="espacio in cobrosRegistrados" :key="espacio.numero">
              <q-icon name="receipt" size="16px" aria-hidden="true" />
              <span
                >Cobro {{ espacio.numero }} de {{ cobrosPactados }} ·
                {{ formatearMonto(espacio.monto) }} · {{ fechaDeTrabajo(espacio.fecha) }}</span
              >
            </li>
          </ul>
          <p v-else class="honorario-detalle__vacio honorario-detalle__sin-cobros">
            Todavía no hay cobros
          </p>
        </section>

        <q-separator class="honorario-detalle__separador" />

        <section class="honorario-detalle__seccion">
          <h3 class="honorario-detalle__seccion-titulo">Comentarios</h3>
          <div
            class="honorario-detalle__comentarios"
            :class="{ 'honorario-detalle__vacio': !honorario.comentarios }"
          >
            {{ honorario.comentarios || 'Sin comentarios' }}
          </div>
        </section>
      </q-card-section>

      <q-separator />

      <q-card-actions align="right" class="honorario-detalle__acciones">
        <q-btn
          v-if="admiteGestionarCobros(session)"
          flat
          no-caps
          icon="check_circle"
          :label="etiquetaAccionDeCobro(honorario)"
          class="accion-tonal accion-tonal--exito control-touch boton-presionable"
          @click="emit('cobrar', honorario)"
        >
        </q-btn>
        <q-btn
          flat
          no-caps
          icon="edit"
          label="Editar"
          class="accion-tonal accion-tonal--info control-touch boton-presionable"
          @click="emit('editar', honorario)"
        >
        </q-btn>
        <q-btn
          v-close-popup
          autofocus
          flat
          no-caps
          label="Cerrar"
          class="boton-tonal control-touch boton-presionable"
        >
        </q-btn>
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { computed } from 'vue'

import { useSessionStore } from '../stores/session.js'
import {
  admiteGestionarCobros,
  cantidadDeCobros,
  centavosAMonto,
  chipDeCobro,
  clienteDeFila,
  cobradoDeFila,
  encargadoDeFila,
  espaciosDeCobro,
  etiquetaAccionDeCobro,
  etiquetaFactura,
  fechaDeTrabajo,
  formatearMonto,
  formatearPorcentaje,
  formatearTiempo,
  mesDePeriodo,
  saldoDeFila,
  sinAsignarDeFila,
} from '../utils/honorarios.js'

/*
 * Ficha de solo lectura de un honorario (rebanada 115). Se abre con «Ver detalle» desde la tabla o las tarjetas.
 * No tiene campos ni guarda nada: se alimenta de la fila que ya trae la lista. «Editar» y «Cobros» avisan a la página,
 * que cierra la ficha y abre su diálogo.
 */
const props = defineProps({
  /** Fila de la lista de honorarios (con `cobros`, `pct_*` y `participacion_*`). */
  honorario: { type: Object, default: null },
})

const emit = defineEmits(['editar', 'cobrar'])

const session = useSessionStore()
const dialogoAbierto = defineModel({ type: Boolean, default: false })

const cerrar = () => {
  dialogoAbierto.value = false
}

const REPARTO = [
  { etiqueta: 'Encargado', icono: 'person', campo: 'encargado' },
  { etiqueta: 'Equipo', icono: 'groups', campo: 'equipo' },
  { etiqueta: 'Alex', icono: 'star', campo: 'alex' },
  { etiqueta: 'Otros', icono: 'more_horiz', campo: 'otros' },
]

const reparto = computed(() =>
  REPARTO.map(({ etiqueta, icono, campo }) => ({
    etiqueta,
    icono,
    monto: formatearMonto(props.honorario[`participacion_${campo}`]),
    porcentaje: formatearPorcentaje(props.honorario[`pct_${campo}`]),
  })),
)
const sinAsignar = computed(() => sinAsignarDeFila(props.honorario))

const hayTiempo = computed(
  () => Number.isInteger(props.honorario.minutos_trabajo) && props.honorario.minutos_trabajo > 0,
)

const cobrosPactados = computed(() => cantidadDeCobros(props.honorario))
const cobrado = computed(() => cobradoDeFila(props.honorario))
const falta = computed(() => saldoDeFila(props.honorario))
const cobrosRegistrados = computed(() =>
  espaciosDeCobro(props.honorario).filter((espacio) => espacio.registrado),
)
</script>

<style scoped>
.honorario-detalle {
  width: min(800px, calc(100vw - 32px));
  max-height: 85vh;
  max-width: none !important;
  min-width: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border-radius: 12px;
}

.honorario-detalle__cabecera {
  padding: 20px 24px 12px;
}

.honorario-detalle__cabecera-fila {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  min-width: 0;
}

.honorario-detalle__icono {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: var(--dg-fondo-seleccion);
  color: var(--dg-acento);
}

.honorario-detalle__cabecera-texto {
  flex: 1 1 auto;
  min-width: 0;
}

.honorario-detalle__equis {
  flex-shrink: 0;
}

.honorario-detalle__titulo {
  margin: 0;
  color: var(--dg-texto);
  font-size: 1.15rem;
  line-height: 1.25;
  overflow-wrap: anywhere;
}

.honorario-detalle__concepto {
  margin: 4px 0 0;
  color: var(--dg-texto-secundario);
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.honorario-detalle__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 8px;
}

.honorario-detalle__chips :deep(.q-chip) {
  margin: 0;
}

.honorario-detalle__cuerpo {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
  padding: 12px 24px 16px;
  scrollbar-width: thin;
  scrollbar-color: var(--dg-borde-fuerte) transparent;
}

.honorario-detalle__separador {
  margin: 16px 0;
  background: var(--dg-borde);
}

.honorario-detalle__seccion-titulo {
  margin: 0 0 8px;
  color: var(--dg-texto-tenue);
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.honorario-detalle__campo {
  display: grid;
  grid-template-columns: 200px minmax(0, 1fr);
  gap: 4px 12px;
  align-items: baseline;
  min-width: 0;
  padding: 3px 0;
}

.honorario-detalle__etiqueta {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  color: var(--dg-texto-tenue);
  font-size: 0.85rem;
  font-weight: 600;
  line-height: 1.4;
}

.honorario-detalle__valor {
  min-width: 0;
  color: var(--dg-texto);
  font-size: 0.95rem;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.honorario-detalle__valor--fuerte {
  font-weight: 700;
}

.honorario-detalle__secundario {
  margin-left: 6px;
  color: var(--dg-texto-tenue);
  font-size: 0.8125rem;
}

.honorario-detalle__vacio {
  color: var(--dg-texto-tenue);
  font-style: italic;
}

.honorario-detalle__cobros {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 8px 0 0;
  padding: 8px 10px;
  list-style: none;
  border: 1px solid var(--dg-borde);
  border-radius: 8px;
  background: var(--dg-fondo-suave);
}

.honorario-detalle__cobros li {
  display: flex;
  align-items: baseline;
  gap: 6px;
  min-width: 0;
  color: var(--dg-texto);
  font-size: 0.9rem;
  overflow-wrap: anywhere;
}

.honorario-detalle__sin-cobros {
  margin: 8px 0 0;
}

/* Comentarios completos: se parten en varias líneas y, si son largos, hacen scroll dentro de su caja. */
.honorario-detalle__comentarios {
  max-height: 160px;
  padding: 8px 10px;
  overflow-y: auto;
  border: 1px solid var(--dg-borde);
  border-radius: 8px;
  background: var(--dg-fondo-suave);
  color: var(--dg-texto);
  font-size: 0.95rem;
  line-height: 1.5;
  overflow-wrap: anywhere;
  white-space: pre-line;
  scrollbar-width: thin;
  scrollbar-color: var(--dg-borde-fuerte) transparent;
}

.honorario-detalle__acciones {
  flex-wrap: wrap;
  gap: 4px;
  padding: 8px 24px 16px;
}

@media (max-width: 599px) {
  .honorario-detalle__cabecera {
    padding: 16px 16px 8px;
  }
  .honorario-detalle__cuerpo {
    padding: 8px 16px 12px;
  }
  .honorario-detalle__acciones {
    padding: 8px 16px 12px;
  }
  .honorario-detalle__campo {
    grid-template-columns: minmax(110px, 140px) minmax(0, 1fr);
  }
}
</style>
