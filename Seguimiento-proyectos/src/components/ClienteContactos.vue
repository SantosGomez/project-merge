<template>
  <section class="cliente-contactos" :aria-labelledby="`${prefijo}-contactos`">
    <h3 :id="`${prefijo}-contactos`" class="cliente-contactos__titulo">Contactos adicionales</h3>
    <p class="form-help">
      Se usan solo en los avisos de Cumplimientos. Los correos de Recepción de documentos siguen
      llegando al correo principal.
    </p>

    <ul v-if="contactos.length > 0" class="cliente-contactos__lista">
      <li v-for="(contacto, i) in contactos" :key="i" class="cliente-contactos__renglon">
        <div class="cliente-contactos__campos">
          <div class="form-group">
            <label :for="`${prefijo}-contacto-${i}`" class="form-label"
              >{{ TIPOS[contacto.tipo].etiqueta }}
              <span aria-hidden="true" class="required-mark">*</span></label
            >
            <q-input
              v-model="contacto.valor"
              :for="`${prefijo}-contacto-${i}`"
              :type="TIPOS[contacto.tipo].entrada"
              :placeholder="TIPOS[contacto.tipo].ejemplo"
              :maxlength="contacto.tipo === 'correo' ? 150 : 25"
              autocomplete="off"
              outlined
              dense
              aria-required="true"
              class="input-moderno"
              :error="!!errorDe(i)"
              :error-message="errorDe(i)"
              @update:model-value="quitarError(i)"
            >
              <template #prepend>
                <q-icon :name="TIPOS[contacto.tipo].icono" aria-hidden="true" />
              </template>
            </q-input>
          </div>
          <div class="form-group">
            <label :for="`${prefijo}-contacto-${i}-nombre`" class="form-label"
              >¿De quién es? (opcional)</label
            >
            <q-input
              v-model="contacto.nombre"
              :for="`${prefijo}-contacto-${i}-nombre`"
              type="text"
              placeholder="Ej. Pagos"
              maxlength="80"
              autocomplete="off"
              outlined
              dense
              class="input-moderno"
            />
          </div>
        </div>
        <div class="cliente-contactos__pie">
          <q-checkbox
            v-model="contacto.recibe_avisos"
            label="Recibe los avisos"
            class="control-touch"
          />
          <q-btn
            flat
            no-caps
            icon="delete"
            label="Quitar"
            :aria-label="`Quitar ${TIPOS[contacto.tipo].etiqueta} ${contacto.valor}`"
            class="accion-tonal accion-tonal--error control-touch boton-presionable"
            @click="quitar(i)"
          />
        </div>
      </li>
    </ul>

    <p v-if="typeof errores === 'string'" class="error-banner" role="alert">{{ errores }}</p>

    <div class="cliente-contactos__agregar">
      <q-btn
        v-for="(tipo, nombre) in TIPOS"
        :key="nombre"
        flat
        no-caps
        icon="add"
        :label="tipo.agregar"
        class="boton-tonal control-touch boton-presionable"
        :disable="cuantos(nombre) >= MAX_CONTACTOS_POR_TIPO"
        @click="agregar(nombre)"
      />
    </div>
    <p v-if="hayTope" class="form-help" role="status">
      Puedes tener hasta {{ MAX_CONTACTOS_POR_TIPO }} correos y {{ MAX_CONTACTOS_POR_TIPO }} números
      de WhatsApp adicionales.
    </p>
  </section>
</template>

<script setup>
import { computed, nextTick } from 'vue'

import { MAX_CONTACTOS_POR_TIPO } from '../utils/datosCliente.js'

/*
 * Correos y números de WhatsApp adicionales de un cliente (rebanada 172). «Recibe los avisos» decide si «Notificar» lo
 * trae marcado; siempre se puede cambiar al enviar.
 */
const contactos = defineModel({ type: Array, required: true })
/** Errores por posición, o un texto si el error es de toda la lista. */
const errores = defineModel('errores', { type: [Object, String], default: null })

const props = defineProps({
  prefijo: { type: String, required: true },
})

const TIPOS = {
  correo: {
    etiqueta: 'Correo adicional',
    agregar: 'Agregar correo',
    icono: 'mail',
    entrada: 'email',
    ejemplo: 'pagos@empresa.com',
  },
  whatsapp: {
    etiqueta: 'WhatsApp',
    agregar: 'Agregar WhatsApp',
    icono: 'chat',
    entrada: 'tel',
    ejemplo: '55 1234 5678',
  },
}

const cuantos = (tipo) => contactos.value.filter((c) => c.tipo === tipo).length
const hayTope = computed(() =>
  Object.keys(TIPOS).some((tipo) => cuantos(tipo) >= MAX_CONTACTOS_POR_TIPO),
)
const errorDe = (i) => (typeof errores.value === 'string' ? '' : errores.value?.[i])

const quitarError = (i) => {
  if (!errores.value) return
  const quedan = typeof errores.value === 'string' ? {} : { ...errores.value }
  delete quedan[i]
  errores.value = Object.keys(quedan).length > 0 ? quedan : null
}

const agregar = async (tipo) => {
  contactos.value = [...contactos.value, { tipo, valor: '', nombre: '', recibe_avisos: true }]
  await nextTick()
  document.getElementById(`${props.prefijo}-contacto-${contactos.value.length - 1}`)?.focus()
}

const quitar = (i) => {
  contactos.value = contactos.value.filter((_, posicion) => posicion !== i)
  // Los errores van por posición: al quitar un renglón dejan de corresponder y se revisan otra vez al guardar.
  errores.value = null
}
</script>

<style scoped>
.cliente-contactos {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.cliente-contactos__titulo {
  margin: 0;
  color: var(--dg-texto);
  font-size: 1rem;
  font-weight: 600;
  line-height: 1.3;
}

.cliente-contactos__lista {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.cliente-contactos__renglon {
  padding: 12px;
  border: 1px solid var(--dg-borde);
  border-radius: 10px;
}

.cliente-contactos__campos,
.cliente-contactos__agregar {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.cliente-contactos__campos > * {
  flex: 1 1 200px;
}

.cliente-contactos__pie {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  /* El error del campo puede ocupar dos renglones. */
  margin-top: 8px;
}
</style>
