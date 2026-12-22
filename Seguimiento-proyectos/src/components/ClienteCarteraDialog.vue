<template>
  <q-dialog
    v-model="dialogoAbierto"
    :persistent="guardando || hayDatosSinGuardar"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    :transition-duration="220"
    aria-labelledby="cliente-cartera-titulo"
    @show="enfocarPrimerCampo"
    @shake="pedirDescartar"
  >
    <q-card ref="tarjeta" class="cliente-cartera">
      <q-form
        class="cliente-cartera__form"
        novalidate
        :aria-label="
          esEdicion ? 'Formulario para editar un cliente' : 'Formulario de nuevo cliente'
        "
        @submit="guardar"
      >
        <q-card-section>
          <h2 id="cliente-cartera-titulo" class="cliente-cartera__titulo">
            {{ esEdicion ? 'Editar datos del cliente' : 'Nuevo cliente' }}
          </h2>
          <p class="cliente-cartera__ayuda">
            {{
              esEdicion
                ? 'Corrige los datos del cliente. La clave, el estado y los contadores los cambia un administrador. Los campos con * son obligatorios.'
                : 'Registra un cliente nuevo: queda en tu cartera y en el catálogo del despacho. Los campos con * son obligatorios.'
            }}
          </p>
        </q-card-section>

        <q-card-section class="cliente-cartera__cuerpo">
          <p v-if="cliente?.otros_contadores" class="cliente-cartera__aviso" role="status">
            <q-icon name="info" aria-hidden="true" />
            <span
              >Este cliente lo llevan otros contadores. Si cambias sus datos, el cambio también lo
              ven ellos y el módulo de Documentos.</span
            >
          </p>

          <div class="cliente-cartera__fila">
            <div v-if="!esEdicion" class="form-group cliente-cartera__clave">
              <label for="cliente-cartera-clave" class="form-label"
                >Clave de carpeta <span aria-hidden="true" class="required-mark">*</span></label
              >
              <q-input
                for="cliente-cartera-clave"
                v-model="form.clave"
                type="text"
                placeholder="Ej. 0001"
                maxlength="4"
                autocomplete="off"
                outlined
                dense
                class="input-moderno"
                input-class="cliente-cartera__mayusculas"
                aria-required="true"
                aria-describedby="cliente-cartera-clave-ayuda"
                :error="!!erroresCampo.clave"
                :error-message="erroresCampo.clave"
                @update:model-value="erroresCampo.clave = null"
              >
                <template #prepend><q-icon name="folder_shared" aria-hidden="true" /></template>
              </q-input>
              <p id="cliente-cartera-clave-ayuda" class="form-help">
                Hasta 4 caracteres, sin espacios. Después solo la cambia un administrador.
              </p>
            </div>
            <div v-else class="form-group cliente-cartera__clave">
              <span class="form-label">Clave de carpeta</span>
              <p class="cliente-cartera__clave-fija">
                {{ cliente?.clave ?? 'Sin clave todavía' }}
              </p>
              <p class="form-help">Solo un administrador puede cambiarla.</p>
            </div>

            <div class="form-group cliente-cartera__rfc">
              <label for="cliente-cartera-rfc" class="form-label">RFC (opcional)</label>
              <q-input
                for="cliente-cartera-rfc"
                v-model="form.rfc"
                type="text"
                placeholder="ABC010101XY1"
                maxlength="14"
                autocomplete="off"
                outlined
                dense
                class="input-moderno"
                input-class="cliente-cartera__mayusculas"
                aria-describedby="cliente-cartera-rfc-ayuda"
                :error="!!erroresCampo.rfc"
                :error-message="erroresCampo.rfc"
                @update:model-value="erroresCampo.rfc = null"
              >
                <template #prepend><q-icon name="badge" aria-hidden="true" /></template>
              </q-input>
              <p id="cliente-cartera-rfc-ayuda" class="form-help">
                12 caracteres (empresa) o 13 (persona física). No puede repetir el de otro cliente.
              </p>
            </div>
          </div>

          <div class="form-group">
            <label for="cliente-cartera-nombre" class="form-label"
              >Razón social <span aria-hidden="true" class="required-mark">*</span></label
            >
            <q-input
              for="cliente-cartera-nombre"
              v-model="form.nombre"
              type="text"
              placeholder="Nombre del cliente o de la empresa"
              maxlength="151"
              autocomplete="off"
              outlined
              dense
              class="input-moderno"
              aria-required="true"
              aria-describedby="cliente-cartera-nombre-ayuda"
              :error="!!erroresCampo.nombre"
              :error-message="erroresCampo.nombre"
              @update:model-value="erroresCampo.nombre = null"
            >
              <template #prepend><q-icon name="business" aria-hidden="true" /></template>
            </q-input>
            <p id="cliente-cartera-nombre-ayuda" class="form-help">
              Máximo 150 caracteres. No puede repetir el nombre de otro cliente del despacho.
            </p>
          </div>

          <div class="cliente-cartera__fila">
            <div class="form-group cliente-cartera__correo">
              <label for="cliente-cartera-email" class="form-label">Correo (opcional)</label>
              <q-input
                for="cliente-cartera-email"
                v-model="form.email"
                type="email"
                placeholder="contacto@empresa.com"
                maxlength="150"
                autocomplete="off"
                outlined
                dense
                class="input-moderno"
                :error="!!erroresCampo.email"
                :error-message="erroresCampo.email"
                @update:model-value="erroresCampo.email = null"
              >
                <template #prepend><q-icon name="mail" aria-hidden="true" /></template>
              </q-input>
            </div>

            <div class="form-group cliente-cartera__telefono">
              <label for="cliente-cartera-telefono" class="form-label">Teléfono (opcional)</label>
              <q-input
                for="cliente-cartera-telefono"
                v-model="form.telefono"
                type="tel"
                placeholder="55 1234 5678"
                maxlength="21"
                autocomplete="off"
                outlined
                dense
                class="input-moderno"
                :error="!!erroresCampo.telefono"
                :error-message="erroresCampo.telefono"
                @update:model-value="erroresCampo.telefono = null"
              >
                <template #prepend><q-icon name="phone" aria-hidden="true" /></template>
              </q-input>
            </div>
          </div>

          <div class="form-group">
            <q-toggle
              v-model="form.dictaminada"
              color="primary"
              label="Empresa dictaminada"
              class="control-touch"
              aria-describedby="cliente-cartera-dictaminada-ayuda"
              :disable="guardando"
            />
            <p id="cliente-cartera-dictaminada-ayuda" class="form-help">
              Actívalo si sus estados financieros se dictaminan. En Cumplimientos no se le suman los
              días adicionales por RFC.
            </p>
          </div>

          <div class="form-group">
            <q-toggle
              v-model="form.transporte"
              color="primary"
              label="Empresa de transporte"
              class="control-touch"
              aria-describedby="cliente-cartera-transporte-ayuda"
              :disable="guardando"
            />
            <p id="cliente-cartera-transporte-ayuda" class="form-help">
              Se le agregan «Estímulos de transporte», cada mes, y «Avisos de transporte», una vez
              al año, en marzo.
            </p>
          </div>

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
            :label="esEdicion ? 'Guardar cambios' : 'Agregar cliente'"
            :icon="esEdicion ? 'save' : 'add_business'"
            no-caps
            unelevated
            class="control-touch boton-presionable"
            :loading="guardando"
            :disable="guardando"
          />
        </q-card-actions>
      </q-form>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useQuasar } from 'quasar'

