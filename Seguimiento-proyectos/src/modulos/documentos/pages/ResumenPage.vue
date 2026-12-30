<template>
  <q-page class="q-pa-md fondo-pagina">
    <SeccionAnimada rapida>
      <!-- Encabezado: título y mes -->
      <div class="row items-center justify-between q-mb-md q-col-gutter-sm">
        <div class="col-12 col-sm">
          <p class="ayuda-pagina-doc">
            Cuánto entra, quién lo lleva y qué está atorado. Incluye lo recibido en el mes elegido y
            lo que sigue pendiente de meses anteriores.
          </p>
        </div>
        <div class="col-12 col-sm-auto row items-center q-gutter-sm">
          <q-select
            v-model="periodo"
            :options="opcionesPeriodo"
            emit-value
            map-options
            dense
            outlined
            options-dense
            dropdown-icon="expand_more"
            label="Mes de recepción"
            aria-label="Seleccionar el mes de recepción de los documentos"
            name="periodo"
            class="selector-periodo selector-moderno"
            popup-content-class="menu-seleccion-custom"
            transition-show="jump-down"
            transition-hide="jump-up"
          >
            <template #prepend>
              <q-icon name="calendar_month" size="18px" class="text-dg-acento" />
            </template>
            <template #selected-item="scope">
              <span class="text-weight-medium text-dg-acento ellipsis">
                {{ scope.opt?.label ?? scope.opt }}
              </span>
            </template>
            <template #option="{ itemProps, opt, selected }">
              <q-item
                v-bind="itemProps"
                :class="['item-opcion-custom', { 'opcion-seleccionada': selected }]"
              >
                <q-item-section>
                  <q-item-label class="text-weight-medium">
                    {{ opt.label }}
                  </q-item-label>
                </q-item-section>
                <q-item-section v-if="selected" side>
                  <q-icon name="check" size="16px" color="dg-acento" />
                </q-item-section>
              </q-item>
            </template>
            <q-tooltip>Mes al que pertenecen los documentos que se cuentan</q-tooltip>
          </q-select>
          <q-btn
            no-caps
            icon="refresh"
            flat
            label="Actualizar"
            :loading="cargando"
            @click="cargar()"
            class="boton-tonal control-touch boton-presionable"
          >
          </q-btn>
        </div>
      </div>

      <!-- Error: qué pasó, por qué y qué hacer -->
      <q-banner
        v-if="error"
        rounded
        role="alert"
        class="bg-dg-error-fondo text-dg-error-oscuro q-mb-md"
        data-prueba="resumen-error"
      >
        <template #avatar>
          <q-icon name="error_outline" aria-hidden="true" />
        </template>
        {{ error }}
        <template #action>
          <q-btn
            no-caps
            flat
            label="Reintentar"
            class="boton-presionable control-touch"
            @click="cargar()"
            aria-label="Reintentar cargar el resumen"
          >
          </q-btn>
        </template>
      </q-banner>

      <div v-if="cargando && !resumen" class="row items-center justify-center q-pa-xl">
        <q-spinner color="dg-acento" size="32px" aria-hidden="true" />
        <span class="q-ml-sm text-dg-texto-secundario" role="status">Cargando el resumen…</span>
      </div>

      <template v-if="resumen">
        <!-- Cifras clave -->
        <div class="row q-col-gutter-md q-mb-md" data-prueba="resumen-cifras">
          <div v-for="tarjeta in tarjetas" :key="tarjeta.clave" class="col-6 col-sm-4 col-md-2">
            <q-card class="shadow-1 rounded-borders bg-white full-height" :class="tarjeta.borde">
              <q-card-section class="row items-center justify-between no-wrap">
                <div>
                  <div class="text-caption text-weight-bold text-dg-texto-secundario">
                    {{ tarjeta.titulo }}
                  </div>
                  <div class="cifra text-h4 text-weight-bolder text-primary">
                    {{ tarjeta.valor }}
                  </div>
                  <div class="text-caption text-dg-texto-secundario">{{ tarjeta.pie }}</div>
                </div>
                <q-avatar
                  :icon="tarjeta.icono"
                  :color="tarjeta.colorIcono"
                  :text-color="tarjeta.colorIcono === 'warning' ? 'primary' : 'white'"
                  size="40px"
                  aria-hidden="true"
                />
              </q-card-section>
            </q-card>
          </div>
        </div>

        <div class="row q-col-gutter-md">
          <!-- Carga por contador -->
          <div class="col-12 col-md-5">
            <q-card flat class="tarjeta-doc full-height">
              <q-card-section>
                <h2 class="titulo-seccion">Carga por contador</h2>
                <div class="text-caption text-dg-texto-tenue">
                  Documentos en trámite y vencidos que lleva cada contador.
                </div>
              </q-card-section>
              <q-list v-if="resumen.cargaPorContador.length" separator data-prueba="resumen-carga">
                <q-item v-for="fila in resumen.cargaPorContador" :key="fila.contadorId ?? 'sin'">
                  <q-item-section>
                    <q-item-label class="text-weight-medium text-dg-texto">
                      {{ fila.contador }}
                    </q-item-label>
                    <div class="fila-barra">
                      <span class="etiqueta-barra text-dg-texto-secundario">En trámite</span>
                      <q-linear-progress
                        rounded
                        size="12px"
                        color="dg-acento"
                        track-color="dg-fondo-seleccion"
                        :value="porcentajeDeBarra(fila.enTramite, maximo) / 100"
                        class="barra-resumen"
                        :aria-label="`${fila.contador}: ${fila.enTramite} en trámite`"
                      />
                      <span class="cifra-barra text-dg-texto">{{ fila.enTramite }}</span>
                    </div>
                    <div class="fila-barra">
                      <span class="etiqueta-barra text-dg-texto-secundario">Vencidos</span>
                      <q-linear-progress
                        rounded
                        size="12px"
                        color="dg-error"
                        track-color="dg-error-fondo"
                        :value="porcentajeDeBarra(fila.vencidos, maximo) / 100"
                        class="barra-resumen"
                        :aria-label="`${fila.contador}: ${fila.vencidos} vencidos`"
                      />
                      <span class="cifra-barra text-dg-texto">{{ fila.vencidos }}</span>
                    </div>
                  </q-item-section>
                </q-item>
              </q-list>
              <q-card-section
                v-else
                class="text-dg-texto-secundario"
                data-prueba="resumen-carga-vacia"
              >
                Ningún contador tiene documentos en trámite en este mes. Cuando se entregue un
                documento a un contador, aparecerá aquí.
              </q-card-section>
            </q-card>
          </div>

          <!-- Requieren atención -->
          <div class="col-12 col-md-7">
            <q-card flat class="tarjeta-doc full-height">
              <q-card-section>
                <h2 class="titulo-seccion">Requieren atención</h2>
                <div class="text-caption text-dg-texto-tenue">
                  Vencidos, atorados en Recepcionado más de 3 días hábiles y completados sin
                  entregar al cliente.
                </div>
              </q-card-section>
              <q-list
                v-if="resumen.requierenAtencion.length"
                separator
                data-prueba="resumen-atencion"
              >
                <q-item
                  v-for="doc in resumen.requierenAtencion"
                  :key="doc.id"
                  class="item-atencion"
                >
                  <q-item-section>
                    <q-item-label
                      class="text-weight-medium text-dg-texto"
                      style="overflow-wrap: anywhere"
                    >
                      {{ doc.folio }} · {{ doc.cliente }}
                    </q-item-label>
                    <q-item-label caption class="text-dg-texto-secundario">
                      <q-badge
                        :color="estiloMotivo[doc.motivo].fondo"
                        :text-color="estiloMotivo[doc.motivo].texto"
                        class="q-mr-xs"
                      >
                        <q-icon
                          :name="estiloMotivo[doc.motivo].icono"
                          size="14px"
                          class="q-mr-xs"
                        />
                        {{ estiloMotivo[doc.motivo].etiqueta }}
                      </q-badge>
                      {{ textoDelMotivo(doc) }}
                    </q-item-label>
                    <q-item-label caption class="text-dg-texto-tenue">
                      Contador: {{ doc.contador ?? 'Sin contador' }}
                    </q-item-label>
                  </q-item-section>
                  <q-item-section side>
                    <q-btn
                      flat
                      dense
                      no-caps
                      label="Ver"
                      icon="manage_search"
                      color="dg-acento"
                      class="boton-presionable control-touch"
                      :to="{ name: 'doc-seguimiento', query: { folio: doc.folio } }"
                      :aria-label="`Ver el seguimiento del folio ${doc.folio}`"
                    >
                    </q-btn>
                  </q-item-section>
                </q-item>
              </q-list>
              <q-card-section
                v-else
                class="text-dg-texto-secundario"
                data-prueba="resumen-atencion-vacia"
              >
                No hay documentos que requieran atención en {{ nombreMes }}. Todo lo vivo va dentro
                de su plazo.
              </q-card-section>
            </q-card>
          </div>
        </div>

        <div class="row q-col-gutter-md q-mt-none">
          <!-- Tiempos de atención -->
          <div class="col-12 col-md-6">
            <q-card flat class="tarjeta-doc full-height" data-prueba="resumen-tiempos">
              <q-card-section>
                <h2 class="titulo-seccion">Tiempos de atención</h2>
                <div class="text-caption text-dg-texto-tenue">
                  Días promedio que tarda cada etapa, de los documentos recibidos en
                  {{ nombreMes }}. Solo cuentan los que ya la completaron.
                </div>
              </q-card-section>
              <q-list separator>
                <q-expansion-item
                  v-for="etapa in resumen.tiempos"
                  :key="etapa.clave"
                  :disable="!etapa.porContador.length"
                  expand-icon="expand_more"
                  :data-prueba="`tiempo-${etapa.clave}`"
                >
                  <template #header>
                    <q-item-section>
                      <q-item-label class="text-weight-medium text-dg-texto">
                        {{ etapaDeTiempo(etapa.clave).titulo }}
                      </q-item-label>
                      <q-item-label caption class="text-dg-texto-secundario">
                        {{ etapa.documentos }}
                        {{ etapa.documentos === 1 ? 'documento' : 'documentos' }}
                        <template v-if="etapa.porContador.length">
                          · toca para ver por contador</template
                        >
                      </q-item-label>
                    </q-item-section>
                    <q-item-section side>
                      <span
                        :class="[
                          'text-weight-bold',
                          etapa.promedioDias === null ? 'text-dg-texto-secundario' : 'text-primary',
                        ]"
                      >
                        {{ textoDePromedio(etapa.promedioDias) }}
                      </span>
                    </q-item-section>
                    <q-tooltip>{{ etapaDeTiempo(etapa.clave).ayuda }}</q-tooltip>
                  </template>
                  <q-list dense class="bg-grey-1">
                    <q-item v-for="fila in etapa.porContador" :key="fila.contadorId ?? 'sin'">
                      <q-item-section>
                        <q-item-label class="text-dg-texto" style="overflow-wrap: anywhere">
                          {{ fila.contador }}
                        </q-item-label>
                      </q-item-section>
                      <q-item-section side class="text-dg-texto">
                        <span>
                          {{ textoDePromedio(fila.promedioDias) }} · {{ fila.documentos }}
                          {{ fila.documentos === 1 ? 'doc.' : 'docs.' }}
                        </span>
                      </q-item-section>
                    </q-item>
                  </q-list>
                </q-expansion-item>
              </q-list>
              <q-card-section
                v-if="resumen.tiempos.every((e) => e.promedioDias === null)"
                class="text-dg-texto-secundario"
                data-prueba="resumen-tiempos-vacio"
              >
                Aún no hay etapas completadas para medir en {{ nombreMes }}. Aparecerán cuando se
                entreguen documentos al contador.
              </q-card-section>
            </q-card>
          </div>

          <!-- Clientes con más movimiento -->
          <div class="col-12 col-md-6">
            <q-card flat class="tarjeta-doc full-height" data-prueba="resumen-clientes">
              <q-card-section>
                <h2 class="titulo-seccion">Clientes con más movimiento</h2>
                <div class="text-caption text-dg-texto-tenue">
                  Hasta 5 clientes con más documentos recibidos en {{ nombreMes }} y hasta 5 con más
                  vencidos.
                </div>
              </q-card-section>
              <q-card-section class="q-pt-none">
                <div
                  v-for="lista in listasClientes"
                  :key="lista.clave"
                  class="q-mb-md"
                  :data-prueba="`clientes-${lista.clave}`"
                >
                  <div class="text-subtitle2 text-weight-bold text-dg-texto">
                    {{ lista.titulo }}
                  </div>
                  <template v-if="lista.filas.length">
                    <div
                      v-for="fila in lista.filas"
                      :key="fila.clienteId ?? fila.cliente"
                      class="fila-barra"
                    >
                      <span class="etiqueta-barra-ancha text-dg-texto">
                        {{ fila.cliente }}
                        <tooltip-recortado>{{ fila.cliente }}</tooltip-recortado>
                      </span>
                      <q-linear-progress
                        rounded
                        size="12px"
                        :color="lista.color"
                        :track-color="lista.fondo"
                        :value="porcentajeDeBarra(fila[lista.campo], lista.maximo) / 100"
                        class="barra-resumen"
                        :aria-label="`${fila.cliente}: ${fila[lista.campo]} ${lista.unidad}`"
                      />
                      <span class="cifra-barra text-dg-texto">{{ fila[lista.campo] }}</span>
                    </div>
                  </template>
                  <div
                    v-else
                    class="text-dg-texto-secundario"
                    :data-prueba="`clientes-${lista.clave}-vacio`"
                  >
                    {{ lista.vacio }}
                  </div>
                </div>
              </q-card-section>
            </q-card>
          </div>

          <!-- Volumen por tipo y vía -->
          <div class="col-12">
            <q-card flat class="tarjeta-doc" data-prueba="resumen-volumen">
              <q-card-section>
                <h2 class="titulo-seccion">Volumen por tipo y vía</h2>
                <div class="text-caption text-dg-texto-tenue">
                  Documentos recibidos en {{ nombreMes }}, por tipo de documento y por vía de
                  entrega.
                </div>
              </q-card-section>
              <q-card-section class="q-pt-none row q-col-gutter-md">
                <div class="col-12 col-md-6" data-prueba="volumen-tipo">
                  <div class="text-subtitle2 text-weight-bold text-dg-texto">
                    Por tipo de documento
                  </div>
                  <template v-if="resumen.volumen.porTipo.length">
                    <div
                      v-for="fila in resumen.volumen.porTipo"
                      :key="fila.tipo"
                      class="fila-barra"
                    >
                      <span class="etiqueta-barra-ancha text-dg-texto">
                        {{ fila.tipo }}
                        <tooltip-recortado>{{ fila.tipo }}</tooltip-recortado>
                      </span>
                      <q-linear-progress
                        rounded
                        size="12px"
                        color="dg-acento"
                        track-color="dg-fondo-seleccion"
                        :value="porcentajeDeBarra(fila.documentos, maximoTipo) / 100"
                        class="barra-resumen"
                        :aria-label="`${fila.tipo}: ${fila.documentos} documentos`"
                      />
                      <span class="cifra-barra text-dg-texto">{{ fila.documentos }}</span>
                    </div>
                  </template>
                  <div v-else class="text-dg-texto-secundario" data-prueba="volumen-tipo-vacio">
                    No se recibió ningún documento en {{ nombreMes }}.
                  </div>
                </div>
                <div class="col-12 col-md-6" data-prueba="volumen-via">
                  <div class="text-subtitle2 text-weight-bold text-dg-texto">
                    Por vía de entrega
                  </div>
                  <div v-for="fila in resumen.volumen.porVia" :key="fila.via" class="fila-barra">
                    <span class="etiqueta-barra-ancha text-dg-texto">
                      {{ nombreDeVia(fila.via) }}
                    </span>
                    <q-linear-progress
                      rounded
                      size="12px"
                      color="dg-acento"
                      track-color="dg-fondo-seleccion"
                      :value="porcentajeDeBarra(fila.documentos, maximoVia) / 100"
                      class="barra-resumen"
                      :aria-label="`${nombreDeVia(fila.via)}: ${fila.documentos} documentos`"
                    />
                    <span class="cifra-barra text-dg-texto">{{ fila.documentos }}</span>
                  </div>
                </div>
              </q-card-section>
            </q-card>
          </div>
        </div>
      </template>
    </SeccionAnimada>
  </q-page>
