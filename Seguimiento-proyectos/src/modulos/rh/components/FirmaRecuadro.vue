<template>
  <div class="firma-recuadro" :class="{ 'firma-recuadro--error': textoError }">
    <div class="row items-center justify-between no-wrap">
      <span :id="idEtiqueta" class="form-label"
        >Tu firma <span aria-hidden="true" class="required-mark">*</span></span
      >
      <q-btn
        flat
        no-caps
        color="primary"
        label="Limpiar"
        aria-label="Limpiar tu firma"
        class="control-touch boton-presionable"
        :disable="disable"
        @click="lienzo.limpiar()"
      />
    </div>
    <canvas
      ref="canvas"
      tabindex="0"
      role="img"
      class="firma-recuadro__lienzo"
      :class="{ 'no-pointer-events': disable }"
      :aria-labelledby="idEtiqueta"
      :aria-describedby="idAyuda"
      @pointerdown="empezar"
      @pointermove="dibujar"
      @pointerup="lienzo.terminar"
      @pointercancel="lienzo.terminar"
    ></canvas>
    <!-- Un solo renglón: si el error se sumara a la ayuda, el recuadro se movería bajo el dedo al firmar. -->
    <p :id="idAyuda" class="firma-recuadro__ayuda">
      <span v-if="textoError" class="firma-recuadro__error" role="alert">{{ textoError }}</span>
      <template v-else>Obligatoria. Dibújala con el dedo o el ratón.</template>
    </p>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, useId } from 'vue'

import { crearLienzoFirma, tintaDePaleta } from '../../documentos/composables/lienzoFirma.js'
import { firmaComoPng, firmaRecortada } from '../logica/firma.js'

/*
 * Recuadro para dibujar la firma de un permiso (rebanada 160). `v-model:vacia` dice si todavía no hay trazos;
 * `leer()` devuelve el PNG y `enfocar()` lleva la vista y el foco al recuadro.
 */
const vacia = defineModel('vacia', { type: Boolean, default: true })
const props = defineProps({
  error: { type: String, default: '' },
  disable: { type: Boolean, default: false },
})
const emit = defineEmits(['firmando'])

const idEtiqueta = useId()
const idAyuda = useId()
const canvas = ref(null)
const aviso = ref('')
const textoError = computed(() => props.error || aviso.value)

const lienzo = crearLienzoFirma({
  canvas,
  vacia,
  tinta: () => tintaDePaleta(getComputedStyle(document.documentElement)),
  alDibujar: () => {
    aviso.value = ''
    emit('firmando')
  },
})

// Hasta dónde llega la firma: si la pantalla se estrecha y la corta, se borra para no enviarla incompleta.
let alcance = 0
const medir = (evento) => {
  // El puntero capturado sigue avisando fuera del recuadro: eso no se dibuja y no cuenta.
  const x = evento.clientX - canvas.value.getBoundingClientRect().left
  alcance = Math.max(alcance, Math.min(x, canvas.value.clientWidth))
}
const empezar = (evento) => {
  if (vacia.value) alcance = 0
  medir(evento)
  lienzo.empezar(evento)
}
const dibujar = (evento) => {
  if (evento.buttons) medir(evento)
  lienzo.dibujar(evento)
}
const borrarSiSeRecorta = () => {
  if (vacia.value || !firmaRecortada(alcance, canvas.value?.clientWidth ?? 0)) return
  lienzo.limpiar()
  aviso.value = 'La pantalla cambió de tamaño y tu firma ya no cabía. Dibújala de nuevo.'
}

let observadores = []
onMounted(() => {
  const ancho = new ResizeObserver(borrarSiSeRecorta)
  ancho.observe(canvas.value)
  observadores = [lienzo.iniciar(), ancho]
})
onBeforeUnmount(() => observadores.forEach((o) => o?.disconnect()))

defineExpose({
  leer: () => firmaComoPng(canvas.value),
  enfocar: () => {
    canvas.value?.scrollIntoView({ block: 'center' })
    canvas.value?.focus({ preventScroll: true })
  },
})
</script>

<style scoped lang="scss">
.firma-recuadro__lienzo {
  display: block;
  width: 100%;
  height: 160px;
  touch-action: none;
  cursor: crosshair;
  background-color: $secondary-white-alternative;
  border: 1px solid var(--dg-borde-fuerte);
  border-radius: 8px;
}

.firma-recuadro--error .firma-recuadro__lienzo {
  border: 2px solid var(--dg-error);
}

.firma-recuadro__ayuda {
  margin: 4px 0 0;
  font-size: 0.8rem;
  color: var(--dg-texto-tenue);
}

.firma-recuadro__error {
  color: var(--dg-error);
}
</style>
