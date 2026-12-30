<template>
  <q-form
    ref="raiz"
    class="cliente-formulario"
    novalidate
    :aria-label="esEdicion ? 'Formulario para editar un cliente' : 'Formulario de nuevo cliente'"
    @submit="enviar"
  >
    <q-card-section>
      <h2 :id="`${prefijo}-titulo`" class="cliente-formulario__titulo">
        {{ esEdicion ? 'Editar datos del cliente' : 'Nuevo cliente' }}
      </h2>
      <p class="cliente-formulario__ayuda">{{ ayuda }}</p>
      <slot name="aviso" />
    </q-card-section>

    <!-- Alta: por pasos. Edición: pestañas, porque quien edita suele venir a un solo dato. -->
    <q-stepper
      v-if="!esEdicion"
      v-model="seccion"
      flat
      contracted
      active-color="primary"
      done-color="dg-exito"
      error-color="dg-error"
      class="cliente-formulario__pasos"
    >
      <q-step
        v-for="(una, i) in secciones"
        :key="una.name"
        :name="una.name"
        :title="una.label"
        :icon="una.icon"
        :active-icon="una.icon"
        :done="i < posicion"
        :error="tieneError(una.name)"
        :header-nav="i < posicion && !guardando"
      />
    </q-stepper>
    <q-tabs
      v-else
      v-model="seccion"
      no-caps
      inline-label
      align="left"
      mobile-arrows
      outside-arrows
      active-color="primary"
      indicator-color="primary"
      class="cliente-formulario__pestanas"
    >
      <q-tab
        v-for="una in secciones"
        :key="una.name"
        :name="una.name"
        :label="una.label"
        :icon="una.icon"
        :alert="tieneError(una.name) ? 'dg-error' : false"
        class="control-touch"
      >
        <span v-if="tieneError(una.name)" class="sr-only">Tiene datos por corregir</span>
      </q-tab>
    </q-tabs>

    <q-card-section class="cliente-formulario__cuerpo">
      <p v-if="!esEdicion" class="cliente-formulario__paso" role="status">
        Paso {{ posicion + 1 }} de {{ secciones.length }}: {{ secciones[posicion].label }}
      </p>

      <template v-if="seccion === 'datos'">
        <div class="form-group">
          <label :for="`${prefijo}-nombre`" class="form-label"
            >Razón social <span aria-hidden="true" class="required-mark">*</span></label
          >
          <q-input
            v-model="form.nombre"
            :for="`${prefijo}-nombre`"
            type="text"
            placeholder="Nombre del cliente o de la empresa"
            maxlength="151"
            autocomplete="off"
            outlined
            dense
            class="input-moderno"
            aria-required="true"
            :aria-describedby="`${prefijo}-nombre-ayuda`"
            :error="!!errores.nombre"
            :error-message="errores.nombre"
            @update:model-value="errores.nombre = null"
          >
            <template #prepend><q-icon name="business" aria-hidden="true" /></template>
          </q-input>
          <p :id="`${prefijo}-nombre-ayuda`" class="form-help">
            Máximo 150 caracteres. No puede repetir el nombre de otro cliente del despacho.
          </p>
        </div>

        <div class="cliente-formulario__fila">
          <slot name="clave" />
          <div class="form-group">
            <label :for="`${prefijo}-rfc`" class="form-label">RFC (opcional)</label>
            <q-input
              v-model="form.rfc"
              :for="`${prefijo}-rfc`"
              type="text"
              placeholder="ABC010101XY1"
              maxlength="14"
              autocomplete="off"
              outlined
              dense
              class="input-moderno"
              input-class="cliente-formulario__mayusculas"
              :aria-describedby="`${prefijo}-rfc-ayuda`"
              :error="!!errores.rfc"
              :error-message="errores.rfc"
              @update:model-value="alCambiarRfc"
            >
              <template #prepend><q-icon name="badge" aria-hidden="true" /></template>
            </q-input>
            <p :id="`${prefijo}-rfc-ayuda`" class="form-help">{{ ayudaRfc }}</p>
          </div>
        </div>

        <div class="form-group" :class="{ 'con-error': errores.tipo_persona }">
          <span :id="`${prefijo}-tipo`" class="form-label"
            >Tipo de persona <span aria-hidden="true" class="required-mark">*</span></span
          >
          <q-btn-toggle
            v-model="form.tipo_persona"
            :options="OPCIONES_DE_TIPO"
            no-caps
            unelevated
            spread
            toggle-color="primary"
            color="dg-fondo-panel"
            text-color="dg-texto"
            role="group"
            class="cliente-formulario__tipo control-touch boton-presionable"
            :aria-labelledby="`${prefijo}-tipo`"
            :aria-describedby="`${prefijo}-tipo-ayuda`"
            :disable="guardando || tipoSegunRfc !== null"
            @update:model-value="errores.tipo_persona = null"
          />
          <p v-if="errores.tipo_persona" class="cliente-formulario__error" role="alert">
            {{ errores.tipo_persona }}
          </p>
          <p :id="`${prefijo}-tipo-ayuda`" class="form-help">
            {{
              tipoSegunRfc
                ? 'Lo indica el RFC: 12 caracteres es persona moral y 13, persona física.'
                : 'Si escribes el RFC, se elige solo.'
            }}
          </p>
        </div>
      </template>

      <template v-else-if="seccion === 'contacto'">
        <div class="cliente-formulario__fila">
          <div class="form-group">
            <label :for="`${prefijo}-email`" class="form-label">Correo principal (opcional)</label>
            <q-input
              v-model="form.email"
              :for="`${prefijo}-email`"
              type="email"
              placeholder="contacto@empresa.com"
              maxlength="150"
              autocomplete="off"
              outlined
              dense
              class="input-moderno"
              :error="!!errores.email"
              :error-message="errores.email"
              @update:model-value="errores.email = null"
            >
              <template #prepend><q-icon name="mail" aria-hidden="true" /></template>
            </q-input>
          </div>
          <div class="form-group">
            <label :for="`${prefijo}-telefono`" class="form-label"
              >Teléfono principal (opcional)</label
            >
            <q-input
              v-model="form.telefono"
              :for="`${prefijo}-telefono`"
              type="tel"
              placeholder="55 1234 5678"
              maxlength="21"
              autocomplete="off"
              outlined
              dense
              class="input-moderno"
              :error="!!errores.telefono"
              :error-message="errores.telefono"
              @update:model-value="errores.telefono = null"
            >
              <template #prepend><q-icon name="phone" aria-hidden="true" /></template>
            </q-input>
          </div>
        </div>
        <div v-if="form.tipo_persona === 'moral'" class="form-group">
          <label :for="`${prefijo}-responsable`" class="form-label"
            >Responsable del contacto
            <span v-if="responsableObligatorio" aria-hidden="true" class="required-mark">*</span
            ><template v-else>(opcional)</template></label
          >
          <q-input
            v-model="form.responsable"
            :for="`${prefijo}-responsable`"
            type="text"
            placeholder="Nombre y apellido"
            maxlength="80"
            autocomplete="off"
            outlined
            dense
            class="input-moderno"
            :aria-required="responsableObligatorio"
            :aria-describedby="`${prefijo}-responsable-ayuda`"
            :error="!!errores.responsable"
            :error-message="errores.responsable"
            @update:model-value="errores.responsable = null"
          >
            <template #prepend><q-icon name="person" aria-hidden="true" /></template>
          </q-input>
          <p :id="`${prefijo}-responsable-ayuda`" class="form-help">
            Persona de la empresa que atiende el correo y el teléfono principales.
          </p>
        </div>
        <ClienteContactos
          v-model="form.contactos"
          v-model:errores="errores.contactos"
          :prefijo="prefijo"
        />
      </template>

      <template v-else-if="seccion === 'cumplimientos'">
        <div class="form-group">
          <q-toggle
            v-model="esAnual"
            color="primary"
            label="Cliente anual"
            class="control-touch"
            :aria-describedby="`${prefijo}-anual-ayuda`"
            :disable="guardando"
          />
          <p :id="`${prefijo}-anual-ayuda`" class="form-help">
            {{
              esAnual
                ? 'Todas sus obligaciones se entregan una vez al año, en esta fecha. En los demás meses no salen como pendientes. «Avisos de transporte» sigue en marzo.'
                : 'Apagado, sus obligaciones se entregan cada mes. Actívalo si solo entrega una vez al año.'
            }}
          </p>
          <div v-if="esAnual" class="cliente-formulario__fila cliente-formulario__fecha">
            <div class="form-group">
              <label :for="`${prefijo}-anual-dia`" class="form-label">Día de entrega</label>
              <q-select
                v-model="diaAnual"
                :for="`${prefijo}-anual-dia`"
                :options="diasDelMes(mesAnual)"
                v-bind="SELECTOR"
                class="selector-moderno"
                :disable="guardando"
              />
            </div>
            <div class="form-group">
              <label :for="`${prefijo}-anual-mes`" class="form-label">Mes de entrega</label>
              <q-select
                v-model="mesAnual"
                :for="`${prefijo}-anual-mes`"
                :options="OPCIONES_DE_MES"
                emit-value
                map-options
                v-bind="SELECTOR"
                class="selector-moderno"
                :disable="guardando"
              />
            </div>
          </div>
          <p v-if="errores.entrega_anual" class="cliente-formulario__error" role="alert">
            {{ errores.entrega_anual }}
          </p>
        </div>

        <div class="form-group">
          <q-toggle
            v-model="form.dictaminada"
            color="primary"
            label="Empresa dictaminada"
            class="control-touch"
            :aria-describedby="`${prefijo}-dictaminada-ayuda`"
            :disable="guardando"
          />
          <p :id="`${prefijo}-dictaminada-ayuda`" class="form-help">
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
            :aria-describedby="`${prefijo}-transporte-ayuda`"
            :disable="guardando"
          />
          <p :id="`${prefijo}-transporte-ayuda`" class="form-help">
            Se le agregan «Estímulos de transporte», cada mes, y «Avisos de transporte», una vez al
            año, en marzo.
          </p>
        </div>
      </template>

      <ClientePortales
        v-else-if="seccion === 'portales'"
        :portales="portales"
        :prefijo="prefijo"
        :cliente-id="clienteId"
        :guardando="guardando"
        @cambio="errores.portales = null"
      />

      <slot v-else name="contadores" />

      <p v-if="errorGeneral" class="error-banner" role="alert">{{ errorGeneral }}</p>
    </q-card-section>

    <q-card-actions align="right" class="cliente-formulario__acciones">
      <q-btn
        flat
        no-caps
        label="Cancelar"
        color="primary"
        class="control-touch boton-presionable"
        :disable="guardando"
        @click="emit('cancelar')"
      />
      <q-space />
      <q-btn
        v-if="!esEdicion && posicion > 0"
        flat
        no-caps
        label="Atrás"
        color="primary"
        class="control-touch boton-presionable"
        :disable="guardando"
        @click="abrir(secciones[posicion - 1].name)"
      />
      <q-btn
        type="submit"
        color="primary"
        :label="etiquetaDeEnvio"
        :icon="esEdicion ? 'save' : esUltimoPaso ? 'add_business' : undefined"
        no-caps
        unelevated
        class="control-touch boton-presionable"
        :loading="guardando"
        :disable="guardando"
      />
    </q-card-actions>
  </q-form>
