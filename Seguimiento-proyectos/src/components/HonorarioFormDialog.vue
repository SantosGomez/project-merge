<template>
  <q-dialog
    v-model="dialogoAbierto"
    :persistent="guardando || hayDatosSinGuardar"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    :transition-duration="220"
    aria-labelledby="honorario-titulo"
    @shake="pedirDescartar"
  >
    <q-card ref="tarjeta" class="honorario-form">
      <q-form
        class="honorario-form__form"
        novalidate
        :aria-label="textos.formulario"
        @submit="guardar"
      >
        <q-card-section class="honorario-form__head">
          <h2 id="honorario-titulo" class="honorario-form__title">{{ textos.titulo }}</h2>
          <p class="honorario-form__help">{{ textos.ayuda }}</p>
        </q-card-section>

        <q-card-section class="honorario-form__body">
          <h3 class="honorario-form__bloque honorario-form__ancho-completo">Trabajo</h3>

          <div class="form-group">
            <label for="honorario-mes" class="form-label"
              >Mes <span aria-hidden="true" class="required-mark">*</span></label
            >
            <q-select
              v-model="form.mes"
              for="honorario-mes"
              :options="opcionesMes"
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
              aria-describedby="honorario-mes-ayuda"
              :error="false"
            >
              <template #prepend><q-icon name="calendar_month" /></template>
            </q-select>
            <p id="honorario-mes-ayuda" class="form-help">Mes al que pertenecen los honorarios.</p>
          </div>

          <div class="form-group">
            <label for="honorario-anio" class="form-label"
              >Año <span aria-hidden="true" class="required-mark">*</span></label
            >
            <q-input
              v-model="form.anio"
              for="honorario-anio"
              type="text"
              inputmode="numeric"
              maxlength="4"
              outlined
              dense
              class="input-moderno"
              aria-required="true"
              :error="!!errorDeCampo('anio')"
              :error-message="errorDeCampo('anio')"
              @update:model-value="quitarError('anio')"
            >
              <template #prepend><q-icon name="calendar_today" /></template>
            </q-input>
          </div>

          <div class="form-group honorario-form__ancho-completo">
            <label for="honorario-cliente" class="form-label"
              >Cliente <span aria-hidden="true" class="required-mark">*</span></label
            >
            <!-- El cliente se elige en el diálogo de Recepción de documentos: el campo es de solo lectura y se abre con clic, Enter o Espacio. -->
            <q-input
              :model-value="etiquetaCliente"
              for="honorario-cliente"
              placeholder="Haz clic para buscar y elegir"
              readonly
              outlined
              dense
              class="input-moderno"
              aria-required="true"
              aria-describedby="honorario-cliente-ayuda"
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
            <p id="honorario-cliente-ayuda" class="form-help">
              Cliente activo del catálogo. Si no lo encuentras, dalo de alta o actívalo en Ajustes →
              Clientes.
            </p>
            <div v-if="errorClientes" class="honorario-form__aviso-clientes" role="status">
              <span>
                No se pudo cargar la lista de clientes. Puede ser un problema de conexión. Pulsa
                «Reintentar» para cargarla de nuevo.
              </span>
              <q-btn
                flat
                no-caps
                dense
                label="Reintentar"
                color="dg-acento"
                class="control-touch boton-presionable"
                :loading="cargandoClientes"
                @click="cargarClientes"
              />
            </div>
          </div>

          <div class="form-group honorario-form__ancho-completo">
            <label for="honorario-concepto" class="form-label"
              >Concepto <span aria-hidden="true" class="required-mark">*</span></label
            >
            <q-input
              v-model="form.concepto"
              for="honorario-concepto"
              type="text"
              maxlength="255"
              outlined
              dense
              class="input-moderno"
              aria-required="true"
              aria-describedby="honorario-concepto-ayuda"
              :error="!!errorDeCampo('concepto')"
              :error-message="errorDeCampo('concepto')"
              @update:model-value="quitarError('concepto')"
            >
              <template #prepend><q-icon name="description" /></template>
            </q-input>
            <p id="honorario-concepto-ayuda" class="form-help">
              Describe el trabajo, por ejemplo «Regularización 2014-2018». Máximo 255 caracteres.
            </p>
          </div>

          <div class="form-group">
            <label for="honorario-caso" class="form-label">Caso (opcional)</label>
            <q-select
              v-model="form.casoId"
              for="honorario-caso"
              :options="opcionesCaso"
              :disable="form.clienteId === null"
              :loading="cargandoCasos"
              placeholder="Sin caso ligado"
              clearable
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
              aria-describedby="honorario-caso-ayuda"
              :error="!!errorDeCampo('casoId')"
              :error-message="errorDeCampo('casoId')"
              @update:model-value="quitarError('casoId')"
            >
              <template #prepend><q-icon name="link" /></template>
              <template #no-option>
                <q-item>
                  <q-item-section class="honorario-form__aviso" role="status">
                    {{
                      errorCasos
                        ? 'No se pudieron cargar los casos de este cliente. Vuelve a elegir al cliente para intentarlo de nuevo.'
                        : 'Este cliente no tiene casos registrados.'
                    }}
                  </q-item-section>
                </q-item>
              </template>
            </q-select>
            <p id="honorario-caso-ayuda" class="form-help">
              {{
                form.clienteId === null
                  ? 'Elige primero al cliente.'
                  : 'Liga la fila a un caso de este cliente, si aplica.'
              }}
            </p>
          </div>

          <div class="form-group">
            <label for="honorario-encargado" class="form-label"
              >Encargado <span aria-hidden="true" class="required-mark">*</span></label
            >
            <q-select
              v-model="form.encargadoId"
              for="honorario-encargado"
              :options="opcionesEncargado"
              placeholder="Elige al encargado"
              outlined
              dense
              options-dense
              use-input
              hide-selected
              fill-input
              input-debounce="0"
              emit-value
              map-options
              dropdown-icon="expand_more"
              popup-content-class="menu-seleccion-custom"
              transition-show="jump-down"
              transition-hide="jump-up"
              :transition-duration="180"
              class="selector-moderno"
              aria-required="true"
              aria-describedby="honorario-encargado-ayuda"
              :error="!!errorDeCampo('encargadoId')"
              :error-message="errorDeCampo('encargadoId')"
              @filter="filtrarEncargados"
              @update:model-value="quitarError('encargadoId')"
            >
              <template #prepend><q-icon name="person_search" /></template>
              <template #no-option>
                <q-item>
                  <q-item-section class="honorario-form__aviso" role="status">
                    {{
                      errorEncargados
                        ? 'No se pudo cargar la lista de personas. Cierra el formulario y vuelve a abrirlo.'
                        : 'Ninguna persona coincide con lo que escribiste.'
                    }}
                  </q-item-section>
                </q-item>
              </template>
            </q-select>
            <p id="honorario-encargado-ayuda" class="form-help">
              Contador o administrador que lleva el trabajo.
            </p>
          </div>

          <div class="form-group">
            <label for="honorario-fecha-inicio" class="form-label">Fecha de inicio</label>
            <q-input
              v-model="form.fechaInicio"
              for="honorario-fecha-inicio"
              type="text"
              placeholder="DD-MM-AAAA"
              maxlength="10"
              outlined
              dense
              class="input-moderno"
              aria-describedby="honorario-fecha-inicio-ayuda"
              :error="!!errorDeCampo('fechaInicio')"
              :error-message="errorDeCampo('fechaInicio')"
              @update:model-value="quitarError('fechaInicio')"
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
                      @update:model-value="quitarError('fechaInicio')"
                    >
                      <div class="row justify-end">
                        <q-btn v-close-popup label="Listo" color="primary" flat no-caps />
                      </div>
                    </q-date>
                  </q-popup-proxy>
                </q-btn>
              </template>
            </q-input>
            <p id="honorario-fecha-inicio-ayuda" class="form-help">
              Formato DD-MM-AAAA. Puede ser una fecha futura. Déjala vacía si no la sabes.
            </p>
          </div>

          <div class="form-group">
            <label for="honorario-fecha-fin" class="form-label">Fecha final</label>
            <q-input
              v-model="form.fechaFin"
              for="honorario-fecha-fin"
              type="text"
              placeholder="DD-MM-AAAA"
              maxlength="10"
              outlined
              dense
              class="input-moderno"
              aria-describedby="honorario-fecha-fin-ayuda"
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
            <p id="honorario-fecha-fin-ayuda" class="form-help">
              Formato DD-MM-AAAA. No puede ser anterior a la de inicio. Déjala vacía si aún no
              termina.
            </p>
          </div>

          <div class="form-group honorario-form__ancho-completo">
            <q-toggle
              v-model="form.factura"
              color="dg-acento"
              label="¿Se factura?"
              aria-describedby="honorario-factura-ayuda"
            />
            <p id="honorario-factura-ayuda" class="form-help">
              Actívalo si este trabajo lleva factura. Si no, se guarda como «Sin factura».
            </p>
          </div>

          <div class="form-group honorario-form__ancho-completo">
            <label for="honorario-comentarios" class="form-label">Comentarios (opcional)</label>
            <q-input
              v-model="form.comentarios"
              for="honorario-comentarios"
              type="textarea"
              rows="3"
              maxlength="1000"
              counter
              outlined
              dense
              class="input-moderno"
              aria-describedby="honorario-comentarios-ayuda"
              :error="!!errorDeCampo('comentarios')"
              :error-message="errorDeCampo('comentarios')"
              @update:model-value="quitarError('comentarios')"
            />
            <p id="honorario-comentarios-ayuda" class="form-help">
              Información adicional del trabajo. Máximo 1000 caracteres.
            </p>
          </div>

          <h3 class="honorario-form__bloque honorario-form__ancho-completo">Reparto</h3>

          <div class="form-group">
            <label for="honorario-total" class="form-label"
              >Honorario total + IVA <span aria-hidden="true" class="required-mark">*</span></label
            >
            <q-input
              v-model="form.total"
              for="honorario-total"
              type="text"
              inputmode="decimal"
              prefix="$"
              outlined
              dense
              class="input-moderno"
              aria-required="true"
              aria-describedby="honorario-total-ayuda"
              :error="!!errorDeCampo('total')"
              :error-message="errorDeCampo('total')"
              @update:model-value="quitarError('total', 'reparto', 'cantidadCobros')"
              @blur="form.total = formatearMontoEnCampo(form.total)"
            >
              <template #prepend><q-icon name="request_quote" /></template>
            </q-input>
            <p id="honorario-total-ayuda" class="form-help">
              En pesos, con IVA incluido y máximo 2 decimales.
            </p>
          </div>

          <div class="form-group">
            <label for="honorario-cobros" class="form-label"
              >Cobros <span aria-hidden="true" class="required-mark">*</span></label
            >
            <q-input
              v-model="form.cantidadCobros"
              for="honorario-cobros"
              type="text"
              inputmode="numeric"
              maxlength="2"
              outlined
              dense
              class="input-moderno"
              aria-required="true"
              aria-describedby="honorario-cobros-ayuda"
              :error="!!errorDeCampo('cantidadCobros')"
              :error-message="errorDeCampo('cantidadCobros')"
              @update:model-value="quitarError('cantidadCobros', 'total')"
            >
              <template #prepend><q-icon name="payments" /></template>
            </q-input>
            <p id="honorario-cobros-ayuda" class="form-help">
              En cuántos cobros se divide este honorario. Cada cobro vale una parte igual.
            </p>
          </div>

          <div class="form-group">
            <label for="honorario-part-encargado" class="form-label"
              >Participación del encargado</label
            >
            <q-input
              v-model="form.partEncargado"
              for="honorario-part-encargado"
              type="text"
              inputmode="decimal"
              suffix="%"
              outlined
              dense
              class="input-moderno"
              aria-describedby="honorario-part-ayuda"
              :error="!!errorDeCampo('partEncargado')"
              :error-message="errorDeCampo('partEncargado')"
              @update:model-value="quitarError('partEncargado', 'reparto')"
              @blur="form.partEncargado = formatearPorcentajeEnCampo(form.partEncargado)"
            >
              <template #prepend><q-icon name="badge" /></template>
            </q-input>
          </div>

          <div class="form-group">
            <label for="honorario-part-equipo" class="form-label">Participación del equipo</label>
            <q-input
              v-model="form.partEquipo"
              for="honorario-part-equipo"
              type="text"
              inputmode="decimal"
              suffix="%"
              outlined
              dense
              class="input-moderno"
              aria-describedby="honorario-part-ayuda"
              :error="!!errorDeCampo('partEquipo')"
              :error-message="errorDeCampo('partEquipo')"
              @update:model-value="quitarError('partEquipo', 'reparto')"
              @blur="form.partEquipo = formatearPorcentajeEnCampo(form.partEquipo)"
            >
              <template #prepend><q-icon name="groups" /></template>
            </q-input>
          </div>

          <div class="form-group">
            <label for="honorario-part-alex" class="form-label">Participación de Alex</label>
            <q-input
              v-model="form.partAlex"
              for="honorario-part-alex"
              type="text"
              inputmode="decimal"
              suffix="%"
              outlined
              dense
              class="input-moderno"
              aria-describedby="honorario-part-ayuda"
              :error="!!errorDeCampo('partAlex')"
              :error-message="errorDeCampo('partAlex')"
              @update:model-value="quitarError('partAlex', 'reparto')"
              @blur="form.partAlex = formatearPorcentajeEnCampo(form.partAlex)"
            >
              <template #prepend><q-icon name="person" /></template>
            </q-input>
          </div>

          <div class="form-group">
            <label for="honorario-part-otros" class="form-label">Participación de otros</label>
            <q-input
              v-model="form.partOtros"
              for="honorario-part-otros"
              type="text"
              inputmode="decimal"
              suffix="%"
              outlined
              dense
              class="input-moderno"
              aria-describedby="honorario-part-ayuda"
              :error="!!errorDeCampo('partOtros')"
              :error-message="errorDeCampo('partOtros')"
              @update:model-value="quitarError('partOtros', 'reparto')"
              @blur="form.partOtros = formatearPorcentajeEnCampo(form.partOtros)"
            >
              <template #prepend><q-icon name="group_add" /></template>
            </q-input>
          </div>

          <p id="honorario-part-ayuda" class="form-help honorario-form__ancho-completo">
            Cada participación es un porcentaje sobre el «Honorario total + IVA». Máximo 2
            decimales; entre las cuatro no pueden pasar de 100 %.
          </p>

          <!-- Resumen del reparto: se calcula en centavos enteros. -->
          <p
            v-if="textoSinAsignar"
            class="honorario-form__reparto honorario-form__ancho-completo"
            :class="{ 'honorario-form__reparto--aviso': sinAsignar < 0 }"
            :role="sinAsignar < 0 ? 'alert' : 'status'"
          >
            <q-icon :name="sinAsignar < 0 ? 'warning' : 'info'" size="18px" aria-hidden="true" />
            <span>{{ textoSinAsignar }}</span>
          </p>
          <p
            v-if="errorDeCampo('reparto') && sinAsignar >= 0"
            class="honorario-form__reparto honorario-form__reparto--aviso honorario-form__ancho-completo"
            role="alert"
          >
            <q-icon name="warning" size="18px" aria-hidden="true" />
            <span>{{ errorDeCampo('reparto') }}</span>
          </p>

          <!-- El tiempo solo al editar: al registrar un honorario aún no hay tiempo. Los cobros se gestionan en «Registrar cobro». -->
          <template v-if="honorario">
            <h3 class="honorario-form__bloque honorario-form__ancho-completo">Tiempo de trabajo</h3>

            <div class="form-group">
              <label for="honorario-horas" class="form-label">Tiempo de trabajo: horas</label>
              <q-input
                v-model="form.horas"
                for="honorario-horas"
                type="text"
                inputmode="numeric"
                maxlength="4"
                suffix="h"
                outlined
                dense
                class="input-moderno"
                aria-describedby="honorario-tiempo-ayuda"
                :error="!!errorDeCampo('tiempo')"
                @update:model-value="quitarError('tiempo')"
              >
                <template #prepend><q-icon name="timer" /></template>
              </q-input>
              <p id="honorario-tiempo-ayuda" class="form-help">
                Deja horas y minutos vacíos si todavía no hay tiempo registrado.
              </p>
            </div>

            <div class="form-group">
              <label for="honorario-minutos" class="form-label">Tiempo de trabajo: minutos</label>
              <q-input
                v-model="form.minutos"
                for="honorario-minutos"
                type="text"
                inputmode="numeric"
                maxlength="2"
                suffix="min"
                outlined
                dense
                class="input-moderno"
                aria-describedby="honorario-tiempo-ayuda"
                :error="!!errorDeCampo('tiempo')"
                :error-message="errorDeCampo('tiempo')"
                @update:model-value="quitarError('tiempo')"
              >
                <template #prepend><q-icon name="hourglass_bottom" /></template>
              </q-input>
            </div>
          </template>

          <ErrorState
            v-if="errorGuardado"
            class="honorario-form__ancho-completo"
            :title="textos.errorGuardado"
            :detail="mensajeError"
            @retry="guardar"
          />
        </q-card-section>

        <q-card-actions align="right" class="honorario-form__actions">
          <p v-if="honorario && !hayCambios" class="form-help honorario-form__sin-cambios">
            Todavía no has cambiado ningún dato.
          </p>
          <q-btn
            flat
            no-caps
            label="Cancelar"
            class="boton-tonal control-touch boton-presionable"
            :disable="guardando"
            @click="cerrar"
          >
          </q-btn>
          <q-btn
            type="submit"
            color="primary"
            :label="textos.boton"
            :icon="honorario ? 'save' : 'add_circle'"
            no-caps
            unelevated
            class="boton-moderno control-touch boton-presionable"
            :loading="guardando"
            :disable="guardando || (honorario !== null && !hayCambios)"
          >
          </q-btn>
        </q-card-actions>
      </q-form>

      <!-- Esc, un clic fuera o «Cancelar» con datos escritos: se pregunta antes de perderlos. -->
      <q-dialog
        class="dialogo-centrado"
        v-model="confirmacionAbierta"
        transition-show="dialogo-entra"
        transition-hide="dialogo-sale"
        :transition-duration="220"
        aria-labelledby="honorario-descartar-titulo"
      >
        <q-card class="confirmar-descartar">
          <q-card-section>
            <h2 id="honorario-descartar-titulo" class="confirmar-descartar__titulo">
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
    </q-card>
  </q-dialog>
