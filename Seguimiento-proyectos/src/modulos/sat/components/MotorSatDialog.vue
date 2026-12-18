<template>
  <q-dialog
    :model-value="modelValue"
    :persistent="hayDatosSinGuardar"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    transition-duration="220"
    @update:model-value="alCerrar($event)"
    @shake="confirmarDescarte"
  >
    <q-card class="motor-sat-dialog">
      <q-card-section class="motor-sat-dialog__encabezado">
        <div>
          <h2 class="motor-sat-dialog__titulo">Clientes del motor SAT (e.firma)</h2>
          <p class="text-dg-texto-secundario q-ma-none">
            La contraseña y la e.firma se resguardan en el equipo local; nunca se suben a la base de
            datos.
          </p>
        </div>
        <q-btn
          flat
          round
          dense
          icon="close"
          aria-label="Cerrar"
          class="control-touch"
          @click="intentarCerrar"
        />
      </q-card-section>

      <q-separator />

      <q-card-section class="motor-sat-dialog__cuerpo">
        <q-form class="motor-sat-dialog__form" @submit.prevent="registrar">
          <div class="q-mb-md">
            <label for="sat-cliente" class="motor-sat-dialog__label">
              Cliente del catálogo (opcional)
            </label>
            <SelectorClienteCartera
              v-model="clienteId"
              input-id="sat-cliente"
              limpiable
              placeholder="Busca y elige un cliente para asociar su nombre y RFC"
              @elegido="alElegirCliente"
            />
          </div>

          <div class="motor-sat-dialog__grid">
            <div>
              <label for="sat-cer" class="motor-sat-dialog__label">
                Certificado (.cer) <span aria-hidden="true">*</span>
              </label>
              <q-file
                id="sat-cer"
                ref="campoCer"
                v-model="archivoCer"
                for="sat-cer"
                outlined
                dense
                accept=".cer"
                :display-value="archivoCer ? undefined : 'Selecciona el archivo .cer'"
                :input-class="archivoCer ? '' : 'text-dg-texto-secundario'"
                :error="Boolean(erroresCampo.cer)"
                :error-message="erroresCampo.cer"
                @update:model-value="erroresCampo.cer = ''"
              >
                <template #prepend><q-icon name="verified_user" aria-hidden="true" /></template>
              </q-file>
            </div>

            <div>
              <label for="sat-key" class="motor-sat-dialog__label">
                Clave privada (.key) <span aria-hidden="true">*</span>
              </label>
              <q-file
                id="sat-key"
                ref="campoKey"
                v-model="archivoKey"
                for="sat-key"
                outlined
                dense
                accept=".key"
                :display-value="archivoKey ? undefined : 'Selecciona el archivo .key'"
                :input-class="archivoKey ? '' : 'text-dg-texto-secundario'"
                :error="Boolean(erroresCampo.key)"
                :error-message="erroresCampo.key"
                @update:model-value="erroresCampo.key = ''"
              >
                <template #prepend><q-icon name="key" aria-hidden="true" /></template>
              </q-file>
            </div>

            <div>
              <label for="sat-pass" class="motor-sat-dialog__label">
                Contraseña de la clave privada <span aria-hidden="true">*</span>
              </label>
              <q-input
                ref="campoContrasena"
                v-model="contrasena"
                for="sat-pass"
                outlined
                dense
                :type="mostrarContrasena ? 'text' : 'password'"
                autocomplete="new-password"
                placeholder="Contraseña de la e.firma"
                :error="Boolean(erroresCampo.contrasena)"
                :error-message="erroresCampo.contrasena"
                @update:model-value="erroresCampo.contrasena = ''"
              >
                <template #append>
                  <q-btn
                    flat
                    round
                    dense
                    :icon="mostrarContrasena ? 'visibility_off' : 'visibility'"
                    :aria-label="mostrarContrasena ? 'Ocultar contraseña' : 'Mostrar contraseña'"
                    @click="mostrarContrasena = !mostrarContrasena"
                  />
                </template>
              </q-input>
            </div>

            <div>
              <label for="sat-nombre" class="motor-sat-dialog__label">
                Nombre corto (opcional)
              </label>
              <q-input
                v-model="nombre"
                for="sat-nombre"
                outlined
                dense
                maxlength="50"
                placeholder="Se toma del certificado si se deja vacío"
              />
            </div>
          </div>

          <div class="motor-sat-dialog__acciones-form">
            <q-btn
              type="submit"
              unelevated
              no-caps
              color="dg-acento"
              icon="add"
              label="Registrar e.firma"
              class="control-touch boton-presionable"
              :loading="guardando"
            />
          </div>
        </q-form>

        <q-separator class="q-my-md" />

        <div class="motor-sat-dialog__lista-titulo">
          <span>Clientes registrados ({{ clientes.length }})</span>
          <q-spinner v-if="cargandoLista" color="dg-acento" size="18px" />
        </div>

        <p
          v-if="!cargandoLista && clientes.length === 0"
          class="text-dg-texto-secundario q-ma-none"
        >
          Todavía no hay clientes registrados en el motor. Agrega el primero arriba.
        </p>

        <q-list v-else bordered separator class="motor-sat-dialog__lista">
          <q-item v-for="cliente in clientes" :key="cliente.rfc" class="motor-sat-dialog__item">
            <q-item-section>
              <q-item-label class="text-weight-bold">
                {{ cliente.rfc }}
                <span v-if="cliente.nombre" class="text-weight-regular text-dg-texto-secundario">
                  · {{ cliente.nombre }}
                </span>
              </q-item-label>
              <q-item-label caption>
                Acceso: {{ cliente.metodo }}
                <span v-if="cliente.efirma_vence">
                  · Vence: {{ fechaVence(cliente.efirma_vence) }}</span
                >
              </q-item-label>
            </q-item-section>

            <q-item-section side>
              <div class="motor-sat-dialog__item-acciones">
                <q-toggle
                  :model-value="cliente.activo"
                  color="dg-acento"
                  dense
                  left-label
                  :label="cliente.activo ? 'Activo' : 'Inactivo'"
                  :aria-label="`Incluir ${cliente.rfc} en la descarga`"
                  class="control-touch"
                  @update:model-value="alternar(cliente, $event)"
                />
                <q-btn
                  flat
                  dense
                  no-caps
                  color="dg-acento"
                  icon="play_arrow"
                  label="Descargar solo este"
                  class="control-touch"
                  :disable="enCurso"
                  @click="probarUno(cliente.rfc)"
                >
                  <q-tooltip>Descarga solo este cliente con navegador visible</q-tooltip>
                </q-btn>
                <q-btn
                  flat
                  round
                  color="dg-error"
                  icon="delete"
                  aria-label="Eliminar cliente"
                  class="control-touch"
                  @click="confirmarEliminar(cliente)"
                >
                  <q-tooltip>Eliminar del motor (no se puede deshacer)</q-tooltip>
                </q-btn>
              </div>
            </q-item-section>
          </q-item>
        </q-list>
      </q-card-section>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { useQuasar } from 'quasar'
