<template>
  <q-page class="rh-pagina">
    <SeccionPronto
      descripcion="Aquí el personal de Recursos Humanos aprobará o rechazará las solicitudes del equipo."
      icono="fact_check"
    />
  </q-page>
</template>

<script setup>
import SeccionPronto from '../components/SeccionPronto.vue'
</script>

<style scoped lang="scss">
.rh-pagina {
  max-width: 720px;
  margin: 0 auto;
  padding: 20px;
}
</style>
