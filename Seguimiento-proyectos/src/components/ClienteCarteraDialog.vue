<template>
  <q-dialog
    v-model="dialogoAbierto"
    :persistent="guardando || hayDatosSinGuardar"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    :transition-duration="220"
    aria-labelledby="cliente-cartera-titulo"
    @show="formulario.enfocarPrimerCampo()"
    @shake="pedirDescartar"
  >
    <q-card class="cliente-cartera">
      <ClienteFormulario
        ref="formulario"
        :form="form"
        :errores="erroresCampo"
        prefijo="cliente-cartera"
        :es-edicion="esEdicion"
        :guardando="guardando"
        :ayuda="
          esEdicion
            ? 'Corrige los datos del cliente. La clave, el estado y los contadores los cambia un administrador. Los campos con * son obligatorios.'
            : 'Registra un cliente nuevo: queda en tu cartera y en el catálogo del despacho. Los campos con * son obligatorios.'
        "
        ayuda-rfc="12 caracteres (empresa) o 13 (persona física). No puede repetir el de otro cliente."
        :error-general="errorGeneral"
        :validar="validar"
        @guardar="guardar"
        @cancelar="cerrar"
      >
        <template #aviso>
          <p v-if="cliente?.otros_contadores" class="cliente-cartera__aviso" role="status">
            <q-icon name="info" aria-hidden="true" />
            <span
              >Este cliente lo llevan otros contadores. Si cambias sus datos, el cambio también lo
              ven ellos y el módulo de Documentos.</span
            >
          </p>
        </template>
        <template #clave>
          <div class="form-group">
            <span class="form-label">Clave de carpeta</span>
            <p class="cliente-cartera__clave-fija">
              {{
                esEdicion ? (cliente?.clave ?? 'Sin clave todavía') : 'Se asigna sola al guardar'
              }}
            </p>
            <p class="form-help">
              {{
                esEdicion
                  ? 'Solo un administrador puede cambiarla.'
                  : 'Es la siguiente clave libre del despacho.'
              }}
            </p>
          </div>
        </template>
      </ClienteFormulario>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { useQuasar } from 'quasar'

import ClienteFormulario from './ClienteFormulario.vue'
import {
  cambiosDeCliente,
  campoDeErrorCliente,
  erroresVacios,
  formularioDeCliente,
  validarClienteCatalogo,
} from '../services/ajustesService.js'
import { crearClientePropio, editarClientePropio } from '../services/carteraService.js'

/*
 * Alta y edición de un cliente de la cartera propia (Mi perfil, rebanada 100). Los campos son los de la tabla
 * `clientes`: la clave la asigna el servidor al crear (rebanada 168) y aquí nunca se escribe. Al editar solo se
 * envía lo que cambió. Emite `guardado` con el cliente y si fue edición.
 */
const dialogoAbierto = defineModel({ type: Boolean, default: false })

const props = defineProps({
  /** Cliente de la cartera que se edita (con `detalle`); null para dar de alta. */
  cliente: { type: Object, default: null },
})

const emit = defineEmits(['guardado'])

const $q = useQuasar()
const formulario = ref(null)
const esEdicion = computed(() => props.cliente !== null)

const form = reactive(formularioDeCliente(null))
const erroresCampo = reactive(erroresVacios())
const errorGeneral = ref('')
const guardando = ref(false)

// Lo que había al abrir: sirve para saber si hay algo sin guardar.
const inicial = ref(formularioDeCliente(null))

const hayDatosSinGuardar = computed(
  () => Object.keys(cambiosDeCliente(inicial.value, form)).length > 0,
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
    message: 'Lo que escribiste en este formulario se perderá.',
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

// Cada apertura empieza con los datos del cliente (o vacía) y sin errores de la vez anterior.
watch(dialogoAbierto, (abierto) => {
  if (!abierto) return
  inicial.value = formularioDeCliente(props.cliente)
  Object.assign(form, formularioDeCliente(props.cliente))
  Object.assign(erroresCampo, erroresVacios())
  errorGeneral.value = ''
})

/** Muestra el error del backend junto a su campo; si no es de un campo, en el aviso general. */
const mostrarErrorDeGuardado = (fallo) => {
  const mensaje = fallo?.mensaje ?? 'No se pudo guardar el cliente. Intenta de nuevo.'
  const campo = campoDeErrorCliente(mensaje)
  if (campo && campo !== 'clave') {
    erroresCampo[campo] = mensaje
    formulario.value.enfocarPrimerError()
  } else {
    errorGeneral.value = mensaje
  }
}

const validar = () =>
  validarClienteCatalogo(form, {
    claveObligatoria: false,
    tipoObligatorio: !esEdicion.value,
  }).errores

/** El formulario ya validó todo. */
const guardar = async () => {
  if (guardando.value) return
  errorGeneral.value = ''

  // Al editar, solo viaja lo que cambió (nunca la clave); sin cambios no hay nada que guardar.
  const cambios = esEdicion.value ? cambiosDeCliente(inicial.value, form) : null
  if (esEdicion.value && Object.keys(cambios).length === 0) {
    dialogoAbierto.value = false
    return
  }

  guardando.value = true
  try {
    const cliente = esEdicion.value
      ? await editarClientePropio(props.cliente.id, cambios)
      : await crearClientePropio(form)
    dialogoAbierto.value = false
    emit('guardado', cliente, esEdicion.value)
  } catch (fallo) {
    mostrarErrorDeGuardado(fallo)
  } finally {
    guardando.value = false
  }
}
</script>

<style scoped>
.cliente-cartera {
  width: 100%;
  max-width: 640px;
  min-width: 0;
  border-radius: 12px;
}

.cliente-cartera__clave-fija {
  margin: 0;
  color: var(--dg-texto);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.cliente-cartera__aviso {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  padding: 8px 12px;
  border: 1px solid var(--dg-aviso-borde);
  border-radius: 8px;
  background: var(--dg-aviso-fondo);
  color: var(--dg-aviso-texto);
  font-size: 0.85rem;
  line-height: 1.45;
}
</style>