import SelectorClienteCartera from '../../../components/SelectorClienteCartera.vue'
import {
  actualizarClienteMotor,
  eliminarClienteMotor,
  listarClientesMotor,
  registrarClienteMotor,
} from '../../../services/satService.js'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  enCurso: { type: Boolean, default: false },
})

const emit = defineEmits(['update:modelValue', 'probar-cliente', 'actualizado'])

const $q = useQuasar()
const clientes = ref([])
const cargandoLista = ref(false)
const guardando = ref(false)

const clienteId = ref(null)
const archivoCer = ref(null)
const archivoKey = ref(null)
const contrasena = ref('')
const nombre = ref('')
const mostrarContrasena = ref(false)

const campoCer = ref(null)
const campoKey = ref(null)
const campoContrasena = ref(null)

const erroresCampo = reactive({
  cer: '',
  key: '',
  contrasena: '',
})

const hayDatosSinGuardar = computed(() =>
  Boolean(
    clienteId.value !== null ||
    archivoCer.value ||
    archivoKey.value ||
    contrasena.value ||
    nombre.value.trim(),
  ),
)

const alElegirCliente = (cliente) => {
  if (cliente?.nombre && !nombre.value.trim()) {
    nombre.value = String(cliente.nombre).trim().slice(0, 50)
  }
}

const limpiarFormulario = () => {
  clienteId.value = null
  archivoCer.value = null
  archivoKey.value = null
  contrasena.value = ''
  nombre.value = ''
  mostrarContrasena.value = false
  erroresCampo.cer = ''
  erroresCampo.key = ''
  erroresCampo.contrasena = ''
}

const cargarClientes = async () => {
  cargandoLista.value = true
  try {
    const resp = await listarClientesMotor()
    clientes.value = resp.clientes
  } catch (error) {
    $q.notify({
      type: 'negative',
      message: error.message || 'No se pudieron cargar los clientes del motor.',
    })
  } finally {
    cargandoLista.value = false
  }
}

watch(
  () => props.modelValue,
  (abierto) => {
    if (abierto) cargarClientes()
  },
)

const alCerrar = (valor) => {
  if (!valor) limpiarFormulario()
  emit('update:modelValue', valor)
}

const confirmarDescarte = () => {
  if (!hayDatosSinGuardar.value) {
    alCerrar(false)
    return
  }
  $q.dialog({
    title: '¿Descartar los cambios?',
    message: 'Tienes archivos o datos sin registrar. Si cierras ahora se perderán.',
    persistent: true,
    transitionShow: 'dialogo-entra',
    transitionHide: 'dialogo-sale',
    transitionDuration: 220,
    cancel: { label: 'Seguir editando', flat: true, noCaps: true, class: 'control-touch' },
    ok: { label: 'Descartar', color: 'dg-error', unelevated: true, noCaps: true },
  }).onOk(() => alCerrar(false))
}

const intentarCerrar = () => {
  if (hayDatosSinGuardar.value) confirmarDescarte()
  else alCerrar(false)
}

