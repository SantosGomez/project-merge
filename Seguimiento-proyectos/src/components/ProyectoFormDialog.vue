<template>
  <q-dialog
    v-model="dialogoAbierto"
    :persistent="guardando || hayDatosSinGuardar"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    :transition-duration="220"
    aria-labelledby="proyecto-titulo"
    @shake="pedirDescartar"
  >
    <q-card ref="tarjeta" class="proyecto-form">
      <q-form
        class="proyecto-form__form"
        novalidate
        :aria-label="textos.formulario"
        @submit="guardar"
      >
        <q-card-section class="proyecto-form__head">
          <h2 id="proyecto-titulo" class="proyecto-form__title">{{ textos.titulo }}</h2>
          <p class="proyecto-form__help">{{ textos.ayuda }}</p>
        </q-card-section>

        <q-card-section class="proyecto-form__body">
          <div class="form-group proyecto-form__ancho-completo">
            <label for="proyecto-nombre" class="form-label"
              >Nombre <span aria-hidden="true" class="required-mark">*</span></label
            >
            <q-input
              v-model="form.nombre"
              for="proyecto-nombre"
              type="text"
              maxlength="150"
              outlined
              dense
              class="input-moderno"
              aria-required="true"
              :error="!!errorDeCampo('nombre')"
              :error-message="errorDeCampo('nombre')"
              @update:model-value="quitarError('nombre')"
            >
              <template #prepend><q-icon name="folder_special" /></template>
            </q-input>
          </div>

          <div class="form-group proyecto-form__ancho-completo">
            <label for="proyecto-descripcion" class="form-label">Descripción</label>
            <q-input
              v-model="form.descripcion"
              for="proyecto-descripcion"
              type="textarea"
              autogrow
              maxlength="2000"
              outlined
              dense
              class="input-moderno"
              aria-describedby="proyecto-descripcion-ayuda"
              :error="!!errorDeCampo('descripcion')"
              :error-message="errorDeCampo('descripcion')"
              @update:model-value="quitarError('descripcion')"
            />
            <p id="proyecto-descripcion-ayuda" class="form-help">
              Opcional. Explica en qué consiste el trabajo.
            </p>
          </div>

          <div class="form-group proyecto-form__ancho-completo">
            <label for="proyecto-cliente" class="form-label">Cliente</label>
            <!-- El cliente se elige en el diálogo de Recepción de documentos: el campo es de solo lectura y se abre con clic, Enter o Espacio. -->
            <q-input
              :model-value="etiquetaCliente"
              for="proyecto-cliente"
              placeholder="Haz clic para buscar y elegir"
              readonly
              outlined
              dense
              class="input-moderno"
              aria-describedby="proyecto-cliente-ayuda"
              :loading="cargandoClientes"
              :error="!!errorDeCampo('clienteId')"
              :error-message="errorDeCampo('clienteId')"
              @click="abrirSelectorCliente"
              @keydown.enter.prevent="abrirSelectorCliente"
              @keydown.space.prevent="abrirSelectorCliente"
            >
              <template #prepend><q-icon name="person" /></template>
              <template #append>
                <q-btn
                  v-if="form.clienteId !== null"
                  flat
                  round
                  dense
                  icon="close"
                  color="dg-acento"
                  aria-label="Quitar el cliente"
                  class="control-touch boton-presionable"
                  @click.stop="form.clienteId = null"
                />
                <q-btn
                  v-if="etiquetaCliente"
                  flat
                  dense
                  no-caps
                  label="Cambiar"
                  color="dg-acento"
                  aria-label="Cambiar el cliente"
                  class="control-touch boton-presionable"
                  @click.stop="abrirSelectorCliente"
                />
                <q-btn
                  v-else
                  flat
                  round
                  dense
                  icon="search"
                  color="dg-acento"
                  aria-label="Buscar y elegir el cliente"
                  class="control-touch boton-presionable"
                  @click.stop="abrirSelectorCliente"
                >
                  <q-tooltip>Buscar y elegir el cliente</q-tooltip>
                </q-btn>
              </template>
            </q-input>
            <SelectorClienteDialogo
              v-model="selectorClienteAbierto"
              :clientes="opcionesCliente"
              :seleccionado="form.clienteId"
              :grupos="[]"
              @elegir="elegirCliente"
            />
            <p id="proyecto-cliente-ayuda" class="form-help">
              Opcional: déjalo vacío si es un proyecto interno del despacho.
            </p>
            <div v-if="errorClientes" class="proyecto-form__aviso" role="status">
              <span
                >No se pudo cargar la lista de clientes. Puede ser un problema de conexión.</span
              >
              <q-btn
                flat
                dense
                no-caps
                label="Reintentar"
                color="dg-acento"
                class="control-touch boton-presionable"
                @click="cargarClientes"
              />
            </div>
          </div>

          <div class="form-group">
            <label for="proyecto-responsable" class="form-label"
              >Responsable <span aria-hidden="true" class="required-mark">*</span></label
            >
            <q-select
              v-model="form.responsableId"
              for="proyecto-responsable"
              :options="opcionesResponsable"
              outlined
              dense
              options-dense
              emit-value
              map-options
              dropdown-icon="expand_more"
              popup-content-class="menu-seleccion-custom"
              transition-show="jump-down"
              transition-hide="jump-up"
              :transition-duration="180"
              class="selector-moderno"
              aria-required="true"
              :loading="cargandoResponsables"
              :error="!!errorDeCampo('responsableId')"
              :error-message="errorDeCampo('responsableId')"
              @update:model-value="quitarError('responsableId')"
            >
              <template #prepend><q-icon name="badge" /></template>
            </q-select>
            <div v-if="errorResponsables" class="proyecto-form__aviso" role="status">
              <span>No se pudo cargar la lista de responsables.</span>
              <q-btn
                flat
                dense
                no-caps
                label="Reintentar"
                color="dg-acento"
                class="control-touch boton-presionable"
                @click="cargarResponsables"
              />
            </div>
          </div>

          <div class="form-group">
            <label for="proyecto-estado" class="form-label"
              >Estado <span aria-hidden="true" class="required-mark">*</span></label
            >
            <q-select
              v-model="form.estado"
              for="proyecto-estado"
              :options="opcionesEstado"
              :readonly="estadoSoloLectura"
              outlined
              dense
              options-dense
              emit-value
              map-options
              dropdown-icon="expand_more"
              popup-content-class="menu-seleccion-custom"
              transition-show="jump-down"
              transition-hide="jump-up"
              :transition-duration="180"
              class="selector-moderno"
              aria-required="true"
              :hint="estadoSoloLectura ? textoEstadoSoloLectura : undefined"
              :error="!!errorDeCampo('estado')"
              :error-message="errorDeCampo('estado')"
              @update:model-value="quitarError('estado')"
            >
              <template #prepend><q-icon name="flag" /></template>
            </q-select>
          </div>

          <div class="form-group">
            <label for="proyecto-fecha-inicio" class="form-label"
              >Fecha de inicio <span aria-hidden="true" class="required-mark">*</span></label
            >
            <q-input
              v-model="form.fechaInicio"
              for="proyecto-fecha-inicio"
              type="text"
              placeholder="DD-MM-AAAA"
              maxlength="10"
              outlined
              dense
              class="input-moderno"
              aria-required="true"
              :error="!!errorDeCampo('fechaInicio')"
              :error-message="errorDeCampo('fechaInicio')"
              @update:model-value="quitarError('fechaInicio', 'fechaFin')"
            >
              <template #prepend><q-icon name="event_available" /></template>
              <template #append>
                <q-btn
                  flat
                  round
                  dense
                  icon="event"
                  class="control-touch"
                  color="dg-acento"
                  aria-label="Abrir calendario de la fecha de inicio"
                >
                  <q-popup-proxy
                    :breakpoint="700"
                    transition-show="jump-down"
                    transition-hide="jump-up"
                    :transition-duration="180"
                  >
                    <q-date
                      v-model="form.fechaInicio"
                      mask="DD-MM-YYYY"
                      today-btn
                      @update:model-value="quitarError('fechaInicio', 'fechaFin')"
                    >
                      <div class="row justify-end">
                        <q-btn v-close-popup label="Listo" color="primary" flat no-caps />
                      </div>
                    </q-date>
                  </q-popup-proxy>
                </q-btn>
              </template>
            </q-input>
          </div>

          <div class="form-group">
            <label for="proyecto-fecha-fin" class="form-label">Fecha final</label>
            <q-input
              v-model="form.fechaFin"
              for="proyecto-fecha-fin"
              type="text"
              placeholder="DD-MM-AAAA"
              maxlength="10"
              outlined
              dense
              class="input-moderno"
              aria-describedby="proyecto-fecha-fin-ayuda"
              :error="!!errorDeCampo('fechaFin')"
              :error-message="errorDeCampo('fechaFin')"
              @update:model-value="quitarError('fechaFin')"
            >
              <template #prepend><q-icon name="event_busy" /></template>
              <template #append>
                <q-btn
                  flat
                  round
                  dense
                  icon="event"
                  class="control-touch"
                  color="dg-acento"
                  aria-label="Abrir calendario de la fecha final"
                >
                  <q-popup-proxy
                    :breakpoint="700"
                    transition-show="jump-down"
                    transition-hide="jump-up"
                    :transition-duration="180"
                  >
                    <q-date
                      v-model="form.fechaFin"
                      mask="DD-MM-YYYY"
                      :options="diasParaFechaFin"
                      today-btn
                      @update:model-value="quitarError('fechaFin')"
                    >
                      <div class="row justify-end">
                        <q-btn v-close-popup label="Listo" color="primary" flat no-caps />
                      </div>
                    </q-date>
                  </q-popup-proxy>
                </q-btn>
              </template>
            </q-input>
            <p id="proyecto-fecha-fin-ayuda" class="form-help">
              Opcional. No puede ser anterior a la fecha de inicio.
            </p>
          </div>

          <ErrorState
            v-if="errorGuardado"
            class="proyecto-form__ancho-completo"
            :title="textos.errorGuardado"
            :detail="mensajeError"
            @retry="guardar"
          />
        </q-card-section>

        <q-card-actions align="right" class="proyecto-form__actions">
          <p v-if="proyecto && !hayCambios" class="form-help">
            Todavía no has cambiado ningún dato.
          </p>
          <q-btn
            flat
            no-caps
            label="Cancelar"
            class="boton-tonal control-touch boton-presionable"
            :disable="guardando"
            @click="cerrar"
          />
          <q-btn
            type="submit"
            color="primary"
            :label="textos.boton"
            :icon="proyecto ? 'save' : 'add_circle'"
            no-caps
            unelevated
            class="boton-moderno control-touch boton-presionable"
            :loading="guardando"
            :disable="guardando || (proyecto !== null && !hayCambios)"
          />
        </q-card-actions>
      </q-form>

      <!-- Esc, un clic fuera o «Cancelar» con datos escritos: se pregunta antes de perderlos. -->
      <q-dialog
        class="dialogo-centrado"
        v-model="confirmacionAbierta"
        transition-show="dialogo-entra"
        transition-hide="dialogo-sale"
        :transition-duration="220"
        aria-labelledby="proyecto-descartar-titulo"
      >
        <q-card class="confirmar-descartar">
          <q-card-section>
            <h2 id="proyecto-descartar-titulo" class="confirmar-descartar__titulo">
              ¿Descartar los cambios?
            </h2>
            <p class="confirmar-descartar__texto">
              Lo que escribiste en este formulario se perderá.
            </p>
          </q-card-section>
          <q-card-actions align="right">
            <q-btn
              v-close-popup
              autofocus
              flat
              no-caps
              label="Seguir editando"
              class="boton-tonal control-touch boton-presionable"
            />
            <q-btn
              color="dg-error"
              unelevated
              no-caps
              label="Descartar"
              class="boton-moderno control-touch boton-presionable"
              @click="descartar"
            />
          </q-card-actions>
        </q-card>
      </q-dialog>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { computed, nextTick, reactive, ref, watch } from 'vue'

