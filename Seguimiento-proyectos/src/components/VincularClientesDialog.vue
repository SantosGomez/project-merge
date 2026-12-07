<template>
  <q-dialog
    v-model="dialogoAbierto"
    :persistent="guardando || hayDatosSinGuardar"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    :transition-duration="220"
    aria-labelledby="vincular-clientes-titulo"
    @show="alAbrir"
    @shake="pedirDescartar"
  >
    <q-card class="vincular-dialog">
      <q-card-section class="vincular-dialog__cabecera">
        <h2 id="vincular-clientes-titulo" class="vincular-dialog__titulo">Vincular clientes</h2>
        <p class="vincular-dialog__ayuda">
          Busca clientes activos del catálogo y agrégalos a tu cartera. Los que ya tienes aparecen
          marcados.
        </p>
      </q-card-section>

      <q-card-section class="vincular-dialog__cuerpo">
        <q-input
          v-model="busqueda"
          autofocus
          dense
          outlined
          clearable
          label="Buscar cliente"
          hint="Escribe al menos 2 caracteres; no importan mayúsculas ni acentos."
          for="vincular-buscar"
          class="vincular-dialog__buscador"
          @update:model-value="alEscribir"
        >
          <template #prepend>
            <q-icon name="search" aria-hidden="true" />
          </template>
        </q-input>

        <div v-if="cargando" class="vincular-dialog__cargando" aria-busy="true">
          <q-skeleton v-for="n in 3" :key="n" type="rect" height="44px" />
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
            @click="buscarCatalogo"
          />
        </div>

        <p v-else-if="resultados.length === 0" class="vincular-dialog__vacio" role="status">
          <template v-if="textoBuscado.length >= 2">
            Ningún cliente activo coincide con «{{ textoBuscado }}». Prueba con otro nombre.
          </template>
          <template v-else> No hay clientes activos para vincular. </template>
        </p>

        <q-list
          v-else
          bordered
          separator
          class="vincular-dialog__lista"
          aria-label="Clientes del catálogo"
        >
          <q-item
            v-for="cliente in resultados"
            :key="cliente.id"
            clickable
            :disable="cliente.vinculado"
            class="vincular-dialog__item"
            @click="alternar(cliente)"
          >
            <q-item-section avatar>
              <q-checkbox
                :model-value="estaSeleccionado(cliente)"
                :disable="cliente.vinculado"
                color="primary"
                dense
                :aria-label="`Vincular a ${cliente.nombre}`"
                @update:model-value="alternar(cliente)"
                @click.stop
              />
            </q-item-section>
            <q-item-section>
              <q-item-label class="vincular-dialog__nombre">{{ cliente.nombre }}</q-item-label>
              <q-item-label caption>
                {{ cliente.clave ? `Clave: ${cliente.clave}` : 'Sin clave' }}
              </q-item-label>
            </q-item-section>
            <q-item-section v-if="cliente.vinculado" side>
              <q-chip
                dense
                outline
                color="dg-texto-tenue"
                label="Ya en tu cartera"
                class="vincular-dialog__chip"
              />
            </q-item-section>
          </q-item>
        </q-list>

        <div v-if="errorVincular" class="error-banner vincular-dialog__error-vincular" role="alert">
          {{ errorVincular }}
        </div>
      </q-card-section>

      <q-separator />

      <q-card-actions align="right" class="q-pa-md">
        <q-btn
          flat
          no-caps
          color="primary"
          label="Cancelar"
          class="control-touch boton-presionable"
          :disable="guardando"
          @click="cerrar"
        >
          <q-tooltip>Descarta la selección y cierra el diálogo.</q-tooltip>
        </q-btn>
        <q-btn
          unelevated
          no-caps
          color="primary"
          :label="guardando ? 'Vinculando…' : 'Vincular'"
          icon="person_add"
          class="control-touch boton-presionable"
          :loading="guardando"
          :disable="guardando || seleccionados.length === 0"
          @click="vincular"
        >
          <q-tooltip>Agrega los clientes marcados a tu cartera.</q-tooltip>
        </q-btn>
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { ref, computed } from 'vue'
import { useQuasar } from 'quasar'
import { listarMiCartera, buscarEnCatalogo, vincularClientes } from '../services/carteraService.js'
import { textoDeBusqueda } from '../utils/carteraClientes.js'