</template>

<script setup>
import { computed, nextTick, reactive, ref, watch } from 'vue'

import ErrorState from './ErrorState.vue'
import SelectorClienteDialogo from '@/modulos/documentos/components/SelectorClienteDialogo.vue'
import { opcionesDeClientes } from '@/modulos/documentos/composables/clientesVista.js'
import {
  buscarClientes,
  crear,
  editar,
  listarCasos,
  listarEncargados,
} from '../services/honorarioService.js'
import {
  NOMBRES_DE_MESES,
  cambiosDeHonorario,
  campoDeHonorarioConError,
  clienteCambio,
  clientesParaSelector,
  conEncargadoActual,
  centavosAMonto,
  datosDeAlta,
  diaPermitidoParaFechaFin,
  erroresDeHonorario,
  formatearMonto,
  formatearMontoEnCampo,
  formatearPorcentajeEnCampo,
  formatearPuntos,
  formularioComparable,
  formularioDeHonorario,
  montoACentavos,
  pesoEnCentavos,
  sinAsignarEnCentesimas,
} from '../utils/honorarios.js'

/*
 * Alta y edición de una fila de «Honorarios» (66d). Sin `honorario` da de alta; con `honorario` edita y solo
 * envía lo que cambió.
 */
const dialogoAbierto = defineModel({ type: Boolean, default: false })

