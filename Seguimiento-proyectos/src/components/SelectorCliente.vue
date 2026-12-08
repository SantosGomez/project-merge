<template>
  <div class="selector-cliente">
    <q-select
      ref="selector"
      :model-value="modelValue"
      :for="inputId"
      :options="opciones"
      option-value="id"
      option-label="nombre"
      :placeholder="placeholder"
      outlined
      dense
      options-dense
      use-input
      hide-selected
      fill-input
      input-debounce="250"
      :clearable="limpiable"
      dropdown-icon="expand_more"
      popup-content-class="menu-seleccion-custom"
      transition-show="jump-down"
      transition-hide="jump-up"
      :transition-duration="180"
      class="selector-moderno"
      emit-value
      map-options
      :aria-required="requerido ? 'true' : 'false'"
      :aria-describedby="describedBy"
      :error="!!error"
      :error-message="error"
      @filter="filtrar"
      @update:model-value="alElegir"
    >
      <template #prepend>
        <q-icon name="business">
          <q-tooltip
            >Escribe para buscar un cliente y elígelo de la lista. Si no aparece, puedes agregarlo
            con el nombre que escribiste.</q-tooltip
          >
        </q-icon>
      </template>

      <template #option="{ itemProps, opt, selected }">
        <q-item
          v-bind="itemProps"
          :class="['item-opcion-custom', { 'opcion-seleccionada': selected }]"
        >
          <q-item-section>
            <q-item-label>{{ opt.nombre }}</q-item-label>
            <q-item-label v-if="opt.clave" caption>Clave {{ opt.clave }}</q-item-label>
          </q-item-section>
          <q-item-section v-if="selected" side>
            <q-icon name="check" size="18px" color="primary" />
          </q-item-section>
        </q-item>
      </template>

      <template #after-options>
        <q-item
          v-if="puedeAgregar"
          clickable
          :disable="creando"
          class="item-opcion-custom selector-cliente__agregar"
          @click="agregarManual"
        >
          <q-item-section avatar>
            <q-icon name="add_business" color="primary" />
          </q-item-section>
          <q-item-section>
            <q-item-label>Agregar «{{ textoBuscado }}» como cliente nuevo</q-item-label>
            <q-item-label caption>
              Úsalo si no aparece en la lista; administración lo completará después.
            </q-item-label>
          </q-item-section>
        </q-item>
      </template>

      <template #no-option>
        <q-item
          v-if="puedeAgregar && !cargando"
          clickable
          :disable="creando"
          class="item-opcion-custom selector-cliente__agregar"
          @click="agregarManual"
        >
          <q-item-section avatar>
            <q-icon name="add_business" color="primary" />
          </q-item-section>
          <q-item-section>
            <q-item-label>Agregar «{{ textoBuscado }}» como cliente nuevo</q-item-label>
            <q-item-label caption>
              Úsalo si no aparece en la lista; administración lo completará después.
            </q-item-label>
          </q-item-section>
        </q-item>
        <q-item v-if="cargando">
          <q-item-section class="selector-cliente__aviso" role="status">
            Buscando clientes…
          </q-item-section>
        </q-item>
        <q-item v-else-if="errorCarga">
          <q-item-section class="selector-cliente__aviso" role="alert">
            No se pudo cargar la lista de clientes. Revisa tu conexión y vuelve a escribir en el
            campo para intentarlo de nuevo.
          </q-item-section>
        </q-item>
        <q-item v-else>
          <q-item-section class="selector-cliente__aviso" role="status">
            <span v-if="textoBuscado">Ningún cliente coincide con «{{ textoBuscado }}».</span>
            <span v-else>Todavía no hay clientes que puedas elegir.</span>
            <span v-if="ayudaSinResultados">{{ ayudaSinResultados }}</span>
            <span v-else-if="session.trabajaCasos">
              Si el cliente ya existe, vincúlalo desde
              <router-link :to="{ name: 'mi-perfil' }" class="selector-cliente__enlace"
                >Mi perfil</router-link
              >
              con «Vincular clientes».
              <template v-if="!puedeAgregar">
                Si no existe, pídele a administración que lo dé de alta en Ajustes.
              </template>
            </span>
            <span v-else-if="!puedeAgregar">
              Pídele a administración que lo dé de alta en Ajustes.
            </span>
          </q-item-section>
        </q-item>
      </template>
    </q-select>

    <p v-if="antes" class="selector-cliente__antes">
      Antes: {{ antes }}. Elige el cliente del catálogo que corresponde.
    </p>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useQuasar } from 'quasar'

import {
  buscarClientesElegibles,
  crearClienteProvisional,
} from '../services/clienteElegibleService.js'
import { textoDeBusqueda } from '../utils/carteraClientes.js'
import { useSessionStore } from '../stores/session.js'

