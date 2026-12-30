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
        :portales="portales"
        :cliente-id="clienteActual?.id ?? null"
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
                esEdicion
                  ? (clienteActual?.clave ?? 'Sin clave todavía')
                  : 'Se asigna sola al guardar'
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
import { usarPortalesCliente } from '../composables/portalesCliente.js'
import { useSessionStore } from '../stores/session.js'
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
// Lo que se guardó en esta apertura: si un alta sale bien y los portales fallan, el diálogo sigue en edición de ese
// cliente, así que reintentar no crea otro.
const guardado = ref(null)
const clienteActual = computed(() => guardado.value ?? props.cliente)
const esEdicion = computed(() => clienteActual.value !== null)
const portales = usarPortalesCliente(useSessionStore())

const form = reactive(formularioDeCliente(null))
const erroresCampo = reactive({ ...erroresVacios(), portales: null })
const errorGeneral = ref('')
const guardando = ref(false)

// Lo que había al abrir: sirve para saber si hay algo sin guardar.
const inicial = ref(formularioDeCliente(null))

const hayDatosSinGuardar = computed(
  () => Object.keys(cambiosDeCliente(inicial.value, form)).length > 0 || portales.hayCambios.value,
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
  // Al cerrar se vacían las contraseñas.
  if (!abierto) {
    portales.limpiar()
    return
  }
  guardado.value = null
  portales.abrir(props.cliente?.id ?? null)
  inicial.value = formularioDeCliente(props.cliente)
  Object.assign(form, formularioDeCliente(props.cliente))
  Object.assign(erroresCampo, erroresVacios(), { portales: null })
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

const validar = () => ({
  ...validarClienteCatalogo(form, {
    claveObligatoria: false,
    tipoObligatorio: true,
  }).errores,
  ...(portales.validar() ? {} : { portales: 'Revisa los datos de «Portales»' }),
})

/** Deja el formulario como quedó el cliente: lo ya guardado no vuelve a contar como cambio. */
const alGuardado = (cliente) => {
  guardado.value = cliente
  inicial.value = formularioDeCliente(cliente)
  Object.assign(form, formularioDeCliente(cliente))
}

/** El formulario ya validó todo. */
const guardar = async () => {
  if (guardando.value) return
  errorGeneral.value = ''

  // Al editar, solo viaja lo que cambió; sin cambios en sus datos ni en sus portales no hay nada que guardar.
  const cambios = esEdicion.value ? cambiosDeCliente(inicial.value, form) : null
  const cambiaElCliente = cambios === null || Object.keys(cambios).length > 0
  if (!cambiaElCliente && !portales.hayCambios.value) {
    dialogoAbierto.value = false
    return
  }

  guardando.value = true
  const eraAlta = !esEdicion.value
  let cliente = clienteActual.value
  try {
    if (cambiaElCliente) {
      if (eraAlta) cliente = await crearClientePropio(form)
      else if (guardado.value) cliente = await editarClientePropio(guardado.value.id, cambios)
      else cliente = await editarClientePropio(props.cliente.id, cambios)
      alGuardado(cliente)
      // Primero el cliente y después los portales: el aviso y la lista no dependen de estos.
      emit('guardado', cliente, !eraAlta)
    }
  } catch (fallo) {
    mostrarErrorDeGuardado(fallo)
    guardando.value = false
    return
  }

  try {
    await portales.guardar(cliente.id)
    dialogoAbierto.value = false
    if (!cambiaElCliente) emit('guardado', cliente, true)
  } catch (fallo) {
    errorGeneral.value = `${eraAlta ? 'El cliente ya se agregó. ' : ''}${fallo?.mensaje ?? 'No se pudieron guardar los portales. Intenta de nuevo.'}`
    await formulario.value.abrir('portales')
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
