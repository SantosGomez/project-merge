<template>
  <q-page class="rh-pagina">
    <SeccionPronto
      descripcion="Aquí podrás pedir permisos y vacaciones y ver el estado de tus solicitudes."
      icono="edit_calendar"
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
