<template>
  <q-dialog
    :model-value="modelValue"
    :persistent="guardando || hayDatosSinGuardar"
    :maximized="$q.screen.lt.sm"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    :transition-duration="220"
    aria-label="Entrega del trabajo al cliente"
    @update:model-value="(valor) => emit('update:modelValue', valor)"
    @show="iniciarLienzos"
    @shake="pedirDescartar"
  >
    <q-card class="dialogo-entrega-cliente">
      <q-card-section class="row items-center no-wrap bg-primary text-white">
        <q-icon name="how_to_reg" size="30px" class="q-mr-sm" aria-hidden="true" />
        <div>
          <div class="text-h6 text-weight-bold">Entrega al cliente</div>
          <div class="text-caption">
            Folio: <strong>{{ documento.folio }}</strong>
          </div>
        </div>
        <q-space />
        <q-btn
          icon="close"
          flat
          round
          dense
          aria-label="Cerrar la entrega al cliente"
          class="control-touch boton-presionable"
          @click="cerrar"
        >
          <q-tooltip>Cerrar sin registrar la entrega</q-tooltip>
        </q-btn>
      </q-card-section>

      <q-card-section class="q-pt-md">
        <div class="row q-col-gutter-sm q-mb-md banda-info q-pa-sm rounded-borders">
          <div class="col-12 col-sm-6">
            <div class="text-caption text-grey-8">Cliente:</div>
            <div class="text-weight-bold">{{ documento.cliente }}</div>
          </div>
          <div class="col-12 col-sm-6">
            <div class="text-caption text-grey-8">Contador que hizo el trabajo:</div>
            <div class="text-weight-bold">{{ documento.contador || 'Sin contador' }}</div>
          </div>
          <div class="col-12">
            <div class="text-caption text-grey-8">Asunto:</div>
            <div class="text-weight-bold">{{ documento.asunto }}</div>
          </div>
        </div>

        <label for="entrega-cliente-recibe" class="text-caption text-weight-bold text-grey-8">
          Nombre de quien recoge <span aria-hidden="true">*</span>
        </label>
        <q-input
          ref="entradaRecibe"
          for="entrega-cliente-recibe"
          v-model="recibe"
          name="recibe"
          outlined
          dense
          maxlength="150"
          autocomplete="off"
          placeholder="Nombre completo de la persona que recibe el trabajo"
          aria-required="true"
          :disable="guardando"
          :error="!!erroresCampo.recibe"
          :error-message="erroresCampo.recibe"
          @update:model-value="erroresCampo.recibe = null"
        />

        <div class="text-subtitle1 text-weight-bold text-grey-8 q-mt-md q-mb-sm row items-center">
          <q-icon name="draw" class="q-mr-xs text-primary" size="20px" aria-hidden="true" />
          Firmas de conformidad
        </div>

        <div class="row q-col-gutter-md">
          <div class="col-12 col-sm-6">
            <q-card
              flat
              bordered
              :class="['q-pa-sm panel-firma', { 'borde-error': !!erroresCampo.firmaCliente }]"
            >
              <div class="row items-center no-wrap q-mb-xs">
                <div class="text-caption text-weight-bold text-grey-8 col">
                  Firma de quien recoge <span aria-hidden="true">*</span>
                </div>
                <q-btn
                  flat
                  dense
                  no-caps
                  size="sm"
                  color="primary"
                  label="Limpiar"
                  aria-label="Limpiar la firma de quien recoge"
                  :disable="guardando"
                  class="control-touch boton-presionable"
                  @click="lienzoCliente.limpiar()"
                >
                  <q-tooltip>Borrar la firma de quien recoge para dibujarla de nuevo</q-tooltip>
                </q-btn>
              </div>
              <canvas
                ref="canvasCliente"
                tabindex="0"
                aria-label="Firma de quien recoge el trabajo"
                :aria-invalid="!!erroresCampo.firmaCliente"
                :aria-errormessage="erroresCampo.firmaCliente ? 'error-firma-cliente' : undefined"
                class="bg-white rounded-borders lienzo-firma"
                @pointerdown="lienzoCliente.empezar"
                @pointermove="lienzoCliente.dibujar"
                @pointerup="lienzoCliente.terminar"
                @pointercancel="lienzoCliente.terminar"
              ></canvas>
              <div class="text-caption text-grey-8 text-center q-mt-xs">
                <q-icon name="gesture" aria-hidden="true" />
                Dibuja la firma con el dedo o el ratón
              </div>
              <div
                v-if="erroresCampo.firmaCliente"
                id="error-firma-cliente"
                class="text-caption text-negative text-center"
                role="alert"
              >
                {{ erroresCampo.firmaCliente }}
              </div>
            </q-card>
          </div>

          <div class="col-12 col-sm-6">
            <q-card
              flat
              bordered
              :class="['q-pa-sm panel-firma', { 'borde-error': !!erroresCampo.firmaRecepcion }]"
            >
              <div class="row items-center no-wrap q-mb-xs">
                <div class="text-caption text-weight-bold text-grey-8 col">
                  Firma de recepción <span aria-hidden="true">*</span>
                </div>
                <q-btn
                  flat
                  dense
                  no-caps
                  size="sm"
                  color="primary"
                  label="Limpiar"
                  aria-label="Limpiar la firma de recepción"
                  :disable="guardando"
                  class="control-touch boton-presionable"
                  @click="lienzoRecepcion.limpiar()"
                >
                  <q-tooltip>Borrar la firma de recepción para dibujarla de nuevo</q-tooltip>
                </q-btn>
              </div>
              <canvas
                ref="canvasRecepcion"
                tabindex="0"
                aria-label="Firma de recepción"
                :aria-invalid="!!erroresCampo.firmaRecepcion"
                :aria-errormessage="
                  erroresCampo.firmaRecepcion ? 'error-firma-recepcion-entrega' : undefined
                "
                class="bg-white rounded-borders lienzo-firma"
                @pointerdown="lienzoRecepcion.empezar"
                @pointermove="lienzoRecepcion.dibujar"
                @pointerup="lienzoRecepcion.terminar"
                @pointercancel="lienzoRecepcion.terminar"
              ></canvas>
              <div class="text-caption text-grey-8 text-center q-mt-xs">
                <q-icon name="how_to_reg" aria-hidden="true" />
                Firma quien entrega el trabajo en recepción
              </div>
              <div
                v-if="erroresCampo.firmaRecepcion"
                id="error-firma-recepcion-entrega"
                class="text-caption text-negative text-center"
                role="alert"
              >
                {{ erroresCampo.firmaRecepcion }}
              </div>
            </q-card>
          </div>
        </div>
      </q-card-section>

      <q-card-actions align="right" class="q-pr-md q-pb-md q-gutter-sm">
        <q-btn
          label="Cancelar"
          flat
          :disable="guardando"
          class="boton-tonal control-touch boton-presionable"
          @click="cerrar"
        />
        <q-btn
          unelevated
          label="Confirmar entrega"
          color="primary"
          icon-right="task_alt"
          :loading="guardando"
          class="boton-moderno control-touch boton-presionable"
          @click="confirmarEntrega"
        >
          <q-tooltip>Registrar la entrega con las dos firmas y generar el acuse</q-tooltip>
        </q-btn>
      </q-card-actions>
    </q-card>

    <!-- Confirmación al descartar lo capturado -->
    <q-dialog
      v-model="mostrarConfirmacionCierre"
      transition-show="dialogo-entra"
      transition-hide="dialogo-sale"
      :transition-duration="220"
      aria-label="Confirmar cierre sin registrar la entrega"
    >
      <q-card class="dialogo-confirmacion">
        <q-card-section class="row items-center q-pb-none no-wrap">
          <q-avatar icon="warning" color="warning" text-color="primary" class="q-mr-md" />
          <div>
            <div class="text-subtitle1 text-weight-bold text-grey-8">¿Descartar los cambios?</div>
            <div class="text-caption text-grey-8">
              El nombre y las firmas capturadas se perderán; el trabajo seguirá pendiente de entrega
              al cliente.
            </div>
          </div>
        </q-card-section>
        <q-card-actions align="right" class="q-gutter-sm q-pa-md">
          <q-btn
            flat
            label="Seguir capturando"
            v-close-popup
            class="boton-tonal control-touch boton-presionable"
          />
          <q-btn
            label="Descartar"
            color="negative"
            unelevated
            class="boton-moderno control-touch boton-presionable"
            @click="confirmarDescarte"
          />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </q-dialog>
