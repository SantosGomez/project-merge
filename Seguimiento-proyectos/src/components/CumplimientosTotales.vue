<template>
  <section class="cumplimientos-totales" aria-labelledby="cumplimientos-totales-titulo">
    <h2 id="cumplimientos-totales-titulo" class="sr-only">Totales de obligaciones del mes</h2>

    <!-- Esqueleto con la forma de las tarjetas mientras llegan las cifras. -->
    <div v-if="!totales" class="cumplimientos-totales__lista" role="status">
      <q-skeleton
        v-for="n in 5"
        :key="n"
        type="rect"
        height="96px"
        class="cumplimientos-totales__esqueleto"
      />
      <span class="sr-only">Cargando los totales…</span>
    </div>

    <q-list v-else tag="ul" class="cumplimientos-totales__lista">
      <q-card
        v-for="tarjeta in tarjetas"
        :key="tarjeta.clave"
        flat
        tag="li"
        class="total-tarjeta"
        :class="[
          // En cero no hay nada que atender: sin color, para que resalte lo que sí.
          tarjeta.valor > 0 ? `total-tarjeta--${tarjeta.clave}` : '',
          {
            'total-tarjeta--clicable boton-presionable': tarjeta.filtra,
            'total-tarjeta--activa': tarjeta.filtra && activa === tarjeta.clave,
          },
        ]"
      >
        <!-- Solo «Vencidos» y «Vencen pronto» filtran la lista: son botones; el resto es solo lectura. -->
        <q-card-section
          class="total-tarjeta__cuerpo"
          :tabindex="tarjeta.filtra ? 0 : undefined"
          :role="tarjeta.filtra ? 'button' : undefined"
          :aria-pressed="tarjeta.filtra ? String(activa === tarjeta.clave) : undefined"
          :aria-label="
            tarjeta.filtra
              ? `${tarjeta.titulo}: ${tarjeta.valor}. ${activa === tarjeta.clave ? 'Quitar el filtro' : 'Mostrar solo esos clientes'}`
              : undefined
          "
          @click="tarjeta.filtra && emit('seleccionar', tarjeta.clave)"
          @keydown.enter.prevent="tarjeta.filtra && emit('seleccionar', tarjeta.clave)"
          @keydown.space.prevent="tarjeta.filtra && emit('seleccionar', tarjeta.clave)"
        >
          <div class="total-tarjeta__cabecera">
            <q-avatar size="32px" class="total-tarjeta__icono" aria-hidden="true">
              <q-icon :name="tarjeta.icono" size="20px" />
            </q-avatar>
            <p class="total-tarjeta__titulo">{{ tarjeta.titulo }}</p>
          </div>
          <p class="total-tarjeta__valor">{{ tarjeta.valor }}</p>
          <p class="total-tarjeta__detalle">{{ tarjeta.detalle }}</p>
        </q-card-section>
      </q-card>
    </q-list>
  </section>
</template>

<script setup>
import { computed } from 'vue'

import { tarjetasDeTotales } from '../utils/semaforoCumplimiento.js'

/*
 * Tarjetas de cifras del tablero de cumplimientos (rebanada 104c), solo para quien ve todos los clientes.
 * Cuentan obligaciones (celdas) del mes, no clientes. «Vencidos» y «Vencen pronto» emiten `seleccionar` con su
 * clave para filtrar la lista; volver a pulsar la activa la suelta (lo decide la página).
 */
const props = defineProps({
  /** Totales de la API (`vencidos`, `porVencer`, `sinFecha`, `pendientes`, `cumplidos`), o null mientras cargan. */
  totales: { type: Object, default: null },
  /** Clave de la tarjeta que filtra la lista ahora (`vencido` o `vence-pronto`), o null. */
  activa: { type: String, default: null },
})

const emit = defineEmits(['seleccionar'])

const tarjetas = computed(() => tarjetasDeTotales(props.totales))
</script>

<style scoped>
.cumplimientos-totales {
  margin-bottom: 12px;
}

.cumplimientos-totales__lista {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.cumplimientos-totales__esqueleto {
  border-radius: 12px;
}

.total-tarjeta {
  --total-color: var(--dg-neutro-borde);
  --total-texto: var(--dg-texto);
  --total-fondo: var(--dg-fondo-panel);
  min-width: 0;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--dg-borde);
  border-left: 4px solid var(--total-color);
  border-radius: 12px;
  background: var(--total-fondo);
}

.total-tarjeta--vencido {
  --total-color: var(--dg-error);
  --total-texto: var(--dg-error);
  --total-fondo: var(--dg-error-fondo-suave);
}

.total-tarjeta--vence-pronto {
  --total-color: var(--dg-vence-pronto);
  --total-texto: var(--dg-aviso-texto);
  --total-fondo: var(--dg-vence-pronto-fondo);
}

.total-tarjeta--pendiente {
  --total-color: var(--dg-info-borde);
  --total-texto: var(--dg-info-texto);
}

.total-tarjeta--cumplido {
  --total-color: var(--dg-exito-borde);
  --total-texto: var(--dg-exito-oscuro);
}

.total-tarjeta__cuerpo {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1;
  padding: 12px 14px;
}

.total-tarjeta__cuerpo:focus-visible {
  outline: 3px solid var(--dg-foco);
  outline-offset: 2px;
}

.total-tarjeta__cabecera {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.total-tarjeta__icono {
  flex: none;
  background: var(--dg-superficie);
  color: var(--total-texto);
}

.total-tarjeta__titulo {
  margin: 0;
  color: var(--total-texto);
  font-size: 0.9rem;
  font-weight: 700;
  line-height: 1.2;
  overflow-wrap: break-word;
}

.total-tarjeta__valor {
  margin: 0;
  color: var(--total-texto);
  font-size: 2rem;
  font-weight: 700;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
}

.total-tarjeta__detalle {
  margin: 0;
  color: var(--dg-texto-secundario);
  font-size: 0.8125rem;
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.total-tarjeta--clicable {
  cursor: pointer;
  transition:
    box-shadow 160ms var(--dg-curva-salida),
    transform 120ms var(--dg-curva-salida);
}

/* Solo con ratón: en táctil el hover se queda pegado. */
@media (hover: hover) and (pointer: fine) {
  .total-tarjeta--clicable:hover {
    box-shadow: 0 0 0 2px var(--dg-borde-fuerte);
  }
}

.total-tarjeta--activa {
  box-shadow: 0 0 0 2px var(--total-color);
}
</style>