</template>

<script setup>
import { computed, nextTick, ref } from 'vue'

import ClienteContactos from './ClienteContactos.vue'
import ClientePortales from './ClientePortales.vue'
import {
  ETIQUETA_TIPO_PERSONA,
  OPCIONES_DE_MES,
  armarEntrega,
  diasDelMes,
  entregaAnualPropuesta,
  partesDeEntrega,
  tipoDeRfc,
} from '../utils/datosCliente.js'
import { necesitaResponsable } from '../services/ajustesService.js'

/*
 * Formulario de un cliente por secciones (rebanada 169), común a Ajustes y a «Mi cartera». Al crear va por pasos: cada
 * uno valida lo suyo y nada se guarda hasta el último. Al editar son pestañas y «Guardar cambios» guarda todo; si el
 * error está en otra pestaña, la abre. Los datos viven en el diálogo que lo usa: cambiar de sección no pierde nada.
 */
const form = defineModel('form', { type: Object, required: true })
const errores = defineModel('errores', { type: Object, required: true })

const props = defineProps({
  /** Inicio de los id de los campos; distinto en cada diálogo. */
  prefijo: { type: String, required: true },
  esEdicion: { type: Boolean, default: false },
  guardando: { type: Boolean, default: false },
  /** Agrega el paso «Contadores», que llena el slot del mismo nombre. */
  conContadores: { type: Boolean, default: false },
  ayuda: { type: String, required: true },
  ayudaRfc: { type: String, required: true },
  errorGeneral: { type: String, default: '' },
  /** Estado de la sección «Portales» (`usarPortalesCliente`); sin permiso no aparece. */
  portales: { type: Object, default: null },
  /** Cliente que se edita; null en el alta. */
  clienteId: { type: Number, default: null },
  /** Valida todo el formulario y devuelve los errores por campo. */
  validar: { type: Function, required: true },
})