</template>

<script setup>
import TooltipRecortado from '@/components/TooltipRecortado.vue'
import SeccionAnimada from '@/modulos/documentos/components/SeccionAnimada.vue'
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import {
  formatearPeriodo,
  periodoDe,
  ultimosPeriodos,
} from '@/modulos/documentos/composables/fechas'
import { obtenerResumen } from '@/modulos/documentos/servicios/api.js'
import { mensajeParaUsuario } from '@/modulos/documentos/servicios/cliente.js'
import {
  textoDelMotivo,
  porcentajeDeBarra,
  textoDePromedio,
  etapaDeTiempo,
  nombreDeVia,
} from '@/modulos/documentos/composables/resumenAdministrador.js'

const periodo = ref(periodoDe(new Date()))
const opcionesPeriodo = ultimosPeriodos(new Date(), 12)
const resumen = ref(null)
const cargando = ref(false)
const error = ref(null)

const nombreMes = computed(() => formatearPeriodo(periodo.value))

// La barra más larga (en trámite o vencidos) fija la escala de todas.
const maximo = computed(() =>
  Math.max(
    0,
    ...(resumen.value?.cargaPorContador ?? []).map((f) => Math.max(f.enTramite, f.vencidos)),
  ),
)

const maximoTipo = computed(() =>
  Math.max(0, ...(resumen.value?.volumen.porTipo ?? []).map((f) => f.documentos)),
)
const maximoVia = computed(() =>
  Math.max(0, ...(resumen.value?.volumen.porVia ?? []).map((f) => f.documentos)),
)

