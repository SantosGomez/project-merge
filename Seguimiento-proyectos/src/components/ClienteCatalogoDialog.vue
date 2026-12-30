<template>
  <q-dialog
    v-model="dialogoAbierto"
    :persistent="guardando || hayDatosSinGuardar"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    :transition-duration="220"
    aria-labelledby="catalogo-cliente-titulo"
    @show="formulario.enfocarPrimerCampo()"
    @shake="pedirDescartar"
  >
    <q-card class="catalogo-cliente">
      <ClienteFormulario
        ref="formulario"
        :form="form"
        :errores="erroresCampo"
        prefijo="catalogo-cliente"
        :es-edicion="esEdicion"
        :guardando="guardando"
        :portales="portales"
        :cliente-id="clienteActual?.id ?? null"
        :con-contadores="!esEdicion"
        :ayuda="
          esEdicion
            ? 'Corrige los datos del cliente. Los campos con * son obligatorios.'
            : 'Registra un cliente en el catálogo del despacho. Los campos con * son obligatorios.'
        "
        ayuda-rfc="12 caracteres (empresa) o 13 (persona física)."
        :error-general="errorGeneral"
        :validar="validar"
        @guardar="guardar"
        @cancelar="cerrar"
      >
        <template #clave>
          <div class="form-group">
            <label for="catalogo-cliente-clave" class="form-label"
              >Clave de carpeta {{ claveObligatoria ? '' : '(opcional)'
              }}<span v-if="claveObligatoria" aria-hidden="true" class="required-mark"
                >*</span
              ></label
            >
            <q-input
              for="catalogo-cliente-clave"
              v-model="form.clave"
              type="text"
              :placeholder="esEdicion ? 'Ej. 0001' : 'Automática'"
              maxlength="4"
              autocomplete="off"
              outlined
              dense
              class="input-moderno"
              input-class="catalogo-cliente__mayusculas"
              :aria-required="claveObligatoria"
              aria-describedby="catalogo-cliente-clave-ayuda"
              :error="!!erroresCampo.clave"
              :error-message="erroresCampo.clave"
              @update:model-value="erroresCampo.clave = null"
            >
              <template #prepend><q-icon name="folder_shared" aria-hidden="true" /></template>
              <q-tooltip v-if="!erroresCampo.clave" anchor="top middle" self="bottom middle">
                Clave corta que identifica la carpeta del cliente. Se guarda en mayúsculas.
              </q-tooltip>
            </q-input>
            <p id="catalogo-cliente-clave-ayuda" class="form-help">
              {{
                esEdicion
                  ? 'Hasta 4 caracteres, sin espacios.'
                  : 'Déjala vacía y se asigna sola al guardar. Si escribes otra: hasta 4 caracteres, sin espacios.'
              }}
            </p>
          </div>
        </template>
        <template v-if="!esEdicion" #contadores>
          <div class="form-group">
            <label for="catalogo-cliente-contadores" class="form-label"
              >Contadores (opcional)</label
            >
            <q-select
              for="catalogo-cliente-contadores"
              v-model="form.contadores"
              :options="opcionesVisibles"
              multiple
              use-chips
              use-input
              input-debounce="0"
              emit-value
              map-options
              outlined
              dense
              options-dense
              dropdown-icon="expand_more"
              popup-content-class="menu-seleccion-custom"
              transition-show="jump-down"
              transition-hide="jump-up"
              :transition-duration="180"
              :placeholder="form.contadores.length === 0 ? 'Sin contadores por ahora' : ''"
              class="selector-moderno"
              aria-describedby="catalogo-cliente-contadores-ayuda"
              :loading="cargandoContadores"
              :error="!!erroresCampo.contadores"
              :error-message="erroresCampo.contadores"
              @filter="filtrarContadores"
              @update:model-value="erroresCampo.contadores = null"
            >
              <template #prepend><q-icon name="groups" aria-hidden="true" /></template>
              <template #selected-item="scope">
                <q-chip
                  removable
                  dense
                  color="dg-info-fondo"
                  text-color="dg-info-texto"
                  :tabindex="scope.tabindex"
                  @remove="scope.removeAtIndex(scope.index)"
                >
                  {{ scope.opt.label }}
                  <span v-if="scope.index === 0" class="catalogo-cliente__principal">
                    · Principal</span
                  >
                </q-chip>
              </template>
              <template #no-option>
                <q-item>
                  <q-item-section class="text-dg-texto-secundario">
                    No hay cuentas que coincidan. Solo se ofrecen contadores, auxiliares y personas
                    con rol de Contador en Documentos.
                  </q-item-section>
                </q-item>
              </template>
            </q-select>
            <p id="catalogo-cliente-contadores-ayuda" class="form-help">
              {{ EXPLICACION_PRINCIPAL }} Elige primero a quien será el principal. Puedes dejarlo
              vacío y asignarlos después.
            </p>
            <p v-if="errorContadores" class="error-banner" role="alert">
              {{ errorContadores.mensaje ?? 'No se pudo cargar la lista de contadores.' }}
              <q-btn
                flat
                dense
                no-caps
                icon="refresh"
                label="Reintentar"
                color="primary"
                class="control-touch boton-presionable"
                @click="cargarContadores"
              />
            </p>
            <p v-if="avisoPrincipal" class="catalogo-cliente__aviso" role="status">
              <q-icon name="info" aria-hidden="true" />
              <span>{{ avisoPrincipal }}</span>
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
  EXPLICACION_PRINCIPAL,
  avisoPrincipalSinRolDocumentos,
  cambiosDeCliente,
  campoDeErrorCliente,
  crearCliente,
  editarCliente,
  listarContadoresElegibles,
  opcionesDeContadores,
  erroresVacios,
  formularioDeCliente,
  validarClienteCatalogo,
} from '../services/ajustesService.js'

