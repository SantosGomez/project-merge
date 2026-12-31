<template>
  <q-dialog
    v-model="dialogoAbierto"
    :persistent="guardando || quitando || hayDatosSinGuardar"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    :transition-duration="220"
    aria-labelledby="honorario-cobro-titulo"
    @shake="pedirDescartar"
  >
    <q-card class="honorario-cobro">
      <q-card-section>
        <h2 id="honorario-cobro-titulo" class="honorario-cobro__titulo">Cobros del honorario</h2>
        <p v-if="actual" class="honorario-cobro__fila">
          {{ clienteDeFila(actual) }} · {{ actual.concepto }}
        </p>

        <dl v-if="actual" class="honorario-cobro__resumen">
          <div>
            <dt>Honorario total + IVA</dt>
            <dd>{{ formatearMonto(actual.honorarios_total) }}</dd>
          </div>
          <div>
            <dt>Cobrado</dt>
            <dd>{{ formatearMonto(centavosAMonto(cobrado)) }}</dd>
          </div>
          <div>
            <dt>Falta por cobrar</dt>
            <dd :class="{ 'text-dg-aviso-texto': saldo > 0 }">
              {{ formatearMonto(centavosAMonto(saldo)) }}
            </dd>
          </div>
        </dl>
        <q-chip
          v-if="actual"
          dense
          square
          :icon="chip.icon"
          :color="chip.color"
          :text-color="chip.textColor"
          class="honorario-cobro__chip"
        >
          {{ chip.etiqueta }}
        </q-chip>

        <p v-if="actual" class="honorario-cobro__avance" role="status">
          {{ registrados }} de {{ cantidad }}
          {{ cantidad === 1 ? 'cobro registrado' : 'cobros registrados' }}
        </p>

        <h3 class="honorario-cobro__subtitulo">
          {{ cantidad === 1 ? 'Cobro del honorario' : `Los ${cantidad} cobros del honorario` }}
        </h3>
        <q-list separator bordered class="honorario-cobro__lista">
          <q-item
            v-for="espacio in espacios"
            :key="espacio.numero"
            class="honorario-cobro__item"
            :class="{
              'honorario-cobro__item--editando': espacio.registrado && espacio.id === editandoId,
              'honorario-cobro__item--pendiente': !espacio.registrado,
            }"
          >
            <q-item-section>
              <q-item-label class="honorario-cobro__item-monto"
                >Cobro {{ espacio.numero }} de {{ cantidad }} ·
                {{ formatearMonto(espacio.monto) }}</q-item-label
              >
              <q-item-label caption>{{
                espacio.registrado
                  ? `Cobrado el ${fechaParaFormulario(espacio.fecha)}`
                  : 'Pendiente: este es el monto previsto'
              }}</q-item-label>
            </q-item-section>
            <q-item-section v-if="espacio.registrado" side>
              <div class="honorario-cobro__acciones">
                <q-btn
                  flat
                  round
                  dense
                  size="sm"
                  icon="edit"
                  :aria-label="`Cambiar la fecha del cobro ${espacio.numero} de ${cantidad}`"
                  class="accion-tonal accion-tonal--info boton-presionable"
                  :disable="guardando || quitando"
                  @click="iniciarEdicion(espacio)"
                >
                  <q-tooltip :delay="500">Cambia la fecha de este cobro.</q-tooltip>
                </q-btn>
                <q-btn
                  v-if="espacio.id === ultimoId"
                  flat
                  round
                  dense
                  size="sm"
                  icon="delete"
                  :aria-label="`Quitar el cobro ${espacio.numero} de ${cantidad}`"
                  class="accion-tonal accion-tonal--error boton-presionable"
                  :disable="guardando || quitando"
                  @click="pedirQuitar(espacio)"
                >
                  <q-tooltip :delay="500">Quita este cobro. No se puede deshacer.</q-tooltip>
                </q-btn>
              </div>
            </q-item-section>
          </q-item>
        </q-list>
        <p v-if="registrados > 1" class="honorario-cobro__ayuda">
          Solo se puede quitar el último cobro registrado.
        </p>

        <q-form
          v-if="formularioVisible"
          novalidate
          class="honorario-cobro__formulario"
          :aria-label="
            editandoId === null
              ? 'Formulario para registrar el siguiente cobro'
              : 'Formulario para cambiar la fecha de un cobro'
          "
          @submit="guardar"
        >
          <h3 class="honorario-cobro__subtitulo">
            {{
              editandoId === null
                ? `Registrar el cobro ${registrados + 1} de ${cantidad}`
                : 'Cambiar la fecha del cobro'
            }}
          </h3>

          <label for="honorario-cobro-fecha" class="honorario-cobro__etiqueta">
            Fecha del cobro
            <span aria-hidden="true" class="honorario-cobro__requerido">*</span>
          </label>
          <q-input
            v-model="fecha"
            for="honorario-cobro-fecha"
            type="text"
            placeholder="DD-MM-AAAA"
            maxlength="10"
            outlined
            dense
            class="input-moderno"
            aria-required="true"
            aria-describedby="honorario-cobro-ayuda-fecha"
            :error="!!errorFecha"
            :error-message="errorFecha"
            @update:model-value="alCambiarFecha"
          >
            <template #prepend><q-icon name="event" /></template>
            <template #append>
              <q-btn
                flat
                round
                dense
                icon="event"
                class="control-touch"
                color="dg-acento"
                aria-label="Abrir calendario de la fecha del cobro"
              >
                <q-popup-proxy
                  :breakpoint="700"
                  transition-show="jump-down"
                  transition-hide="jump-up"
                  :transition-duration="180"
                >
                  <q-date
                    v-model="fecha"
                    mask="DD-MM-YYYY"
                    :options="diaPermitidoParaCobro"
                    today-btn
                    @update:model-value="alCambiarFecha"
                  >
                    <div class="row justify-end">
                      <q-btn v-close-popup label="Listo" color="primary" flat no-caps />
                    </div>
                  </q-date>
                </q-popup-proxy>
              </q-btn>
            </template>
          </q-input>
          <p id="honorario-cobro-ayuda-fecha" class="honorario-cobro__ayuda">
            <template v-if="editandoId === null">
              Formato DD-MM-AAAA. Se registrará por
              {{ formatearMonto(siguienteMonto) }}: la parte que toca del saldo.
            </template>
            <template v-else
              >Formato DD-MM-AAAA. Solo cambia la fecha: el monto no se modifica.</template
            >
          </p>

          <ErrorState
            v-if="errorGuardado"
            title="No se pudo guardar el cobro"
            :detail="mensajeError"
            :nivel-titulo="3"
            @retry="guardar"
          />

          <div class="honorario-cobro__botones">
            <q-btn
              v-if="editandoId !== null"
              flat
              no-caps
              label="Cancelar"
              class="boton-tonal control-touch boton-presionable"
              :disable="guardando"
              @click="cancelarEdicion"
            >
            </q-btn>
            <q-btn
              type="submit"
              color="primary"
              unelevated
              no-caps
              :icon="editandoId === null ? 'add_circle' : 'check_circle'"
              :label="editandoId === null ? 'Registrar cobro' : 'Guardar fecha'"
              class="boton-moderno control-touch boton-presionable"
              :loading="guardando"
              :disable="guardando"
            >
            </q-btn>
          </div>
        </q-form>
        <p v-else class="honorario-cobro__ayuda" role="status">
          Este honorario ya no tiene cobros por registrar. Si hubo un error, cambia la fecha de un
          cobro o quita el último.
        </p>

        <ErrorState
          v-if="errorQuitar"
          title="No se pudo quitar el cobro"
          :detail="errorQuitar.mensaje"
          :nivel-titulo="3"
        />
      </q-card-section>

      <q-card-actions align="right">
        <q-btn
          flat
          no-caps
          label="Cerrar"
          class="boton-tonal control-touch boton-presionable"
          :disable="guardando || quitando"
          @click="cerrar"
        >
        </q-btn>
      </q-card-actions>

      <!-- Esc, un clic fuera o «Cerrar» con datos escritos: se pregunta antes de perderlos. -->
      <q-dialog
        class="dialogo-centrado"
        v-model="confirmacionAbierta"
        transition-show="dialogo-entra"
        transition-hide="dialogo-sale"
        :transition-duration="220"
        aria-labelledby="honorario-cobro-descartar-titulo"
      >
        <q-card class="honorario-cobro__descartar">
          <q-card-section>
            <h2 id="honorario-cobro-descartar-titulo" class="honorario-cobro__titulo">
              ¿Descartar los cambios?
            </h2>
            <p class="honorario-cobro__descartar-texto">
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
            >
            </q-btn>
            <q-btn
              color="dg-error"
              unelevated
              no-caps
              label="Descartar"
              class="boton-moderno control-touch boton-presionable"
              @click="descartar"
            >
            </q-btn>
          </q-card-actions>
        </q-card>
      </q-dialog>

      <!-- Quitar un cobro no se puede deshacer: se confirma. -->
      <q-dialog
        class="dialogo-centrado"
        v-model="quitarAbierto"
        :persistent="quitando"
        transition-show="dialogo-entra"
        transition-hide="dialogo-sale"
        :transition-duration="220"
        aria-labelledby="honorario-cobro-quitar-titulo"
      >
        <q-card class="honorario-cobro__descartar">
          <q-card-section>
            <h2 id="honorario-cobro-quitar-titulo" class="honorario-cobro__titulo">
              ¿Quitar este cobro?
            </h2>
            <p v-if="cobroAQuitar" class="honorario-cobro__descartar-texto">
              Se quitará el cobro {{ cobroAQuitar.numero }} de {{ cantidad }}, de
              {{ formatearMonto(cobroAQuitar.monto) }}, del
              {{ fechaParaFormulario(cobroAQuitar.fecha) }}. No se puede deshacer.
            </p>
          </q-card-section>
          <q-card-actions align="right">
            <q-btn
              autofocus
              flat
              no-caps
              label="Conservar cobro"
              class="boton-tonal control-touch boton-presionable"
              :disable="quitando"
              @click="quitarAbierto = false"
            >
            </q-btn>
            <q-btn
              color="dg-error"
              unelevated
              no-caps
              label="Quitar cobro"
              class="boton-moderno control-touch boton-presionable"
              :loading="quitando"
              :disable="quitando"
              @click="quitar"
            >
            </q-btn>
          </q-card-actions>
        </q-card>
      </q-dialog>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { computed, ref, watch } from 'vue'