const props = defineProps({
  /** Fila de la API a editar; null para dar de alta. */
  honorario: { type: Object, default: null },
  /** Mes que se está viendo (AAAA-MM): es el mes por omisión del alta. */
  periodo: { type: String, required: true },
})

const emit = defineEmits(['guardado'])

const TEXTOS_ALTA = {
  titulo: 'Agregar honorario',
  formulario: 'Formulario para agregar un honorario',
  ayuda:
    'Completa los campos obligatorios. Las participaciones son porcentajes y no pueden sumar más de 100 %.',
  boton: 'Agregar honorario',
  errorGuardado: 'No se pudo agregar el honorario',
  errorDetalle: 'el alta del honorario.',
}
const TEXTOS_EDICION = {
  titulo: 'Editar honorario',
  formulario: 'Formulario para editar un honorario',
  ayuda:
    'Cambia los datos que necesites. Las participaciones son porcentajes y no pueden sumar más de 100 %.',
  boton: 'Guardar cambios',
  errorGuardado: 'No se pudieron guardar los cambios',
  errorDetalle: 'los cambios del honorario.',
}
const textos = computed(() => (props.honorario ? TEXTOS_EDICION : TEXTOS_ALTA))

const opcionesMes = NOMBRES_DE_MESES.map((nombre, indice) => ({
  label: nombre,
  value: String(indice + 1).padStart(2, '0'),
}))