const listasClientes = computed(() => {
  const top = resumen.value?.topClientes
  if (!top) return []
  const maximo = (filas, campo) => Math.max(0, ...filas.map((f) => f[campo]))
  return [
    {
      clave: 'documentos',
      titulo: 'Más documentos del mes',
      filas: top.masDocumentos,
      campo: 'documentos',
      unidad: 'documentos',
      maximo: maximo(top.masDocumentos, 'documentos'),
      color: 'dg-acento',
      fondo: 'dg-fondo-seleccion',
      vacio: `No se recibió ningún documento en ${nombreMes.value}.`,
    },
    {
      clave: 'vencidos',
      titulo: 'Más documentos vencidos',
      filas: top.masVencidos,
      campo: 'vencidos',
      unidad: 'vencidos',
      maximo: maximo(top.masVencidos, 'vencidos'),
      color: 'dg-error',
      fondo: 'dg-error-fondo',
      vacio: 'Ningún cliente tiene documentos vencidos.',
    },
  ]
})

const estiloMotivo = {
  VENCIDO: {
    etiqueta: 'Vencido',
    icono: 'schedule',
    fondo: 'dg-error-fondo',
    texto: 'dg-error-oscuro',
  },
  ATORADO: {
    etiqueta: 'Atorado',
    icono: 'hourglass_top',
    fondo: 'dg-importante-fondo',
    texto: 'dg-importante-texto',
  },
  SIN_ENTREGAR_CLIENTE: {
    etiqueta: 'Sin entregar',
    icono: 'outbox',
    fondo: 'dg-info-fondo',
    texto: 'dg-info-texto',
  },
}

