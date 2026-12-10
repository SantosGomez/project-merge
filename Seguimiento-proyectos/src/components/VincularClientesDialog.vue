<template>
  <q-dialog
    v-model="dialogoAbierto"
    :maximized="$q.screen.lt.sm"
    :persistent="guardando || hayDatosSinGuardar"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    :transition-duration="220"
    aria-labelledby="vincular-clientes-titulo"
    @show="alAbrir"
    @shake="pedirDescartar"
  >
    <q-card class="vincular-dialog column no-wrap">
      <q-card-section class="vincular-dialog__cabecera">
        <h2 id="vincular-clientes-titulo" class="vincular-dialog__titulo">Vincular clientes</h2>
        <p class="vincular-dialog__ayuda">
          Marca los clientes activos del catálogo que quieres agregar a tu cartera. Los que ya
          tienes aparecen como «Ya en tu cartera».
        </p>
      </q-card-section>

      <q-card-section class="q-pt-none">
        <q-input
          v-model="busqueda"
          autofocus
          dense
          outlined
          clearable
          label="Buscar cliente"
          hint="Busca por clave, nombre o RFC; no importan mayúsculas ni acentos."
          for="vincular-buscar"
          autocomplete="off"
          class="vincular-dialog__buscador"
        >
          <template #prepend>
            <q-icon name="search" aria-hidden="true" />
          </template>
        </q-input>
        <div
          v-if="!cargando && !errorCarga"
          class="vincular-dialog__conteo text-caption"
          aria-live="polite"
        >
          {{ textoConteo }}
        </div>
      </q-card-section>

      <q-card-section class="col scroll q-pt-none">
        <div v-if="cargando" class="vincular-dialog__cargando" aria-busy="true">
          <q-skeleton v-for="n in 4" :key="n" type="rect" height="88px" />
        </div>

        <div v-else-if="errorCarga" class="error-banner vincular-dialog__error" role="alert">
          <span>{{ errorCarga.mensaje ?? 'No se pudo leer el catálogo de clientes.' }}</span>
          <q-btn
            flat
            no-caps
            dense
            icon="refresh"
            label="Reintentar"
            color="primary"
            class="control-touch boton-presionable"
            @click="cargarCatalogo"
          />
        </div>

        <p v-else-if="filtrados.length === 0" class="vincular-dialog__vacio" role="status">
          <template v-if="textoBuscado">
            Ningún cliente activo coincide con «{{ textoBuscado }}». Prueba con otra clave, nombre o
            RFC.
          </template>
          <template v-else> No hay clientes activos para vincular. </template>
        </p>

        <div v-else class="row q-col-gutter-sm" role="group" aria-label="Clientes del catálogo">
          <div
            v-for="cliente in pagina.elementos"
            :key="cliente.value"
            class="col-12 col-sm-6 col-md-4 col-lg-3"
          >
            <button
              type="button"
              class="tarjeta-cliente full-width full-height"
              :class="{
                'tarjeta-elegida': estaSeleccionado(cliente),
                'tarjeta-vinculada': cliente.vinculado,
              }"
              :aria-pressed="estaSeleccionado(cliente)"
              :disabled="cliente.vinculado"
              @click="alternar(cliente)"
            >
              <div class="row items-center no-wrap">
                <span class="clave-cliente">{{ cliente.clave || 'Sin clave' }}</span>
                <q-space />
                <span v-if="cliente.vinculado" class="text-caption text-dg-texto-tenue">
                  Ya en tu cartera
                </span>
                <span v-else-if="estaSeleccionado(cliente)" class="text-caption text-primary">
                  <q-icon name="check_circle" size="16px" aria-hidden="true" /> Marcado
                </span>
              </div>
              <div class="razon-social text-body2">{{ cliente.razonSocial }}</div>
              <div class="text-caption text-dg-texto-tenue">RFC: {{ textoRfc(cliente.rfc) }}</div>
            </button>
          </div>
        </div>

        <div v-if="pagina.totalPaginas > 1" class="row justify-center q-mt-md">
          <q-pagination
            v-model="paginaActual"
            :max="pagina.totalPaginas"
            :max-pages="5"
            direction-links
            boundary-links
            color="primary"
            aria-label="Páginas de clientes"
          />
        </div>

        <div v-if="avisoMaximo" class="error-banner vincular-dialog__error-vincular" role="status">
          {{ avisoMaximo }}
        </div>
        <div v-if="errorVincular" class="error-banner vincular-dialog__error-vincular" role="alert">
          {{ errorVincular }}
        </div>
      </q-card-section>

      <q-separator />

      <q-card-actions class="vincular-dialog__pie q-pa-md">
        <div class="vincular-dialog__seleccionados text-body2" aria-live="polite">
          {{
            seleccionados.length === 1 ? '1 seleccionado' : `${seleccionados.length} seleccionados`
          }}
        </div>
        <q-space />
        <q-btn
          flat
          no-caps
          color="primary"
          label="Cancelar"
          class="control-touch boton-presionable"
          :disable="guardando"
          @click="cerrar"
        />
        <q-btn
          unelevated
          no-caps
          color="primary"
          :label="
            guardando
              ? 'Vinculando…'
              : seleccionados.length
                ? `Vincular (${seleccionados.length})`
                : 'Vincular'
          "
          icon="person_add"
          class="control-touch boton-presionable"
          :loading="guardando"
          :disable="guardando || seleccionados.length === 0"
          @click="vincular"
        />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import { useQuasar } from 'quasar'