import ErrorState from './ErrorState.vue'
import { agregarCobro, editarCobro, quitarCobro } from '../services/honorarioService.js'
import {
  campoDeCobroConError,
  cantidadDeCobros,
  centavosAMonto,
  chipDeCobro,
  clienteDeFila,
  cobradoDeFila,
  datosDeCobro,
  diaPermitidoParaCobro,
  erroresDeCobro,
  espaciosDeCobro,
  fechaDeHoy,
  formatearMonto,
  puedeRegistrarCobro,
  saldoDeFila,
  ultimoCobroDeFila,
} from '../utils/honorarios.js'
import { fechaParaFormulario } from '../utils/fechasCaso.js'

/*
 * «Cobros del honorario» (66e, 111, 113, 114): el honorario se divide en N cobros de partes iguales. El diálogo muestra
 * el total, lo cobrado y lo que falta, y los N cobros como una lista («Cobro 1 de N»): los registrados con su fecha y
 * los pendientes con su monto previsto. Solo se captura la fecha: el monto lo calcula el servidor (saldo entre los
 * cobros que faltan) y aquí se previsualiza con la misma fórmula. Se puede cambiar la fecha de cualquier cobro y
 * quitar solo el último. Cada cobro se guarda por sí solo (no hay un guardado general), así lo que se ve aquí es
 * siempre lo que está guardado.
 */