import ErrorState from './ErrorState.vue'
import SelectorClienteDialogo from '@/modulos/documentos/components/SelectorClienteDialogo.vue'
import { opcionesDeClientes } from '@/modulos/documentos/composables/clientesVista.js'
import { buscarClientes, crear, editar, listarResponsables } from '../services/proyectoService.js'
import { clientesParaSelector } from '../utils/honorarios.js'
import { fechaADominioBackend, fechaParaFormulario } from '../utils/fechasCaso.js'

/*
 * Alta y edición de un proyecto especial (128). Sin `proyecto` da de alta; con `proyecto` edita y solo envía lo
 * que cambió.
 */
const dialogoAbierto = defineModel({ type: Boolean, default: false })

const props = defineProps({
  /** Proyecto de la API a editar; null para dar de alta. */
  proyecto: { type: Object, default: null },
})

const emit = defineEmits(['guardado'])

const TEXTOS_ALTA = {
  titulo: 'Nuevo proyecto',
  formulario: 'Formulario para crear un proyecto especial',
  ayuda: 'Completa los campos obligatorios. Después podrás cambiar cualquier dato.',
  boton: 'Crear proyecto',
  errorGuardado: 'No se pudo crear el proyecto',
  errorDetalle: 'el alta del proyecto.',
}
const TEXTOS_EDICION = {
  titulo: 'Editar proyecto',
  formulario: 'Formulario para editar un proyecto especial',
  ayuda: 'Cambia los datos que necesites. Para cerrar el proyecto elige el estado «Terminado».',
  boton: 'Guardar cambios',
  errorGuardado: 'No se pudieron guardar los cambios',
  errorDetalle: 'los cambios del proyecto.',
}
const textos = computed(() => (props.proyecto ? TEXTOS_EDICION : TEXTOS_ALTA))

