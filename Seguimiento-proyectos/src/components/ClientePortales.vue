<template>
  <div class="cliente-portales">
    <p v-if="estado.cargando" class="form-help" role="status">
      <q-spinner aria-hidden="true" /> Cargando los portales…
    </p>
    <q-banner
      v-if="estado.errorCarga"
      dense
      rounded
      role="alert"
      class="bg-dg-error-fondo text-dg-error"
    >
      {{ estado.errorCarga }}
      <template v-if="clienteId" #action>
        <q-btn
          flat
          no-caps
          icon="refresh"
          label="Reintentar"
          class="control-touch boton-presionable"
          @click="portales.cargarDatos(clienteId)"
        />
      </template>
    </q-banner>

    <q-banner
      v-if="portales.puedeEfirma.value && estado.avisoLlave"
      dense
      rounded
      role="status"
      class="bg-dg-aviso-fondo text-dg-aviso-texto"
    >
      <template #avatar><q-icon name="cloud_off" aria-hidden="true" /></template>
      {{ estado.avisoLlave }} Los demás datos sí se guardan.
    </q-banner>

    <q-list v-if="bloques.length" separator class="cliente-portales__lista">
      <q-expansion-item
        v-for="bloque in bloques"
        :key="bloque.portal"
        :model-value="abierto === bloque.portal"
        :label="bloque.titulo"
        :toggle-aria-label="descripcion(bloque)"
        :duration="duracion"
        header-class="cliente-portales__cabecera"
        @update:model-value="alternar(bloque.portal, $event)"
      >
        <template #header>
          <q-item-section avatar class="cliente-portales__icono">
            <q-icon :name="bloque.icono" aria-hidden="true" />
          </q-item-section>
          <q-item-section class="cliente-portales__resumen">
            <div class="cliente-portales__textos">
              <q-item-label class="cliente-portales__titulo">{{ bloque.titulo }}</q-item-label>
              <q-item-label
                v-if="portales.sinGuardar(bloque.portal)"
                class="cliente-portales__detalle cliente-portales__detalle--pendiente"
                >Cambios sin guardar</q-item-label
              >
              <q-item-label v-else class="cliente-portales__detalle">{{
                portales.resumenDe(bloque.portal).detalle
              }}</q-item-label>
            </div>
            <q-badge
              :class="CLASE_DE_TONO[portales.resumenDe(bloque.portal).tono]"
              class="cliente-portales__estado"
              :label="portales.resumenDe(bloque.portal).etiqueta"
            />
          </q-item-section>
        </template>

        <div class="cliente-portales__bloque" role="group" :aria-label="bloque.titulo">
          <template v-if="bloque.portal === 'sat'">
            <div class="cliente-portales__pregunta">
              <span :id="`${prefijo}-sat`" class="form-label"
                >¿Descargar constancia y opinión 32-D?</span
              >
              <q-btn-toggle
                v-model="estado.descargarSat"
                :options="OPCIONES_SI_NO.slice(0, 2)"
                no-caps
                unelevated
                toggle-color="primary"
                color="dg-fondo-panel"
                text-color="dg-texto"
                role="group"
                class="cliente-portales__opciones control-touch boton-presionable"
                :aria-labelledby="`${prefijo}-sat`"
                :disable="guardando"
                @update:model-value="cambio"
              />
            </div>
            <p class="form-help" role="status">
              {{
                estado.descargarSat
                  ? 'Con su e.firma, el motor las descarga de lunes a viernes.'
                  : 'Su e.firma se guarda y se usa solo para el REPSE y la opinión del IMSS, si los marcas con «Sí».'
              }}
            </p>
            <q-btn
              v-if="!portales.pideEfirma('sat')"
              flat
              no-caps
              color="primary"
              label="Reemplazar e.firma"
              class="control-touch boton-presionable self-start"
              :disable="guardando || portales.accesosBloqueados.value"
              @click="alReemplazar({ portal: 'sat' })"
            />
          </template>

          <template v-if="bloque.portal === 'imss'">
            <div class="cliente-portales__pregunta">
              <span :id="`${prefijo}-imss`" class="form-label">¿Descargar opinión del IMSS?</span>
              <q-btn-toggle
                v-model="estado.descargarImss"
                :options="OPCIONES_SI_NO"
                no-caps
                unelevated
                toggle-color="primary"
                color="dg-fondo-panel"
                text-color="dg-texto"
                role="group"
                class="cliente-portales__opciones control-touch boton-presionable"
                :aria-labelledby="`${prefijo}-imss`"
                :disable="guardando"
                @update:model-value="cambio"
              />
            </div>
            <p class="form-help">
              Solo se descarga si eliges «Sí». Que su e.firma esté en Monitoreo SAT no la activa.
            </p>
            <p v-if="estado.descargarImss === true" class="form-help" role="status">
              Se entrará a su Buzón IMSS con la e.firma de la empresa que está en Monitoreo SAT y se
              generará una opinión nueva a su nombre. Elige «Sí» solo si tienes su permiso.
            </p>
          </template>

          <template v-if="bloque.portal === 'repse'">
            <div class="cliente-portales__pregunta">
              <span :id="`${prefijo}-repse`" class="form-label">¿Requiere REPSE?</span>
              <q-btn-toggle
                v-model="estado.requiere"
                :options="OPCIONES_SI_NO"
                no-caps
                unelevated
                toggle-color="primary"
                color="dg-fondo-panel"
                text-color="dg-texto"
                role="group"
                class="cliente-portales__opciones control-touch boton-presionable"
                :aria-labelledby="`${prefijo}-repse`"
                :disable="guardando"
                @update:model-value="cambio"
              />
            </div>
            <p v-if="estado.requiere === true && estado.efirmaSat" class="form-help" role="status">
              <template v-if="estado.efirmaSat.vigente"
                >Se usará la e.firma de la empresa que ya está en Monitoreo SAT, vigente hasta el
                {{ fecha(estado.efirmaSat.vence) }}.</template
              >
              <template v-else
                >La e.firma de la empresa en Monitoreo SAT venció el
                {{ fecha(estado.efirmaSat.vence) }}.</template
              >
            </p>
          </template>

          <q-list v-if="accesosDe(bloque.portal).length" bordered separator class="rounded-borders">
            <q-item v-for="acceso in accesosDe(bloque.portal)" :key="acceso.id">
              <q-item-section>
                <q-item-label class="cliente-portales__identificador">{{
                  acceso.identificador
                }}</q-item-label>
                <q-item-label v-if="acceso.correo" caption>{{ acceso.correo }}</q-item-label>
                <q-item-label v-if="acceso.vence_efirma" caption
                  >e.firma vigente hasta {{ fecha(acceso.vence_efirma) }}</q-item-label
                >
                <q-item-label caption
                  >Capturado por {{ acceso.capturado_por ?? 'una cuenta borrada' }} el
                  {{ fecha(acceso.capturado_en) }}</q-item-label
                >
                <q-item-label
                  v-if="estado.quitados.includes(acceso.id)"
                  class="text-dg-error"
                  role="status"
                  >Se quitará al guardar</q-item-label
                >
                <q-item-label
                  v-else
                  :class="acceso.estado === 'error' ? 'text-dg-error' : 'text-dg-texto-secundario'"
                >
                  {{ ETIQUETA_ESTADO_ACCESO[acceso.estado] }}
                  <template v-if="acceso.estado === 'error' && acceso.mensaje"
                    >. {{ acceso.mensaje }}</template
                  >
                </q-item-label>
                <div class="row q-gutter-sm">
                  <q-btn
                    v-if="estado.quitados.includes(acceso.id)"
                    flat
                    no-caps
                    color="primary"
                    label="Deshacer"
                    class="control-touch boton-presionable"
                    :disable="guardando"
                    @click="alDeshacer(acceso)"
                  />
                  <template v-else>
                    <q-btn
                      v-if="puedeReemplazar(acceso)"
                      flat
                      no-caps
                      color="primary"
                      label="Reemplazar"
                      class="control-touch boton-presionable"
                      :disable="guardando || portales.accesosBloqueados.value"
                      @click="alReemplazar(acceso)"
                    />
                    <q-btn
                      flat
                      no-caps
                      color="dg-error"
                      label="Quitar"
                      class="control-touch boton-presionable"
                      :disable="guardando"
                      @click="alQuitar(acceso)"
                    />
                  </template>
                </div>
              </q-item-section>
            </q-item>
          </q-list>

          <template v-if="bloque.portal === 'infonavit'">
            <p v-if="estado.registros.length" class="form-help">{{ AYUDA_CONTRASENA }}</p>
            <div
              v-for="registro in estado.registros"
              :key="registro.clave"
              class="cliente-portales__renglon cliente-portales__renglon--registro"
            >
              <div class="cliente-portales__fila">
                <div class="form-group">
                  <label :for="`${prefijo}-${registro.clave}-identificador`" class="form-label"
                    >Registro patronal
                    <span aria-hidden="true" class="required-mark">*</span></label
                  >
                  <q-input
                    v-model="registro.identificador"
                    :for="`${prefijo}-${registro.clave}-identificador`"
                    maxlength="14"
                    autocomplete="off"
                    outlined
                    dense
                    class="input-moderno"
                    input-class="cliente-portales__mayusculas"
                    :readonly="registro.reemplaza !== null"
                    :disable="guardando || portales.accesosBloqueados.value"
                    :error="!!estado.errores[`${registro.clave}-identificador`]"
                    :error-message="estado.errores[`${registro.clave}-identificador`]"
                    @update:model-value="cambio"
                  />
                </div>
                <div class="form-group">
                  <label :for="`${prefijo}-${registro.clave}-correo`" class="form-label"
                    >Correo <span aria-hidden="true" class="required-mark">*</span></label
                  >
                  <q-input
                    v-model="registro.correo"
                    :for="`${prefijo}-${registro.clave}-correo`"
                    type="email"
                    maxlength="150"
                    autocomplete="off"
                    outlined
                    dense
                    class="input-moderno"
                    :disable="guardando || portales.accesosBloqueados.value"
                    :error="!!estado.errores[`${registro.clave}-correo`]"
                    :error-message="estado.errores[`${registro.clave}-correo`]"
                    @update:model-value="cambio"
                  />
                </div>
                <div class="form-group">
                  <label :for="`${prefijo}-${registro.clave}-contrasena`" class="form-label"
                    >Contraseña <span aria-hidden="true" class="required-mark">*</span></label
                  >
                  <q-input
                    v-model="registro.contrasena"
                    :for="`${prefijo}-${registro.clave}-contrasena`"
                    :type="visibles[registro.clave] ? 'text' : 'password'"
                    autocomplete="new-password"
                    outlined
                    dense
                    class="input-moderno"
                    :disable="guardando || portales.accesosBloqueados.value"
                    :error="!!estado.errores[`${registro.clave}-contrasena`]"
                    :error-message="estado.errores[`${registro.clave}-contrasena`]"
                    @update:model-value="cambio"
                  >
                    <template #append>
                      <q-btn
                        flat
                        round
                        dense
                        :icon="visibles[registro.clave] ? 'visibility_off' : 'visibility'"
                        :aria-label="
                          visibles[registro.clave] ? 'Ocultar contraseña' : 'Mostrar contraseña'
                        "
                        @click="visibles[registro.clave] = !visibles[registro.clave]"
                      />
                    </template>
                  </q-input>
                </div>
              </div>
              <q-btn
                flat
                no-caps
                color="primary"
                :label="registro.reemplaza !== null ? 'No reemplazar' : 'Descartar este registro'"
                class="control-touch boton-presionable"
                :disable="guardando"
                @click="alDescartarRegistro(registro.clave)"
              />
            </div>
            <q-btn
              outline
              no-caps
              color="primary"
              icon="add"
              label="Agregar registro patronal"
              class="control-touch boton-presionable self-start"
              :disable="guardando || portales.accesosBloqueados.value"
              @click="portales.agregarRegistro()"
            />
          </template>

          <div
            v-else-if="
              bloque.ayuda && portales.puedeEfirma.value && portales.pideEfirma(bloque.portal)
            "
            class="cliente-portales__renglon"
          >
            <p class="form-help">
              {{ bloque.ayuda }} {{ AYUDA_CONTRASENA }}
              <template v-if="bloque.portal === 'repse' && !clienteId"
                >Si ya está en Monitoreo SAT, déjalo vacío.</template
              >
            </p>
            <div class="cliente-portales__fila">
              <div v-for="campo in ARCHIVOS" :key="campo.nombre" class="form-group">
                <label :for="`${prefijo}-${bloque.portal}-${campo.nombre}`" class="form-label">{{
                  campo.etiqueta
                }}</label>
                <q-file
                  v-model="estado.efirmas[bloque.portal][campo.nombre]"
                  :for="`${prefijo}-${bloque.portal}-${campo.nombre}`"
                  :accept="`.${campo.nombre}`"
                  outlined
                  dense
                  class="input-moderno"
                  :display-value="
                    estado.efirmas[bloque.portal][campo.nombre] ? undefined : 'Seleccionar'
                  "
                  :disable="guardando || portales.accesosBloqueados.value"
                  :error="!!estado.errores[`${bloque.portal}-${campo.nombre}`]"
                  :error-message="estado.errores[`${bloque.portal}-${campo.nombre}`]"
                  @update:model-value="cambio"
                >
                  <template #prepend><q-icon :name="campo.icono" aria-hidden="true" /></template>
                </q-file>
              </div>
              <div class="form-group">
                <label :for="`${prefijo}-${bloque.portal}-contrasena`" class="form-label"
                  >Contraseña</label
                >
                <q-input
                  v-model="estado.efirmas[bloque.portal].contrasena"
                  :for="`${prefijo}-${bloque.portal}-contrasena`"
                  :type="visibles[bloque.portal] ? 'text' : 'password'"
                  autocomplete="new-password"
                  outlined
                  dense
                  class="input-moderno"
                  :disable="guardando || portales.accesosBloqueados.value"
                  :error="!!estado.errores[`${bloque.portal}-contrasena`]"
                  :error-message="estado.errores[`${bloque.portal}-contrasena`]"
                  @update:model-value="cambio"
                >
                  <template #append>
                    <q-btn
                      flat
                      round
                      dense
                      :icon="visibles[bloque.portal] ? 'visibility_off' : 'visibility'"
                      :aria-label="
                        visibles[bloque.portal] ? 'Ocultar contraseña' : 'Mostrar contraseña'
                      "
                      @click="visibles[bloque.portal] = !visibles[bloque.portal]"
                    />
                  </template>
                </q-input>
              </div>
            </div>
            <q-btn
              v-if="portales.efirmaEscrita(bloque.portal)"
              flat
              no-caps
              color="primary"
              :label="
                estado.efirmas[bloque.portal].reemplazando
                  ? 'No reemplazar'
                  : 'Descartar esta e.firma'
              "
              class="control-touch boton-presionable"
              :disable="guardando"
              @click="alDescartarEfirma(bloque.portal)"
            />
          </div>
        </div>
      </q-expansion-item>
    </q-list>
  </div>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'