/*
 * Selector de cliente del catálogo para casos, asignación de casos, auditorías y juntas (63b-2).
 * Busca en GET /clientes/elegibles (solo los que la persona puede elegir, sin acentos ni mayúsculas)
 * y devuelve el id del cliente. Muestra siempre la opción actual del registro, aunque ya no sea
 * elegible (se desactivó o salió de la cartera), para que se vea qué tiene guardado.
 */
const props = defineProps({
  /** Id del cliente elegido; null mientras no se elige ninguno. */
  modelValue: {
    type: Number,
    default: null,
  },
  /** Cliente que ya tiene el registro, `{ id, nombre }`; se muestra aunque no esté en los resultados. */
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
  /**
   * Ayuda cuando no hay resultados; reemplaza a la de la cartera (p. ej. en Honorarios, que busca en todo el
   * catálogo). Vacía: la ayuda de siempre.
   */
  ayudaSinResultados: {
    type: String,
    default: '',
  },
  /** Servicio con `buscarClientesElegibles` (se inyecta en pruebas; por omisión, el real). */
  servicio: {
    type: Object,
    default: null,
  },
})

const emit = defineEmits(['update:modelValue', 'elegido'])

const session = useSessionStore()

const $q = useQuasar()
const selector = ref(null)
const creando = ref(false)
const encontrados = ref([])
const textoBuscado = ref('')
const cargando = ref(false)
const errorCarga = ref(false)
// Opción que la persona acaba de elegir: así su nombre sigue visible aunque la búsqueda cambie.
const elegidaAhora = ref(null)
let turnoDeBusqueda = 0

const opcionActual = computed(() => {
  if (props.modelValue === null) return null
  if (elegidaAhora.value?.id === props.modelValue) return elegidaAhora.value
  if (props.actual?.id === props.modelValue) return props.actual
  return null
})

// Los resultados de la búsqueda y, al final, la opción actual si no vino en ellos.
const opciones = computed(() => {
  const actual = opcionActual.value
  if (!actual || encontrados.value.some((cliente) => cliente.id === actual.id)) {
    return encontrados.value
  }
  return [...encontrados.value, actual]
})

/** Busca en el servidor mientras se escribe; con 1 solo carácter no consulta (`textoDeBusqueda`). */
const filtrar = (valor, update, abort) => {
  // Con el relleno del campo, al abrir el valor es el nombre elegido: eso no es una búsqueda.
  const escrito = valor === opcionActual.value?.nombre ? '' : valor
  const texto = textoDeBusqueda(escrito)
  if (texto === null) {
    abort()
    return
  }

  const buscar = props.servicio?.buscarClientesElegibles ?? buscarClientesElegibles
  const turno = ++turnoDeBusqueda
  cargando.value = true
  errorCarga.value = false
  buscar({ q: texto })
    .then((lista) => {
      if (turno !== turnoDeBusqueda) return abort()
      return update(() => {
        textoBuscado.value = texto
        encontrados.value = lista
      })
    })
    .catch(() => {
      if (turno !== turnoDeBusqueda) return abort()
      return update(() => {
        textoBuscado.value = texto
        encontrados.value = []
        errorCarga.value = true
      })
    })
    .finally(() => {
      if (turno === turnoDeBusqueda) cargando.value = false
    })
}

const normalizarNombre = (texto) =>
  String(texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()

// Se ofrece «Agregar» con el texto buscado cuando ningún resultado se llama igual (sin acentos ni mayúsculas).
const puedeAgregar = computed(() => {
  const texto = textoBuscado.value.trim()
  if (texto === '' || errorCarga.value) return false
  const clave = normalizarNombre(texto)
  return !encontrados.value.some((cliente) => normalizarNombre(cliente.nombre) === clave)
})

/** Da de alta el texto buscado como cliente provisional y lo deja elegido. */
const agregarManual = async () => {
  if (creando.value) return
  creando.value = true
  try {
    const crear = props.servicio?.crearClienteProvisional ?? crearClienteProvisional
    const cliente = await crear(textoBuscado.value.trim())
    encontrados.value = [cliente, ...encontrados.value]
    elegidaAhora.value = cliente
    emit('update:modelValue', cliente.id)
    emit('elegido', cliente)
    selector.value?.hidePopup()
    $q.notify({
      type: 'positive',
      message: `Se agregó «${cliente.nombre}» como cliente nuevo.`,
      caption: 'Administración lo completará en el catálogo.',
    })
  } catch (error) {
    $q.notify({
      type: 'negative',
      message: 'No se pudo agregar el cliente.',
      caption: error.mensaje ?? 'Revisa tu conexión e inténtalo de nuevo.',
      timeout: 8000,
    })
  } finally {
    creando.value = false
  }
}

const alElegir = (id) => {
  const opcion = opciones.value.find((cliente) => cliente.id === id) ?? null
  elegidaAhora.value = opcion
  emit('update:modelValue', id ?? null)
  emit('elegido', opcion)
}

const focus = () => selector.value?.focus()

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