const OPCIONES_ESTADO = [
  { value: 'activo', label: 'Activo' },
  { value: 'en_pausa', label: 'En pausa' },
  { value: 'terminado', label: 'Terminado' },
]

// Una propuesta en revisión o rechazada muestra su estado, pero no se cambia desde aquí.
const OPCIONES_ESTADO_DE_PROPUESTA = [
  { value: 'propuesto', label: 'En revisión' },
  { value: 'rechazado', label: 'Rechazado' },
]
const estadoSoloLectura = computed(() =>
  OPCIONES_ESTADO_DE_PROPUESTA.some((o) => o.value === props.proyecto?.estado),
)
const opcionesEstado = computed(() =>
  estadoSoloLectura.value ? OPCIONES_ESTADO_DE_PROPUESTA : OPCIONES_ESTADO,
)
const textoEstadoSoloLectura = computed(() =>
  props.proyecto?.estado === 'propuesto'
    ? 'Para cambiarlo usa «Aprobar» o «Rechazar» en la lista.'
    : 'Un proyecto rechazado no se puede reabrir.',
)

/** Campo de la API → campo del formulario, para mostrar un error del servidor bajo su campo. */
const CAMPO_POR_NOMBRE_DE_API = {
  nombre: 'nombre',
  descripcion: 'descripcion',
  cliente_id: 'clienteId',
  responsable_id: 'responsableId',
  estado: 'estado',
  fecha_inicio: 'fechaInicio',
  fecha_fin: 'fechaFin',
}

