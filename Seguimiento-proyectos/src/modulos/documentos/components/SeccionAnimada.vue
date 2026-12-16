<template>
  <!--
    Animación de entrada de las vistas (Animated Content de vue-bits, con gsap).
    Cada hijo directo es una sección y aparece por su cuenta, en orden
    aleatorio: desenfoque de 6px, 40px de desplazamiento, 0.5 s y barrido desde
    la izquierda. Con «reducir movimiento» activado el contenido sale sin
    animar (lo resuelve AnimatedContent).
  -->
  <!--
    Variante `rapida` (Recepción y Seguimiento, que se abren decenas de veces al día): 0.22 s,
    12 px, sin barrido ni desenfoque y de arriba hacia abajo, para no hacer esperar a quien
    solo quiere empezar a escribir.
  -->
  <AnimatedContent
    v-if="rapida"
    :distance="12"
    direction="vertical"
    :duration="0.22"
    ease="power3.out"
    :stagger="0.05"
    :threshold="0.1"
    :class-name="clase"
  >
    <slot />
  </AnimatedContent>
  <AnimatedContent
    v-else
    :distance="40"
    direction="vertical"
    :duration="0.5"
    ease="power3.out"
    :blur="6"
    :stagger="0.08"
    :threshold="0.1"
    wipe="left"
    stagger-from="random"
    :class-name="clase"
  >
    <slot />
  </AnimatedContent>
</template>

<script setup>
import AnimatedContent from '@/modulos/documentos/components/vuebits/AnimatedContent.vue'

// Clase opcional del contenedor (p. ej. para centrar una tarjeta en el login)
defineProps({
  clase: { type: String, default: '' },
  // Entrada corta y en orden, para las vistas de uso diario
  rapida: { type: Boolean, default: false },
})
</script>