const tarjetas = computed(() => {
  const c = resumen.value?.cifras
  if (!c) return []
  return [
    {
      clave: 'recibidos',
      titulo: 'Recibidos',
      valor: c.recibidos,
      pie: `en ${nombreMes.value}`,
      icono: 'move_to_inbox',
      borde: 'border-left-info',
      colorIcono: 'info',
      ayuda: 'Documentos que se recibieron en el mes elegido',
    },
    {
      clave: 'enTramite',
      titulo: 'En trámite',
      valor: c.enTramite,
      pie: 'recibidos, en proceso o pendientes del cliente',
      icono: 'pending_actions',
      borde: 'border-left-info',
      colorIcono: 'info',
      ayuda: 'Documentos que siguen vivos: recepcionados, en proceso o pendientes del cliente',
    },
    {
      clave: 'completados',
      titulo: 'Completados',
      valor: c.completados,
      pie: 'sin entregar al cliente',
      icono: 'task_alt',
      borde: 'border-left-positive',
      colorIcono: 'positive',
      ayuda: 'Trabajos terminados que aún no se entregan al cliente',
    },
    {
      clave: 'entregados',
      titulo: 'Entregados',
      valor: c.entregados,
      pie: 'al cliente',
      icono: 'outbox',
      borde: 'border-left-positive',
      colorIcono: 'positive',
      ayuda: 'Trabajos que ya se entregaron al cliente',
    },
    {
      clave: 'vencidos',
      titulo: 'Vencidos',
      valor: c.vencidos,
      pie: 'en trámite o completados sin entregar',
      icono: 'schedule',
      borde: 'border-left-negative',
      colorIcono: 'negative',
      ayuda: 'En trámite o completados sin entregar, con la fecha límite ya pasada',
    },
    {
      clave: 'porVencer',
      titulo: 'Por vencer',
      valor: c.porVencer,
      pie: 'hoy o en 2 días',
      icono: 'alarm',
      borde: 'border-left-warning',
      colorIcono: 'warning',
      ayuda: 'En trámite y con la fecha límite hoy o en los próximos 2 días',
    },
  ]
})

