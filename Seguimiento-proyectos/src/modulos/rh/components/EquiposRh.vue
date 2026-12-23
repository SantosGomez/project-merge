<template>
  <section class="equipos" aria-label="Equipos">
    <q-input
      v-model="texto"
      dense
      outlined
      clearable
      label="Buscar persona o encargado"
      class="input-moderno equipos__buscar"
    >
      <template #prepend><q-icon name="search" aria-hidden="true" /></template>
    </q-input>

    <q-skeleton v-if="cargando" type="rect" height="160px" />

    <p v-else-if="vacio" class="equipos__vacio" role="status">
      No hay personas que coincidan con la búsqueda.
    </p>

    <template v-else>
      <q-card v-for="bloque in bloques" :key="bloque.clave" flat bordered class="equipos__tarjeta">
        <q-card-section class="equipos__cabecera">
          <h2 class="equipos__titulo">{{ bloque.titulo }}</h2>
          <p class="equipos__cuantas">{{ textoDeCuantas(bloque.personas.length) }}</p>
          <p v-if="bloque.aviso" class="equipos__aviso">
            <q-icon name="warning" size="18px" aria-hidden="true" />
            <span>{{ bloque.aviso }}</span>
          </p>
          <p v-if="bloque.nota" class="equipos__cuantas">{{ bloque.nota }}</p>
        </q-card-section>
        <q-list separator>
          <q-item v-for="persona in bloque.personas" :key="persona.id">
            <q-item-section class="equipos__persona">
              <q-item-label>{{ persona.nombre }}</q-item-label>
              <q-item-label caption>{{ persona.area ?? 'Sin área' }}</q-item-label>
            </q-item-section>
          </q-item>
        </q-list>
      </q-card>
    </template>
  </section>
</template>

<script setup>
import { computed, ref } from 'vue'

import { agruparEquipos, filtrarEquipos } from '../logica/encargado.js'

/* Ajustes de vacaciones · Equipos (rebanada 163): cada encargado con su gente. Solo lectura. */
const props = defineProps({
  /** De `GET /rh/vacaciones/empleados`. */
  empleados: { type: Array, required: true },
  cargando: { type: Boolean, default: false },
})

const texto = ref('')
const grupos = computed(() => filtrarEquipos(agruparEquipos(props.empleados), texto.value))

const bloques = computed(() => {
  const { equipos, sinEncargado, encargadasDeArea } = grupos.value
  const lista = equipos.map((e) => ({
    clave: e.id,
    titulo: e.nombre,
    personas: e.personas,
    aviso: e.conAcceso
      ? ''
      : 'No tiene acceso a Solicitud de Permisos: las solicitudes van directo a Recursos Humanos.',
  }))
  if (sinEncargado.length > 0) {
    lista.push({
      clave: 'sin',
      titulo: 'Sin encargado',
      personas: sinEncargado,
      aviso: 'Sus solicitudes van directo a Recursos Humanos.',
    })
  }
  if (encargadasDeArea.length > 0) {
    lista.push({
      clave: 'areas',
      titulo: 'Encargadas de área',
      personas: encargadasDeArea,
      nota: 'Sus solicitudes las aprueba un administrador.',
    })
  }
  return lista
})
const vacio = computed(() => bloques.value.length === 0)

const textoDeCuantas = (n) => (n === 1 ? '1 persona' : `${n} personas`)
</script>

<style scoped>
.equipos {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.equipos__buscar {
  max-width: 360px;
}

.equipos__vacio {
  margin: 0;
  color: var(--dg-texto-tenue);
}

.equipos__tarjeta {
  border-radius: 12px;
  min-width: 0;
}

.equipos__cabecera {
  padding-bottom: 8px;
}

.equipos__titulo {
  margin: 0;
  color: var(--dg-texto);
  font-size: 1.05rem;
  font-weight: 700;
  line-height: 1.3;
  overflow-wrap: anywhere;
}

.equipos__cuantas {
  margin: 2px 0 0;
  font-size: 0.85rem;
  color: var(--dg-texto-tenue);
}

.equipos__aviso {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 6px 0 0;
  font-weight: 600;
  color: var(--dg-aviso-texto);
}

.equipos__persona {
  min-width: 0;
  overflow-wrap: anywhere;
}
</style>