import { listarMiCartera, buscarEnCatalogo, vincularClientes } from '../services/carteraService.js'
import {
  opcionesDeClientes,
  filtrarOpcionesClientes,
  paginarClientes,
  textoRfc,
  CLIENTES_POR_PAGINA,
} from '../modulos/documentos/composables/clientesVista.js'

const dialogoAbierto = defineModel({ type: Boolean, default: false })
const emit = defineEmits(['vinculados'])

const $q = useQuasar()
const DIALOGO = {
  transitionShow: 'dialogo-entra',
  transitionHide: 'dialogo-sale',
  transitionDuration: 220,
}

// El backend acepta hasta 50 clientes por vinculación.
const MAXIMO_POR_VEZ = 50

const busqueda = ref('')
const paginaActual = ref(1)
// Todo el catálogo activo se carga una vez; la búsqueda y las páginas se resuelven en pantalla.
const catalogo = ref([])
const cargando = ref(false)
const errorCarga = ref(null)
const guardando = ref(false)
const errorVincular = ref('')
const avisoMaximo = ref('')

// Ids marcados: se guardan aparte de la lista para que una búsqueda o un cambio de página no los pierdan.
const seleccionados = ref([])
const hayDatosSinGuardar = computed(() => seleccionados.value.length > 0)
const estaSeleccionado = (cliente) => seleccionados.value.includes(cliente.value)
const textoBuscado = computed(() => (busqueda.value ?? '').trim())

const filtrados = computed(() => filtrarOpcionesClientes(catalogo.value, busqueda.value ?? ''))
const pagina = computed(() => paginarClientes(filtrados.value, paginaActual.value))

const textoConteo = computed(() => {
  const total = filtrados.value.length
  if (total === 0) return 'Sin resultados'
  const desde = (pagina.value.pagina - 1) * CLIENTES_POR_PAGINA + 1
  const hasta = desde + pagina.value.elementos.length - 1
  return `Mostrando ${desde}–${hasta} de ${total} ${total === 1 ? 'cliente' : 'clientes'}`
})

// Cada búsqueda empieza en la primera página.
watch(busqueda, () => {
  paginaActual.value = 1
})