const formularioDe = (proyecto) => ({
  nombre: proyecto?.nombre ?? '',
  descripcion: proyecto?.descripcion ?? '',
  clienteId: proyecto?.cliente_id ?? null,
  responsableId: proyecto?.responsable_id ?? null,
  estado: proyecto?.estado ?? 'activo',
  fechaInicio: fechaParaFormulario(proyecto?.fecha_inicio),
  fechaFin: fechaParaFormulario(proyecto?.fecha_fin),
})

const fechaOpcional = (texto) =>
  String(texto ?? '').trim() === '' ? null : fechaADominioBackend(texto)

/** Formulario a los campos de la API (los vacíos opcionales van como null). */
const valoresDeApi = (f) => ({
  nombre: f.nombre.trim(),
  descripcion: f.descripcion.trim() === '' ? null : f.descripcion.trim(),
  cliente_id: f.clienteId,
  responsable_id: f.responsableId,
  estado: f.estado,
  fecha_inicio: fechaOpcional(f.fechaInicio),
  fecha_fin: fechaOpcional(f.fechaFin),
})

const form = reactive(formularioDe(null))
const erroresCampo = ref({})
const errorGuardado = ref(null)
const guardando = ref(false)
const confirmacionAbierta = ref(false)
const tarjeta = ref(null)

const responsables = ref([])
const cargandoResponsables = ref(false)
const errorResponsables = ref(false)

const clientes = ref([])
const cargandoClientes = ref(false)
const errorClientes = ref(false)
const selectorClienteAbierto = ref(false)