const dialogoAbierto = defineModel({ type: Boolean, default: false })

const props = defineProps({
  /** Fila de la API (con sus `cobros`) a la que se registran los cobros. */
  honorario: { type: Object, default: null },
})

const emit = defineEmits(['cambio'])

const actual = ref(null)
const editandoId = ref(null)
const fecha = ref('')
const intentado = ref(false)
const errorServidor = ref(null)
const errorGuardado = ref(null)
const errorQuitar = ref(null)
const guardando = ref(false)
const quitando = ref(false)
const confirmacionAbierta = ref(false)
const quitarAbierto = ref(false)
const cobroAQuitar = ref(null)

const espacios = computed(() => espaciosDeCobro(actual.value))
const cantidad = computed(() => cantidadDeCobros(actual.value))
const registrados = computed(() => actual.value?.cobros?.length ?? 0)
const cobrado = computed(() => cobradoDeFila(actual.value))
const saldo = computed(() => saldoDeFila(actual.value))
const chip = computed(() => chipDeCobro(actual.value))
const ultimoId = computed(() => ultimoCobroDeFila(actual.value)?.id ?? null)
const cobroEnEdicion = computed(
  () => actual.value?.cobros?.find((c) => c.id === editandoId.value) ?? null,
)

// Monto que tendrá el siguiente cobro (el espacio pendiente que sigue), centavos como texto de la API.
const siguienteMonto = computed(() => espacios.value.find((e) => !e.registrado)?.monto ?? '0.00')

