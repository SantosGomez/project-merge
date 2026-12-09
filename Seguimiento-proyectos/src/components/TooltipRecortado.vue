<template>
  <q-tooltip ref="tooltip" no-parent-event><slot /></q-tooltip>
</template>

<script setup>
// Tooltip para celdas con texto recortado con elipsis: solo aparece si el texto del
// elemento padre está realmente cortado. Ponlo como hijo directo del elemento que
// lleva `overflow: hidden` + `text-overflow: ellipsis` (por ejemplo, un `q-td`).
import { getCurrentInstance, onBeforeUnmount, onMounted, ref } from 'vue'

const props = defineProps({
  // Espera con el ratón encima antes de mostrarlo (ms)
  retraso: { type: Number, default: 400 },
  // En celular se muestra al mantener pulsado (ms)
  pulsacionLarga: { type: Number, default: 500 },
})

const tooltip = ref(null)
const instancia = getCurrentInstance()
let anchor = null
let temporizador = null

const estaRecortado = (el) => el.scrollWidth > el.clientWidth

function cancelar() {
  clearTimeout(temporizador)
  temporizador = null
}

let ocultador = null
let mostradoPorToque = false

function alEntrar(evt) {
  cancelar()
  if (!anchor || !estaRecortado(anchor)) return
  const esToque = evt.pointerType === 'touch'
  temporizador = setTimeout(
    () => {
      tooltip.value?.show(evt)
      if (esToque) {
        mostradoPorToque = true
        ocultador = setTimeout(() => {
          mostradoPorToque = false
          tooltip.value?.hide()
        }, 3000)
      }
    },
    esToque ? props.pulsacionLarga : props.retraso,
  )
}

function alSalir() {
  cancelar()
  // En celular el dedo se levanta al soltar: el tooltip se queda unos segundos para leerlo
  if (mostradoPorToque) return
  tooltip.value?.hide()
}

onMounted(() => {
  anchor = instancia.proxy.$el?.parentNode ?? null
  if (!anchor) return
  anchor.addEventListener('pointerenter', alEntrar, { passive: true })
  anchor.addEventListener('pointerleave', alSalir, { passive: true })
  anchor.addEventListener('pointercancel', alSalir, { passive: true })
})

onBeforeUnmount(() => {
  cancelar()
  clearTimeout(ocultador)
  if (!anchor) return
  anchor.removeEventListener('pointerenter', alEntrar)
  anchor.removeEventListener('pointerleave', alSalir)
  anchor.removeEventListener('pointercancel', alSalir)
})
</script>
