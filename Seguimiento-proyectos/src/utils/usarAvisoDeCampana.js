import { onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

/**
 * Atiende `?aviso=`, que la campana agrega al abrir esta pantalla: sin él, tocar un aviso estando ya aquí no
 * haría nada. Al terminar lo quita de la dirección, para que el mismo aviso se pueda volver a tocar.
 * @param {Function} alTocar - se llama al tocar un aviso con la pantalla ya abierta (al entrar ya se lee sola).
 */
export const usarAvisoDeCampana = (alTocar) => {
  const route = useRoute()
  const router = useRouter()
  const miRuta = route.path
  const quitar = () => router.replace({ query: { ...route.query, aviso: undefined } })

  onMounted(() => {
    if (route.query.aviso) quitar()
  })
  watch(
    () => route.query.aviso,
    (aviso) => {
      // Si el aviso lleva a otra pantalla, le toca a ella.
      if (!aviso || route.path !== miRuta) return
      quitar()
      alTocar()
    },
  )
}