</template>

<script setup>
import { ref, reactive, computed, nextTick, watch, onBeforeUnmount } from 'vue'
import { useQuasar } from 'quasar'
import { entregarAlCliente } from '@/modulos/documentos/servicios/api.js'
import { mensajeParaUsuario } from '@/modulos/documentos/servicios/cliente.js'
import { crearLienzoFirma, tintaDePaleta } from '@/modulos/documentos/composables/lienzoFirma.js'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  /** Trabajo que se entrega: { id, folio, cliente, asunto, contador }. */
  documento: { type: Object, default: () => ({}) },
})
const emit = defineEmits(['update:modelValue', 'entregado'])

const $q = useQuasar()

const recibe = ref('')
const guardando = ref(false)
const mostrarConfirmacionCierre = ref(false)
const entradaRecibe = ref(null)
const canvasCliente = ref(null)
const canvasRecepcion = ref(null)
const firmaClienteVacia = ref(true)
const firmaRecepcionVacia = ref(true)
const erroresCampo = reactive({ recibe: null, firmaCliente: null, firmaRecepcion: null })

// Guarda de cambios: nombre escrito o alguna firma dibujada.
const hayDatosSinGuardar = computed(
  () => recibe.value.trim() !== '' || !firmaClienteVacia.value || !firmaRecepcionVacia.value,
)