const form = reactive(formularioDeHonorario(null, props.periodo))
const erroresCampo = ref({})
const errorGuardado = ref(null)
const guardando = ref(false)
const confirmacionAbierta = ref(false)
const tarjeta = ref(null)

// Listas para elegir (solo con acceso total).
const encargados = ref([])
const encargadosFiltrados = ref([])
const errorEncargados = ref(false)
const casos = ref([])
const cargandoCasos = ref(false)
const errorCasos = ref(false)
let turnoDeCasos = 0

// Clientes activos del catálogo completo (se cargan al abrir) para el selector de Recepción de documentos.
const clientes = ref([])
const cargandoClientes = ref(false)
const errorClientes = ref(false)
const selectorClienteAbierto = ref(false)

// Al editar, el cliente de la fila sale aunque no venga en la lista (p. ej. inactivo).
const opcionesCliente = computed(() =>
  opcionesDeClientes(clientesParaSelector(clientes.value, props.honorario, form.clienteId)),
)
const etiquetaCliente = computed(
  () => opcionesCliente.value.find((c) => c.value === form.clienteId)?.label ?? '',
)

const opcionesCaso = computed(() => {
  const lista = casos.value.map((caso) => ({
    value: caso.id,
    label: `Caso ${caso.id} · ${caso.descripcion || 'Sin descripción'} (${caso.estado})`,
  }))
  // El caso que ya tiene la fila se muestra aunque no llegue en la lista.
  const actual = props.honorario
  if (
    actual?.caso_id &&
    form.casoId === actual.caso_id &&
    !lista.some((c) => c.value === actual.caso_id)
  ) {
    lista.push({
      value: actual.caso_id,
      label: `Caso ${actual.caso_id} · ${actual.caso_descripcion || 'Sin descripción'}`,
    })
  }
  return lista
})

