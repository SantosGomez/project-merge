<template>
  <q-dialog
    v-model="dialogoAbierto"
    :maximized="$q.screen.lt.sm"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    :transition-duration="220"
    aria-labelledby="doc-expediente-titulo"
    @before-show="cargar"
    @hide="vaciar"
  >
    <q-card
      class="expediente-dialog column no-wrap"
      :class="{ 'expediente-dialog--ajustado': !$q.screen.lt.sm }"
    >
      <q-card-section class="row items-start no-wrap q-pb-sm">
        <div class="col">
          <div id="doc-expediente-titulo" class="text-h6 text-weight-bold text-primary">
            Expediente del cliente
          </div>
          <div class="text-caption text-dg-texto-secundario">
            Datos del cliente y sus recepciones más recientes. Es solo de consulta: los datos se
            corrigen en Ajustes.
          </div>
        </div>
        <q-btn
          v-close-popup
          flat
          round
          icon="close"
          color="primary"
          class="control-touch"
          aria-label="Cerrar expediente"
        >
        </q-btn>
      </q-card-section>

      <q-separator />

      <q-card-section class="col scroll">
        <div v-if="cargando" class="row justify-center q-pa-lg">
          <q-spinner color="primary" size="32px" aria-label="Cargando expediente" />
        </div>

        <q-banner v-else-if="error" class="bg-negative text-white rounded-borders" role="alert">
          {{ error }}
        </q-banner>

        <template v-else-if="expediente">
          <q-list separator class="datos-cliente">
            <q-item v-for="dato in datos" :key="`${dato.etiqueta} ${dato.valor}`">
              <q-item-section avatar>
                <q-icon :name="dato.icono" color="primary" aria-hidden="true" />
              </q-item-section>
              <q-item-section>
                <q-item-label caption>{{ dato.etiqueta }}</q-item-label>
                <q-item-label class="texto-largo">
                  <q-badge
                    v-if="dato.etiqueta === 'Estado'"
                    :color="expediente.cliente.activo ? 'positive' : 'dg-texto-tenue'"
                    :label="dato.valor"
                  />
                  <template v-else>{{ dato.valor }}</template>
                </q-item-label>
              </q-item-section>
            </q-item>
          </q-list>

          <div class="row items-center justify-between q-mt-md q-mb-xs">
            <div class="text-subtitle1 text-weight-bold text-dg-texto">Recepciones</div>
            <div class="text-caption text-dg-texto-secundario">
              {{ textoTotalRecepciones }}
            </div>
          </div>

          <div
            v-if="expediente.recepciones.length === 0"
            class="text-dg-texto-secundario q-pa-md text-center rounded-borders sin-recepciones"
          >
            Este cliente aún no tiene recepciones registradas.
          </div>
          <q-list v-else separator bordered class="rounded-borders">
            <q-item v-for="recepcion in recepciones" :key="recepcion.id">
              <q-item-section>
                <q-item-label class="text-weight-medium texto-largo">
                  {{ recepcion.folio }} · {{ recepcion.tipo }}
                </q-item-label>
                <q-item-label caption>
                  Periodo {{ recepcion.periodoTexto }} · {{ recepcion.fechaTexto }}
                </q-item-label>
              </q-item-section>
              <q-item-section side>
                <q-chip dense :icon="recepcion.estilo.icono" :class="recepcion.estilo.chip">
                  {{ recepcion.estilo.etiqueta }}
                </q-chip>
              </q-item-section>
            </q-item>
          </q-list>
        </template>

        <p v-if="expediente" class="text-caption text-dg-texto-secundario q-mt-md q-mb-none">
          Para cambiar los datos o los contadores de este cliente, pide el cambio a administración.
        </p>
      </q-card-section>

      <q-separator />

      <q-card-actions align="right" class="q-pa-md">
        <q-btn
          v-if="puedeIrAAjustes && expediente"
          outline
          no-caps
          color="primary"
          icon="settings"
          label="Ir a Ajustes"
          to="/ajustes?tab=clientes"
          class="control-touch boton-presionable"
        >
        </q-btn>
        <q-btn
          v-close-popup
          flat
          no-caps
          label="Cerrar"
          class="boton-tonal control-touch boton-presionable"
        >
        </q-btn>
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { useQuasar } from 'quasar'
import { obtenerExpedienteCliente } from '@/modulos/documentos/servicios/api.js'
import { mensajeParaUsuario } from '@/modulos/documentos/servicios/cliente.js'
import { estiloDeEstadoDocumento } from '@/modulos/documentos/composables/estadoDocumentoVista.js'
import { formatearFecha, formatearPeriodo } from '@/modulos/documentos/composables/fechas.js'
import { ETIQUETA_TIPO_PERSONA, textoDeEntrega } from '@/utils/datosCliente.js'
import { useSessionStore } from '@/stores/session.js'
import { puedeEditarClientes } from '@/utils/modulos.js'

