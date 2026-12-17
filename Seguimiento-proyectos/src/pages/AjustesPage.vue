<template>
  <q-page class="ajustes-page">
    <q-tabs
      v-model="pestana"
      no-caps
      inline-label
      align="left"
      active-color="primary"
      indicator-color="primary"
      class="ajustes-page__pestanas"
    >
      <q-tab v-if="veClientes" name="clientes" icon="business" label="Clientes"> </q-tab>
      <q-tab v-if="veUsuarios" name="usuarios" icon="group" label="Usuarios"> </q-tab>
      <q-tab v-if="veObligaciones" name="obligaciones" icon="event_available" label="Obligaciones">
      </q-tab>
    </q-tabs>

    <!-- Sin animación: las pestañas se usan a menudo y el cambio debe ser inmediato. -->
    <q-tab-panels v-model="pestana" keep-alive class="ajustes-page__paneles">
      <q-tab-panel v-if="veClientes" name="clientes" class="ajustes-page__panel">
        <AjustesClientes />
      </q-tab-panel>
      <q-tab-panel v-if="veUsuarios" name="usuarios" class="ajustes-page__panel">
        <CountersDirectoryPage />
      </q-tab-panel>
      <q-tab-panel v-if="veObligaciones" name="obligaciones" class="ajustes-page__panel">
        <AjustesObligaciones />
      </q-tab-panel>
    </q-tab-panels>
  </q-page>
</template>

<script setup>
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import AjustesClientes from '../components/AjustesClientes.vue'
import AjustesObligaciones from '../components/AjustesObligaciones.vue'
import CountersDirectoryPage from './CountersDirectoryPage.vue'
import { useSessionStore } from '../stores/session.js'
import { pestanasDeAjustes } from '../utils/modulos.js'

/*
 * Ajustes: «Usuarios» (el directorio de cuentas) y «Clientes» (catálogo: lista, alta, edición y contadores).
 * La pestaña viaja en la URL (?tab=clientes|usuarios|obligaciones); por omisión se abre «Usuarios» (también con el
 * antiguo ?tab=accesos: el acceso a módulos y los permisos se administran con «Permisos» en Usuarios).
 * «Clientes» la ven el administrador, el usuario de sistemas y la recepcionista (ella solo lista y da de alta), y
 * quien tiene «Modificar clientes (Ajustes)» (solo edita los datos). «Obligaciones» (121): quien tiene «Días límite
 * de obligaciones (Ajustes)»; si es lo único que tiene, es la única pestaña que ve.
 */
const route = useRoute()
const router = useRouter()
const session = useSessionStore()

// La recepcionista consulta el directorio con la sección «Directorio» (65d): sin acceso a ella, no hay pestaña «Usuarios».
// Quien solo tiene «Modificar clientes (Ajustes)» (75) ve únicamente «Clientes».
const pestanas = computed(() => pestanasDeAjustes(session))
const veClientes = computed(() => pestanas.value.clientes)
const veUsuarios = computed(() => pestanas.value.usuarios)
const veObligaciones = computed(() => pestanas.value.obligaciones)

const pestana = computed({
  get: () => {
    const pedida = route.query.tab
    if (pedida === 'obligaciones' && veObligaciones.value) return 'obligaciones'
    if (pedida === 'clientes' && veClientes.value) return 'clientes'
    if (veUsuarios.value) return 'usuarios'
    return veClientes.value ? 'clientes' : 'obligaciones'
  },
  set: (valor) => router.replace({ query: { ...route.query, tab: valor } }),
})
</script>

<style scoped>
.ajustes-page {
  padding: 16px;
}

.ajustes-page__pestanas {
  margin-bottom: 4px;
  border-bottom: 1px solid var(--dg-borde);
  color: var(--dg-texto-secundario);
}

.ajustes-page__paneles {
  background: transparent;
}

.ajustes-page__panel {
  padding: 12px 0 0;
}

/* El directorio es una página con su propio relleno: dentro de la pestaña lo cede a Ajustes. */
.ajustes-page__panel :deep(.directory-page) {
  min-height: 0;
  padding: 0;
}

@media (min-width: 1024px) {
  .ajustes-page {
    padding: 20px 24px;
  }

  .ajustes-page__panel :deep(.directory-page) {
    padding: 0;
  }
}
</style>