const emit = defineEmits(['guardar', 'cancelar'])

const SECCIONES = [
  { name: 'datos', label: 'Datos', icon: 'badge' },
  { name: 'contacto', label: 'Contacto', icon: 'contact_mail' },
  { name: 'cumplimientos', label: 'Cumplimientos', icon: 'fact_check' },
  { name: 'portales', label: 'Portales', icon: 'vpn_key' },
  { name: 'contadores', label: 'Contadores', icon: 'groups' },
]
const SECCION_DE_CAMPO = {
  email: 'contacto',
  telefono: 'contacto',
  responsable: 'contacto',
  contactos: 'contacto',
  entrega_anual: 'cumplimientos',
  portales: 'portales',
  contadores: 'contadores',
}
const seccionDe = (campo) => SECCION_DE_CAMPO[campo] ?? 'datos'
const OPCIONES_DE_TIPO = Object.entries(ETIQUETA_TIPO_PERSONA).map(([value, label]) => ({
  value,
  label,
}))
const SELECTOR = {
  outlined: true,
  dense: true,
  optionsDense: true,
  dropdownIcon: 'expand_more',
  popupContentClass: 'menu-seleccion-custom',
  transitionShow: 'jump-down',
  transitionHide: 'jump-up',
  transitionDuration: 180,
}

