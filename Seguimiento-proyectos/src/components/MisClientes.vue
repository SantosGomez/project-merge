<template>
  <q-card flat bordered class="mis-clientes" aria-labelledby="mis-clientes-titulo">
    <q-card-section class="mis-clientes__cabecera">
      <div class="mis-clientes__texto">
        <h2 id="mis-clientes-titulo" class="mis-clientes__titulo">Mis clientes</h2>
        <p class="mis-clientes__ayuda">
          Para agregar o quitar clientes de tu cartera, usa Mi perfil. Los datos de un cliente los
          cambia administración.
        </p>
      </div>
      <q-btn
        outline
        no-caps
        color="primary"
        icon="person"
        label="Ir a Mi perfil"
        to="/perfil"
        class="control-touch boton-presionable"
      >
        <q-tooltip>Abre Mi perfil para vincular o quitar clientes de tu cartera.</q-tooltip>
      </q-btn>
    </q-card-section>

    <q-separator />

    <q-card-section class="mis-clientes__cuerpo">
      <ScreenLoader v-if="estado === SCREEN_STATES.loading" text="Cargando tus clientes…" />

      <ErrorState
        v-else-if="estado === SCREEN_STATES.error"
        :detail="error?.mensaje ?? 'la lista de tus clientes.'"
        @retry="cargar"
      />

      <EmptyState
        v-else-if="estado === SCREEN_STATES.empty"
        title="Todavía no tienes clientes"
        message="Para agregar o quitar clientes de tu cartera, usa Mi perfil."
        action-label="Ir a Mi perfil"
        @action="irAPerfil"
      />

      <q-list v-else separator class="mis-clientes__lista" aria-label="Tus clientes">
        <q-item
          v-for="cliente in clientes"
          :key="cliente.id"
          class="mis-clientes__fila"
          :class="{ 'mis-clientes__fila--inactivo': !cliente.activo }"
        >
          <q-item-section class="mis-clientes__principal">
            <q-item-label class="mis-clientes__nombre">{{ cliente.nombre }}</q-item-label>
            <q-item-label caption class="mis-clientes__rfc">
              {{ cliente.rfc ? `RFC ${cliente.rfc}` : 'Sin RFC' }}
            </q-item-label>
            <q-item-label v-if="!cliente.activo">
              <q-badge outline color="dg-texto-tenue" label="Desactivado">
                <q-tooltip
                  >No se ofrece al registrar actividades. Pide a administración que lo
                  reactive.</q-tooltip
                >
              </q-badge>
            </q-item-label>
          </q-item-section>
        </q-item>
      </q-list>
    </q-card-section>
  </q-card>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'

import EmptyState from './EmptyState.vue'
import ErrorState from './ErrorState.vue'
import ScreenLoader from './ScreenLoader.vue'
import { listarClientes } from '../services/clienteService.js'
import { SCREEN_STATES, screenState } from '../utils/screenState.js'

const router = useRouter()

const clientes = ref([])
const cargando = ref(true)
const error = ref(null)

const estado = computed(() =>
  screenState({ loading: cargando.value, error: error.value, rows: clientes.value }),
)

const cargar = async () => {
  cargando.value = true
  error.value = null
  try {
    clientes.value = await listarClientes()
  } catch (fallo) {
    error.value = fallo
  } finally {
    cargando.value = false
  }
}

const irAPerfil = () => {
  router.push('/perfil')
}

onMounted(cargar)
</script>

<style scoped>
.mis-clientes {
  border-radius: 12px;
  border-color: var(--dg-borde);
  min-width: 0;
}

.mis-clientes__cabecera {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 16px;
}

.mis-clientes__texto {
  flex: 1 1 240px;
  min-width: 0;
}

.mis-clientes__titulo {
  margin: 0 0 4px;
  color: var(--dg-texto);
  font-size: 1.15rem;
  line-height: 1.3;
}

.mis-clientes__ayuda {
  margin: 0;
  color: var(--dg-texto-tenue);
  font-size: 0.85rem;
  line-height: 1.45;
}

.mis-clientes__cuerpo {
  padding: 0;
}

/* Los estados vacío, de carga y de error llevan su propio margen. */
.mis-clientes__cuerpo > :not(.mis-clientes__lista) {
  margin: 16px;
}

.mis-clientes__fila {
  flex-wrap: wrap;
  gap: 4px 12px;
  padding: 8px 16px;
}

.mis-clientes__principal {
  flex: 1 1 220px;
  min-width: 0;
}

.mis-clientes__fila--inactivo .mis-clientes__nombre {
  color: var(--dg-texto-tenue);
}

.mis-clientes__nombre {
  color: var(--dg-texto);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.mis-clientes__rfc {
  color: var(--dg-texto-tenue);
}

.mis-clientes__acciones {
  flex-direction: row;
  padding-left: 0;
}

.mis-clientes__botones {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
</style>
