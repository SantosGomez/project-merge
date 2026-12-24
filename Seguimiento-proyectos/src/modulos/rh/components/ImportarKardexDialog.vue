<template>
  <q-dialog
    v-model="dialogoAbierto"
    :persistent="ocupado || porGuardar"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    :transition-duration="220"
    aria-labelledby="importar-kardex-titulo"
    @shake="pedirDescartar"
  >
    <q-card class="importar-kardex">
      <q-card-section class="importar-kardex__cabecera">
        <h2 id="importar-kardex-titulo" class="importar-kardex__titulo">Importar kardex</h2>
        <p class="importar-kardex__ayuda">
          Elige el «Kárdex de vacaciones del empleado» de CONTPAQi, en PDF o en Excel (.xlsx). Se
          leen la fecha de ingreso y las vacaciones tomadas; revísalas antes de guardar. El archivo
          no se guarda en el sistema.
        </p>
      </q-card-section>

      <q-card-section class="importar-kardex__cuerpo">
        <q-file
          v-model="archivos"
          for="importar-kardex-archivos"
          multiple
          outlined
          dense
          accept=".pdf,.xlsx,.xls"
          label="Elegir archivos"
          class="input-moderno"
          :loading="leyendo"
          :disable="ocupado"
          @update:model-value="leerArchivos"
        >
          <template #prepend><q-icon name="upload_file" aria-hidden="true" /></template>
        </q-file>

        <p class="sr-only" role="status">{{ estadoParaLector }}</p>

        <ul v-if="fichas.length" class="importar-kardex__lista" aria-label="Kardex leídos">
          <li v-for="ficha in fichas" :key="ficha.id">
            <q-card flat bordered class="kardex-leido">
              <div class="kardex-leido__cabecera">
                <div class="kardex-leido__quien">
                  <p class="kardex-leido__nombre">{{ ficha.kardex?.nombre || ficha.archivo }}</p>
                  <p v-if="ficha.kardex?.nombre" class="kardex-leido__dato">{{ ficha.archivo }}</p>
                </div>
                <q-btn
                  v-if="!ficha.guardado"
                  flat
                  round
                  dense
                  icon="close"
                  class="control-touch"
                  :aria-label="`Quitar el kardex de ${ficha.kardex?.nombre || ficha.archivo}`"
                  :disable="ocupado"
                  @click="quitar(ficha)"
                />
              </div>

              <p v-if="ficha.guardado" class="kardex-leido__listo" role="status">
                <q-icon name="check_circle" size="20px" aria-hidden="true" />
                <span>Guardado. {{ textoDeGuardado(ficha.revision.registros) }}</span>
              </p>
              <p v-if="ficha.problema" class="error-banner" role="alert">
                {{ ficha.problema }} No se puede importar.
              </p>

              <template v-if="ficha.kardex && !ficha.problema">
                <div v-if="!ficha.guardado" class="form-group">
                  <label :for="`importar-persona-${ficha.id}`" class="form-label"
                    >Persona en el sistema
                    <span aria-hidden="true" class="required-mark">*</span></label
                  >
                  <SelectorPersona
                    v-model="ficha.usuarioId"
                    :id-campo="`importar-persona-${ficha.id}`"
                    :opciones="opciones"
                    :error="errorDePersona(ficha)"
                    :disable="ocupado"
                    @update:model-value="alElegirPersona(ficha)"
                  />
                </div>

                <q-linear-progress
                  v-if="ficha.revisando"
                  indeterminate
                  color="primary"
                  aria-label="Revisando el kardex"
                />
                <p v-if="ficha.error" class="error-banner" role="alert">{{ ficha.error }}</p>
                <q-btn
                  v-if="ficha.error && !ficha.revision && !ficha.revisando"
                  flat
                  no-caps
                  icon="refresh"
                  label="Reintentar"
                  class="boton-tonal control-touch boton-presionable self-start"
                  :disable="ocupado"
                  @click="revisar(ficha)"
                />

                <template v-if="ficha.revision">
                  <dl class="kardex-leido__datos">
                    <div>
                      <dt>Fecha de ingreso</dt>
                      <dd>{{ fechaParaFormulario(ficha.revision.ingreso.final) }}</dd>
                    </div>
                    <div>
                      <dt>Saldo en CONTPAQi</dt>
                      <dd>
                        {{ ficha.kardex.saldo ?? '—' }}
                        <span v-if="ficha.kardex.al" class="kardex-leido__dato"
                          >al {{ fechaParaFormulario(ficha.kardex.al) }}</span
                        >
                      </dd>
                    </div>
                    <div>
                      <dt>Saldo en el sistema</dt>
                      <dd>
                        {{ ficha.revision.totales.saldo }}
                        <span class="kardex-leido__dato">a hoy</span>
                      </dd>
                    </div>
                  </dl>

                  <p
                    :class="[
                      'kardex-leido__comparacion',
                      { 'kardex-leido__comparacion--revisar': !comparacionDe(ficha).explicada },
                    ]"
                  >
                    <q-icon
                      :name="comparacionDe(ficha).explicada ? 'info' : 'warning'"
                      size="18px"
                      aria-hidden="true"
                    />
                    <span>{{ comparacionDe(ficha).texto }}</span>
                  </p>

                  <q-checkbox
                    v-if="!ficha.guardado && ficha.ingresoCapturado"
                    v-model="ficha.reemplazar"
                    class="control-touch"
                    :disable="ocupado || ficha.revisando"
                    :label="`Cambiar la fecha de ingreso: en el sistema es ${fechaParaFormulario(ficha.ingresoCapturado)} y en el kardex ${fechaParaFormulario(ficha.kardex.fecha_ingreso)}`"
                    @update:model-value="revisar(ficha)"
                  />

                  <p v-if="!ficha.guardado" class="kardex-leido__resumen">
                    {{ textoDeResumen(ficha.revision) }}
                  </p>

                  <template v-if="rechazados(ficha).length">
                    <p class="kardex-leido__subtitulo">No se pueden registrar</p>
                    <ul class="kardex-leido__rechazados">
                      <li v-for="r in rechazados(ficha)" :key="r.clave">
                        <strong>{{ r.fechas }}</strong> · {{ r.dias }}: {{ r.mensaje }}
                      </li>
                    </ul>
                  </template>

                  <q-expansion-item
                    dense
                    :label="`Ver las vacaciones del kardex (${ficha.kardex.registros.length})`"
                    header-class="kardex-leido__ver"
                  >
                    <ul class="kardex-leido__vacaciones">
                      <li v-for="r in renglones(ficha)" :key="r.clave">
                        <span>{{ r.fechas }}</span>
                        <span>{{ r.dias }}</span>
                        <span class="kardex-leido__dato">{{ r.estado }}</span>
                      </li>
                    </ul>
                  </q-expansion-item>
                </template>
              </template>
            </q-card>
          </li>
        </ul>
      </q-card-section>

      <q-card-actions align="right">
        <q-btn
          flat
          no-caps
          label="Cerrar"
          class="boton-tonal control-touch boton-presionable"
          :disable="ocupado"
          @click="cerrar"
        />
        <q-btn
          color="primary"
          no-caps
          unelevated
          :label="listas.length > 1 ? `Guardar ${listas.length} kardex` : 'Guardar kardex'"
          class="boton-moderno control-touch boton-presionable"
          :loading="guardando"
          :disable="ocupado || listas.length === 0"
          @click="guardar"
        />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { useQuasar } from 'quasar'

