<template>
  <q-page class="rh-pagina">
    <SeccionPronto descripcion="Aquí podrás ver quién falta y en qué fechas." icono="event_busy" />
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
