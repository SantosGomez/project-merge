<template>
  <q-card flat bordered class="seccion-pronto">
    <q-card-section class="seccion-pronto__cuerpo">
      <q-icon :name="icono" size="40px" color="dg-acento" aria-hidden="true" />
      <p class="seccion-pronto__titulo">Esta sección estará disponible pronto.</p>
      <p class="seccion-pronto__texto">{{ descripcion }}</p>
    </q-card-section>
  </q-card>
</template>

<script setup>
/*
 * Recursos Humanos, rebanada 139: cada sección es una pantalla mínima mientras se construye su lógica.
 */
defineProps({
  /** Qué se podrá hacer aquí, en una frase. */
  descripcion: { type: String, required: true },
  /** Icono de Material de la sección. */
  icono: { type: String, default: 'groups' },
})
</script>

<style scoped lang="scss">
.seccion-pronto {
  border-radius: 12px;
}

.seccion-pronto__cuerpo {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 32px 24px;
  text-align: center;
}

.seccion-pronto__titulo {
  margin: 8px 0 0;
  font-size: 1.125rem;
  font-weight: 700;
  color: var(--dg-texto);
}

.seccion-pronto__texto {
  margin: 0;
  color: var(--dg-texto-secundario);
}

@media (max-width: 599px) {
  .seccion-pronto__cuerpo {
    padding: 24px 16px;
  }
}
</style>