import SelectorPersona from './SelectorPersona.vue'
import { leerArchivoDeKardex } from '../logica/archivoKardex.js'
import {
  compararSaldos,
  hayAlgoNuevo,
  proponerPersona,
  textoDeRegistros,
} from '../logica/kardexContpaqi.js'
import { importarKardex } from '../../../services/rhService.js'
import { useSessionStore } from '../../../stores/session.js'
import { fechaParaFormulario } from '../../../utils/fechasCaso.js'

/*
 * «Importar kardex» (rebanada 167): lee en el navegador los kardex de CONTPAQi, propone de quién es cada uno y pide al
 * servidor un ensayo (`ensayo: true`) para mostrar qué se guardaría. Nada se guarda hasta pulsar «Guardar».
 */
const dialogoAbierto = defineModel({ type: Boolean, default: false })
const props = defineProps({
  /** Personas del módulo (`GET /rh/vacaciones/empleados`). */
  personas: { type: Array, required: true },
})
const emit = defineEmits(['importado'])

const ESTADOS = {
  nuevo: 'Nueva',
  ya_estaba: 'Ya estaba',
  rechazado: 'No se puede registrar',
}

const $q = useQuasar()
const session = useSessionStore()

const archivos = ref(null)
const fichas = ref([])
const leyendo = ref(false)
const guardando = ref(false)
const ocupado = computed(() => leyendo.value || guardando.value)
let siguienteId = 0

// Nadie importa el suyo: el servidor lo rechaza.
const opciones = computed(() =>
  props.personas
    .filter((p) => p.id !== Number(session.id))
    .map((p) => ({ value: p.id, label: p.nombre })),
)

const repetida = (ficha) =>
  ficha.usuarioId !== null &&
  fichas.value.some(
    (otra) => otra !== ficha && !otra.guardado && otra.usuarioId === ficha.usuarioId,
  )

const errorDePersona = (ficha) => {
  if (repetida(ficha)) return 'Ya elegiste a esta persona en otro kardex'
  return ficha.usuarioId === null ? 'Elige de quién es este kardex' : ''
}

