<template>
  <q-dialog
    :model-value="modelValue"
    persistent
    :maximized="$q.screen.lt.sm"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    :transition-duration="220"
    aria-label="Acuse del folio"
    @update:model-value="(valor) => emit('update:modelValue', valor)"
    @show="cargar"
    @hide="soltar"
  >
    <q-card class="visor-acuse column no-wrap">
      <q-card-section class="row items-center no-wrap bg-primary text-white">
        <q-icon name="verified" size="30px" class="q-mr-sm" aria-hidden="true" />
        <div class="col">
          <div class="text-h6 text-weight-bold">{{ titulo }}</div>
          <div class="text-caption">
            Folio: <strong>{{ folio }}</strong>
          </div>
        </div>
        <q-btn
          flat
          no-caps
          icon="download"
          label="Descargar"
          :disable="!urlPdf"
          :href="urlDescarga"
          class="boton-presionable q-mr-sm"
        />
        <q-btn
          icon="close"
          flat
          round
          dense
          aria-label="Cerrar el acuse"
          class="control-touch boton-presionable"
          @click="emit('update:modelValue', false)"
        />
      </q-card-section>

      <q-card-section class="visor-acuse__cuerpo col q-pa-none relative-position">
        <iframe
          v-if="urlPdf"
          :src="urlPdf"
          :title="`${titulo} del folio ${folio}`"
          class="visor-acuse__marco"
        />
        <div v-else-if="error" class="column items-center justify-center text-center q-pa-xl">
          <q-icon name="error_outline" size="48px" color="negative" aria-hidden="true" />
          <div class="q-mt-sm text-weight-bold">No se pudo abrir el acuse.</div>
          <div class="text-caption text-grey-8 q-mb-md">{{ error }}</div>
          <q-btn
            color="primary"
            no-caps
            icon="refresh"
            label="Reintentar"
            class="boton-presionable"
            @click="cargar"
          />
        </div>
        <div v-else class="column items-center justify-center q-pa-xl text-grey-8">
          <q-spinner size="40px" color="primary" aria-hidden="true" />
          <div class="q-mt-sm" role="status">Abriendo el acuse…</div>
        </div>
      </q-card-section>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { computed, ref } from 'vue'
import { descargarArchivo, urlDescargaArchivo } from '@/modulos/documentos/servicios/api.js'
import { mensajeParaUsuario } from '@/modulos/documentos/servicios/cliente.js'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  // Documento y archivo del acuse que se muestra.
  documentoId: { type: Number, default: null },
  archivoId: { type: Number, default: null },
  folio: { type: String, default: '' },
  titulo: { type: String, default: 'Acuse' },
})
const emit = defineEmits(['update:modelValue'])

// URL temporal del PDF en memoria; se suelta al cerrar para no dejar el archivo cargado.
const urlPdf = ref(null)
const error = ref('')
const cargando = ref(false)

const urlDescarga = computed(() =>
  props.documentoId && props.archivoId
    ? urlDescargaArchivo(props.documentoId, props.archivoId)
    : undefined,
)

const soltar = () => {
  if (urlPdf.value) URL.revokeObjectURL(urlPdf.value)
  urlPdf.value = null
  error.value = ''
}

const cargar = async () => {
  if (cargando.value) return
  cargando.value = true
  soltar()
  try {
    const blob = await descargarArchivo(props.documentoId, props.archivoId)
    // Se fuerza el tipo PDF: lo que se incrusta nunca depende de lo que declare el servidor.
    urlPdf.value = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }))
  } catch (err) {
    error.value = mensajeParaUsuario(err, 'Inténtalo de nuevo.')
  } finally {
    cargando.value = false
  }
}
</script>

<style scoped lang="scss">
.visor-acuse {
  width: 900px;
  max-width: 95vw;
  height: 85vh;
  border-radius: 12px;
  background-color: var(--dg-superficie);
}

.visor-acuse__cuerpo {
  min-height: 0;
}

.visor-acuse__marco {
  width: 100%;
  height: 100%;
  border: 0;
  background-color: var(--dg-superficie);
}

/* En celular el diálogo va a pantalla completa. */
@media (max-width: 599px) {
  .visor-acuse {
    width: 100%;
    max-width: 100%;
    height: 100%;
    border-radius: 0;
  }
}
</style>