const pedirDescartar = () => {
  if (guardando.value) return
  $q.dialog({
    ...DIALOGO,
    title: '¿Descartar los cambios?',
    message: 'Los clientes que marcaste no se vincularán a tu cartera.',
    cancel: {
      label: 'Seguir editando',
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
  if (hayDatosSinGuardar.value) pedirDescartar()
  else dialogoAbierto.value = false
}

const alternar = (cliente) => {
  if (cliente.vinculado) return
  errorVincular.value = ''
  avisoMaximo.value = ''
  if (estaSeleccionado(cliente)) {
    seleccionados.value = seleccionados.value.filter((id) => id !== cliente.value)
    return
  }
  if (seleccionados.value.length >= MAXIMO_POR_VEZ) {
    avisoMaximo.value = `Puedes vincular hasta ${MAXIMO_POR_VEZ} clientes por vez. Vincula estos y vuelve a abrir esta ventana para agregar más.`
    return
  }
  seleccionados.value = [...seleccionados.value, cliente.value]
}

// Lee el catálogo activo completo y la cartera propia (para marcar «Ya en tu cartera»).
const cargarCatalogo = async () => {
  if (cargando.value) return
  cargando.value = true
  errorCarga.value = null
  try {
    const [lista, cartera] = await Promise.all([
      buscarEnCatalogo({ todos: true }),
      listarMiCartera(),
    ])
    const enCartera = new Set(cartera.map((cliente) => cliente.id))
    const vinculado = new Map(lista.map((cliente) => [cliente.id, enCartera.has(cliente.id)]))
    catalogo.value = opcionesDeClientes(
      lista.map((cliente) => ({ ...cliente, razonSocial: cliente.nombre })),
    ).map((opcion) => ({ ...opcion, vinculado: vinculado.get(opcion.value) }))
  } catch (error) {
    errorCarga.value = error
  } finally {
    cargando.value = false
  }
}

// Cada vez que se abre: empieza limpio y relee el catálogo.
const alAbrir = () => {
  busqueda.value = ''
  paginaActual.value = 1
  catalogo.value = []
  seleccionados.value = []
  errorVincular.value = ''
  avisoMaximo.value = ''
  cargarCatalogo()
}

const vincular = async () => {
  if (guardando.value || seleccionados.value.length === 0) return
  guardando.value = true
  errorVincular.value = ''
  try {
    const resultado = await vincularClientes([...seleccionados.value])
    dialogoAbierto.value = false
    emit('vinculados', resultado)
  } catch (error) {
    errorVincular.value =
      error?.mensaje ??
      'No se pudieron vincular los clientes. Revisa tu conexión y vuelve a intentarlo.'
  } finally {
    guardando.value = false
  }
}
</script>

<style scoped lang="scss">
.vincular-dialog {
  width: 1100px;
  max-width: 94vw;
  max-height: 90vh;
}

// En móvil el modal ocupa toda la pantalla (`maximized`).
.q-dialog__inner--maximized .vincular-dialog {
  max-width: 100vw;
  max-height: 100vh;
}

.vincular-dialog__cabecera {
  padding-bottom: 8px;
}

.vincular-dialog__titulo {
  margin: 0;
  font-size: 1.2rem;
  font-weight: 700;
  color: var(--dg-texto);
}

.vincular-dialog__ayuda {
  margin: 4px 0 0;
  color: var(--dg-texto-secundario);
  font-size: 0.9rem;
  line-height: 1.45;
}

.vincular-dialog__buscador {
  margin-bottom: 4px;
}

.vincular-dialog__conteo {
  margin-top: 4px;
  color: var(--dg-texto-secundario);
}

.vincular-dialog__cargando {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 8px;
}

.vincular-dialog__error {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.vincular-dialog__error-vincular {
  margin-top: 12px;
}

.vincular-dialog__vacio {
  margin: 0;
  padding: 16px 0;
  text-align: center;
  color: var(--dg-texto-secundario);
  overflow-wrap: anywhere;
}

.vincular-dialog__pie {
  flex-wrap: nowrap;
  gap: 8px;
}

.vincular-dialog__seleccionados {
  color: var(--dg-texto-secundario);
  font-weight: 600;
}

.tarjeta-cliente {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-height: 104px;
  padding: 10px 12px;
  text-align: left;
  font: inherit;
  color: var(--dg-texto);
  background: var(--dg-superficie);
  border: 1px solid var(--dg-borde);
  border-radius: 8px;
  cursor: pointer;
  transition:
    background-color 0.15s,
    border-color 0.15s;

  &:hover:not(:disabled) {
    background-color: var(--dg-fondo-hover);
  }

  &:focus-visible {
    outline: 2px solid var(--q-primary);
    outline-offset: 2px;
  }

  &:disabled {
    cursor: not-allowed;
    background: var(--dg-fondo-panel);
  }
}

.tarjeta-elegida {
  border: 2px solid var(--q-primary);
}

.clave-cliente {
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: var(--q-primary);
}

// Dos líneas como máximo; el nombre completo está en el tooltip.
.razon-social {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  overflow-wrap: anywhere;
}

@media (max-width: 599px) {
  .vincular-dialog__pie {
    flex-wrap: wrap;
  }
}
</style>