const raiz = ref(null)
const seccion = ref('datos')
const secciones = computed(() =>
  SECCIONES.filter(
    ({ name }) =>
      (name !== 'contadores' || props.conContadores) &&
      (name !== 'portales' || Boolean(props.portales?.visible.value)),
  ),
)
const posicion = computed(() => secciones.value.findIndex(({ name }) => name === seccion.value))
const esUltimoPaso = computed(() => posicion.value === secciones.value.length - 1)
const etiquetaDeEnvio = computed(() => {
  if (props.esEdicion) return 'Guardar cambios'
  return esUltimoPaso.value ? 'Agregar cliente' : 'Siguiente'
})

const conError = () =>
  Object.keys(errores.value)
    .filter((campo) => errores.value[campo])
    .map(seccionDe)
const tieneError = (nombre) => conError().includes(nombre)

const responsableObligatorio = computed(() => necesitaResponsable(form.value))

// El RFC decide el tipo de persona; mientras no lo diga, se elige a mano.
const tipoSegunRfc = computed(() => tipoDeRfc(form.value.rfc.trim()))
const alCambiarRfc = () => {
  errores.value.rfc = null
  if (!tipoSegunRfc.value) return
  form.value.tipo_persona = tipoSegunRfc.value
  errores.value.tipo_persona = null
}

const esAnual = computed({
  get: () => form.value.entrega_anual !== null,
  set: (anual) => {
    form.value.entrega_anual = anual ? entregaAnualPropuesta(form.value.tipo_persona) : null
    errores.value.entrega_anual = null
  },
})
const mesAnual = computed({
  get: () => partesDeEntrega(form.value.entrega_anual).mes,
  set: (mes) => {
    form.value.entrega_anual = armarEntrega(mes, diaAnual.value)
  },
})
const diaAnual = computed({
  get: () => partesDeEntrega(form.value.entrega_anual).dia,
  set: (dia) => {
    form.value.entrega_anual = armarEntrega(mesAnual.value, dia)
  },
})

const CONTROLES = 'input, textarea, button, [tabindex="0"]'
const enfocar = (elemento) => {
  elemento?.scrollIntoView({ block: 'center' })
  const control = elemento?.matches(CONTROLES) ? elemento : elemento?.querySelector(CONTROLES)
  control?.focus({ preventScroll: true })
}