import { ETIQUETA_ESTADO_ACCESO, fechaDePortal as fecha } from '../composables/portalesCliente.js'

/*
 * Sección «Portales» del formulario de un cliente (rebanada 201). El estado y el guardado viven en `portalesCliente.js`;
 * nada se manda hasta «Guardar cambios» o «Agregar cliente». Cada portal es un renglón y solo se abre uno a la vez
 * (rebanada 209); cerrarlo no pierde lo escrito.
 */
const props = defineProps({
  /** Lo que devuelve `usarPortalesCliente`. */
  portales: { type: Object, required: true },
  prefijo: { type: String, required: true },
  /** null en el alta. */
  clienteId: { type: Number, default: null },
  guardando: { type: Boolean, default: false },
})
const emit = defineEmits(['cambio'])

// El objeto de `portales` no cambia mientras vive el diálogo.
const estado = props.portales.estado
const visibles = reactive({})

const AYUDA_CONTRASENA = 'La contraseña se cifra y no se puede volver a ver.'
const CLASE_DE_TONO = {
  exito: 'bg-dg-exito-fondo text-dg-exito',
  aviso: 'bg-dg-aviso-fondo text-dg-aviso-texto',
  error: 'bg-dg-error-fondo text-dg-error',
  neutro: 'bg-dg-neutro-fondo text-dg-texto-secundario',
}