// Al editar, la persona encargada actual sale con su nombre aunque la lista aún no cargue.
const opcionesEncargado = computed(() =>
  conEncargadoActual(encargadosFiltrados.value, props.honorario, form.encargadoId),
)

// La fecha final no deja elegir días anteriores a la de inicio (sin el tope de «hasta hoy» de la de cobro).
const diasParaFechaFin = (dia) => diaPermitidoParaFechaFin(dia, form.fechaInicio)

const participaciones = computed(() => [
  form.partEncargado,
  form.partEquipo,
  form.partAlex,
  form.partOtros,
])
// Lo que queda del 100 %, en centésimas de punto (negativo si los porcentajes lo pasan).
const sinAsignar = computed(() => sinAsignarEnCentesimas(participaciones.value))
const textoSinAsignar = computed(() => {
  if (sinAsignar.value === null) return ''
  if (sinAsignar.value < 0) {
    const puntos = formatearPuntos(-sinAsignar.value)
    return `Los porcentajes pasan de 100 % por ${puntos} ${puntos === '1' ? 'punto' : 'puntos'}. Baja alguno.`
  }
  if (sinAsignar.value === 0) return 'Reparto completo'
  const porcentaje = `${formatearPuntos(sinAsignar.value)} %`
  const total = montoACentavos(form.total)
  if (total === null || Number.isNaN(total)) return `Sin asignar: ${porcentaje}`
  return `Sin asignar: ${porcentaje} (${formatearMonto(centavosAMonto(pesoEnCentavos(total, sinAsignar.value)))})`
})