// Al editar, el cliente del proyecto sale aunque no venga en la lista (p. ej. inactivo).
const opcionesCliente = computed(() =>
  opcionesDeClientes(clientesParaSelector(clientes.value, props.proyecto, form.clienteId)),
)
const etiquetaCliente = computed(
  () => opcionesCliente.value.find((c) => c.value === form.clienteId)?.label ?? '',
)

// Al editar, el responsable actual sale con su nombre aunque la lista aún no cargue.
const opcionesResponsable = computed(() => {
  const lista = responsables.value.map((persona) => ({
    value: persona.id,
    label: persona.rol === 'administrador' ? `${persona.nombre} (administrador)` : persona.nombre,
  }))
  const actual = props.proyecto
  if (
    actual &&
    form.responsableId === actual.responsable_id &&
    !lista.some((o) => o.value === actual.responsable_id)
  ) {
    lista.push({ value: actual.responsable_id, label: actual.responsable_nombre })
  }
  return lista
})

// La fecha final no deja elegir días anteriores a la de inicio.
const diasParaFechaFin = (dia) => {
  const inicio = fechaOpcional(form.fechaInicio)
  return !inicio || dia.replaceAll('/', '-') >= inicio
}

const formularioInicial = ref('')
const hayDatosSinGuardar = computed(() => JSON.stringify(form) !== formularioInicial.value)

/** Solo lo que cambió respecto al proyecto guardado, para el PATCH. */
const cambios = computed(() => {
  if (!props.proyecto) return {}
  const nuevos = valoresDeApi(form)
  const guardados = valoresDeApi(formularioDe(props.proyecto))
  return Object.fromEntries(
    Object.entries(nuevos).filter(([clave, valor]) => valor !== guardados[clave]),
  )
})
const hayCambios = computed(() => !props.proyecto || Object.keys(cambios.value).length > 0)

const mensajeError = computed(() => errorGuardado.value?.mensaje ?? textos.value.errorDetalle)

const quitarError = (...campos) => {
  const restantes = { ...erroresCampo.value }
  campos.forEach((campo) => delete restantes[campo])
  erroresCampo.value = restantes
}
const errorDeCampo = (campo) => erroresCampo.value[campo] ?? null

/** Lleva la vista y el foco al primer campo con error (en celular puede estar fuera de la pantalla). */
const enfocarPrimerError = () =>
  nextTick(() => {
    const campo = tarjeta.value?.$el?.querySelector('.q-field--error, [role="alert"]')
    if (!campo) return
    campo.scrollIntoView({ block: 'center' })
    campo.querySelector('input, textarea, [tabindex="0"]')?.focus({ preventScroll: true })
  })

/** Errores de los datos escritos, en tres partes, antes de enviar nada. */
const validar = () => {
  const errores = {}
  const nombre = form.nombre.trim()
  if (nombre === '' || nombre.length > 150) {
    errores.nombre =
      'El nombre es obligatorio y puede tener hasta 150 caracteres. Escríbelo para continuar.'
  }
  if (form.descripcion.trim().length > 2000) {
    errores.descripcion = 'La descripción es demasiado larga. Escribe como máximo 2000 caracteres.'
  }
  if (form.responsableId === null) {
    errores.responsableId = 'Falta elegir a la persona responsable. Elige una de la lista.'
  }
  const inicio = fechaOpcional(form.fechaInicio)
  if (inicio === null) {
    errores.fechaInicio =
      'La fecha de inicio es obligatoria y debe ser real. Escríbela como DD-MM-AAAA o elígela en el calendario.'
  }
  const textoFin = String(form.fechaFin ?? '').trim()
  const fin = fechaOpcional(form.fechaFin)
  if (textoFin !== '' && fin === null) {
    errores.fechaFin = 'La fecha final no es real. Escríbela como DD-MM-AAAA o déjala vacía.'
  } else if (inicio && fin && fin < inicio) {
    errores.fechaFin = 'La fecha final es anterior a la de inicio. Elige una igual o posterior.'
  }
  return errores
}

const cargarResponsables = async () => {
  cargandoResponsables.value = true
  errorResponsables.value = false
  try {
    responsables.value = await listarResponsables()
  } catch {
    responsables.value = []
    errorResponsables.value = true
  } finally {
    cargandoResponsables.value = false
  }
}

