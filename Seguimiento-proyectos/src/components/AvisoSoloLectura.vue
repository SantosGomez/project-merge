<template>
  <q-banner
    dense
    rounded
    role="status"
    class="bg-dg-info-fondo text-dg-info-texto q-mb-md"
    data-prueba="aviso-solo-lectura"
  >
    <template #avatar>
      <q-icon name="visibility" aria-hidden="true" />
    </template>
    Solo puedes consultar {{ seccion }}: no puedes {{ accion }}. Si necesitas hacerlo, pídele a un
    administrador que cambie tus permisos.
  </q-banner>
</template>

<script setup>
/*
 * Aviso de las vistas de documentos y de seguimiento cuando la persona tiene el nivel «lectura» en la sección
 * (65c): los datos se ven, pero las acciones de escritura no están disponibles. El servidor
 * también rechaza esas escrituras con 403.
 */
defineProps({
  /** Qué se puede consultar, en minúsculas y con su artículo: «los documentos recibidos». */
  seccion: { type: String, required: true },
  /** Qué no se puede hacer, en infinitivo: «cambiar su estado». */
  accion: { type: String, required: true },
})
</script>