// El formulario sirve para registrar el siguiente cobro (si falta alguno) o para cambiar la fecha de uno.
const formularioVisible = computed(
  () => editandoId.value !== null || puedeRegistrarCobro(actual.value),
)

const fechaInicial = computed(() =>
  cobroEnEdicion.value ? fechaParaFormulario(cobroEnEdicion.value.fecha) : fechaDeHoy(),
)

// Hay algo que se perdería al cerrar: la fecha difiere de la que se puso al abrir el formulario.
const hayDatosSinGuardar = computed(
  () => formularioVisible.value && fecha.value !== fechaInicial.value,
)

// Errores en vivo; el de fecha vacía solo sale después de intentar guardar.
const errores = computed(() => erroresDeCobro({ fecha: fecha.value }, new Date()))
const errorFecha = computed(() =>
  errorServidor.value?.campo === 'fecha'
    ? errorServidor.value.mensaje
    : fecha.value.trim() !== '' || intentado.value
      ? (errores.value.fecha ?? null)
      : null,
)
const mensajeError = computed(() => errorGuardado.value?.mensaje ?? 'los cobros de este honorario.')

const reiniciarFormulario = () => {
  editandoId.value = null
  fecha.value = fechaDeHoy()
  intentado.value = false
  errorServidor.value = null
  errorGuardado.value = null
}

watch(dialogoAbierto, (abierto) => {
  if (!abierto) return
  actual.value = props.honorario
  reiniciarFormulario()
  errorQuitar.value = null
  guardando.value = false
  quitando.value = false
})

const alCambiarFecha = () => {
  if (errorServidor.value?.campo === 'fecha') errorServidor.value = null
}

const iniciarEdicion = (cobro) => {
  editandoId.value = cobro.id
  fecha.value = fechaParaFormulario(cobro.fecha)
  intentado.value = false
  errorServidor.value = null
  errorGuardado.value = null
}

const cancelarEdicion = () => {
  if (guardando.value) return
  reiniciarFormulario()
}

const pedirDescartar = () => {
  if (guardando.value || quitando.value) return
  confirmacionAbierta.value = true
}

