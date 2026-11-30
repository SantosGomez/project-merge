<template>
  <q-dialog
    v-model="abierto"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    :transition-duration="220"
    aria-labelledby="ligar-clientes-titulo"
  >
    <q-card class="ligar-clientes">
      <q-card-section class="ligar-clientes__head">
        <div class="ligar-clientes__head-row">
          <span class="ligar-clientes__icono" aria-hidden="true">
            <q-icon name="link" size="18px" />
          </span>
          <div class="ligar-clientes__head-texto">
            <h2 id="ligar-clientes-titulo" class="ligar-clientes__title">Ligar con un cliente</h2>
            <p class="ligar-clientes__ayuda">
              {{ textos.ayuda }} Ligar no cambia el texto: solo lo une con el cliente del catálogo.
            </p>
          </div>
        </div>
      </q-card-section>

      <q-card-section class="ligar-clientes__body">
        <p v-if="pendientes.length === 0" class="ligar-clientes__vacio" role="status">
          {{ textos.vacio }}
        </p>

        <q-list v-else separator class="ligar-clientes__lista" :aria-label="textos.lista">
          <q-item v-for="fila in pendientes" :key="fila.id" class="ligar-clientes__fila">
            <q-item-section class="ligar-clientes__contenido">
              <p class="ligar-clientes__texto">
                <span class="ligar-clientes__etiqueta">Texto actual:</span>
                {{ fila.cliente }}
              </p>
              <p v-if="fila.no_expediente" class="ligar-clientes__detalle">
                Expediente {{ fila.no_expediente }}
              </p>

              <label :for="idDelCampo(fila)" class="ligar-clientes__etiqueta"
                >Cliente del catálogo</label
              >
              <SelectorCliente
                :model-value="estados[fila.id]?.clienteId ?? null"
                :input-id="idDelCampo(fila)"
                :actual="estados[fila.id]?.opcion ?? null"
                :error="estados[fila.id]?.error ?? null"
                @update:model-value="(id) => elegir(fila.id, id)"
                @elegido="(opcion) => guardarOpcion(fila.id, opcion)"
              />

              <p v-if="fila.sugerencias.length > 0" class="ligar-clientes__nota">
                Sugerimos este cliente por su parecido con el texto. Cámbialo si no es el correcto.
              </p>
              <p v-else-if="!estados[fila.id]?.clienteId" class="ligar-clientes__nota" role="note">
                No encontramos un cliente parecido. Búscalo escribiendo en el campo.
                <template v-if="session.trabajaCasos">
                  Si ya existe, vincúlalo desde
                  <router-link :to="{ name: 'mi-perfil' }" class="ligar-clientes__enlace"
                    >Mi perfil</router-link
                  >
                  con «Vincular clientes». Si no existe, pídele a administración que lo dé de alta
                  en Ajustes.
                </template>
                <template v-else-if="session.esAdministrador">
                  Si no existe, puedes darlo de alta en
                  <router-link :to="{ name: 'ajustes' }" class="ligar-clientes__enlace"
                    >Ajustes</router-link
                  >.
                </template>
                <template v-else>Pídele a administración que lo dé de alta en Ajustes.</template>
              </p>
            </q-item-section>

            <q-item-section side class="ligar-clientes__accion">
              <q-btn
                color="primary"
                unelevated
                no-caps
                icon="link"
                label="Ligar"
                class="control-touch boton-presionable"
                :disable="!estados[fila.id]?.clienteId || ocupado"
                :loading="estados[fila.id]?.ligando === true"
                :aria-label="`Ligar «${fila.cliente}» con el cliente elegido`"
                @click="pedirLigar(fila)"
              >
                <q-tooltip
                  >Liga este registro con el cliente elegido, sin cambiar su texto.</q-tooltip
                >
              </q-btn>
            </q-item-section>
          </q-item>
        </q-list>
      </q-card-section>

      <q-card-actions align="right" class="ligar-clientes__pie">
        <q-btn v-close-popup flat no-caps label="Cerrar" class="control-touch boton-presionable">
          <q-tooltip>Cierra esta ventana. Lo que no ligues se queda pendiente.</q-tooltip>
        </q-btn>
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { useQuasar } from 'quasar'

import SelectorCliente from './SelectorCliente.vue'
import { ligar as ligarPorOmision } from '../services/mapeoClientesService.js'
import { useSessionStore } from '../stores/session.js'

/*
 * Mapeo asistido (63c): liga casos o auditorías antiguos con un cliente del catálogo, uno por uno.
 * La lista (`registros`) la lee la pantalla que lo abre; aquí se elige el cliente (con la sugerencia ya
 * puesta si la hay), se confirma y se liga. Ligar no cambia el texto del registro.
 */
const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  /** Qué se liga: los casos o las auditorías de la cuenta. */
  tipo: {
    type: String,
    required: true,
    validator: (valor) => ['casos', 'auditorias'].includes(valor),
  },
  /** Registros sin cliente: `{ id, cliente, no_expediente?, sugerencias: [{ id, clave, nombre }] }`. */
  registros: {
    type: Array,
    default: () => [],
  },
  /** Servicio con `ligar(tipo, id, clienteId)` (se inyecta en pruebas; por omisión, el real). */
  servicio: {
    type: Object,
    default: null,
  },
})

const emit = defineEmits(['update:modelValue', 'ligado'])

const $q = useQuasar()
const session = useSessionStore()

const abierto = computed({
  get: () => props.modelValue,
  set: (valor) => emit('update:modelValue', valor),
})

