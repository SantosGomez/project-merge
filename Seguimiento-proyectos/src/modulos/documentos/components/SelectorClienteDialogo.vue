<template>
  <!--
    Selector de quién entrega en la recepción: un cliente o un grupo de clientes.
    Pestaña «Clientes»: búsqueda y cuadrícula de 20 tarjetas por página (4
    columnas en escritorio, 3 en tablet horizontal, 2 en tablet y 1 en móvil,
    donde el modal ocupa la pantalla). Pestaña «Grupos» (solo si hay grupos):
    al elegir uno, un segundo paso pide cómo se registra y qué empresas reciben.
  -->
  <q-dialog
    :model-value="modelValue"
    :maximized="$q.screen.lt.sm"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    :transition-duration="220"
    :aria-label="titulo"
    @update:model-value="(abierto) => emit('update:modelValue', abierto)"
  >
    <q-card class="dialogo-selector column no-wrap">
      <q-card-section class="row items-center no-wrap q-pb-sm">
        <div class="col">
          <div class="text-h6 text-weight-bold text-primary">{{ titulo }}</div>
          <div class="text-caption text-grey-8">{{ subtitulo }}</div>
        </div>
        <q-btn
          icon="close"
          flat
          round
          dense
          aria-label="Cerrar sin elegir"
          v-close-popup
          class="control-touch boton-presionable"
        >
        </q-btn>
      </q-card-section>

      <!-- Paso 2 del grupo: cómo se registra y qué empresas reciben -->
      <template v-if="grupoAbierto">
        <q-card-section class="col scroll q-pt-none">
          <q-btn
            flat
            no-caps
            dense
            icon="arrow_back"
            label="Volver a los grupos"
            color="primary"
            class="control-touch boton-presionable q-mb-sm"
            @click="grupoElegido = null"
          />
          <div class="text-subtitle1 text-weight-bold text-grey-9 row items-center q-mb-sm">
            <q-icon name="groups" color="primary" size="20px" class="q-mr-xs" />
            {{ grupoAbierto.label }}
          </div>

          <div class="text-caption text-dg-texto-tenue q-mb-xs">¿Cómo se registra?</div>
          <q-option-group
            v-model="modoGrupo"
            type="radio"
            color="primary"
            :options="[
              { value: 'EMPRESAS', label: 'Un folio por empresa del grupo' },
              { value: 'GRUPO', label: 'Un solo folio para todo el grupo' },
            ]"
          />
          <div class="text-caption text-dg-texto-tenue q-mt-xs q-mb-md">
            {{
              modoGrupo === 'EMPRESAS'
                ? 'Se crea un documento y un folio por cada empresa marcada, con los mismos datos, firmas y archivos. Cada empresa lo ve en su contador y en su carpeta.'
                : 'Se crea un solo documento a nombre de la empresa principal que elijas; el acuse dice el nombre del grupo.'
            }}
          </div>

          <template v-if="modoGrupo === 'EMPRESAS'">
            <div class="text-caption text-dg-texto-tenue q-mb-xs">Empresas que reciben folio *</div>
            <q-option-group
              v-model="clientesGrupo"
              type="checkbox"
              color="primary"
              :options="opcionesEmpresas"
            />
          </template>
          <template v-else>
            <div class="text-caption text-dg-texto-tenue q-mb-xs">
              Empresa principal (a su nombre va el folio) *
            </div>
            <q-option-group
              v-model="principal"
              type="radio"
              color="primary"
              :options="opcionesEmpresas"
            />
          </template>
        </q-card-section>

        <q-card-section class="row items-center justify-end q-gutter-sm q-pt-none">
          <div v-if="!grupoCompleto" class="col text-caption text-grey-8" aria-live="polite">
            {{
              modoGrupo === 'EMPRESAS'
                ? 'Marca al menos una empresa.'
                : 'Elige la empresa principal.'
            }}
          </div>
          <q-btn
            unelevated
            no-caps
            color="primary"
            icon-right="check"
            label="Usar este grupo"
            :disable="!grupoCompleto"
            class="boton-moderno q-px-md control-touch boton-presionable"
            @click="confirmarGrupo"
          />
        </q-card-section>
      </template>

      <template v-else>
        <q-tabs
          v-if="grupos.length"
          v-model="pestana"
          dense
          no-caps
          inline-label
          align="left"
          active-color="primary"
          indicator-color="primary"
          class="text-grey-8 q-px-md"
        >
          <q-tab name="clientes" icon="person" label="Clientes" />
          <q-tab name="grupos" icon="groups" label="Grupos" />
        </q-tabs>

        <q-card-section :class="grupos.length ? 'q-pt-sm' : 'q-pt-none'">
          <q-input
            v-model="termino"
            :label="pestana === 'grupos' ? 'Buscar grupo o empresa' : 'Buscar cliente'"
            name="buscar-cliente"
            autocomplete="off"
            outlined
            dense
            clearable
            autofocus
            class="input-busqueda-moderno"
            @keydown.enter.prevent="elegirUnico"
          >
            <template #prepend>
              <q-icon name="search" color="primary" />
            </template>
          </q-input>
          <div class="text-caption text-grey-8 q-mt-xs" aria-live="polite">{{ textoConteo }}</div>
        </q-card-section>

        <!-- Pestaña Grupos -->
        <q-card-section v-if="pestana === 'grupos'" class="col scroll q-pt-none">
          <div
            v-if="gruposFiltrados.length === 0"
            class="text-body2 text-grey-8 q-pa-md text-center"
          >
            Ningún grupo coincide con ese nombre o empresa.
          </div>
          <div v-else class="row q-col-gutter-sm">
            <div
              v-for="grupo in gruposFiltrados"
              :key="grupo.value"
              class="col-12 col-sm-6 col-md-4"
            >
              <button
                type="button"
                class="tarjeta-cliente full-width full-height"
                :class="{ 'tarjeta-elegida': grupo.value === grupoActual?.grupoId }"
                :aria-pressed="grupo.value === grupoActual?.grupoId"
                @click="abrirGrupo(grupo.value)"
              >
                <div class="row items-center no-wrap">
                  <q-icon name="groups" color="primary" size="18px" class="q-mr-xs" />
                  <span class="clave-cliente ellipsis">{{ grupo.label }}</span>
                </div>
                <div class="text-caption text-grey-8">
                  {{ grupo.empresas.length }}
                  {{ grupo.empresas.length === 1 ? 'empresa' : 'empresas' }}
                </div>
                <div class="razon-social text-body2 text-grey-9">
                  {{ grupo.empresas.map((e) => e.razonSocial).join(' · ') }}
                </div>
                <q-tooltip :delay="600">{{ grupo.label }}</q-tooltip>
              </button>
            </div>
          </div>
        </q-card-section>

        <!-- Pestaña Clientes -->
        <template v-else>
          <!-- Alta provisional (solo con `permitirAgregar`): el texto buscado como cliente nuevo -->
          <q-card-section v-if="propuestaAlta" class="q-pt-none">
            <q-item
              clickable
              :disable="agregando"
              :aria-busy="agregando"
              class="alta-provisional control-touch boton-presionable"
              @click="agregar"
            >
              <q-item-section avatar>
                <q-icon name="add_business" color="primary" />
              </q-item-section>
              <q-item-section>
                <q-item-label>Agregar «{{ propuestaAlta }}» como cliente nuevo</q-item-label>
                <q-item-label caption>
                  Úsalo si no aparece en la lista; administración lo completará después.
                </q-item-label>
              </q-item-section>
            </q-item>
          </q-card-section>

          <q-card-section class="col scroll q-pt-none">
            <div v-if="filtradas.length === 0" class="text-body2 text-grey-8 q-pa-md text-center">
              <slot name="sin-resultados" :termino="termino">
                {{
                  sinClave
                    ? 'Ningún cliente coincide con esa razón social o RFC.'
                    : ocultarRfc
                      ? 'Ningún cliente coincide con esa clave o razón social.'
                      : 'Ningún cliente coincide con esa clave, razón social o RFC.'
                }}
              </slot>
            </div>

            <div v-else class="row q-col-gutter-sm">
              <div
                v-for="cliente in pagina.elementos"
                :key="cliente.value"
                class="col-12 col-sm-6 col-md-4 col-lg-3"
              >
                <button
                  type="button"
                  class="tarjeta-cliente full-width full-height"
                  :class="{ 'tarjeta-elegida': cliente.value === seleccionado }"
                  :aria-pressed="cliente.value === seleccionado"
                  @click="elegir(cliente.value)"
                >
                  <div class="row items-center no-wrap">
                    <span class="clave-cliente">{{
                      sinClave ? cliente.rfc : cliente.clave || 'Sin clave'
                    }}</span>
                    <q-space />
                    <span v-if="cliente.value === seleccionado" class="text-caption text-primary">
                      <q-icon name="check_circle" size="16px" /> Elegido
                    </span>
                  </div>
                  <div class="razon-social text-body2 text-grey-9">{{ cliente.razonSocial }}</div>
                  <div v-if="cliente.etiquetas?.length" class="row q-gutter-x-xs">
                    <q-badge
                      v-for="etiqueta in cliente.etiquetas"
                      :key="etiqueta"
                      color="dg-acento"
                      :label="etiqueta"
                    />
                  </div>
                  <div v-if="!ocultarRfc" class="text-caption text-grey-8">
                    RFC: {{ textoRfc(cliente.rfc) }}
                  </div>
                  <q-tooltip :delay="600">{{ cliente.razonSocial }}</q-tooltip>
                </button>
              </div>
            </div>
          </q-card-section>

          <q-card-section v-if="pagina.totalPaginas > 1" class="row justify-center q-pt-none">
            <q-pagination
              v-model="paginaActual"
              :max="pagina.totalPaginas"
              :max-pages="5"
              direction-links
              boundary-links
              color="primary"
              aria-label="Páginas de clientes"
            />
          </q-card-section>
        </template>
      </template>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import { useQuasar } from 'quasar'