const cerrar = () => {
  if (guardando.value || quitando.value) return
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
  errorServidor.value = null
  intentado.value = true
  if (errores.value.fecha) return
  guardando.value = true
  const nuevo = editandoId.value === null
  try {
    const datos = datosDeCobro({ fecha: fecha.value })
    const guardado = nuevo
      ? await agregarCobro(actual.value.id, datos)
      : await editarCobro(actual.value.id, editandoId.value, datos)
    actual.value = guardado
    reiniciarFormulario()
    emit('cambio', {
      honorario: guardado,
      mensaje: nuevo ? 'Cobro registrado.' : 'Fecha del cobro actualizada.',
    })
  } catch (error) {
    const campo = campoDeCobroConError(error?.mensaje)
    if (campo) errorServidor.value = { campo, mensaje: error.mensaje }
    else errorGuardado.value = error
  } finally {
    guardando.value = false
  }
}

const pedirQuitar = (cobro) => {
  cobroAQuitar.value = cobro
  errorQuitar.value = null
  quitarAbierto.value = true
}

const quitar = async () => {
  if (quitando.value) return
  quitando.value = true
  errorQuitar.value = null
  const id = cobroAQuitar.value.id
  try {
    const guardado = await quitarCobro(actual.value.id, id)
    actual.value = guardado
    if (editandoId.value === id) reiniciarFormulario()
    quitarAbierto.value = false
    emit('cambio', { honorario: guardado, mensaje: 'Cobro quitado.' })
  } catch (error) {
    quitarAbierto.value = false
    errorQuitar.value = error
  } finally {
    quitando.value = false
  }
}
</script>

<style scoped>
.honorario-cobro {
  width: min(520px, calc(100vw - 32px));
}

.honorario-cobro__titulo {
  margin: 0 0 8px;
  color: var(--dg-texto);
  font-size: 1.15rem;
  font-weight: 600;
  line-height: 1.3;
}

.honorario-cobro__subtitulo {
  margin: 16px 0 8px;
  color: var(--dg-texto);
  font-size: 1rem;
  font-weight: 600;
  line-height: 1.3;
}

.honorario-cobro__fila {
  margin: 0 0 12px;
  color: var(--dg-texto-secundario);
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.honorario-cobro__resumen {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin: 0 0 8px;
}

.honorario-cobro__resumen dt {
  color: var(--dg-texto-secundario);
  font-size: 0.8rem;
}

.honorario-cobro__resumen dd {
  margin: 0;
  color: var(--dg-texto);
  font-size: 1rem;
  font-weight: 700;
  overflow-wrap: anywhere;
}

.honorario-cobro__chip {
  margin: 0;
}

.honorario-cobro__avance {
  margin: 4px 0 0;
  color: var(--dg-texto-secundario);
  font-size: 0.9rem;
}

.honorario-cobro__lista {
  border-radius: 12px;
}

.honorario-cobro__item--editando {
  background: var(--dg-info-fondo);
}

.honorario-cobro__item-monto {
  color: var(--dg-texto);
  font-weight: 600;
}

/* Un cobro pendiente se ve más tenue: es el monto previsto, no uno cobrado. */
.honorario-cobro__item--pendiente .honorario-cobro__item-monto {
  color: var(--dg-texto-secundario);
  font-weight: 500;
}

.honorario-cobro__acciones {
  display: flex;
  gap: 4px;
}

.honorario-cobro__formulario {
  margin-top: 8px;
}

.honorario-cobro__etiqueta {
  display: block;
  margin-bottom: 4px;
  font-weight: 600;
  font-size: 0.9rem;
  color: var(--dg-texto);
}

.honorario-cobro__requerido {
  color: var(--dg-error);
  font-weight: 700;
}

.honorario-cobro__ayuda {
  margin: 4px 0;
  color: var(--dg-texto-tenue);
  font-size: 0.85rem;
}

.honorario-cobro__botones {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 12px;
}

.honorario-cobro__descartar {
  width: min(400px, calc(100vw - 32px));
}

.honorario-cobro__descartar-texto {
  margin: 0;
  color: var(--dg-texto-secundario);
  line-height: 1.5;
}

@media (max-width: 420px) {
  .honorario-cobro__resumen {
    grid-template-columns: 1fr;
  }
}
</style>