import {
  cambiosDeCliente,
  campoDeErrorCliente,
  validarClienteCatalogo,
} from '../services/ajustesService.js'
import { crearClientePropio, editarClientePropio } from '../services/carteraService.js'

/*
 * Alta y edición de un cliente de la cartera propia (Mi perfil, rebanada 100). Los campos son los de la tabla
 * `clientes`: la clave solo se captura al crear; al editar es de solo lectura y no viaja. Al editar solo se
 * envía lo que cambió. Emite `guardado` con el cliente y si fue edición.
 */
const dialogoAbierto = defineModel({ type: Boolean, default: false })

const props = defineProps({
  /** Cliente de la cartera que se edita (con `detalle`); null para dar de alta. */
  cliente: { type: Object, default: null },
})

const emit = defineEmits(['guardado'])

const $q = useQuasar()
const tarjeta = ref(null)
const esEdicion = computed(() => props.cliente !== null)

const CAMPOS = ['clave', 'nombre', 'rfc', 'email', 'telefono']
const form = reactive({
  clave: '',
  nombre: '',
  rfc: '',
  email: '',
  telefono: '',
  dictaminada: false,
  transporte: false,
})
const erroresCampo = reactive({ clave: null, nombre: null, rfc: null, email: null, telefono: null })
const errorGeneral = ref('')
const guardando = ref(false)