/*
 * Alta y edición de datos de un cliente del catálogo (Ajustes > Clientes). Los campos son los de la
 * tabla `clientes`. En el alta se pueden elegir contadores (el primero es el principal); al editar
 * solo se envía lo que cambió y los contadores se cambian en su propio diálogo.
 * Emite `guardado` con el cliente y si fue edición.
 */
const dialogoAbierto = defineModel({ type: Boolean, default: false })

const props = defineProps({
  /** Cliente que se edita (una fila del catálogo); null para dar de alta. */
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

const form = reactive({ ...formularioDeCliente(null), contadores: [] })
const erroresCampo = reactive({ ...erroresVacios(), portales: null })
const errorGeneral = ref('')
const guardando = ref(false)

// Lo que había al abrir: sirve para saber si hay algo sin guardar (también al editar).
const inicial = ref(formularioDeCliente(null))

// En el alta, vacía se asigna sola (rebanada 168); al editar, quien ya tenía clave no puede quedarse sin ella.
const claveObligatoria = computed(() => inicial.value.clave !== '')
const hayDatosSinGuardar = computed(
  () =>
    Object.keys(cambiosDeCliente(inicial.value, form)).length > 0 ||
    portales.hayCambios.value ||
    (!esEdicion.value && form.contadores.length > 0),
)

// Contadores elegibles (solo en el alta): se piden al abrir.
const elegibles = ref([])
const cargandoContadores = ref(false)
const errorContadores = ref(null)
const filtro = ref('')
const opciones = computed(() => opcionesDeContadores(elegibles.value))
const normalizar = (texto) =>
  String(texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
// Con la búsqueda activa, las cuentas ya elegidas se conservan en la lista: sin ellas el campo
// perdería el nombre de sus chips.
const opcionesVisibles = computed(() =>
  filtro.value === ''
    ? opciones.value
    : opciones.value.filter(
        (o) =>
          form.contadores.includes(o.value) ||
          normalizar(o.label).includes(normalizar(filtro.value)),
      ),
)
const avisoPrincipal = computed(() =>
  avisoPrincipalSinRolDocumentos(form.contadores, opciones.value),
)

const filtrarContadores = (texto, actualizar) => {
  actualizar(() => {
    filtro.value = texto
  })
}

const cargarContadores = async () => {
  cargandoContadores.value = true
  errorContadores.value = null
  try {
    elegibles.value = await listarContadoresElegibles()
  } catch (fallo) {
    errorContadores.value = fallo
  } finally {
    cargandoContadores.value = false
  }
}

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
  form.contadores = []
  errorGeneral.value = ''
  errorContadores.value = null
  filtro.value = ''
  if (!esEdicion.value) cargarContadores()
})

/** Muestra el error del backend junto a su campo; si no es de un campo, en el aviso general. */
const mostrarErrorDeGuardado = (fallo) => {
  const mensaje = fallo?.mensaje ?? 'No se pudo guardar el cliente. Intenta de nuevo.'
  const campo = campoDeErrorCliente(mensaje)
  if (campo) {
    erroresCampo[campo] = mensaje
    formulario.value.enfocarPrimerError()
  } else {
    errorGeneral.value = mensaje
  }
}

const validar = () => ({
  ...validarClienteCatalogo(form, {
    claveObligatoria: claveObligatoria.value,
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
      if (eraAlta) cliente = await crearCliente(form)
      else if (guardado.value) cliente = await editarCliente(guardado.value.id, cambios)
      else cliente = await editarCliente(props.cliente.id, cambios)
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
.catalogo-cliente {
  width: 100%;
  max-width: 640px;
  min-width: 0;
  border-radius: 12px;
}

.catalogo-cliente :deep(.catalogo-cliente__mayusculas) {
  text-transform: uppercase;
}

.catalogo-cliente__principal {
  margin-left: 4px;
  font-weight: 600;
}

.catalogo-cliente__aviso {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 8px 0 0;
  padding: 8px 12px;
  border: 1px solid var(--dg-aviso-borde);
  border-radius: 8px;
  background: var(--dg-aviso-fondo);
  color: var(--dg-aviso-texto);
  font-size: 0.85rem;
  line-height: 1.45;
}
</style>
