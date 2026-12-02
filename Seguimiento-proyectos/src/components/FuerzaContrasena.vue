<template>
  <div class="fuerza-contrasena">
    <div class="fuerza-contrasena__cabecera">
      <span class="fuerza-contrasena__titulo">Fuerza de la contraseña:</span>
      <span
        :class="['fuerza-contrasena__nivel', `text-${datos.color}`]"
        aria-live="polite"
        role="status"
      >
        {{ datos.etiqueta }}
      </span>
    </div>
    <q-linear-progress
      :value="datos.valor"
      :color="datos.color"
      track-color="dg-borde"
      rounded
      size="8px"
      aria-hidden="true"
      class="fuerza-contrasena__barra"
    />
    <q-list dense class="fuerza-contrasena__requisitos" aria-label="Requisitos de la contraseña">
      <q-item
        v-for="requisito in fuerza.requisitos"
        :key="requisito.clave"
        dense
        class="fuerza-contrasena__item"
      >
        <q-item-section avatar class="fuerza-contrasena__icono">
          <q-icon
            :name="requisito.cumplido ? 'check_circle' : 'radio_button_unchecked'"
            :color="requisito.cumplido ? 'dg-exito' : 'dg-texto-tenue'"
            size="18px"
            aria-hidden="true"
          />
        </q-item-section>
        <q-item-section>
          <q-item-label :class="requisito.cumplido ? 'text-dg-exito' : 'text-dg-texto-secundario'">
            {{ requisito.texto }}
            <span class="sr-only">{{ requisito.cumplido ? ': cumplido' : ': pendiente' }}</span>
          </q-item-label>
        </q-item-section>
      </q-item>
    </q-list>
  </div>
</template>

<script setup>
import { computed } from 'vue'

import { evaluarFuerzaContrasena } from '../utils/fuerzaContrasena.js'

const props = defineProps({
  /** Contraseña nueva que se está escribiendo. */
  password: { type: String, default: '' },
})

/** Etiqueta, color de la paleta y avance de la barra de cada nivel. */
const NIVELES = {
  debil: { etiqueta: 'Débil', color: 'dg-error', valor: 0.33 },
  moderada: { etiqueta: 'Moderada', color: 'dg-importante-texto', valor: 0.66 },
  fuerte: { etiqueta: 'Fuerte', color: 'dg-exito', valor: 1 },
}

const fuerza = computed(() => evaluarFuerzaContrasena(props.password))
const datos = computed(() => NIVELES[fuerza.value.nivel])
</script>

<style scoped>
.fuerza-contrasena {
  margin-top: 8px;
}
.fuerza-contrasena__cabecera {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 8px;
  align-items: baseline;
  margin-bottom: 4px;
  font-size: 13px;
}
.fuerza-contrasena__titulo {
  color: var(--dg-texto-secundario);
}
.fuerza-contrasena__nivel {
  font-weight: 700;
}
.fuerza-contrasena__requisitos {
  margin-top: 4px;
}
.fuerza-contrasena__item {
  min-height: 24px;
  padding: 0;
  font-size: 13px;
}
.fuerza-contrasena__icono {
  min-width: 26px;
  padding-right: 6px;
}
</style>