// Lo que había al abrir: sirve para saber si hay algo sin guardar.
const inicial = reactive({
  clave: '',
  nombre: '',
  rfc: '',
  email: '',
  telefono: '',
  dictaminada: false,
  transporte: false,
})

const hayDatosSinGuardar = computed(() => Object.keys(cambiosDeCliente(inicial, form)).length > 0)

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

const enfocarPrimerCampo = () => {
  nextTick(() =>
    document
      .getElementById(esEdicion.value ? 'cliente-cartera-rfc' : 'cliente-cartera-clave')
      ?.focus(),
  )
}

/** Lleva la vista y el foco al primer campo con error (en celular puede estar fuera de la pantalla). */
const enfocarPrimerError = () =>
  nextTick(() => {
    const campo = tarjeta.value?.$el?.querySelector('.q-field--error')
    if (!campo) return
    campo.scrollIntoView({ block: 'center' })
    campo.querySelector('input, textarea, [tabindex="0"]')?.focus({ preventScroll: true })
  })

// Cada apertura empieza con los datos del cliente (o vacía) y sin errores de la vez anterior.
watch(dialogoAbierto, (abierto) => {
  if (!abierto) return
  for (const campo of CAMPOS) {
    form[campo] = props.cliente?.[campo] ?? ''
    inicial[campo] = form[campo]
    erroresCampo[campo] = null
  }
  form.dictaminada = props.cliente?.dictaminada ?? false
  inicial.dictaminada = form.dictaminada
  form.transporte = props.cliente?.transporte ?? false
  inicial.transporte = form.transporte
  errorGeneral.value = ''
})

/** Muestra el error del backend junto a su campo; si no es de un campo, en el aviso general. */
const mostrarErrorDeGuardado = (fallo) => {
  const mensaje = fallo?.mensaje ?? 'No se pudo guardar el cliente. Intenta de nuevo.'
  const campo = campoDeErrorCliente(mensaje)
  if (campo && Object.hasOwn(erroresCampo, campo)) {
    erroresCampo[campo] = mensaje
    enfocarPrimerError()
  } else {
    errorGeneral.value = mensaje
  }
}

const guardar = async () => {
  if (guardando.value) return
  errorGeneral.value = ''

  // Un cliente provisional sin clave se edita sin asignársela: la clave solo la pone administración.
  const { valido, errores } = validarClienteCatalogo(form, { claveObligatoria: !esEdicion.value })
  for (const campo of CAMPOS) erroresCampo[campo] = errores[campo] ?? null
  if (!valido) {
    enfocarPrimerError()
    return
  }

  // Al editar, solo viaja lo que cambió (nunca la clave); sin cambios no hay nada que guardar.
  const cambios = esEdicion.value ? cambiosDeCliente(inicial, form) : null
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
  max-width: 560px;
  min-width: 0;
  border-radius: 12px;
}

.cliente-cartera__form,
.cliente-cartera__cuerpo {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.cliente-cartera__titulo {
  margin: 0 0 6px;
  color: var(--dg-texto);
  font-size: 1.15rem;
  line-height: 1.25;
}

.cliente-cartera__ayuda {
  margin: 0;
  color: var(--dg-texto-tenue);
  font-size: 0.85rem;
  line-height: 1.45;
}

/* Dos campos por fila en pantallas anchas; en el celular, uno bajo otro. */
.cliente-cartera__fila {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.cliente-cartera__fila > * {
  flex: 1 1 200px;
  min-width: 0;
}

.cliente-cartera__clave {
  flex: 1 1 160px;
}

.cliente-cartera :deep(.cliente-cartera__mayusculas) {
  text-transform: uppercase;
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

/* .form-group, .form-label, .required-mark, .form-help y .error-banner viven en app.scss. */
</style>