// La tinta sigue a la paleta (`--q-primary`), como en el diálogo de entrega al contador.
const tinta = () => tintaDePaleta(getComputedStyle(document.documentElement))

const lienzoCliente = crearLienzoFirma({
  canvas: canvasCliente,
  vacia: firmaClienteVacia,
  tinta,
  alDibujar: () => {
    erroresCampo.firmaCliente = null
  },
})
const lienzoRecepcion = crearLienzoFirma({
  canvas: canvasRecepcion,
  vacia: firmaRecepcionVacia,
  tinta,
  alDibujar: () => {
    erroresCampo.firmaRecepcion = null
  },
})

let observadoresLienzo = []
const iniciarLienzos = async () => {
  await nextTick()
  // Se sueltan justo antes de reemplazarlos: dos llamadas solapadas no dejan observadores sueltos.
  observadoresLienzo.forEach((o) => o?.disconnect())
  observadoresLienzo = [lienzoCliente.iniciar(), lienzoRecepcion.iniciar()].filter(Boolean)
}
onBeforeUnmount(() => observadoresLienzo.forEach((o) => o?.disconnect()))

const limpiarTodo = () => {
  recibe.value = ''
  lienzoCliente.limpiar()
  lienzoRecepcion.limpiar()
  erroresCampo.recibe = null
  erroresCampo.firmaCliente = null
  erroresCampo.firmaRecepcion = null
  guardando.value = false
}

// Cada vez que se abre, el formulario empieza vacío.
watch(
  () => props.modelValue,
  (abierto) => {
    if (abierto) limpiarTodo()
  },
)

const validar = () => {
  const nombre = recibe.value.trim()
  erroresCampo.recibe =
    nombre.length < 2 || nombre.length > 150
      ? 'Escribe el nombre de quien recoge el trabajo.'
      : null
  erroresCampo.firmaCliente = firmaClienteVacia.value
    ? 'Falta la firma de quien recoge el trabajo.'
    : null
  erroresCampo.firmaRecepcion = firmaRecepcionVacia.value ? 'Falta la firma de recepción.' : null
  return !erroresCampo.recibe && !erroresCampo.firmaCliente && !erroresCampo.firmaRecepcion
}

const enfocarPrimerError = () => {
  if (erroresCampo.recibe) {
    entradaRecibe.value?.focus()
    return
  }
  if (erroresCampo.firmaCliente) {
    canvasCliente.value?.focus()
    return
  }
  if (erroresCampo.firmaRecepcion) canvasRecepcion.value?.focus()
}

const cerrar = () => {
  // Con la entrega en vuelo no se puede descartar: si fallara, se perderían las firmas.
  if (guardando.value) return
  if (hayDatosSinGuardar.value) {
    mostrarConfirmacionCierre.value = true
    return
  }
  emit('update:modelValue', false)
}

// El clic fuera o Escape con datos lanza `shake`: se pregunta antes de descartar.
const pedirDescartar = () => {
  if (!guardando.value) cerrar()
}

const confirmarDescarte = () => {
  mostrarConfirmacionCierre.value = false
  emit('update:modelValue', false)
}

const confirmarEntrega = async () => {
  if (guardando.value) return
  if (!validar()) {
    enfocarPrimerError()
    return
  }

  guardando.value = true
  try {
    // Los lienzos se leen antes de armar los datos: después de enviar ya no se pueden recuperar.
    const firmaCliente = canvasCliente.value.toDataURL()
    const firmaRecepcion = canvasRecepcion.value.toDataURL()
    const acuse = await entregarAlCliente(props.documento.id, {
      recibe: recibe.value.trim(),
      firmaCliente,
      firmaRecepcion,
    })
    emit('entregado', {
      acuse,
      firmaClienteUrl: firmaCliente,
      firmaRecepcionUrl: firmaRecepcion,
    })
    emit('update:modelValue', false)
  } catch (err) {
    $q.notify({
      type: 'negative',
      message: mensajeParaUsuario(err, 'No se pudo registrar la entrega al cliente'),
      position: 'top-right',
    })
  } finally {
    guardando.value = false
  }
}
</script>

<style scoped lang="scss">
.dialogo-entrega-cliente {
  width: 700px;
  max-width: 95vw;
  max-height: 90vh;
  overscroll-behavior: contain;
}

/* En celular el diálogo va a pantalla completa y los lienzos usan todo el ancho */
@media (max-width: 599.98px) {
  .dialogo-entrega-cliente {
    width: 100%;
    max-width: 100vw;
    max-height: 100vh;
  }
}

.dialogo-confirmacion {
  max-width: 90vw;
}

.banda-info {
  background-color: var(--dg-info-fondo);
}

.panel-firma {
  background-color: $secondary-white-alternative;
}

.borde-error {
  border: 2px solid $negative;
}

.lienzo-firma {
  touch-action: none;
  cursor: crosshair;
  display: block;
  width: 100%;
  height: 140px;
}
</style>
