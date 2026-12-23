<template>
  <q-checkbox
    :model-value="marcada"
    label="Sí repuso las horas"
    color="dg-exito"
    class="casilla-reposicion control-touch"
    :disable="!disponible || guardando"
    @update:model-value="cambiar"
  />
</template>

<script setup>
import { ref, watch } from 'vue'
import { useQuasar } from 'quasar'

import { confirmarReposicion } from '../../../services/rhService.js'

/*
 * Casilla con la que el encargado o Recursos Humanos confirman que se repusieron las horas (rebanada 164). Guarda al
 * momento y se puede quitar; avisa con `cambio` para que la página relea.
 */
const props = defineProps({
  solicitudId: { type: Number, required: true },
  cumplida: { type: Boolean, required: true },
  /** Falso antes del día de la reposición. */
  disponible: { type: Boolean, required: true },
})
const emit = defineEmits(['cambio'])

const $q = useQuasar()
const guardando = ref(false)
const marcada = ref(props.cumplida)
watch(
  () => props.cumplida,
  (valor) => (marcada.value = valor),
)

const cambiar = async (valor) => {
  if (guardando.value) return
  guardando.value = true
  marcada.value = valor
  try {
    await confirmarReposicion(props.solicitudId, valor)
  } catch (error) {
    marcada.value = !valor
    $q.notify({
      type: 'negative',
      message: error?.mensaje ?? 'No se pudo guardar la reposición. Intenta de nuevo.',
      timeout: 6000,
    })
  } finally {
    guardando.value = false
    // Se relee siempre: si otra persona ya la cambió, la lista debe mostrarlo.
    emit('cambio')
  }
}
</script>

<style scoped>
.casilla-reposicion {
  margin-left: -10px;
  color: var(--dg-texto);
}
</style>