import {
  filtrarOpcionesClientes,
  paginarClientes,
  textoRfc,
  CLIENTES_POR_PAGINA,
} from '@/modulos/documentos/composables/clientesVista.js'
import { normalizarParaBuscar } from '@/modulos/documentos/logica/normalizar.js'
import { nombreParaAgregar } from '@/utils/selectorClienteCartera.js'

const props = defineProps({
  // Si el modal está abierto (v-model).
  modelValue: { type: Boolean, default: false },
  // Opciones de `opcionesDeClientes`: { value, label, clave, razonSocial, rfc }.
  clientes: { type: Array, default: () => [] },
  // Valor del cliente ya elegido (id, o RFC en el visor de PDFs), para marcar su tarjeta.
  seleccionado: { type: [Number, String], default: null },
  // Grupos activos con empresas: { value, label, empresas: opciones de cliente }.
  grupos: { type: Array, default: () => [] },
  // Grupo ya elegido en el formulario: { grupoId, modoGrupo, clientesGrupo, cliente }.
  grupoActual: { type: Object, default: null },
  // Alta provisional (casos, auditorías, juntas): ofrece el texto buscado como cliente nuevo. Apagado por omisión.
  permitirAgregar: { type: Boolean, default: false },
  // Con `permitirAgregar`: async (nombre) => cliente `{ id, … }` ya agregado a `clientes`, o null si falló
  // (quien la pasa avisa del error).
  agregarCliente: { type: Function, default: null },
  // Oculta la línea del RFC de las tarjetas cuando quien la usa no tiene el RFC (cartera por rol). Apagado por omisión.
  ocultarRfc: { type: Boolean, default: false },
  // Para listas sin clave (visor de PDFs): el RFC encabeza la tarjeta. Se usa junto con `ocultarRfc`.
  sinClave: { type: Boolean, default: false },
})

