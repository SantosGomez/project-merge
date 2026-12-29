<template>
  <q-card flat bordered class="filtros-calendario" role="group" aria-label="Filtros del calendario">
    <q-card-section class="filtros-calendario__campos">
      <div role="group" aria-labelledby="filtros-calendario-tipos">
        <div id="filtros-calendario-tipos" class="filtros-calendario__titulo">Qué mostrar</div>
        <div class="filtros-calendario__tipos">
          <q-checkbox
            v-for="tipo in tipos"
            :key="tipo.valor"
            :model-value="!ocultos.includes(tipo.valor)"
            :label="tipo.etiqueta"
            class="filtros-calendario__tipo"
            @update:model-value="(ver) => cambiarTipo(tipo.valor, ver)"
          />
        </div>
      </div>

      <div class="filtros-calendario__cliente">
        <label for="filtros-calendario-cliente" class="filtros-calendario__titulo">Cliente</label>
        <SelectorClienteCartera
          :model-value="cliente?.id ?? null"
          :actual="cliente"
          input-id="filtros-calendario-cliente"
          placeholder="Todos los clientes"
          limpiable
          :permitir-alta="false"
          @elegido="(elegido) => (cliente = elegido)"
        />
      </div>

      <q-btn
        v-if="hayFiltros"
        flat
        no-caps
        icon="filter_alt_off"
        label="Quitar filtros"
        class="filtros-calendario__quitar control-touch boton-presionable boton-tonal"
        @click="emit('quitar')"
      />
    </q-card-section>
  </q-card>
</template>

<script setup>
import SelectorClienteCartera from './SelectorClienteCartera.vue'

/*
 * Panel «Filtros» de «Mi Calendario» (rebanada 185). Solo edita qué tipos se ocultan y el cliente elegido; la página
 * filtra y recuerda. En computadora va bajo la cabecera y en celular dentro de «Opciones de la vista».
 */
defineProps({
  /** Tipos que esta persona puede ver en esta vista, `{ valor, etiqueta }`. */
  tipos: { type: Array, required: true },
  hayFiltros: { type: Boolean, default: false },
})
const ocultos = defineModel('ocultos', { type: Array, required: true })
const cliente = defineModel('cliente', { type: Object, default: null })
const emit = defineEmits(['quitar'])

const cambiarTipo = (valor, ver) => {
  const demas = ocultos.value.filter((oculto) => oculto !== valor)
  ocultos.value = ver ? demas : [...demas, valor]
}
</script>

<style scoped>
.filtros-calendario {
  border-color: var(--dg-borde);
  border-radius: 12px;
}

.filtros-calendario__campos {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 12px 32px;
}

.filtros-calendario__titulo {
  display: block;
  margin-bottom: 4px;
  color: var(--dg-texto);
  font-size: 0.9rem;
  font-weight: 600;
}

.filtros-calendario__tipos {
  display: flex;
  flex-wrap: wrap;
  gap: 0 16px;
}

.filtros-calendario__tipo {
  min-height: 44px;
  margin-left: -8px;
}

.filtros-calendario__cliente {
  flex: 1 1 260px;
  min-width: 0;
  max-width: 440px;
}

.filtros-calendario__quitar {
  align-self: center;
}

@media (max-width: 599px) {
  .filtros-calendario__cliente {
    flex-basis: 100%;
    max-width: none;
  }
}
</style>