const OPCIONES_SI_NO = [
  { label: 'Sí', value: true },
  { label: 'No', value: false },
  { label: 'Por definir', value: null },
]
const BLOQUES = [
  {
    portal: 'sat',
    titulo: 'Monitoreo SAT',
    icono: 'fact_check',
    ayuda:
      'e.firma de la empresa o persona. Si el cliente no tiene RFC, se toma del certificado. Si no se pudo registrar, se avisa en Monitoreo SAT.',
  },
  { portal: 'imss', titulo: 'Buzón IMSS', icono: 'mark_email_read' },
  {
    portal: 'repse',
    titulo: 'REPSE',
    icono: 'verified',
    ayuda: 'e.firma de la empresa, para entrar al portal del REPSE.',
  },
  { portal: 'infonavit', titulo: 'Infonavit empresas', icono: 'home_work' },
  {
    portal: 'idse',
    titulo: 'IDSE del IMSS',
    icono: 'badge',
    ayuda: 'e.firma del representante legal (persona física). Solo puede haber uno.',
  },
]
const bloques = computed(() =>
  BLOQUES.filter(({ portal }) => {
    if (portal === 'sat') return props.portales.puedeEfirma.value && props.portales.satCargado.value
    if (portal === 'imss') return props.portales.imssCargado.value
    if (portal === 'repse')
      return props.portales.puedeRepse.value && props.portales.repseCargado.value
    return props.portales.puedeEfirma.value
  }),
)

