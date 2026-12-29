<template>
  <q-dialog
    v-model="dialogoAbierto"
    :persistent="guardando || hayDatosSinGuardar"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    :transition-duration="220"
    aria-labelledby="obligaciones-cliente-titulo"
    @shake="pedirDescartar"
  >
    <q-card class="obligaciones-cliente">
      <q-form
        class="obligaciones-cliente__form"
        novalidate
        aria-label="Formulario de obligaciones del cliente"
        @submit="guardar"
      >
        <q-card-section>
          <h2 id="obligaciones-cliente-titulo" class="obligaciones-cliente__titulo">
            Obligaciones del cliente
          </h2>
          <p v-if="cliente?.nombre" class="obligaciones-cliente__cliente">{{ cliente.nombre }}</p>
          <p class="obligaciones-cliente__ayuda">
            Marca las obligaciones fiscales que le aplican a este cliente. El tablero mensual solo
            mostrará las que marques.
          </p>
        </q-card-section>

        <q-card-section class="obligaciones-cliente__cuerpo">
          <div v-if="cargando" class="obligaciones-cliente__estado" role="status">
            <q-spinner color="primary" size="24px" aria-hidden="true" />
            <span>Cargando las obligaciones…</span>
          </div>

          <div v-else-if="errorDeCarga" class="obligaciones-cliente__estado" role="alert">
            <p class="error-banner">{{ errorDeCarga }}</p>
            <q-btn
              flat
              no-caps
              color="primary"
              label="Reintentar"
              icon="refresh"
              class="control-touch boton-presionable"
              @click="cargar"
            />
          </div>

          <q-list v-else-if="catalogo.length > 0" class="obligaciones-cliente__lista">
            <q-item
              v-for="obligacion in catalogo"
              :key="obligacion.id"
              tag="label"
              class="control-touch"
            >
              <q-item-section side>
                <q-checkbox
                  v-model="elegidas"
                  :val="obligacion.id"
                  :aria-label="obligacion.nombre"
                  color="primary"
                />
              </q-item-section>
              <q-item-section>
                <q-item-label class="obligaciones-cliente__nombre">{{
                  obligacion.nombre
                }}</q-item-label>
                <q-item-label v-if="obligacion.mes_entrega" caption>{{
                  textoDeEntregaAnual(obligacion.mes_entrega)
                }}</q-item-label>
                <q-item-label v-if="obligacion.desde || obligacion.hasta" caption>{{
                  textoDeVigencia(obligacion)
                }}</q-item-label>
              </q-item-section>
            </q-item>
          </q-list>

          <p v-else class="obligaciones-cliente__ayuda">
            Todavía no hay obligaciones en el catálogo. Pide a un administrador que las agregue.
          </p>

          <p v-if="errorGeneral" class="error-banner" role="alert">{{ errorGeneral }}</p>
        </q-card-section>

        <q-card-actions align="right">
          <q-btn
            flat
            no-caps
            label="Cancelar"
            color="primary"
            class="control-touch boton-presionable"
            :disable="guardando"
            @click="cerrar"
          />
          <q-btn
            type="submit"
            color="primary"
            label="Guardar"
            icon="save"
            no-caps
            unelevated
            class="control-touch boton-presionable"
            :loading="guardando"
            :disable="guardando || cargando || !!errorDeCarga"
          />
        </q-card-actions>
      </q-form>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { useQuasar } from 'quasar'

import {
  guardarObligacionesDeCliente,
  obtenerObligaciones,
  obtenerObligacionesDeCliente,
} from '../services/cumplimientosService.js'
import { textoDeEntregaAnual, textoDeVigencia } from '../utils/semaforoCumplimiento.js'

/*
 * «Obligaciones del cliente» (rebanada 104a): qué obligaciones fiscales del catálogo le aplican a un cliente.
 * Carga el catálogo y las obligaciones guardadas al abrirse y guarda el conjunto completo (reemplaza).
 * Emite `guardado` con los ids guardados. La pantalla que lo abre se conecta en la 104b.
 */
const dialogoAbierto = defineModel({ type: Boolean, default: false })

const props = defineProps({
  /** Cliente al que se le editan las obligaciones (`id` y `nombre`). */
  cliente: { type: Object, default: null },
})

const emit = defineEmits(['guardado'])

const $q = useQuasar()

const catalogo = ref([])
const elegidas = ref([])
const inicial = ref([])
const cargando = ref(false)
const guardando = ref(false)
const errorDeCarga = ref('')
const errorGeneral = ref('')

const ordenados = (ids) => [...ids].sort((a, b) => a - b)

const hayDatosSinGuardar = computed(
  () => JSON.stringify(ordenados(elegidas.value)) !== JSON.stringify(ordenados(inicial.value)),
)

const DIALOGO = {
  transitionShow: 'dialogo-entra',
  transitionHide: 'dialogo-sale',
  transitionDuration: 220,
}

// Esc, clic fuera o «Cancelar» con cambios: se pregunta antes de perderlos.
const pedirDescartar = () => {
  if (guardando.value) return
  $q.dialog({
    ...DIALOGO,
    title: '¿Descartar los cambios?',
    message: 'Las obligaciones que marcaste o quitaste no se guardarán.',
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

/** Trae el catálogo y las obligaciones del cliente; un fallo se muestra con opción de reintentar. */
const cargar = async () => {
  if (!props.cliente?.id) return
  cargando.value = true
  errorDeCarga.value = ''
  try {
    const [todas, delCliente] = await Promise.all([
      obtenerObligaciones(),
      obtenerObligacionesDeCliente(props.cliente.id),
    ])
    catalogo.value = todas
    elegidas.value = [...delCliente]
    inicial.value = [...delCliente]
  } catch (fallo) {
    errorDeCarga.value =
      fallo?.mensaje ??
      'No se pudieron cargar las obligaciones. Revisa tu conexión e intenta de nuevo.'
  } finally {
    cargando.value = false
  }
}

// Cada apertura empieza con lo guardado y sin errores de la vez anterior.
watch(dialogoAbierto, (abierto) => {
  if (!abierto) return
  errorGeneral.value = ''
  cargar()
})

const guardar = async () => {
  if (guardando.value || cargando.value || !props.cliente?.id) return
  errorGeneral.value = ''
  guardando.value = true
  try {
    const guardadas = await guardarObligacionesDeCliente(props.cliente.id, elegidas.value)
    inicial.value = [...elegidas.value]
    dialogoAbierto.value = false
    emit('guardado', guardadas)
  } catch (fallo) {
    errorGeneral.value =
      fallo?.mensaje ?? 'No se pudieron guardar las obligaciones. Intenta de nuevo.'
  } finally {
    guardando.value = false
  }
}
</script>

<style scoped>
.obligaciones-cliente {
  width: 100%;
  max-width: 520px;
  min-width: 0;
  border-radius: 12px;
}

.obligaciones-cliente__form,
.obligaciones-cliente__cuerpo {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.obligaciones-cliente__titulo {
  margin: 0 0 6px;
  color: var(--dg-texto);
  font-size: 1.15rem;
  line-height: 1.25;
}

.obligaciones-cliente__cliente {
  margin: 0 0 6px;
  color: var(--dg-texto);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.obligaciones-cliente__ayuda {
  margin: 0;
  color: var(--dg-texto-tenue);
  font-size: 0.85rem;
  line-height: 1.45;
}

.obligaciones-cliente__estado {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  color: var(--dg-texto-tenue);
}

.obligaciones-cliente__nombre {
  color: var(--dg-texto);
  white-space: normal;
  overflow-wrap: anywhere;
}

/* .error-banner vive en app.scss. */
</style>