const props = defineProps({
  // Id del cliente cuyo expediente se consulta.
  clienteId: { type: Number, default: null },
})
const dialogoAbierto = defineModel({ type: Boolean, default: false })

const $q = useQuasar()
const session = useSessionStore()
const puedeIrAAjustes = computed(() => puedeEditarClientes(session.rol))

const expediente = ref(null)
const cargando = ref(false)
const error = ref('')

const SIN_CAPTURAR = 'Sin capturar'

const datos = computed(() => {
  const c = expediente.value?.cliente
  if (!c) return []
  return [
    { etiqueta: 'Razón social', icono: 'business', valor: c.razonSocial },
    { etiqueta: 'Clave de carpeta', icono: 'folder_shared', valor: c.clave || SIN_CAPTURAR },
    { etiqueta: 'RFC', icono: 'badge', valor: c.rfc || SIN_CAPTURAR },
    {
      etiqueta: 'Tipo de persona',
      icono: 'person_outline',
      valor: ETIQUETA_TIPO_PERSONA[c.tipoPersona] ?? 'Sin definir',
    },
    { etiqueta: 'Correo', icono: 'mail', valor: c.email || SIN_CAPTURAR },
    { etiqueta: 'Teléfono', icono: 'phone', valor: c.telefono || SIN_CAPTURAR },
    ...(c.tipoPersona === 'moral'
      ? [
          {
            etiqueta: 'Responsable del contacto',
            icono: 'person',
            valor: c.responsable || SIN_CAPTURAR,
          },
        ]
      : []),
    ...(c.contactos ?? []).map(({ tipo, valor, nombre }) => ({
      etiqueta: `${tipo === 'correo' ? 'Correo adicional' : 'WhatsApp'}${nombre ? ` (${nombre})` : ''}`,
      icono: tipo === 'correo' ? 'mail' : 'chat',
      valor,
    })),
    {
      etiqueta: 'Entrega de obligaciones',
      icono: 'event_repeat',
      valor: c.entregaAnual ? `Anual, el ${textoDeEntrega(c.entregaAnual)}` : 'Mensual',
    },
    { etiqueta: 'Contador asignado', icono: 'person', valor: c.contador || SIN_CAPTURAR },
    { etiqueta: 'Estado', icono: 'toggle_on', valor: c.activo ? 'Activo' : 'Inactivo' },
    {
      etiqueta: 'Fecha de alta',
      icono: 'event',
      valor: c.creadoEn ? formatearFecha(c.creadoEn.slice(0, 10)) : SIN_CAPTURAR,
    },
  ]
})

const recepciones = computed(() =>
  (expediente.value?.recepciones ?? []).map((r) => ({
    ...r,
    estilo: estiloDeEstadoDocumento(r.estado),
    periodoTexto: formatearPeriodo(r.periodo),
    fechaTexto: r.fechaRecepcion
      ? `Recibido el ${formatearFecha(r.fechaRecepcion.slice(0, 10))}`
      : 'Sin fecha de recepción',
  })),
)

const textoTotalRecepciones = computed(() => {
  const total = expediente.value?.totalRecepciones ?? 0
  const mostradas = expediente.value?.recepciones.length ?? 0
  if (total === 0) return 'Sin recepciones'
  const plural = total === 1 ? 'recepción' : 'recepciones'
  return total > mostradas
    ? `${total} ${plural} en total · se muestran las ${mostradas} más recientes`
    : `${total} ${plural} en total`
})

// Sin esto, al abrir otro cliente se vería un instante la ficha del anterior.
function vaciar() {
  expediente.value = null
  error.value = ''
}

watch(
  () => props.clienteId,
  () => vaciar(),
)

async function cargar() {
  if (props.clienteId === null) return
  cargando.value = true
  error.value = ''
  try {
    expediente.value = await obtenerExpedienteCliente(props.clienteId)
  } catch (err) {
    expediente.value = null
    error.value = mensajeParaUsuario(err, 'No se pudo cargar el expediente del cliente.')
  } finally {
    cargando.value = false
  }
}
</script>

<style scoped lang="scss">
.expediente-dialog {
  width: 100%;
  max-width: 640px;
  border-radius: 12px;
}
/* En pantalla completa (celular) no se limita el alto */
.expediente-dialog--ajustado {
  max-height: 90vh;
}

/* Textos largos: se parten en vez de desbordar la ficha en pantallas angostas */
.texto-largo {
  overflow-wrap: anywhere;
}
</style>