// Una carga en silencio (al volver a la pestaña) no muestra el spinner ni borra lo que ya se ve si falla.
let secuencia = 0
const cargar = async ({ silencioso = false } = {}) => {
  const mia = ++secuencia
  if (!silencioso) {
    cargando.value = true
    error.value = null
  }
  try {
    const respuesta = await obtenerResumen(periodo.value)
    if (mia !== secuencia) return
    resumen.value = respuesta
    error.value = null
  } catch (err) {
    if (mia !== secuencia || silencioso) return
    resumen.value = null
    error.value = `${mensajeParaUsuario(err, 'No se pudo cargar el resumen')} Revisa tu conexión y pulsa «Reintentar»; si sigue igual, avisa a un administrador.`
  } finally {
    if (mia === secuencia) cargando.value = false
  }
}

const alVolverALaPestana = () => {
  if (document.visibilityState === 'visible') cargar({ silencioso: true })
}

onMounted(() => {
  cargar()
  document.addEventListener('visibilitychange', alVolverALaPestana)
})
onBeforeUnmount(() => document.removeEventListener('visibilitychange', alVolverALaPestana))
watch(periodo, () => cargar())
</script>

<style scoped lang="scss">
.selector-periodo {
  width: 224px;
}

.cifra {
  font-variant-numeric: tabular-nums;
}