// Hay algo que se perdería al cerrar: cualquier campo distinto del estado con el que se abrió.
const formularioInicial = ref('')
const hayDatosSinGuardar = computed(
  () => JSON.stringify(formularioComparable(form)) !== formularioInicial.value,
)

const cambios = computed(() => (props.honorario ? cambiosDeHonorario(props.honorario, form) : {}))
const hayCambios = computed(() => !props.honorario || Object.keys(cambios.value).length > 0)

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

const cargarCasos = async (clienteId) => {
  const turno = ++turnoDeCasos
  casos.value = []
  errorCasos.value = false
  if (clienteId === null) return
  cargandoCasos.value = true
  try {
    const lista = await listarCasos(clienteId)
    if (turno === turnoDeCasos) casos.value = lista
  } catch {
    if (turno === turnoDeCasos) errorCasos.value = true
  } finally {
    if (turno === turnoDeCasos) cargandoCasos.value = false
  }
}

const cargarEncargados = async () => {
  errorEncargados.value = false
  try {
    encargados.value = (await listarEncargados()).map((persona) => ({
      value: persona.id,
      label: persona.rol === 'administrador' ? `${persona.nombre} (administrador)` : persona.nombre,
    }))
  } catch {
    encargados.value = []
    errorEncargados.value = true
  }
  encargadosFiltrados.value = encargados.value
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
  alElegirCliente(id)
}