const dialogoAbierto = defineModel({ type: Boolean, default: false })
const emit = defineEmits(['vinculados'])

const $q = useQuasar()
const DIALOGO = {
  transitionShow: 'dialogo-entra',
  transitionHide: 'dialogo-sale',
  transitionDuration: 220,
}

const busqueda = ref('')
const resultados = ref([])
const cargando = ref(false)
const errorCarga = ref(null)
const guardando = ref(false)
const errorVincular = ref('')
let temporizadorBusqueda = null

// Ids marcados: se guardan aparte de los resultados para que una búsqueda nueva no los pierda.
const seleccionados = ref([])
const hayDatosSinGuardar = computed(() => seleccionados.value.length > 0)
const estaSeleccionado = (cliente) => seleccionados.value.includes(cliente.id)
const textoBuscado = computed(() => textoDeBusqueda(busqueda.value) ?? '')
let hayBusquedaPendiente = false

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

const alEscribir = () => {
  clearTimeout(temporizadorBusqueda)
  // Con un solo carácter no se consulta: se conservan los resultados que ya estaban.
  if (textoDeBusqueda(busqueda.value) === null) return
  temporizadorBusqueda = setTimeout(buscarCatalogo, 300)
}

const alternar = (cliente) => {
  if (cliente.vinculado) return
  errorVincular.value = ''
  seleccionados.value = estaSeleccionado(cliente)
    ? seleccionados.value.filter((id) => id !== cliente.id)
    : [...seleccionados.value, cliente.id]
}

// Relee el catálogo con el texto escrito y marca los que ya están en la cartera.
const buscarCatalogo = async () => {
  if (guardando.value) return
  // Una búsqueda escrita mientras otra está en curso se repite al terminar, no se descarta.
  if (cargando.value) {
    hayBusquedaPendiente = true
    return
  }
  const texto = textoDeBusqueda(busqueda.value)
  if (texto === null) return
  cargando.value = true
  errorCarga.value = null
  try {
    const [lista, cartera] = await Promise.all([
      buscarEnCatalogo({ q: texto, limite: 25 }),
      listarMiCartera(),
    ])
    const enCartera = new Set(cartera.map((cliente) => cliente.id))
    resultados.value = lista.map((cliente) => ({
      ...cliente,
      vinculado: enCartera.has(cliente.id),
    }))
  } catch (error) {
    errorCarga.value = error
  } finally {
    cargando.value = false
    if (hayBusquedaPendiente) {
      hayBusquedaPendiente = false
      buscarCatalogo()
    }
  }
}

// Cada vez que se abre: empieza limpio y muestra los primeros clientes activos.
const alAbrir = () => {
  busqueda.value = ''
  resultados.value = []
  seleccionados.value = []
  errorVincular.value = ''
  hayBusquedaPendiente = false
  buscarCatalogo()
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

<style scoped>
.vincular-dialog {
  width: 560px;
  max-width: 94vw;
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
  margin-bottom: 12px;
}

.vincular-dialog__cargando {
  display: flex;
  flex-direction: column;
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

.vincular-dialog__lista {
  max-height: 42vh;
  overflow-y: auto;
  border-color: var(--dg-borde);
  border-radius: 10px;
}

.vincular-dialog__nombre {
  color: var(--dg-texto);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.vincular-dialog__chip {
  margin: 0;
}

@media (max-width: 599px) {
  .vincular-dialog {
    width: 100%;
  }
}
</style>
