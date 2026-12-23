<template>
  <q-dialog
    v-model="dialogoAbierto"
    :persistent="guardando || !firmaVacia"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    :transition-duration="220"
    aria-labelledby="firmar-titulo"
    @shake="pedirDescartar"
  >
    <q-card class="firmar-form">
      <q-form novalidate :aria-label="titulo" @submit="guardar">
        <q-card-section>
          <h2 id="firmar-titulo" class="firmar-form__title">{{ titulo }}</h2>
          <p class="firmar-form__help">{{ mensaje }}</p>
        </q-card-section>

        <q-card-section class="q-pt-none">
          <FirmaRecuadro
            ref="recuadro"
            v-model:vacia="firmaVacia"
            :error="errorFirma"
            :disable="guardando"
            @firmando="errorFirma = ''"
          />
          <p v-if="errorGeneral" class="error-banner" role="alert">{{ errorGeneral }}</p>
        </q-card-section>

        <q-card-actions align="right">
          <q-btn
            flat
            no-caps
            label="Volver"
            class="boton-tonal control-touch boton-presionable"
            :disable="guardando"
            @click="cerrar"
          />
          <q-btn
            type="submit"
            color="dg-exito"
            :label="boton"
            icon="draw"
            no-caps
            unelevated
            class="boton-moderno control-touch boton-presionable"
            :loading="guardando"
            :disable="guardando"
          />
        </q-card-actions>
      </q-form>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { ref, watch } from 'vue'
import { useQuasar } from 'quasar'

import FirmaRecuadro from './FirmaRecuadro.vue'

/*
 * Firma para autorizar o aprobar un permiso (rebanada 160). `enviar` recibe el PNG; si falla, el diálogo queda
 * abierto con la firma. Avisa con `resuelta` cuando la lista debe releerse.
 */
const dialogoAbierto = defineModel({ type: Boolean, default: false })
const props = defineProps({
  titulo: { type: String, default: '' },
  /** Resumen de la solicitud y su consecuencia. */
  mensaje: { type: String, default: '' },
  boton: { type: String, required: true },
  enviar: { type: Function, default: null },
})
const emit = defineEmits(['resuelta'])

const $q = useQuasar()
const recuadro = ref(null)
const firmaVacia = ref(true)
const errorFirma = ref('')
const errorGeneral = ref('')
const guardando = ref(false)

watch(dialogoAbierto, (abierto) => {
  if (!abierto) return
  firmaVacia.value = true
  errorFirma.value = ''
  errorGeneral.value = ''
})

const pedirDescartar = () => {
  if (guardando.value) return
  $q.dialog({
    transitionShow: 'dialogo-entra',
    transitionHide: 'dialogo-sale',
    transitionDuration: 220,
    title: '¿Descartar los cambios?',
    message: 'La firma que dibujaste se perderá.',
    cancel: {
      label: 'Seguir firmando',
      flat: true,
      noCaps: true,
      class: 'control-touch boton-presionable',
    },
    ok: {
      label: 'Descartar',
      color: 'dg-error',
      noCaps: true,
      unelevated: true,
      class: 'control-touch boton-presionable',
    },
    focus: 'cancel',
  }).onOk(() => {
    dialogoAbierto.value = false
  })
}

const cerrar = () => {
  if (guardando.value) return
  if (!firmaVacia.value) pedirDescartar()
  else dialogoAbierto.value = false
}

const guardar = async () => {
  if (guardando.value) return
  errorGeneral.value = ''
  if (firmaVacia.value) {
    errorFirma.value = 'Dibuja tu firma para continuar.'
    recuadro.value?.enfocar()
    return
  }
  guardando.value = true
  try {
    await props.enviar(recuadro.value.leer())
    dialogoAbierto.value = false
    emit('resuelta')
  } catch (error) {
    errorGeneral.value = error?.mensaje ?? 'No se pudo guardar tu firma. Intenta de nuevo.'
    // Si ya la resolvió o canceló otra persona, la lista debe actualizarse.
    if (error?.codigoHttp === 409 || error?.codigoHttp === 404) emit('resuelta')
  } finally {
    guardando.value = false
  }
}
</script>

<style scoped>
.firmar-form {
  width: 100%;
  max-width: 520px;
  min-width: 0;
}

.firmar-form__title {
  margin: 0 0 6px;
  color: var(--dg-texto);
  font-size: 1.15rem;
  line-height: 1.25;
}

.firmar-form__help {
  margin: 0;
  color: var(--dg-texto-secundario);
  line-height: 1.45;
}
</style>