/* Franja de color de cada cifra, igual que en el dashboard de control */
.border-left-warning {
  border-left: 5px solid $warning;
}
.border-left-negative {
  border-left: 5px solid $negative;
}
.border-left-info {
  border-left: 5px solid $info;
}
.border-left-positive {
  border-left: 5px solid $positive;
}

/* Cada barra: etiqueta fija, barra que se estira y cifra a la derecha (el color nunca es el único dato) */
.fila-barra {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 6px;
}
.etiqueta-barra {
  flex: 0 0 76px;
  font-size: 0.8125rem;
}
.etiqueta-barra-ancha {
  flex: 0 1 180px;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.8125rem;
}
.barra-resumen {
  flex: 1 1 auto;
  min-width: 0;
}
.cifra-barra {
  flex: 0 0 32px;
  text-align: right;
  font-variant-numeric: tabular-nums;
  font-weight: 600;
}

/* Sin dos columnas apretadas: en celular el botón «Ver» baja bajo el texto */
@media (max-width: 599.98px) {
  .selector-periodo {
    width: 100% !important;
  }
  .item-atencion {
    flex-wrap: wrap;
  }
  /* Sin tooltip en el celular: el nombre completo va en su propia línea, sobre la barra */
  .fila-barra:has(.etiqueta-barra-ancha) {
    flex-wrap: wrap;
  }
  .etiqueta-barra-ancha {
    flex: 1 0 100%;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .fila-barra:has(.etiqueta-barra-ancha) .barra-resumen {
    flex: 1 1 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .barra-resumen :deep(.q-linear-progress__model),
  .barra-resumen :deep(.q-linear-progress__track) {
    transition: none;
  }
}
</style>