const emit = defineEmits(['update:modelValue', 'elegir', 'elegir-grupo'])

const $q = useQuasar()

const termino = ref('')
const paginaActual = ref(1)
const pestana = ref('clientes')

const titulo = computed(() => (props.grupos.length ? 'Elegir cliente o grupo' : 'Elegir cliente'))
const subtitulo = computed(() => {
  if (grupoAbierto.value) return 'Indica cómo se registra la entrega del grupo.'
  if (pestana.value === 'grupos')
    return 'Elige el grupo cuando el patrón entrega varias empresas juntas.'
  if (props.sinClave) return 'Busca por razón social o RFC y elige la tarjeta del cliente.'
  if (props.ocultarRfc)
    return 'Busca por clave o razón social y haz clic en la tarjeta del cliente.'
  return 'Busca por clave, razón social o RFC y haz clic en la tarjeta del cliente.'
})

// --- Clientes ---
const filtradas = computed(() => filtrarOpcionesClientes(props.clientes, termino.value ?? ''))
const pagina = computed(() => paginarClientes(filtradas.value, paginaActual.value))

// --- Grupos: se buscan por su nombre o por el de cualquiera de sus empresas ---
const gruposFiltrados = computed(() => {
  const t = normalizarParaBuscar(termino.value ?? '')
  if (!t) return props.grupos
  return props.grupos.filter(
    (g) =>
      normalizarParaBuscar(g.label).includes(t) ||
      filtrarOpcionesClientes(g.empresas, termino.value).length > 0,
  )
})

const textoConteo = computed(() => {
  if (pestana.value === 'grupos') {
    const total = gruposFiltrados.value.length
    return total === 0 ? 'Sin resultados' : `${total} ${total === 1 ? 'grupo' : 'grupos'}`
  }
  const total = filtradas.value.length
  if (total === 0) return 'Sin resultados'
  const desde = (pagina.value.pagina - 1) * CLIENTES_POR_PAGINA + 1
  const hasta = desde + pagina.value.elementos.length - 1
  return `Mostrando ${desde}–${hasta} de ${total} ${total === 1 ? 'cliente' : 'clientes'}`
})

// --- Paso 2 del grupo ---
const grupoElegido = ref(null)
const modoGrupo = ref('EMPRESAS')
const clientesGrupo = ref([])
const principal = ref(null)