/** Cambia de sección y lleva el foco a su primer campo. */
const abrir = async (nombre) => {
  seccion.value = nombre
  await nextTick()
  enfocar(raiz.value?.$el.querySelector(`.cliente-formulario__cuerpo :is(${CONTROLES}, .q-toggle)`))
}

/** Abre la primera sección con errores y enfoca el campo (puede estar en otra sección o fuera de la vista). */
const enfocarPrimerError = async () => {
  const pendientes = conError()
  const primera = secciones.value.find(({ name }) => pendientes.includes(name))
  if (primera) seccion.value = primera.name
  await nextTick()
  enfocar(raiz.value?.$el.querySelector('.q-field--error, .con-error, [role="alert"]'))
}

// «Siguiente» y «Agregar cliente» son el mismo botón: sin esta pausa, un doble clic guardaría sin ver el último paso.
const PAUSA_TRAS_AVANZAR = 500
let avanzoEn = 0

const enviar = () => {
  if (props.guardando || Date.now() - avanzoEn < PAUSA_TRAS_AVANZAR) return
  const avanza = !props.esEdicion && !esUltimoPaso.value
  const encontrados = Object.fromEntries(
    Object.entries(props.validar()).filter(
      ([campo]) => !avanza || seccionDe(campo) === seccion.value,
    ),
  )
  for (const campo of Object.keys(errores.value)) errores.value[campo] = encontrados[campo] ?? null
  if (Object.keys(encontrados).length > 0) enfocarPrimerError()
  else if (avanza) {
    avanzoEn = Date.now()
    abrir(secciones.value[posicion.value + 1].name)
  } else emit('guardar')
}

/** Al abrir el diálogo: el alta empieza por el nombre; la edición, por el primer campo de «Datos». */
const enfocarPrimerCampo = () => abrir('datos')

defineExpose({ abrir, enfocarPrimerCampo, enfocarPrimerError })
</script>

<style scoped>
.cliente-formulario,
.cliente-formulario__cuerpo {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.cliente-formulario__cuerpo {
  gap: 12px;
}

.cliente-formulario__titulo {
  margin: 0 0 6px;
  color: var(--dg-texto);
  font-size: 1.15rem;
  line-height: 1.25;
}

.cliente-formulario__ayuda {
  margin: 0;
  color: var(--dg-texto-tenue);
  font-size: 0.85rem;
  line-height: 1.45;
}

.cliente-formulario__paso {
  margin: 0;
  color: var(--dg-texto-secundario);
  font-size: 0.9rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

/* Dos campos por fila en pantallas anchas; en el celular, uno bajo otro. */
.cliente-formulario__fila {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.cliente-formulario__fila > :deep(*) {
  flex: 1 1 200px;
  min-width: 0;
}

.cliente-formulario__fecha > :deep(*) {
  flex-basis: 120px;
}

.cliente-formulario :deep(.cliente-formulario__mayusculas) {
  text-transform: uppercase;
}

.cliente-formulario__tipo {
  border: 1px solid var(--dg-borde);
  border-radius: 10px;
}

.con-error .cliente-formulario__tipo {
  border-color: var(--dg-error);
}

.cliente-formulario__error {
  margin: 0;
  color: var(--dg-error);
  font-size: 0.85rem;
}

/* En el celular las tres pestañas caben solo con su nombre. */
.cliente-formulario__pestanas :deep(.q-tab) {
  flex-shrink: 0;
}

@media (max-width: 599px) {
  .cliente-formulario__pestanas :deep(.q-tab) {
    padding: 0 8px;
  }

  .cliente-formulario__pestanas :deep(.q-tab__icon) {
    display: none;
  }

  .cliente-formulario__pestanas :deep(.q-tab__label) {
    padding-left: 0;
  }
}

/* Los pasos solo llevan encabezado: el contenido va debajo, igual que en las pestañas. */
.cliente-formulario__pasos :deep(.q-stepper__content) {
  display: none;
}

.cliente-formulario__pasos :deep(.q-stepper__tab) {
  min-height: 56px;
  padding: 8px 12px;
}

/* .form-group, .form-label, .required-mark, .form-help y .error-banner viven en app.scss. */
</style>