/** undefined: nadie ha tocado los renglones y se muestra abierto el primero. */
const elegido = ref(undefined)
const abierto = computed(() =>
  elegido.value === undefined ? (bloques.value[0]?.portal ?? null) : elegido.value,
)
const alternar = (portal, abre) => {
  elegido.value = abre ? portal : null
}
// Lo que hay que corregir nunca queda dentro de un renglón cerrado.
watch(
  () => [props.portales.portalConFallo.value, estado.errores],
  ([portal]) => {
    if (portal) elegido.value = portal
  },
  { immediate: true },
)
const duracion = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180

const descripcion = ({ portal, titulo }) => {
  const { etiqueta, detalle } = props.portales.resumenDe(portal)
  const cambios = props.portales.sinGuardar(portal) ? ' Cambios sin guardar.' : ''
  return `${titulo}: ${etiqueta}. ${detalle}.${cambios}`
}

const ARCHIVOS = [
  { nombre: 'cer', etiqueta: 'Certificado (.cer)', icono: 'verified_user' },
  { nombre: 'key', etiqueta: 'Clave privada (.key)', icono: 'key' },
]

const accesosDe = (portal) => estado.accesos.filter((a) => a.portal === portal)
const cambio = () => {
  estado.errores = {}
  estado.fallo = null
  emit('cambio')
}