const cargarClientes = async () => {
  cargandoClientes.value = true
  errorClientes.value = false
  try {
    clientes.value = await buscarClientes()
  } catch {
    errorClientes.value = true
  } finally {
    cargandoClientes.value = false
  }
}

const abrirSelectorCliente = () => {
  if (!guardando.value && !cargandoClientes.value && !errorClientes.value) {
    selectorClienteAbierto.value = true
  }
}

const elegirCliente = (id) => {
  form.clienteId = id
  quitarError('clienteId')
}

const reiniciarFormulario = () => {
  Object.assign(form, formularioDe(props.proyecto))
  formularioInicial.value = JSON.stringify(form)
  erroresCampo.value = {}
  errorGuardado.value = null
  guardando.value = false
}

// Al abrir se parte del proyecto (o de un formulario vacío) y se leen las listas para elegir.
watch(dialogoAbierto, (abierto) => {
  if (!abierto) return
  reiniciarFormulario()
  cargarResponsables()
  cargarClientes()
})

const pedirDescartar = () => {
  if (guardando.value) return
  confirmacionAbierta.value = true
}

const cerrar = () => {
  if (guardando.value) return
  if (hayDatosSinGuardar.value) {
    confirmacionAbierta.value = true
    return
  }
  dialogoAbierto.value = false
}

const descartar = () => {
  confirmacionAbierta.value = false
  dialogoAbierto.value = false
}

const guardar = async () => {
  if (guardando.value) return
  errorGuardado.value = null

  erroresCampo.value = validar()
  if (Object.keys(erroresCampo.value).length > 0) {
    enfocarPrimerError()
    return
  }
  if (props.proyecto && !hayCambios.value) return

  guardando.value = true
  try {
    const guardado = props.proyecto
      ? await editar(props.proyecto.id, cambios.value)
      : await crear(valoresDeApi(form))
    dialogoAbierto.value = false
    emit('guardado', guardado)
  } catch (error) {
    // Un error que nombra un campo se muestra bajo ese campo; el resto, en el bloque de error con reintento.
    const sobre = /sobre el campo ([a-z0-9_]+)/.exec(String(error?.mensaje ?? ''))
    const campo = sobre ? CAMPO_POR_NOMBRE_DE_API[sobre[1]] : null
    if (campo) {
      erroresCampo.value = { ...erroresCampo.value, [campo]: error.mensaje }
      enfocarPrimerError()
    } else {
      errorGuardado.value = error
    }
  } finally {
    guardando.value = false
  }
}
</script>

<style scoped>
.proyecto-form {
  width: min(760px, calc(100vw - 32px));
  max-width: none !important;
  min-width: 0;
}

.proyecto-form__form {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.proyecto-form__head {
  padding-bottom: 0;
}

.proyecto-form__title {
  margin: 0 0 6px;
  color: var(--dg-texto);
  font-size: 1.15rem;
  line-height: 1.25;
}

.proyecto-form__help {
  margin: 0;
  color: var(--dg-texto-tenue);
  font-size: 0.85rem;
  line-height: 1.45;
}

/* Una columna en celular; dos desde 700 px. */
.proyecto-form__body {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px 20px;
  align-items: start;
  min-width: 0;
}

@media (min-width: 700px) {
  .proyecto-form__body {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.proyecto-form__ancho-completo {
  grid-column: 1 / -1;
}

.proyecto-form__aviso {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  color: var(--dg-texto-secundario);
  font-size: 0.85rem;
  line-height: 1.45;
}

.proyecto-form__actions {
  min-width: 0;
  padding: 8px 16px 16px;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.form-label {
  font-weight: 600;
  font-size: 0.9rem;
  color: var(--dg-texto);
}

.required-mark {
  color: var(--dg-error);
  font-weight: 700;
}

.form-help {
  margin: 0 0 4px;
  color: var(--dg-texto-tenue);
  font-size: 0.85rem;
}

.confirmar-descartar {
  width: min(400px, calc(100vw - 32px));
}

.confirmar-descartar__titulo {
  margin: 0 0 8px;
  color: var(--dg-texto);
  font-size: 1.15rem;
  font-weight: 600;
  line-height: 1.3;
}

.confirmar-descartar__texto {
  margin: 0;
  color: var(--dg-texto-secundario);
  line-height: 1.5;
}
</style>
