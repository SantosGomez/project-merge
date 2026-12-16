<template>
  <NovedadesDialog v-model="abierto" :versiones="versiones" @cerrado="alCerrar" />
</template>

<script setup>
// Abre el popup de novedades una vez por versión y por persona: al entrar (o recargar) con una
// versión que la persona aún no ha visto y con novedades de sus módulos y permisos.
// Si hay versión nueva pero nada que le toque, la marca como vista sin molestarla.
// Un fallo de red se ignora: el aviso es informativo y vuelve a intentarse al entrar de nuevo.
import { ref, watch } from 'vue'
import { useRoute } from 'vue-router'

import NovedadesDialog from './NovedadesDialog.vue'
import { marcarVersionVista, obtenerVersionVista } from '../services/novedadesService.js'
import { useSessionStore } from '../stores/session.js'
import { VERSION_ACTUAL, compararVersiones, novedadesParaMostrar } from '../utils/novedades.js'

const session = useSessionStore()
const route = useRoute()

const abierto = ref(false)
const versiones = ref([])
// Id de la cuenta ya comprobada en esta carga de la app; evita preguntar en cada cambio de ruta.
let comprobadaParaId = null

const comprobar = async () => {
  if (!session.autenticado) {
    comprobadaParaId = null
    return
  }
  // No se interrumpe la creación de contraseña ni el login; con la sesión caducada tampoco hay petición posible.
  if (session.debeCambiarContrasena || session.sesionCaducada || route.name === 'login') return
  if (comprobadaParaId === String(session.id)) return
  comprobadaParaId = String(session.id)

  try {
    const { version } = await obtenerVersionVista()
    const pendientes = novedadesParaMostrar(session, version)
    if (pendientes.length > 0) {
      versiones.value = pendientes
      abierto.value = true
    } else if (!version || compararVersiones(VERSION_ACTUAL, version) > 0) {
      await marcarVersionVista(VERSION_ACTUAL)
    }
  } catch {
    // Informativo: sin red o sin sesión no se muestra nada.
  }
}

// Al cerrar (botón, Esc o clic fuera) la versión actual queda como vista.
const alCerrar = async () => {
  try {
    await marcarVersionVista(VERSION_ACTUAL)
  } catch {
    // Si no se guardó, saldrá de nuevo la próxima vez que entre.
  }
}

watch(
  () => [session.autenticado, session.id, session.debeCambiarContrasena, route.name],
  comprobar,
  { immediate: true },
)
</script>
