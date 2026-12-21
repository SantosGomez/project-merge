<template>
  <q-page class="rh-pagina">
    <SeccionPronto
      descripcion="Aquí el personal de Recursos Humanos definirá los días de vacaciones y sus reglas."
      icono="tune"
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
