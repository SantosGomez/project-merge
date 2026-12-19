<template>
  <div class="selector-cliente">
    <!-- El cliente se elige en el diálogo de Recepción de documentos: el campo es de solo lectura y se abre con clic, Enter o Espacio. -->
    <q-input
      ref="campo"
      :model-value="etiqueta"
      :for="inputId"
      :placeholder="placeholder"
      readonly
      outlined
      dense
      class="input-moderno selector-cliente__campo"
      :aria-required="requerido ? 'true' : 'false'"
      :aria-describedby="describedBy"
      :loading="cargando"
      :error="!!error"
      :error-message="error"
      @click="abrir"
      @keydown.enter.prevent="abrir"
      @keydown.space.prevent="abrir"
    >
      <template #prepend>
        <q-icon name="business" />
      </template>
      <template #append>
        <q-btn
          v-if="limpiable && modelValue !== null"
          flat
          round
          dense
          icon="close"
          color="dg-acento"
          aria-label="Quitar el cliente"
          class="control-touch boton-presionable"
          @click.stop="quitar"
        />
        <q-btn
          v-if="etiqueta"
          flat
          dense
          no-caps
          label="Cambiar"
          color="dg-acento"
          aria-label="Cambiar el cliente"
          class="control-touch boton-presionable"
          @click.stop="abrir"
        />
        <q-btn
          v-else
          flat
          round
          dense
          icon="search"
          color="dg-acento"
          aria-label="Buscar y elegir el cliente"
          class="control-touch boton-presionable"
          @click.stop="abrir"
        >
          <q-tooltip>Buscar y elegir el cliente</q-tooltip>
        </q-btn>
      </template>
    </q-input>

    <SelectorClienteDialogo
      v-model="dialogoAbierto"
      :clientes="opciones"
      :seleccionado="modelValue"
      :grupos="[]"
      :permitir-agregar="permitirAlta"
      ocultar-rfc
      :agregar-cliente="agregarProvisional"
      @elegir="alElegir"
    >
      <template #sin-resultados="{ termino }">
        <div class="selector-cliente__aviso" role="status">
          <span v-if="termino">Ningún cliente coincide con «{{ termino }}».</span>
          <span v-else>Todavía no hay clientes que puedas elegir.</span>
          <span v-if="ayudaSinResultados">{{ ayudaSinResultados }}</span>
          <span v-else-if="session.trabajaCasos">
            Si el cliente ya existe, vincúlalo desde
            <router-link :to="{ name: 'mi-perfil' }" class="selector-cliente__enlace"
              >Mi perfil</router-link
            >
            con «Vincular clientes».
            <template v-if="!termino">
              Si no existe, pídele a administración que lo dé de alta en Ajustes.
            </template>
          </span>
          <!-- Con texto escrito ya se ofrece agregarlo; sin texto no hay cómo, así que se pide a administración. -->
          <span v-else-if="!termino">Pídele a administración que lo dé de alta en Ajustes.</span>
        </div>
      </template>
    </SelectorClienteDialogo>

    <div v-if="errorCarga" class="selector-cliente__error" role="alert">
      <span>
        No se pudo cargar la lista de clientes. Puede ser un problema de conexión. Pulsa
        «Reintentar» para cargarla de nuevo.
      </span>
      <q-btn
        flat
        no-caps
        dense
        label="Reintentar"
        color="dg-acento"
        class="control-touch boton-presionable"
        :loading="cargando"
        @click="abrir"
      />
    </div>

    <p v-if="antes" class="selector-cliente__antes">
      Antes: {{ antes }}. Elige el cliente del catálogo que corresponde.
    </p>
  </div>
</template>

<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { useQuasar } from 'quasar'

import SelectorClienteDialogo from '@/modulos/documentos/components/SelectorClienteDialogo.vue'
import {
  buscarClientesElegibles,
  crearClienteProvisional,
} from '../services/clienteElegibleService.js'
import { LIMITE_CARTERA, opcionesDeCartera } from '../utils/selectorClienteCartera.js'
import { useSessionStore } from '../stores/session.js'

/*
 * Selector de cliente del catálogo para casos, asignación de casos, auditorías y juntas (rebanada 126).
 * Misma API que SelectorCliente.vue, pero el cliente se elige en el diálogo de Recepción de documentos
 * (tarjetas con búsqueda en el navegador). Carga la cartera de la persona de una vez (GET /clientes/elegibles,
 * la misma regla por rol) y deja dar de alta un cliente provisional con el texto buscado. Muestra siempre la
 * opción actual del registro, aunque ya no sea elegible (se desactivó o salió de la cartera).
 */