const TEXTOS = {
  casos: {
    ayuda: 'Elige el cliente del catálogo que corresponde a cada uno de tus casos.',
    vacio: 'Ya no tienes casos sin cliente del catálogo.',
    lista: 'Casos sin cliente del catálogo',
    exito: 'El caso quedó ligado',
  },
  auditorias: {
    ayuda: 'Elige el cliente del catálogo que corresponde a cada auditoría que registraste.',
    vacio: 'Ya no tienes auditorías sin cliente del catálogo.',
    lista: 'Auditorías sin cliente del catálogo',
    exito: 'La auditoría quedó ligada',
  },
}
const textos = computed(() => TEXTOS[props.tipo])

// Por registro: cliente elegido y su opción (para mostrar el nombre), si se está ligando y el error.
const estados = reactive({})
// Registros ya ligados en esta ventana: salen de la lista aunque la relectura de la pantalla falle.
const ligados = ref([])
const ocupado = ref(false)

const pendientes = computed(() =>
  props.registros.filter((fila) => !ligados.value.includes(fila.id)),
)

// La sugerencia viene preseleccionada; lo que la persona ya eligió no se pisa al llegar una lista nueva.
watch(
  () => props.registros,
  (filas) => {
    for (const fila of filas) {
      if (estados[fila.id]) continue
      const sugerida = fila.sugerencias[0] ?? null
      estados[fila.id] = {
        clienteId: sugerida?.id ?? null,
        opcion: sugerida,
        ligando: false,
        error: null,
      }
    }
  },
  { immediate: true },
)

const idDelCampo = (fila) => `ligar-cliente-${props.tipo}-${fila.id}`

const elegir = (id, clienteId) => {
  estados[id].clienteId = clienteId
  estados[id].error = null
  if (clienteId === null) estados[id].opcion = null
}

const guardarOpcion = (id, opcion) => {
  if (opcion) estados[id].opcion = opcion
}

const ligarRegistro = async (fila) => {
  if (ocupado.value) return
  const estado = estados[fila.id]
  ocupado.value = true
  estado.ligando = true
  estado.error = null
  try {
    await (props.servicio?.ligar ?? ligarPorOmision)(props.tipo, fila.id, estado.clienteId)
    ligados.value = [...ligados.value, fila.id]
    $q.notify({
      type: 'positive',
      message: `${textos.value.exito} con «${estado.opcion?.nombre}».`,
    })
    emit('ligado', fila.id)
  } catch (error) {
    estado.error = error?.mensaje ?? 'No se pudo ligar. Revisa tu conexión y vuelve a intentarlo.'
    // Si otra persona o pantalla ya lo ligó, la pantalla relee para mostrar lo actual.
    if (error?.codigoHttp === 409) {
      $q.notify({ type: 'warning', message: 'Ese registro ya estaba ligado; actualicé la lista.' })
      emit('ligado', fila.id)
    }
  } finally {
    estado.ligando = false
    ocupado.value = false
  }
}

// Confirma antes de guardar: el vínculo no se puede deshacer desde aquí.
const pedirLigar = (fila) => {
  if (ocupado.value) return
  const estado = estados[fila.id]
  if (!estado?.clienteId) return
  $q.dialog({
    title: 'Ligar con un cliente',
    message: `¿Ligar «${fila.cliente}» con «${estado.opcion?.nombre}»? El texto no cambia: solo se une con el cliente del catálogo.`,
    cancel: { label: 'Cancelar', flat: true, noCaps: true },
    ok: { label: 'Ligar', color: 'primary', noCaps: true },
    persistent: true,
    focus: 'cancel',
  }).onOk(() => ligarRegistro(fila))
}
</script>

<style scoped>
.ligar-clientes {
  width: min(860px, calc(100vw - 32px));
  max-height: 85vh;
  max-width: none !important;
  min-width: 0;
  border-radius: 12px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.ligar-clientes__head {
  padding: 20px 24px 12px;
}

.ligar-clientes__head-row {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  min-width: 0;
}

.ligar-clientes__icono {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--dg-fondo-seleccion);
  color: var(--dg-acento);
  flex-shrink: 0;
}

.ligar-clientes__head-texto {
  min-width: 0;
}

.ligar-clientes__title {
  margin: 0;
  color: var(--dg-texto);
  font-size: 1.15rem;
  line-height: 1.25;
}

.ligar-clientes__ayuda {
  margin: 4px 0 0;
  color: var(--dg-texto-tenue);
  font-size: 0.85rem;
  line-height: 1.45;
}

.ligar-clientes__body {
  min-width: 0;
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: 4px 24px 16px;
}

.ligar-clientes__vacio {
  margin: 12px 0;
  color: var(--dg-texto-secundario);
}

.ligar-clientes__fila {
  align-items: flex-start;
  gap: 12px;
  padding: 14px 0;
}

.ligar-clientes__contenido {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.ligar-clientes__texto {
  margin: 0;
  color: var(--dg-texto);
  overflow-wrap: anywhere;
}

.ligar-clientes__detalle,
.ligar-clientes__nota {
  margin: 0;
  color: var(--dg-texto-tenue);
  font-size: 0.85rem;
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.ligar-clientes__etiqueta {
  color: var(--dg-texto-secundario);
  font-size: 0.8rem;
  font-weight: 600;
}

.ligar-clientes__enlace {
  color: var(--dg-acento);
  font-weight: 600;
}

.ligar-clientes__accion {
  align-self: flex-start;
  padding-top: 20px;
}

.ligar-clientes__pie {
  border-top: 1px solid var(--dg-borde);
  padding: 8px 16px;
}

@media (max-width: 599px) {
  .ligar-clientes__head,
  .ligar-clientes__body {
    padding-left: 16px;
    padding-right: 16px;
  }

  .ligar-clientes__fila {
    flex-direction: column;
    align-items: stretch;
  }

  .ligar-clientes__accion {
    align-self: stretch;
    padding-top: 0;
    align-items: stretch;
  }
}
</style>