const lista = (ficha) =>
  !ficha.guardado &&
  !ficha.revisando &&
  ficha.revision !== null &&
  !repetida(ficha) &&
  hayAlgoNuevo(ficha.revision)
const listas = computed(() => fichas.value.filter(lista))
// También cuenta lo que se está revisando o espera a que se elija a la persona.
const porGuardar = computed(() =>
  fichas.value.some(
    (f) => !f.guardado && !f.problema && (f.revision === null || hayAlgoNuevo(f.revision)),
  ),
)

const estadoParaLector = computed(() => {
  if (leyendo.value) return 'Leyendo los archivos'
  return fichas.value.length ? `Kardex leídos: ${fichas.value.length}` : ''
})

const textoDeResumen = (revision) => {
  if (!hayAlgoNuevo(revision)) return 'No hay nada nuevo que guardar de este kardex.'
  const ingreso =
    revision.ingreso.anterior !== revision.ingreso.final
      ? ' También se guardará la fecha de ingreso.'
      : ''
  return `Este kardex tiene ${textoDeRegistros(revision.registros)}.${ingreso}`
}

const textoDeGuardado = (registros) => {
  const nuevas = registros.filter((r) => r.resultado === 'nuevo').length
  if (nuevas === 0) return 'No había vacaciones nuevas.'
  return nuevas === 1 ? 'Se registró 1 vacación.' : `Se registraron ${nuevas} vacaciones.`
}

const comparacionDe = (ficha) => compararSaldos(ficha.kardex.saldo, ficha.revision.totales)

const renglones = (ficha) =>
  ficha.kardex.registros.map((r, i) => {
    const { resultado, mensaje } = ficha.revision.registros[i]
    const inicio = fechaParaFormulario(r.fecha_inicio)
    return {
      clave: i,
      fechas:
        r.fecha_inicio === r.fecha_fin
          ? inicio
          : `${inicio} al ${fechaParaFormulario(r.fecha_fin)}`,
      dias: `${r.dias} ${r.dias === 1 ? 'día' : 'días'}`,
      resultado,
      estado: ESTADOS[resultado],
      mensaje,
    }
  })
const rechazados = (ficha) => renglones(ficha).filter((r) => r.resultado === 'rechazado')

const cuerpoDe = (ficha, ensayo) => ({
  ensayo,
  reemplazar_ingreso: ficha.reemplazar,
  fecha_ingreso: ficha.kardex.fecha_ingreso,
  registros: ficha.kardex.registros,
})

/** Pide el ensayo de una ficha. Solo vale la última respuesta (la persona pudo cambiar mientras tanto). */
const revisar = async (ficha) => {
  const esta = ++ficha.lectura
  ficha.error = ''
  if (ficha.usuarioId === null) {
    ficha.revision = null
    ficha.revisando = false
    return
  }
  ficha.revisando = true
  try {
    const revision = await importarKardex(ficha.usuarioId, cuerpoDe(ficha, true))
    if (esta !== ficha.lectura) return
    ficha.revision = revision
    const { anterior } = revision.ingreso
    ficha.ingresoCapturado = anterior && anterior !== ficha.kardex.fecha_ingreso ? anterior : null
  } catch (error) {
    if (esta !== ficha.lectura) return
    ficha.error = error?.mensaje ?? 'No se pudo revisar este kardex. Intenta de nuevo.'
    // Si falló al mover la casilla, vuelve a como estaba: la revisión anterior sigue valiendo.
    if (ficha.revision) ficha.reemplazar = !ficha.reemplazar
  } finally {
    if (esta === ficha.lectura) ficha.revisando = false
  }
}

const alElegirPersona = (ficha) => {
  ficha.reemplazar = false
  ficha.revision = null
  ficha.ingresoCapturado = null
  revisar(ficha)
}

const nuevaFicha = (archivo, kardex, problema) =>
  reactive({
    id: ++siguienteId,
    archivo,
    kardex,
    problema,
    usuarioId: kardex && !problema ? proponerPersona(kardex.nombre, opciones.value) : null,
    reemplazar: false,
    ingresoCapturado: null,
    revision: null,
    revisando: false,
    error: '',
    guardado: false,
    lectura: 0,
  })

/** Lee los archivos elegidos y agrega una ficha por kardex; el campo queda libre para elegir más. */
const leerArchivos = async (elegidos) => {
  if (!elegidos?.length || leyendo.value) return
  leyendo.value = true
  const nuevas = []
  for (const archivo of elegidos) {
    try {
      const leidos = await leerArchivoDeKardex(archivo)
      nuevas.push(...leidos.map((k) => nuevaFicha(archivo.name, k, k.problema)))
    } catch (error) {
      nuevas.push(nuevaFicha(archivo.name, null, error?.mensaje ?? 'No se pudo leer el archivo.'))
    }
  }
  fichas.value.push(...nuevas)
  archivos.value = null
  leyendo.value = false
  // Mientras se revisan, la persona pudo haber elegido otra cuenta: esa ya se revisó sola.
  for (const ficha of nuevas)
    if (ficha.usuarioId !== null && ficha.lectura === 0) await revisar(ficha)
}