const props = defineProps({
  /** Id del cliente elegido; null mientras no se elige ninguno. */
  modelValue: {
    type: Number,
    default: null,
  },
  /** Cliente que ya tiene el registro, `{ id, nombre }`; se muestra aunque no esté en la cartera. */
  actual: {
    type: Object,
    default: null,
  },
  /** Texto antiguo del cliente (registros sin `cliente_id`): se muestra como «Antes: …». */
  antes: {
    type: String,
    default: '',
  },
  /** Id del campo, el mismo que lleva `for` en la etiqueta. */
  inputId: {
    type: String,
    required: true,
  },
  placeholder: {
    type: String,
    default: 'Busca y elige un cliente',
  },
  /** Mensaje de error que se muestra bajo el campo; null si no hay. */
  error: {
    type: String,
    default: null,
  },
  requerido: {
    type: Boolean,
    default: false,
  },
  /** Permite quitar el cliente (las juntas lo piden opcional). */
  limpiable: {
    type: Boolean,
    default: false,
  },
  /** Id del texto de ayuda que describe el campo. */
  describedBy: {
    type: String,
    default: null,
  },
  /** Ayuda cuando no hay resultados; reemplaza a la de la cartera. Vacía: la ayuda de siempre. */
  ayudaSinResultados: {
    type: String,
    default: '',
  },
  /** Deja dar de alta un cliente provisional con el texto buscado; en falso solo se elige entre los que ya existen. */
  permitirAlta: {
    type: Boolean,
    default: true,
  },
  /** Servicio con `buscarClientesElegibles` y `crearClienteProvisional` (se inyecta en pruebas; por omisión, el real). */
  servicio: {
    type: Object,
    default: null,
  },
})

const emit = defineEmits(['update:modelValue', 'elegido'])

const session = useSessionStore()
const $q = useQuasar()

const campo = ref(null)
const dialogoAbierto = ref(false)
const elegibles = ref([])
const cargada = ref(false)
const cargando = ref(false)
const errorCarga = ref(false)
// Opción que la persona acaba de elegir o agregar: su nombre sigue visible aunque la lista cambie.
const elegidaAhora = ref(null)

const opcionActual = computed(() => {
  if (props.modelValue === null) return null
  if (elegidaAhora.value?.id === props.modelValue) return elegidaAhora.value
  if (props.actual?.id === props.modelValue) return props.actual
  return null
})

const opciones = computed(() => opcionesDeCartera(elegibles.value, opcionActual.value))
const etiqueta = computed(
  () => opciones.value.find((opcion) => opcion.value === props.modelValue)?.label ?? '',
)

/** Lee toda la cartera de una vez; devuelve true si quedó cargada. */
const cargar = async () => {
  cargando.value = true
  errorCarga.value = false
  try {
    const buscar = props.servicio?.buscarClientesElegibles ?? buscarClientesElegibles
    elegibles.value = await buscar({ limite: LIMITE_CARTERA })
    cargada.value = true
    return true
  } catch {
    errorCarga.value = true
    return false
  } finally {
    cargando.value = false
  }
}

/** Abre el diálogo; la primera vez (o tras un fallo) carga antes la cartera. */
const abrir = async () => {
  if (cargando.value || dialogoAbierto.value) return
  if (!cargada.value && !(await cargar())) return
  dialogoAbierto.value = true
}

/** Da de alta el texto buscado como cliente provisional; devuelve el cliente o null si falló. */
const agregarProvisional = async (nombre) => {
  try {
    const crear = props.servicio?.crearClienteProvisional ?? crearClienteProvisional
    const cliente = await crear(nombre)
    elegibles.value = [cliente, ...elegibles.value]
    $q.notify({
      type: 'positive',
      message: `Se agregó «${cliente.nombre}» como cliente nuevo.`,
      caption: 'Administración lo completará en el catálogo.',
    })
    return cliente
  } catch (error) {
    $q.notify({
      type: 'negative',
      message: 'No se pudo agregar el cliente.',
      caption: error.mensaje ?? 'Revisa tu conexión e inténtalo de nuevo.',
      timeout: 8000,
    })
    return null
  }
}

const alElegir = (id) => {
  const opcion =
    elegibles.value.find((cliente) => cliente.id === id) ??
    (props.actual?.id === id ? props.actual : null)
  elegidaAhora.value = opcion
  emit('update:modelValue', id ?? null)
  emit('elegido', opcion)
}

const quitar = () => {
  elegidaAhora.value = null
  emit('update:modelValue', null)
  emit('elegido', null)
}

// Al cerrar el diálogo el foco vuelve al campo.
watch(dialogoAbierto, (abierto) => {
  if (!abierto) nextTick(() => campo.value?.focus())
})

const focus = () => campo.value?.focus()

defineExpose({ focus })
</script>

<style scoped>
.selector-cliente {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.selector-cliente__antes {
  margin: 0;
  color: var(--dg-texto-tenue);
  font-size: 0.85rem;
  overflow-wrap: anywhere;
}

.selector-cliente__error {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  color: var(--dg-texto-secundario);
  font-size: 0.85rem;
  line-height: 1.45;
}

.selector-cliente__aviso {
  display: flex;
  flex-direction: column;
  gap: 4px;
  color: var(--dg-texto-secundario);
  font-size: 0.85rem;
  line-height: 1.45;
  white-space: normal;
}

.selector-cliente__enlace {
  color: var(--dg-acento);
  font-weight: 600;
}
</style>
