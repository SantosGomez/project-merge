<template>
  <div class="modulos-cuenta">
    <q-chip
      v-for="etiqueta in chipsDeModulos(resumen)"
      :key="etiqueta"
      dense
      square
      color="dg-info-fondo"
      text-color="dg-info-texto"
      :label="etiqueta"
    />
    <q-chip
      v-if="resumen?.personalizado"
      dense
      square
      icon="tune"
      color="dg-importante-fondo"
      text-color="dg-importante-texto"
      label="Permisos personalizados"
    />
  </div>
</template>

<script setup>
import { chipsDeModulos } from '../utils/permisosUsuario.js'

/*
 * Directorio de Usuarios: chips de los módulos a los que entra una cuenta («Seguimiento»,
 * «Documentos · Contador») y la etiqueta «Permisos personalizados» si alguna sección difiere de su rol.
 */
defineProps({
  /** Fila del resumen `{ id, modulos: [{ modulo, rol }], personalizado }`; sin ella no se pinta nada. */
  resumen: { type: Object, default: null },
})
</script>

<style scoped>
.modulos-cuenta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}

.modulos-cuenta :deep(.q-chip) {
  margin: 0;
}
</style>