const quitar = (ficha) => {
  ficha.lectura += 1
  fichas.value = fichas.value.filter((otra) => otra !== ficha)
}

/** Guarda uno por uno los que están listos; el que falla se queda con su error y los demás siguen. */
const guardar = async () => {
  if (ocupado.value) return
  guardando.value = true
  let guardados = 0
  for (const ficha of [...listas.value]) {
    ficha.error = ''
    try {
      ficha.revision = await importarKardex(ficha.usuarioId, cuerpoDe(ficha, false))
      ficha.guardado = true
      guardados += 1
    } catch (error) {
      ficha.error = error?.mensaje ?? 'No se pudo guardar este kardex. Intenta de nuevo.'
    }
  }
  guardando.value = false
  if (guardados === 0) return
  $q.notify({
    type: 'positive',
    message: guardados === 1 ? 'El kardex se guardó.' : `Se guardaron ${guardados} kardex.`,
    timeout: 4000,
  })
  emit('importado')
}

const pedirDescartar = () => {
  if (ocupado.value) return
  $q.dialog({
    transitionShow: 'dialogo-entra',
    transitionHide: 'dialogo-sale',
    transitionDuration: 220,
    title: '¿Cerrar sin guardar?',
    message: 'Los kardex que faltan por guardar no se importarán.',
    cancel: {
      label: 'Seguir revisando',
      flat: true,
      noCaps: true,
      class: 'control-touch boton-presionable',
    },
    ok: {
      label: 'Cerrar sin guardar',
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
  if (porGuardar.value) pedirDescartar()
  else dialogoAbierto.value = false
}

watch(dialogoAbierto, (abierto) => {
  if (!abierto) return
  fichas.value = []
  archivos.value = null
})
</script>

<style scoped lang="scss">
.importar-kardex {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 720px;
  min-width: 0;
  max-height: 90vh;
}

.importar-kardex__titulo {
  margin: 0 0 6px;
  color: var(--dg-texto);
  font-size: 1.15rem;
  line-height: 1.25;
}

.importar-kardex__ayuda {
  margin: 0;
  color: var(--dg-texto-tenue);
  font-size: 0.85rem;
  line-height: 1.45;
}

.importar-kardex__cuerpo {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding-top: 4px;
}

.importar-kardex__lista {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 16px 0 0;
  padding: 0;
  list-style: none;
}

.kardex-leido {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  padding: 14px 16px;
  border-radius: 12px;
}

.kardex-leido p {
  margin: 0;
}

.kardex-leido__cabecera {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.kardex-leido__quien {
  min-width: 0;
}

.kardex-leido__nombre {
  color: var(--dg-texto);
  font-weight: 700;
  overflow-wrap: anywhere;
}

.kardex-leido__dato {
  color: var(--dg-texto-tenue);
  font-size: 0.8rem;
  font-weight: 400;
  overflow-wrap: anywhere;
}

.kardex-leido__datos {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px 16px;
  margin: 0;
}

.kardex-leido__datos dt,
.kardex-leido__subtitulo {
  color: var(--dg-texto-tenue);
  font-size: 0.8rem;
  font-weight: 700;
}

.kardex-leido__datos dd {
  margin: 0;
  color: var(--dg-texto);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.kardex-leido__comparacion,
.kardex-leido__listo {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  color: var(--dg-texto-secundario);
}

.kardex-leido__comparacion--revisar {
  padding: 8px 10px;
  border: 1px solid var(--dg-aviso-borde);
  border-radius: 8px;
  background: var(--dg-aviso-fondo);
  color: var(--dg-aviso-texto);
}

.kardex-leido__listo {
  color: var(--dg-exito);
  font-weight: 600;
}

.kardex-leido__resumen {
  color: var(--dg-texto);
  font-weight: 600;
}

.kardex-leido__rechazados,
.kardex-leido__vacaciones {
  margin: 0;
  padding: 0;
  color: var(--dg-texto);
  font-size: 0.85rem;
  list-style: none;
}

.kardex-leido__rechazados li {
  padding: 4px 0;
  overflow-wrap: anywhere;
}

.kardex-leido__vacaciones li {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 1fr) minmax(0, 1fr);
  gap: 8px;
  padding: 6px 0;
  border-top: 1px solid var(--dg-neutro-borde);
}

:deep(.kardex-leido__ver) {
  min-height: 44px;
  padding: 0;
  color: var(--dg-texto-secundario);
}

@media (max-width: 480px) {
  .kardex-leido__datos {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