const archivoABase64 = (archivo) =>
  new Promise((resolve, reject) => {
    const lector = new FileReader()
    lector.onload = () => {
      const resultado = String(lector.result || '')
      const coma = resultado.indexOf(',')
      resolve(coma >= 0 ? resultado.slice(coma + 1) : resultado)
    }
    lector.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'))
    lector.readAsDataURL(archivo)
  })

const enfocarPrimerError = () => {
  if (erroresCampo.cer) campoCer.value?.$el?.focus?.()
  else if (erroresCampo.key) campoKey.value?.$el?.focus?.()
  else if (erroresCampo.contrasena) campoContrasena.value?.focus?.()
}

const registrar = async () => {
  erroresCampo.cer = archivoCer.value ? '' : 'Selecciona el archivo .cer.'
  erroresCampo.key = archivoKey.value ? '' : 'Selecciona el archivo .key.'
  erroresCampo.contrasena = contrasena.value ? '' : 'Escribe la contraseña de la clave privada.'

  if (erroresCampo.cer || erroresCampo.key || erroresCampo.contrasena) {
    enfocarPrimerError()
    return
  }

  guardando.value = true
  try {
    const [cerBase64, keyBase64] = await Promise.all([
      archivoABase64(archivoCer.value),
      archivoABase64(archivoKey.value),
    ])
    const cliente = await registrarClienteMotor({
      clienteId: clienteId.value,
      cerBase64,
      keyBase64,
      contrasena: contrasena.value,
      nombre: nombre.value.trim(),
    })
    $q.notify({
      type: 'positive',
      message: `${cliente.rfc} registrado correctamente en el motor.`,
    })
    limpiarFormulario()
    await cargarClientes()
    emit('actualizado')
  } catch (error) {
    $q.notify({
      type: 'negative',
      message: error.message || 'No se pudo registrar la e.firma.',
    })
  } finally {
    guardando.value = false
  }
}

const alternar = async (cliente, activo) => {
  try {
    const actualizado = await actualizarClienteMotor(cliente.rfc, activo)
    cliente.activo = actualizado.activo
    $q.notify({
      type: 'positive',
      message: actualizado.activo
        ? `${cliente.rfc} se incluirá en la próxima descarga.`
        : `${cliente.rfc} ya no se incluirá en las descargas.`,
    })
  } catch (error) {
    $q.notify({
      type: 'negative',
      message: error.message || 'No se pudo cambiar el estado del cliente.',
    })
  }
}

const confirmarEliminar = (cliente) => {
  $q.dialog({
    title: `¿Eliminar ${cliente.rfc}?`,
    message:
      'Se borrará su contraseña guardada y la copia de su e.firma en el resguardo local. No se puede deshacer.',
    persistent: true,
    transitionShow: 'dialogo-entra',
    transitionHide: 'dialogo-sale',
    transitionDuration: 220,
    cancel: { label: 'Cancelar', flat: true, noCaps: true, class: 'control-touch' },
    ok: { label: 'Eliminar', color: 'dg-error', unelevated: true, noCaps: true },
  }).onOk(async () => {
    try {
      await eliminarClienteMotor(cliente.rfc)
      clientes.value = clientes.value.filter((c) => c.rfc !== cliente.rfc)
      $q.notify({ type: 'positive', message: `${cliente.rfc} eliminado del motor.` })
    } catch (error) {
      $q.notify({
        type: 'negative',
        message: error.message || 'No se pudo eliminar el cliente.',
      })
    }
  })
}

/** Vencimiento de la e.firma en DD-MM-AAAA (el motor lo envía como AAAA-MM-DD o DD/MM/AAAA). */
const fechaVence = (valor) => {
  const texto = String(valor ?? '')
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(texto)
  if (iso) return `${iso[3]}-${iso[2]}-${iso[1]}`
  const local = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto)
  return local ? `${local[1]}-${local[2]}-${local[3]}` : texto
}

const probarUno = (rfc) => {
  emit('probar-cliente', rfc)
  alCerrar(false)
}
</script>

<style scoped>
.motor-sat-dialog {
  width: 720px;
  max-width: 96vw;
  border-radius: 12px;
}

.motor-sat-dialog__encabezado {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
}

.motor-sat-dialog__titulo {
  margin: 0 0 4px;
  font-size: 1.2rem;
  font-weight: 700;
  color: var(--dg-texto);
}

.motor-sat-dialog__cuerpo {
  max-height: 75vh;
  overflow-y: auto;
}

.motor-sat-dialog__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 12px 16px;
}

.motor-sat-dialog__label {
  display: block;
  margin-bottom: 4px;
  font-weight: 600;
  color: var(--dg-texto);
}

.motor-sat-dialog__acciones-form {
  display: flex;
  justify-content: flex-end;
  margin-top: 8px;
}

.motor-sat-dialog__lista-titulo {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-weight: 700;
  margin-bottom: 8px;
  color: var(--dg-texto);
}

.motor-sat-dialog__lista {
  border-radius: 10px;
  border-color: var(--dg-borde);
}

.motor-sat-dialog__item-acciones {
  display: flex;
  align-items: center;
  gap: 4px;
}
</style>