const puedeReemplazar = ({ id, portal }) =>
  portal === 'infonavit'
    ? !estado.registros.some((r) => r.reemplaza === id)
    : !estado.efirmas[portal].reemplazando && (portal !== 'repse' || estado.requiere === true)

const alReemplazar = (acceso) => {
  if (acceso.portal === 'infonavit') props.portales.agregarRegistro(acceso)
  else estado.efirmas[acceso.portal].reemplazando = true
  cambio()
}
const alQuitar = ({ id, portal }) => {
  // Quitar gana a un reemplazo a medias.
  if (estado.efirmas[portal]?.reemplazando) props.portales.descartarEfirma(portal)
  props.portales.quitar(id)
  cambio()
}
const alDeshacer = ({ id, portal }) => {
  // Con la anterior de vuelta ya no cabe otra: lo escrito para la nueva se descarta.
  if (estado.efirmas[portal]) props.portales.descartarEfirma(portal)
  props.portales.deshacerQuitar(id)
  cambio()
}
const alDescartarRegistro = (clave) => {
  props.portales.descartarRegistro(clave)
  cambio()
}
const alDescartarEfirma = (portal) => {
  props.portales.descartarEfirma(portal)
  cambio()
}
</script>

<style scoped>
.cliente-portales,
.cliente-portales__bloque,
.cliente-portales__renglon {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.cliente-portales__lista {
  overflow: hidden;
  border: 1px solid var(--dg-borde);
  border-radius: 12px;
}

.cliente-portales :deep(.cliente-portales__cabecera) {
  min-height: 56px;
  padding: 8px 12px;
}

/* La lista recorta los bordes: el foco se dibuja hacia dentro. */
.cliente-portales :deep(.cliente-portales__cabecera:focus-visible) {
  outline: 2px solid var(--dg-foco);
  outline-offset: -2px;
}

.cliente-portales__icono {
  min-width: 0;
  padding-right: 12px;
  color: var(--dg-texto-tenue);
}

/* El estado va a la derecha del nombre; en el celular, debajo. */
.cliente-portales__resumen {
  flex-direction: row;
  align-items: center;
  justify-content: flex-start;
  gap: 4px 12px;
}

.cliente-portales__textos {
  flex: 1 1 0;
  min-width: 0;
}

.cliente-portales__titulo {
  color: var(--dg-texto);
  font-weight: 700;
  line-height: 1.3;
}

.cliente-portales__detalle {
  color: var(--dg-texto-tenue);
  font-size: 0.8rem;
  line-height: 1.35;
}

.cliente-portales__detalle--pendiente {
  color: var(--dg-aviso-texto);
  font-weight: 600;
}

.cliente-portales__estado {
  padding: 4px 8px;
  border-radius: 8px;
  font-size: 0.75rem;
  font-weight: 600;
}

.cliente-portales__bloque {
  padding: 4px 12px 12px;
}

.cliente-portales__pregunta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
}

.cliente-portales__renglon--registro {
  padding: 8px 12px;
  border: 1px solid var(--dg-borde);
  border-radius: 12px;
}

.cliente-portales__renglon > .q-btn {
  align-self: flex-start;
}

.cliente-portales__fila {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
}

.cliente-portales__fila > * {
  flex: 1 1 150px;
  min-width: 0;
}

.cliente-portales__opciones {
  border: 1px solid var(--dg-borde);
  border-radius: 10px;
}

.cliente-portales__identificador {
  font-weight: 600;
  overflow-wrap: anywhere;
}

.cliente-portales :deep(.cliente-portales__mayusculas) {
  text-transform: uppercase;
}

@media (max-width: 599px) {
  .cliente-portales__icono {
    display: none;
  }

  .cliente-portales__resumen {
    flex-direction: column;
    align-items: flex-start;
  }

  .cliente-portales__textos {
    flex: none;
  }

  .cliente-portales__opciones {
    width: 100%;
  }

  .cliente-portales__opciones :deep(.q-btn) {
    flex: 1 1 auto;
    padding: 4px 10px;
    white-space: nowrap;
  }

  .cliente-portales__fila > * {
    flex-basis: 100%;
  }
}
</style>
