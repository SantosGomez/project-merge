<template>
  <q-dialog
    v-model="dialogoAbierto"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    :transition-duration="220"
    aria-labelledby="cumplimiento-clientes-titulo"
  >
    <q-card class="cumplimiento-clientes">
      <q-card-section>
        <h2 id="cumplimiento-clientes-titulo" class="cumplimiento-clientes__titulo">
          {{ vencimiento.obligacion }}
        </h2>
        <p
          class="cumplimiento-clientes__vence"
          :class="{ 'cumplimiento-clientes__vence--vencido': vencimiento.vencido }"
        >
          {{ textoVence }}
        </p>
        <p class="cumplimiento-clientes__pendientes">{{ textoPendientes }}</p>
      </q-card-section>

      <q-card-section class="q-pt-none">
        <q-list
          bordered
          separator
          class="cumplimiento-clientes__lista"
          :class="{ 'cumplimiento-clientes__lista--apilada': apilada }"
          tabindex="0"
          aria-label="Clientes pendientes"
        >
          <q-item
            v-for="cliente in vencimiento.clientes"
            :key="cliente.id"
            class="cumplimiento-clientes__fila"
          >
            <q-item-section class="cumplimiento-clientes__cliente">
              <q-item-label class="cumplimiento-clientes__nombre">{{
                cliente.nombre
              }}</q-item-label>
              <q-item-label caption class="cumplimiento-clientes__dato">{{
                cliente.rfc ? `RFC ${cliente.rfc}` : 'Sin RFC registrado'
              }}</q-item-label>
            </q-item-section>
            <!-- El impuesto que no le falta se oculta pero conserva su lugar, para que cada uno quede en su columna. -->
            <q-item-section
              v-if="impuestosDeCliente(vencimiento, cliente).length > 0"
              side
              class="cumplimiento-clientes__impuestos"
            >
              <span class="sr-only">Falta:</span>
              <q-badge
                v-for="impuesto in impuestosDeCliente(vencimiento, cliente)"
                :key="impuesto.nombre"
                color="dg-neutro-fondo"
                text-color="dg-texto"
                class="cumplimiento-clientes__impuesto"
                :class="{ 'cumplimiento-clientes__impuesto--sin-falta': !impuesto.falta }"
                :label="impuesto.nombre"
              />
            </q-item-section>
          </q-item>
        </q-list>
      </q-card-section>

      <q-card-actions align="right" class="cumplimiento-clientes__acciones">
        <q-btn
          v-close-popup
          flat
          no-caps
          label="Cerrar"
          color="primary"
          class="control-touch boton-presionable"
        />
        <q-btn
          unelevated
          no-caps
          icon="receipt_long"
          label="Abrir Cumplimientos"
          color="primary"
          class="control-touch boton-presionable"
          :to="destino"
        />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { computed } from 'vue'

import { etiquetaDeMes, tituloDeDia } from '../utils/actividades.js'
import { destinoDeVencimiento, impuestosDeCliente } from '../utils/vencimientosEnCalendario.js'

/*
 * Clientes de un cumplimiento marcado en «Mi Calendario» (rebanada 179): nombre, RFC y, en la declaración mensual,
 * los impuestos que le faltan. Solo lectura; para trabajarlos se abre «Cumplimientos» en ese mes.
 */
const dialogoAbierto = defineModel({ type: Boolean, default: false })

const props = defineProps({
  /** Vencimiento de tipo `cumplimiento` (`vencimientosDeCumplimientos`). */
  vencimiento: { type: Object, required: true },
})

const destino = computed(() => destinoDeVencimiento(props.vencimiento))

// Con más de tres impuestos ya no caben en columnas: cada cliente muestra solo los que le faltan, en su propia línea.
const apilada = computed(() => {
  const [primero] = props.vencimiento.clientes
  return !!primero && impuestosDeCliente(props.vencimiento, primero).length > 3
})

const textoVence = computed(() => {
  const { vence, vencido } = props.vencimiento
  return `${vencido ? 'Venció' : 'Vence'} el ${tituloDeDia(vence).toLowerCase()}`
})

const textoPendientes = computed(() => {
  const { clientes, periodo } = props.vencimiento
  const cuantos =
    clientes.length === 1 ? '1 cliente pendiente' : `${clientes.length} clientes pendientes`
  return `${cuantos} de ${etiquetaDeMes(periodo).toLowerCase()}`
})
</script>

<style scoped>
.cumplimiento-clientes {
  width: 100%;
  max-width: 560px;
  min-width: 0;
}

.cumplimiento-clientes__titulo {
  margin: 0 0 6px;
  color: var(--dg-texto);
  font-size: 1.15rem;
  font-weight: 700;
  line-height: 1.25;
  overflow-wrap: anywhere;
}

.cumplimiento-clientes__vence {
  margin: 0 0 2px;
  color: var(--dg-texto);
  font-size: 1rem;
  font-weight: 600;
  line-height: 1.4;
}

.cumplimiento-clientes__vence--vencido {
  color: var(--dg-error);
}

.cumplimiento-clientes__pendientes {
  margin: 0;
  color: var(--dg-texto-secundario);
  font-size: 0.9rem;
  line-height: 1.45;
}

.cumplimiento-clientes__lista {
  max-height: min(420px, 50vh);
  overflow-y: auto;
  border-color: var(--dg-borde);
  border-radius: 8px;
}

.cumplimiento-clientes__lista:focus-visible {
  outline: 3px solid var(--dg-foco);
  outline-offset: 2px;
}

.cumplimiento-clientes__nombre {
  color: var(--dg-texto);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.cumplimiento-clientes__dato {
  color: var(--dg-texto-secundario);
  overflow-wrap: anywhere;
}

.cumplimiento-clientes__acciones {
  padding: 0 16px 16px;
}

.cumplimiento-clientes__impuestos {
  flex-direction: row;
  align-items: center;
  gap: 6px;
}

.cumplimiento-clientes__impuesto {
  padding: 4px 8px;
  font-size: 0.8rem;
  font-weight: 600;
}

.cumplimiento-clientes__impuesto--sin-falta {
  visibility: hidden;
}

/* Muchos impuestos (187): en cualquier ancho, en su propia línea y solo los que faltan. */
.cumplimiento-clientes__lista--apilada .cumplimiento-clientes__fila {
  flex-direction: column;
  gap: 6px;
}

.cumplimiento-clientes__lista--apilada .cumplimiento-clientes__impuestos {
  flex-wrap: wrap;
  justify-content: flex-start;
  padding-left: 0;
}

.cumplimiento-clientes__lista--apilada .cumplimiento-clientes__impuesto--sin-falta {
  display: none;
}

/* Celular: los impuestos bajan a su propia línea y ya no hay columnas que alinear. */
@media (max-width: 599px) {
  .cumplimiento-clientes__fila {
    flex-direction: column;
    gap: 6px;
  }

  .cumplimiento-clientes__impuestos {
    flex-wrap: wrap;
    justify-content: flex-start;
    padding-left: 0;
  }

  .cumplimiento-clientes__impuesto--sin-falta {
    display: none;
  }
}
</style>