const grupoAbierto = computed(
  () => props.grupos.find((g) => g.value === grupoElegido.value) ?? null,
)
const opcionesEmpresas = computed(() =>
  (grupoAbierto.value?.empresas ?? []).map((e) => ({ value: e.value, label: e.label })),
)
const grupoCompleto = computed(() =>
  modoGrupo.value === 'EMPRESAS' ? clientesGrupo.value.length > 0 : principal.value != null,
)

// Abre el paso del grupo. Sin datos previos se marcan todas sus empresas.
const abrirGrupo = (id, previo = null) => {
  const grupo = props.grupos.find((g) => g.value === id)
  if (!grupo) return
  const ids = grupo.empresas.map((e) => e.value)
  grupoElegido.value = id
  modoGrupo.value = previo?.modoGrupo ?? 'EMPRESAS'
  const marcadas = (previo?.clientesGrupo ?? []).filter((c) => ids.includes(c))
  clientesGrupo.value = marcadas.length ? marcadas : ids
  principal.value = ids.includes(previo?.cliente) ? previo.cliente : null
}

const confirmarGrupo = () => {
  if (!grupoCompleto.value) return
  const porEmpresa = modoGrupo.value === 'EMPRESAS'
  emit('elegir-grupo', {
    grupoId: grupoElegido.value,
    modoGrupo: modoGrupo.value,
    clientesGrupo: porEmpresa ? [...clientesGrupo.value] : [],
    cliente: porEmpresa ? null : principal.value,
  })
  emit('update:modelValue', false)
}

// Cada búsqueda empieza en la primera página.
watch(termino, () => {
  paginaActual.value = 1
})

// Al abrir, la búsqueda se vacía. Con un grupo ya elegido se vuelve a su paso con
// lo marcado; si no, la cuadrícula va a la página del cliente elegido.
watch(
  () => props.modelValue,
  (abierto) => {
    if (!abierto) return
    termino.value = ''
    grupoElegido.value = null
    if (props.grupoActual) {
      pestana.value = 'grupos'
      abrirGrupo(props.grupoActual.grupoId, props.grupoActual)
      return
    }
    pestana.value = 'clientes'
    const indice = props.clientes.findIndex((c) => c.value === props.seleccionado)
    paginaActual.value = indice >= 0 ? Math.floor(indice / CLIENTES_POR_PAGINA) + 1 : 1
  },
)

const elegir = (id) => {
  emit('elegir', id)
  emit('update:modelValue', false)
}

// --- Alta provisional ---
const agregando = ref(false)
const propuestaAlta = computed(() =>
  props.permitirAgregar && props.agregarCliente && pestana.value === 'clientes'
    ? nombreParaAgregar(props.clientes, termino.value)
    : null,
)

const agregar = async () => {
  if (agregando.value || !propuestaAlta.value) return
  agregando.value = true
  try {
    const cliente = await props.agregarCliente(propuestaAlta.value)
    if (!cliente) return
    elegir(cliente.id)
  } finally {
    agregando.value = false
  }
}

// Enter en la búsqueda elige si solo queda una opción: «0031» + Enter.
const elegirUnico = () => {
  if (pestana.value === 'grupos') {
    if (gruposFiltrados.value.length === 1) abrirGrupo(gruposFiltrados.value[0].value)
    return
  }
  if (filtradas.value.length === 1) elegir(filtradas.value[0].value)
}
</script>

<style scoped lang="scss">
.dialogo-selector {
  width: 1100px;
  max-width: 92vw;
  max-height: 90vh;
}

// En móvil el modal ocupa toda la pantalla (`maximized`).
.q-dialog__inner--maximized .dialogo-selector {
  max-width: 100vw;
  max-height: 100vh;
}

.tarjeta-cliente {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-height: 104px;
  padding: 10px 12px;
  text-align: left;
  font: inherit;
  color: inherit;
  background: var(--dg-superficie);
  border: 1px solid $secondary-white;
  border-radius: 8px;
  cursor: pointer;
  transition:
    background-color 0.15s,
    border-color 0.15s;

  &:hover {
    background-color: $secondary-white-alternative;
  }

  &:focus-visible {
    outline: 2px solid $primary;
    outline-offset: 2px;
  }
}

.alta-provisional {
  background: var(--dg-superficie);
  border: 1px dashed $primary;
  border-radius: 8px;

  &:focus-visible {
    outline: 2px solid $primary;
    outline-offset: 2px;
  }
}

.tarjeta-elegida {
  border: 2px solid $primary;
}

.clave-cliente {
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: $primary;
}

// Dos líneas como máximo; el nombre completo está en el tooltip.
.razon-social {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
</style>