const filtrarEncargados = (texto, update) => {
  const buscado = texto.trim().toLocaleLowerCase('es')
  update(() => {
    encargadosFiltrados.value = buscado
      ? encargados.value.filter((e) => e.label.toLocaleLowerCase('es').includes(buscado))
      : encargados.value
  })
}

// Al cambiar de cliente, el caso que se había elegido ya no aplica; volver a elegir el mismo no lo limpia.
// El v-model ya guardó el cliente nuevo cuando llega este aviso, por eso se recuerda el anterior.
let clienteAnterior = null
const alElegirCliente = (id) => {
  quitarError('clienteId')
  if (!clienteCambio(clienteAnterior, id)) return
  clienteAnterior = id ?? null
  quitarError('casoId')
  form.casoId = null
  cargarCasos(clienteAnterior)
}

const reiniciarFormulario = () => {
  Object.assign(form, formularioDeHonorario(props.honorario, props.periodo))
  formularioInicial.value = JSON.stringify(formularioComparable(form))
  clienteAnterior = form.clienteId
  erroresCampo.value = {}
  errorGuardado.value = null
  guardando.value = false
}

// Al abrir se parte de la fila (o de un formulario vacío); las listas solo hacen falta con acceso total.
watch(dialogoAbierto, (abierto) => {
  if (!abierto) return
  reiniciarFormulario()
  cargarEncargados()
  cargarClientes()
  cargarCasos(form.clienteId)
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

  erroresCampo.value = erroresDeHonorario(form, props.honorario)
  if (Object.keys(erroresCampo.value).length > 0) {
    enfocarPrimerError()
    return
  }
  if (props.honorario && !hayCambios.value) return

  guardando.value = true
  try {
    const guardado = props.honorario
      ? await editar(props.honorario.id, cambios.value)
      : await crear(datosDeAlta(form))
    dialogoAbierto.value = false
    emit('guardado', guardado)
  } catch (error) {
    // Un error que nombra un campo se muestra bajo ese campo; el resto, en el bloque de error con reintento.
    const campo = campoDeHonorarioConError(error?.mensaje)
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
.honorario-form {
  width: min(860px, calc(100vw - 32px));
  max-width: none !important;
  min-width: 0;
}

.honorario-form__form {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.honorario-form__head {
  padding-bottom: 0;
}

.honorario-form__title {
  margin: 0 0 6px;
  color: var(--dg-texto);
  font-size: 1.15rem;
  line-height: 1.25;
}

.honorario-form__help {
  margin: 0;
  color: var(--dg-texto-tenue);
  font-size: 0.85rem;
  line-height: 1.45;
}

/* Una columna en celular; dos desde 700 px. */
.honorario-form__body {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px 20px;
  align-items: start;
  min-width: 0;
}

@media (min-width: 700px) {
  .honorario-form__body {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.honorario-form__ancho-completo {
  grid-column: 1 / -1;
}

/* Subtítulo de cada bloque del formulario, con un separador sutil encima. */
.honorario-form__bloque {
  margin: 4px 0 0;
  padding-top: 12px;
  border-top: 1px solid var(--dg-borde);
  color: var(--dg-texto);
  font-size: 1rem;
  font-weight: 600;
  line-height: 1.3;
}

.honorario-form__bloque:first-child {
  margin-top: 0;
  padding-top: 0;
  border-top: 0;
}

.honorario-form__reparto {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: var(--dg-texto-secundario);
  font-size: 0.9rem;
}

.honorario-form__reparto--aviso {
  color: var(--dg-aviso-texto);
  font-weight: 600;
}

.honorario-form__aviso {
  color: var(--dg-texto-secundario);
  font-size: 0.85rem;
  line-height: 1.45;
  white-space: normal;
}

.honorario-form__aviso-clientes {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  color: var(--dg-texto-secundario);
  font-size: 0.85rem;
  line-height: 1.45;
}

.honorario-form__actions {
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
