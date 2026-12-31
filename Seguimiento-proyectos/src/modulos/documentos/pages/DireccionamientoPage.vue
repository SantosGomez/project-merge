<template>
  <q-page class="q-pa-md fondo-pagina">
    <SeccionAnimada rapida>
      <!-- Encabezado -->
      <div class="row items-center justify-between q-mb-md">
        <div class="col-12 col-md">
          <p class="ayuda-pagina-doc">
            Entrega formal de documentación del área de recepción al contador asignado
          </p>
        </div>
        <div class="col-12 col-md-auto row q-gutter-sm acciones-pagina-doc">
          <q-btn
            no-caps
            icon="refresh"
            flat
            label="Actualizar"
            @click="actualizarTabla"
            class="boton-tonal control-touch boton-presionable"
          >
          </q-btn>
          <q-btn
            no-caps
            unelevated
            v-if="pestana === 'contador'"
            icon="print"
            color="primary"
            label="Imprimir relación"
            :loading="generando"
            :disable="generando"
            @click="imprimirRelacion"
            class="boton-moderno control-touch boton-presionable"
          >
          </q-btn>
        </div>
      </div>

      <q-tabs
        v-model="pestana"
        no-caps
        inline-label
        align="left"
        active-color="primary"
        indicator-color="primary"
        class="q-mb-md"
      >
        <q-tab name="contador" icon="inventory_2" label="Por entregar al contador"> </q-tab>
        <q-tab name="cliente" icon="how_to_reg" label="Por entregar al cliente"> </q-tab>
      </q-tabs>

      <q-tab-panels v-model="pestana" class="bg-transparent">
        <q-tab-panel name="contador" class="q-pa-none">
          <!-- Con nivel «lectura» en direccionamiento se consultan los documentos, sin entregarlos -->
          <AvisoSoloLectura
            seccion="los documentos por entregar"
            accion="entregarlos al contador"
            v-if="!puedeEntregar"
          />

          <!-- Tarjetas: se calculan con los mismos pendientes de la tabla -->
          <div class="row q-col-gutter-md q-mb-lg direccionamiento__cifras">
            <div class="col-12 col-sm-6 col-md-4">
              <q-card class="shadow-1 rounded-borders bg-white border-left-info">
                <q-card-section class="row items-center justify-between no-wrap">
                  <div>
                    <div class="text-caption text-weight-bold text-dg-texto-secundario">
                      Pendientes de entrega
                    </div>
                    <div class="text-h4 text-weight-bolder text-primary">
                      {{ resumen.porEntregar }}
                    </div>
                  </div>
                  <q-avatar icon="inventory_2" color="info" text-color="white" size="48px" />
                </q-card-section>
              </q-card>
            </div>
            <div class="col-12 col-sm-6 col-md-4">
              <q-card class="shadow-1 rounded-borders bg-white border-left-warning">
                <q-card-section class="row items-center justify-between no-wrap">
                  <div>
                    <div class="text-caption text-weight-bold text-dg-texto-secundario">
                      Prioridad urgente
                    </div>
                    <div class="text-h4 text-weight-bolder text-primary">
                      {{ resumen.urgentes }}
                    </div>
                  </div>
                  <q-avatar icon="priority_high" color="warning" text-color="primary" size="48px" />
                </q-card-section>
              </q-card>
            </div>
            <div class="col-12 col-sm-6 col-md-4">
              <q-card class="shadow-1 rounded-borders bg-white border-left-negative">
                <q-card-section class="row items-center justify-between no-wrap">
                  <div>
                    <div class="text-caption text-weight-bold text-dg-texto-secundario">
                      Fuera de plazo
                    </div>
                    <div class="text-h4 text-weight-bolder text-primary">
                      {{ resumen.vencidos }}
                    </div>
                  </div>
                  <q-avatar icon="warning" color="negative" text-color="white" size="48px" />
                </q-card-section>
              </q-card>
            </div>
          </div>

          <!-- Filtros y Tabla -->
          <q-card flat class="tarjeta-doc">
            <q-card-section class="row items-center justify-between q-pb-none q-col-gutter-md">
              <div class="col-12 col-md text-h6 text-weight-bold text-dg-texto-secundario">
                Documentos por Entregar
              </div>
              <div class="col-12 col-md-auto row q-col-gutter-sm items-center">
                <q-toggle
                  v-model="mostrarEntregados"
                  label="Mostrar entregados"
                  color="primary"
                  class="toggle-entregados"
                >
                  <q-tooltip>
                    Agrega a la tabla los documentos que ya se entregaron al contador en el mes
                    elegido
                  </q-tooltip>
                </q-toggle>
                <q-select
                  v-if="mostrarEntregados"
                  v-model="mesEntrega"
                  :options="opcionesMesEntrega"
                  emit-value
                  map-options
                  dense
                  outlined
                  options-dense
                  dropdown-icon="expand_more"
                  label="Mes de entrega"
                  aria-label="Seleccionar el mes en que se entregaron los documentos"
                  name="mesEntrega"
                  class="selector-mes-entrega selector-moderno"
                  popup-content-class="menu-seleccion-custom"
                  transition-show="jump-down"
                  transition-hide="jump-up"
                >
                  <template #prepend>
                    <q-icon name="calendar_month" size="18px" class="text-primary" />
                  </template>
                  <template #selected-item="scope">
                    <span class="text-weight-medium text-primary ellipsis">
                      {{ scope.opt?.label ?? scope.opt }}
                    </span>
                  </template>
                  <template #option="{ itemProps, opt, selected }">
                    <q-item
                      v-bind="itemProps"
                      :class="['item-opcion-custom', { 'opcion-seleccionada': selected }]"
                    >
                      <q-item-section avatar class="item-seccion-icono">
                        <q-icon
                          :name="opt.value === mesActual ? 'today' : 'event'"
                          size="18px"
                          :class="selected ? 'text-primary' : 'text-dg-texto-secundario'"
                        />
                      </q-item-section>
                      <q-item-section>
                        <q-item-label class="text-weight-medium">
                          {{ opt.label }}
                        </q-item-label>
                      </q-item-section>
                      <q-item-section v-if="opt.value === mesActual" side>
                        <q-badge color="primary" label="Actual" rounded />
                      </q-item-section>
                      <q-item-section v-else-if="selected" side>
                        <q-icon name="check" size="16px" color="primary" />
                      </q-item-section>
                    </q-item>
                  </template>
                  <q-tooltip>Mes en que se firmó la entrega al contador</q-tooltip>
                </q-select>
                <label for="documentos-filtro-cliente" class="sr-only">Cliente</label>
                <q-select
                  :model-value="filtroCliente"
                  for="documentos-filtro-cliente"
                  :options="opcionesClientes"
                  dense
                  outlined
                  options-dense
                  dropdown-icon="expand_more"
                  :hide-dropdown-icon="filtroCliente !== null"
                  prefix="Cliente:"
                  aria-label="Filtrar documentos por cliente"
                  name="filtroCliente"
                  class="filtro-pildora filtro-cliente"
                  :class="{ 'filtro-pildora--activo': filtroCliente !== null }"
                  popup-content-class="menu-seleccion-custom"
                  transition-show="jump-down"
                  transition-hide="jump-up"
                  :transition-duration="180"
                  @update:model-value="(v) => (filtroCliente = v ?? null)"
                  @popup-show="menuClienteAbierto = true"
                  @popup-hide="menuClienteAbierto = false"
                >
                  <template #prepend>
                    <q-icon name="storefront" size="18px" class="text-primary" />
                  </template>
                  <template #selected-item="scope">
                    <span class="text-weight-medium text-primary ellipsis">
                      {{ scope.opt?.label ?? scope.opt }}
                    </span>
                  </template>
                  <template #option="{ itemProps, opt, selected }">
                    <q-item
                      v-bind="itemProps"
                      :class="['item-opcion-custom', { 'opcion-seleccionada': selected }]"
                    >
                      <q-item-section avatar class="item-seccion-icono">
                        <q-icon
                          name="storefront"
                          size="18px"
                          :class="selected ? 'text-primary' : 'text-dg-texto-secundario'"
                        />
                      </q-item-section>
                      <q-item-section>
                        <q-item-label class="text-weight-medium">{{
                          opt?.label ?? opt
                        }}</q-item-label>
                      </q-item-section>
                      <q-item-section v-if="selected" side>
                        <q-icon name="check" size="16px" color="primary" />
                      </q-item-section>
                    </q-item>
                  </template>
                  <template #append>
                    <q-btn
                      v-if="filtroCliente !== null"
                      flat
                      round
                      dense
                      icon="close"
                      aria-label="Quitar el filtro de cliente"
                      class="filtro-pildora__quitar control-touch boton-presionable"
                      @click.stop.prevent="filtroCliente = null"
                      @mousedown.stop
                      @touchstart.stop
                    >
                    </q-btn>
                  </template>
                  <q-tooltip v-if="!menuClienteAbierto" :delay="500"
                    >Muestra solo los documentos de un cliente.</q-tooltip
                  >
                </q-select>
                <label for="documentos-filtro-contador" class="sr-only">Contador</label>
                <q-select
                  :model-value="filtroContador"
                  for="documentos-filtro-contador"
                  :options="opcionesContadores"
                  dense
                  outlined
                  options-dense
                  dropdown-icon="expand_more"
                  :hide-dropdown-icon="filtroContador !== null"
                  prefix="Contador:"
                  aria-label="Filtrar documentos por contador"
                  name="filtroContador"
                  class="filtro-pildora filtro-contador"
                  :class="{ 'filtro-pildora--activo': filtroContador !== null }"
                  popup-content-class="menu-seleccion-custom"
                  transition-show="jump-down"
                  transition-hide="jump-up"
                  :transition-duration="180"
                  @update:model-value="(v) => (filtroContador = v ?? null)"
                  @popup-show="menuContadorAbierto = true"
                  @popup-hide="menuContadorAbierto = false"
                >
                  <template #prepend>
                    <q-icon name="person" size="18px" class="text-primary" />
                  </template>
                  <template #selected-item="scope">
                    <span class="text-weight-medium text-primary ellipsis">
                      {{ scope.opt?.label ?? scope.opt }}
                    </span>
                  </template>
                  <template #option="{ itemProps, opt, selected }">
                    <q-item
                      v-bind="itemProps"
                      :class="['item-opcion-custom', { 'opcion-seleccionada': selected }]"
                    >
                      <q-item-section avatar class="item-seccion-icono">
                        <q-icon
                          name="person"
                          size="18px"
                          :class="selected ? 'text-primary' : 'text-dg-texto-secundario'"
                        />
                      </q-item-section>
                      <q-item-section>
                        <q-item-label class="text-weight-medium">{{
                          opt?.label ?? opt
                        }}</q-item-label>
                      </q-item-section>
                      <q-item-section v-if="selected" side>
                        <q-icon name="check" size="16px" color="primary" />
                      </q-item-section>
                    </q-item>
                  </template>
                  <template #append>
                    <q-btn
                      v-if="filtroContador !== null"
                      flat
                      round
                      dense
                      icon="close"
                      aria-label="Quitar el filtro de contador"
                      class="filtro-pildora__quitar control-touch boton-presionable"
                      @click.stop.prevent="filtroContador = null"
                      @mousedown.stop
                      @touchstart.stop
                    >
                    </q-btn>
                  </template>
                  <q-tooltip v-if="!menuContadorAbierto" :delay="500"
                    >Muestra solo los documentos asignados a un contador.</q-tooltip
                  >
                </q-select>
                <q-input
                  v-model="busqueda"
                  dense
                  outlined
                  aria-label="Buscar documentos por folio o cliente"
                  name="busqueda"
                  autocomplete="off"
                  placeholder="Buscar folio o cliente…"
                  class="filtro-busqueda input-busqueda-moderno"
                >
                  <template #append>
                    <q-icon name="search" aria-hidden="true" />
                  </template>
                </q-input>
              </div>
            </q-card-section>

            <q-card-section>
              <q-table
                :rows="filasTabla"
                :columns="columns"
                row-key="id"
                flat
                bordered
                :no-data-label="mensajeTablaVacia"
                no-results-label="No hay documentos que coincidan con el filtro"
                loading-label="Cargando documentos…"
                :pagination="{ rowsPerPage: 6 }"
                rows-per-page-label="Documentos por página:"
                :pagination-label="etiquetaPaginacion"
                :loading="cargando || cargandoEntregados"
              >
                <template #body-cell-cliente="props">
                  <q-td :props="props" class="celda-texto">
                    <tooltip-recortado>{{ props.row.cliente }}</tooltip-recortado>
                    <div class="text-weight-bold text-dg-texto-secundario">
                      {{ props.row.cliente }}
                    </div>
                    <div class="text-caption text-primary">RFC: {{ textoRfc(props.row.rfc) }}</div>
                    <!-- «Fecha límite» solo cabe en pantallas muy anchas: el atraso se dice aquí -->
                    <div
                      v-if="atrasoDe(props.row)"
                      class="text-caption text-weight-bold text-negative"
                    >
                      <q-icon name="warning" size="14px" aria-hidden="true" />
                      {{ atrasoDe(props.row) }}
                    </div>
                    <!-- En móvil se ocultan Folio y Situación: aquí se muestran bajo el cliente -->
                    <div class="text-caption text-dg-texto-secundario solo-en-xs">
                      {{ props.row.folio }} · {{ textoSituacion(props.row) }}
                    </div>
                  </q-td>
                </template>

                <!-- Situación con texto, no solo con color: «Por entregar» o «Entregado el …» -->
                <template #body-cell-situacion="props">
                  <q-td :props="props" class="celda-texto celda-situacion">
                    <tooltip-recortado>{{ textoSituacion(props.row) }}</tooltip-recortado>
                    <q-chip
                      v-if="props.row.situacion === 'entregado'"
                      icon="task_alt"
                      class="chip-doc chip-doc--completado"
                    >
                      Entregado el {{ formatearFechaHora(props.row.fechaEntrega) }}
                    </q-chip>
                    <q-chip v-else icon="inventory_2" class="chip-doc chip-doc--en-proceso">
                      Por entregar
                    </q-chip>
                  </q-td>
                </template>

                <template #body-cell-tipo="props">
                  <q-td :props="props" class="celda-texto celda-tipo">
                    <tooltip-recortado>{{ props.value }}</tooltip-recortado>
                    {{ props.value }}
                  </q-td>
                </template>

                <template #body-cell-contador="props">
                  <q-td :props="props" class="celda-texto celda-contador">
                    <tooltip-recortado>{{ props.value }}</tooltip-recortado>
                    {{ props.value }}
                  </q-td>
                </template>

                <!-- La fecha se pinta con Intl, no en crudo (venía como "09/10/2026 09:12") -->
                <template #body-cell-fechaRecepcion="props">
                  <q-td :props="props">{{ formatearFechaHora(props.value) }}</q-td>
                </template>

                <template #body-cell-prioridad="props">
                  <q-td :props="props">
                    <q-chip :class="estiloDePrioridadDocumento(props.value).chip">
                      {{ props.value }}
                    </q-chip>
                  </q-td>
                </template>

                <!-- Fecha límite: se marca solo cuando ya pasó (la de hoy sigue en plazo) -->
                <template #body-cell-fechaLimite="props">
                  <q-td
                    :props="props"
                    :class="{ 'text-negative text-weight-bold': estaVencida(props.row) }"
                  >
                    <span v-if="estaVencida(props.row)">
                      <q-icon name="warning" size="16px" aria-hidden="true" class="q-mr-xs" />
                      {{ formatearDia(props.value) }}
                    </span>
                    <span v-else>{{ formatearDia(props.value) }}</span>
                  </q-td>
                </template>

                <template #body-cell-acciones="props">
                  <q-td :props="props" class="text-center">
                    <q-btn
                      v-if="puedeEntregar && props.row.situacion === 'por-entregar'"
                      flat
                      round
                      dense
                      icon="draw"
                      :aria-label="`Formalizar entrega del documento ${props.row.folio}`"
                      @click="abrirDialogoEntrega(props.row)"
                      class="accion-tonal accion-tonal--exito control-touch boton-presionable"
                    >
                      <q-tooltip>Formalizar entrega y recepción con firmas</q-tooltip>
                    </q-btn>
                    <q-btn
                      flat
                      round
                      dense
                      icon="visibility"
                      :aria-label="`Ver detalle del documento ${props.row.folio}`"
                      @click="verDetalle(props.row)"
                      class="accion-tonal accion-tonal--info control-touch boton-presionable"
                    >
                      <q-tooltip>Ver detalle del documento</q-tooltip>
                    </q-btn>
                  </q-td>
                </template>
              </q-table>
            </q-card-section>
          </q-card>
        </q-tab-panel>

        <q-tab-panel name="cliente" class="q-pa-none">
          <EntregasClientePanel ref="panelCliente" />
        </q-tab-panel>
      </q-tab-panels>
      <!-- Hoja del acuse interno de la entrega al contador: fuera de pantalla, solo para generar el PDF -->
      <AcuseInterno ref="acuseInternoComp" :acuse-data="acuseInterno" />
      <!-- Diálogo de Firma de Entrega al Contador -->
      <q-dialog
        v-model="mostrarDialogoEntrega"
        :persistent="guardando || hayDatosSinGuardar"
        transition-show="dialogo-entra"
        transition-hide="dialogo-sale"
        :transition-duration="220"
        aria-label="Entrega y recepción contable"
        @show="iniciarLienzos"
        @shake="pedirDescartar"
      >
        <q-card class="dialogo-entrega">
          <q-card-section class="row items-center bg-primary text-white rounded-borders">
            <q-icon name="assignment_return" size="30px" class="q-mr-sm" aria-hidden="true" />
            <div>
              <div class="text-h6 text-weight-bold">Entrega y Recepción Contable</div>
              <div class="text-caption">
                Folio: <strong>{{ documentoSeleccionado.folio }}</strong>
              </div>
            </div>
            <q-space />
            <q-btn
              icon="close"
              flat
              round
              dense
              aria-label="Cerrar la entrega sin guardar"
              @click="cerrarDialogoEntrega"
              class="control-touch boton-presionable"
            >
            </q-btn>
          </q-card-section>

          <q-card-section class="q-pt-md">
            <div class="row q-col-gutter-sm q-mb-md banda-info q-pa-sm rounded-borders">
              <div class="col-12 col-sm-6">
                <div class="text-caption text-dg-texto-secundario">Cliente:</div>
                <div class="text-weight-bold">{{ documentoSeleccionado.cliente }}</div>
              </div>
              <div class="col-12 col-sm-6">
                <div class="text-caption text-dg-texto-secundario">Tipo de Documento:</div>
                <div class="text-weight-bold">{{ documentoSeleccionado.tipo }}</div>
              </div>
            </div>

            <div v-if="contadorFijo" class="row items-center no-wrap q-mb-sm contador-fijo">
              <q-icon name="person_pin" color="primary" size="24px" aria-hidden="true" />
              <div class="q-ml-sm">
                <div class="text-caption text-dg-texto-secundario">
                  Contador que recibe la documentación
                </div>
                <div class="text-weight-bold">{{ documentoSeleccionado.contador }}</div>
              </div>
            </div>
            <q-select
              v-else
              ref="selectContador"
              v-model="contadorEntrega"
              :options="catalogoContadores"
              emit-value
              map-options
              label="Contador que Recibe la Documentación *"
              name="contadorEntrega"
              outlined
              dense
              options-dense
              dropdown-icon="expand_more"
              popup-content-class="menu-seleccion-custom"
              transition-show="jump-down"
              transition-hide="jump-up"
              class="selector-moderno"
              :disable="guardando"
              :loading="cargandoCatalogo"
              :error="!!erroresCampo.contadorEntrega"
              :error-message="erroresCampo.contadorEntrega"
              @update:model-value="erroresCampo.contadorEntrega = null"
            >
              <template #prepend>
                <q-icon name="person_pin" color="primary" aria-hidden="true" />
              </template>
              <template #selected-item="scope">
                <span class="text-weight-medium text-primary ellipsis">
                  {{ scope.opt?.label ?? scope.opt }}
                </span>
              </template>
              <template #option="{ itemProps, opt, selected }">
                <q-item
                  v-bind="itemProps"
                  :class="['item-opcion-custom', { 'opcion-seleccionada': selected }]"
                >
                  <q-item-section avatar class="item-seccion-icono">
                    <q-icon
                      name="person"
                      size="18px"
                      :class="selected ? 'text-primary' : 'text-dg-texto-secundario'"
                    />
                  </q-item-section>
                  <q-item-section>
                    <q-item-label class="text-weight-medium">
                      {{ opt?.label ?? opt }}
                    </q-item-label>
                  </q-item-section>
                  <q-item-section v-if="selected" side>
                    <q-icon name="check" size="16px" color="primary" />
                  </q-item-section>
                </q-item>
              </template>
            </q-select>

            <div
              class="text-subtitle1 text-weight-bold text-dg-texto-secundario q-mt-md q-mb-sm row items-center"
            >
              <q-icon name="draw" class="q-mr-xs text-primary" size="20px" aria-hidden="true" />
              Firmas de Conformidad
            </div>

            <div class="row q-col-gutter-md">
              <div class="col-12 col-sm-6">
                <q-card
                  flat
                  bordered
                  :class="['q-pa-sm panel-firma', { 'borde-error': !!erroresCampo.recepcionista }]"
                >
                  <div class="text-caption text-weight-bold text-dg-texto-secundario q-mb-xs">
                    Firma de Recepción Delgrow (Entrega) *
                  </div>
                  <canvas
                    ref="canvasRecepcionista"
                    tabindex="0"
                    aria-label="Firma de Recepción Delgrow (Entrega)"
                    :aria-invalid="!!erroresCampo.recepcionista"
                    :aria-errormessage="
                      erroresCampo.recepcionista ? 'error-firma-recepcion' : undefined
                    "
                    class="bg-white rounded-borders style-signature-canvas"
                    @pointerdown="empezarRecepcionista"
                    @pointermove="dibujarRecepcionista"
                    @pointerup="terminarRecepcionista"
                    @pointercancel="terminarRecepcionista"
                  ></canvas>
                  <div class="text-caption text-dg-texto-secundario text-center q-mt-xs">
                    <q-icon name="gesture" aria-hidden="true" />
                    Dibuja la firma con el dedo o el ratón
                  </div>
                  <div
                    v-if="erroresCampo.recepcionista"
                    id="error-firma-recepcion"
                    class="text-caption text-negative text-center"
                    role="alert"
                  >
                    {{ erroresCampo.recepcionista }}
                  </div>
                </q-card>
              </div>

              <div class="col-12 col-sm-6">
                <q-card
                  flat
                  bordered
                  :class="['q-pa-sm panel-firma', { 'borde-error': !!erroresCampo.contador }]"
                >
                  <div class="text-caption text-weight-bold text-dg-texto-secundario q-mb-xs">
                    Firma del Contador (Recibido) *
                  </div>
                  <canvas
                    ref="canvasContador"
                    tabindex="0"
                    aria-label="Firma del Contador (Recibido)"
                    :aria-invalid="!!erroresCampo.contador"
                    :aria-errormessage="erroresCampo.contador ? 'error-firma-contador' : undefined"
                    class="bg-white rounded-borders style-signature-canvas"
                    @pointerdown="empezarContador"
                    @pointermove="dibujarContador"
                    @pointerup="terminarContador"
                    @pointercancel="terminarContador"
                  ></canvas>
                  <div class="text-caption text-dg-texto-secundario text-center q-mt-xs">
                    <q-icon name="how_to_reg" aria-hidden="true" /> Confirma la recepción del
                    documento
                  </div>
                  <div
                    v-if="erroresCampo.contador"
                    id="error-firma-contador"
                    class="text-caption text-negative text-center"
                    role="alert"
                  >
                    {{ erroresCampo.contador }}
                  </div>
                </q-card>
              </div>
            </div>

            <q-input
              v-model="observacionesEntrega"
              type="textarea"
              rows="2"
              autogrow
              label="Observaciones de la entrega"
              outlined
              dense
              class="q-mt-sm"
              placeholder="Ej: Se entregan 45 CFDI del periodo, faltan estados de cuenta del banco."
            />
          </q-card-section>

          <q-card-actions align="right" class="q-pr-md q-pb-md q-gutter-sm">
            <q-btn
              no-caps
              label="Cancelar"
              flat
              @click="cerrarDialogoEntrega"
              class="boton-tonal control-touch boton-presionable"
            />
            <q-btn
              no-caps
              unelevated
              label="Confirmar entrega y generar constancia"
              color="primary"
              icon-right="task_alt"
              @click="confirmarEntrega"
              class="boton-moderno control-touch boton-presionable"
            >
            </q-btn>
          </q-card-actions>
        </q-card>
      </q-dialog>

      <!-- Confirmación al descartar firmas ya capturadas -->
      <q-dialog
        class="dialogo-centrado"
        v-model="mostrarConfirmacionCierre"
        transition-show="dialogo-entra"
        transition-hide="dialogo-sale"
        :transition-duration="220"
        aria-label="Confirmar cierre sin guardar"
      >
        <q-card class="dialogo-confirmacion">
          <q-card-section class="row items-center q-pb-none">
            <q-avatar icon="warning" color="warning" text-color="primary" class="q-mr-md" />
            <div>
              <div class="text-subtitle1 text-weight-bold text-dg-texto-secundario">
                ¿Cerrar sin guardar?
              </div>
              <div class="text-caption text-dg-texto-secundario">
                Las firmas y observaciones capturadas se descartarán; el documento seguirá pendiente
                de entrega.
              </div>
            </div>
          </q-card-section>
          <q-card-actions align="right" class="q-gutter-sm q-pa-md">
            <q-btn
              no-caps
              flat
              label="Seguir firmando"
              v-close-popup
              class="boton-tonal control-touch boton-presionable"
            />
            <q-btn
              no-caps
              label="Descartar firmas"
              color="negative"
              unelevated
              @click="confirmarDescarte"
              class="boton-moderno control-touch boton-presionable"
            />
          </q-card-actions>
        </q-card>
      </q-dialog>

      <!-- Diálogo de Detalle del Documento -->
      <q-dialog
        v-model="mostrarDetalle"
        transition-show="dialogo-entra"
        transition-hide="dialogo-sale"
        :transition-duration="220"
        aria-label="Detalle del documento"
      >
        <q-card class="dialogo-detalle">
          <q-card-section class="encabezado-detalle row items-center no-wrap">
            <q-avatar size="40px" class="bg-dg-fondo-seleccion text-dg-acento q-mr-sm">
              <q-icon name="description" size="24px" aria-hidden="true" />
            </q-avatar>
            <div class="col titulo-detalle text-h6 text-weight-bold text-dg-texto">
              Detalle del documento
            </div>
            <q-btn
              icon="close"
              flat
              round
              dense
              color="dg-texto-tenue"
              aria-label="Cerrar detalle del documento"
              v-close-popup
              class="control-touch boton-presionable boton-cerrar-detalle"
            >
            </q-btn>
          </q-card-section>

          <q-card-section class="cuerpo-detalle q-pt-md">
            <div class="row items-center justify-between banda-detalle q-pa-sm q-mb-md">
              <div>
                <div class="text-caption text-dg-texto-tenue">Folio</div>
                <strong class="text-h6 text-dg-acento cifras-detalle">{{
                  documentoSeleccionado.folio
                }}</strong>
              </div>
              <div class="chips-detalle">
                <q-chip
                  v-if="documentoSeleccionado.fechaEntrega"
                  icon="task_alt"
                  class="chip-doc chip-doc--completado"
                >
                  Entregado el {{ formatearFechaHora(documentoSeleccionado.fechaEntrega) }}
                </q-chip>
                <q-chip v-else icon="inventory_2" class="chip-doc chip-doc--en-proceso">
                  Por entregar
                </q-chip>
                <q-chip
                  v-if="documentoSeleccionado.fechaEntregaCliente"
                  icon="how_to_reg"
                  class="chip-doc chip-doc--entregado"
                >
                  Entregado al cliente el
                  {{ formatearFechaHora(documentoSeleccionado.fechaEntregaCliente) }}
                </q-chip>
              </div>
            </div>

            <div class="titulo-seccion-detalle text-dg-texto-tenue">Documento</div>
            <div class="rejilla-detalle q-mb-md">
              <div class="campo-detalle">
                <q-icon name="business" size="20px" class="text-dg-acento" aria-hidden="true" />
                <div class="col">
                  <div class="etiqueta-detalle text-dg-texto-tenue">Cliente</div>
                  <div class="valor-detalle text-dg-texto">{{ documentoSeleccionado.cliente }}</div>
                </div>
              </div>
              <div class="campo-detalle">
                <q-icon name="article" size="20px" class="text-dg-acento" aria-hidden="true" />
                <div class="col">
                  <div class="etiqueta-detalle text-dg-texto-tenue">Tipo de documento</div>
                  <div class="valor-detalle text-dg-texto">{{ documentoSeleccionado.tipo }}</div>
                </div>
              </div>
              <div class="campo-detalle">
                <q-icon name="flag" size="20px" class="text-dg-acento" aria-hidden="true" />
                <div class="col">
                  <div class="etiqueta-detalle text-dg-texto-tenue">Prioridad</div>
                  <div class="valor-detalle text-dg-texto">
                    <q-chip
                      :class="estiloDePrioridadDocumento(documentoSeleccionado.prioridad).chip"
                      class="q-ma-none"
                    >
                      {{ etiquetaDePrioridad(documentoSeleccionado.prioridad) }}
                    </q-chip>
                  </div>
                </div>
              </div>
              <div class="campo-detalle">
                <q-icon name="event" size="20px" class="text-dg-acento" aria-hidden="true" />
                <div class="col">
                  <div class="etiqueta-detalle text-dg-texto-tenue">Periodo</div>
                  <div class="valor-detalle text-dg-texto">{{ documentoSeleccionado.periodo }}</div>
                </div>
              </div>
              <div v-if="!documentoSeleccionado.fechaEntrega" class="campo-detalle">
                <q-icon name="schedule" size="20px" class="text-dg-acento" aria-hidden="true" />
                <div class="col">
                  <div class="etiqueta-detalle text-dg-texto-tenue">Fecha límite</div>
                  <div class="valor-detalle text-dg-texto">
                    {{ formatearDia(documentoSeleccionado.fechaLimite) }}
                  </div>
                </div>
              </div>
            </div>

            <q-separator class="separador-detalle q-mb-md" />
            <div class="titulo-seccion-detalle text-dg-texto-tenue">Recepción</div>
            <div class="rejilla-detalle q-mb-md">
              <div v-if="!documentoSeleccionado.fechaEntrega" class="campo-detalle">
                <q-icon name="person" size="20px" class="text-dg-acento" aria-hidden="true" />
                <div class="col">
                  <div class="etiqueta-detalle text-dg-texto-tenue">Recibido por</div>
                  <div class="valor-detalle text-dg-texto">
                    {{ documentoSeleccionado.recibidoPor }}
                  </div>
                </div>
              </div>
              <div class="campo-detalle">
                <q-icon
                  name="move_to_inbox"
                  size="20px"
                  class="text-dg-acento"
                  aria-hidden="true"
                />
                <div class="col">
                  <div class="etiqueta-detalle text-dg-texto-tenue">Recepción</div>
                  <div class="valor-detalle text-dg-texto cifras-detalle">
                    {{ formatearFechaHora(documentoSeleccionado.fechaRecepcion) }}
                  </div>
                </div>
              </div>
            </div>

            <template v-if="documentoSeleccionado.fechaEntrega">
              <q-separator class="separador-detalle q-mb-md" />
              <div class="titulo-seccion-detalle text-dg-texto-tenue">Entrega al contador</div>
              <div class="rejilla-detalle q-mb-md">
                <div class="campo-detalle">
                  <q-icon name="sync_alt" size="20px" class="text-dg-acento" aria-hidden="true" />
                  <div class="col">
                    <div class="etiqueta-detalle text-dg-texto-tenue">Estado actual</div>
                    <div class="valor-detalle text-dg-texto">
                      {{ estiloDeEstadoDocumento(documentoSeleccionado.estado).etiqueta }}
                    </div>
                  </div>
                </div>
                <div class="campo-detalle">
                  <q-icon name="badge" size="20px" class="text-dg-acento" aria-hidden="true" />
                  <div class="col">
                    <div class="etiqueta-detalle text-dg-texto-tenue">Contador que recibió</div>
                    <div class="valor-detalle text-dg-texto">
                      {{ documentoSeleccionado.contador || 'Sin contador' }}
                    </div>
                  </div>
                </div>
                <div class="campo-detalle">
                  <q-icon name="task_alt" size="20px" class="text-dg-acento" aria-hidden="true" />
                  <div class="col">
                    <div class="etiqueta-detalle text-dg-texto-tenue">Entregado el</div>
                    <div class="valor-detalle text-dg-texto cifras-detalle">
                      {{ formatearFechaHora(documentoSeleccionado.fechaEntrega) }}
                    </div>
                  </div>
                </div>
                <div class="campo-detalle">
                  <q-icon name="person" size="20px" class="text-dg-acento" aria-hidden="true" />
                  <div class="col">
                    <div class="etiqueta-detalle text-dg-texto-tenue">Entregado por</div>
                    <div class="valor-detalle text-dg-texto">
                      {{ documentoSeleccionado.entregadoPor || '—' }}
                    </div>
                  </div>
                </div>
              </div>
              <div v-if="documentoSeleccionado.comentarios" class="bloque-texto-detalle q-mb-md">
                <div class="campo-detalle">
                  <q-icon name="comment" size="20px" class="text-dg-acento" aria-hidden="true" />
                  <div class="col">
                    <div class="etiqueta-detalle text-dg-texto-tenue">
                      Observación de la entrega
                    </div>
                    <div class="texto-largo-detalle text-dg-texto">
                      {{ documentoSeleccionado.comentarios }}
                    </div>
                  </div>
                </div>
              </div>
            </template>

            <template v-if="documentoSeleccionado.fechaEntregaCliente">
              <q-separator class="separador-detalle q-mb-md" />
              <div class="titulo-seccion-detalle text-dg-texto-tenue">Entrega al cliente</div>
              <div class="rejilla-detalle q-mb-md">
                <div class="campo-detalle">
                  <q-icon name="how_to_reg" size="20px" class="text-dg-acento" aria-hidden="true" />
                  <div class="col">
                    <div class="etiqueta-detalle text-dg-texto-tenue">Entregado el</div>
                    <div class="valor-detalle text-dg-texto cifras-detalle">
                      {{ formatearFechaHora(documentoSeleccionado.fechaEntregaCliente) }}
                    </div>
                  </div>
                </div>
                <div class="campo-detalle">
                  <q-icon name="person_pin" size="20px" class="text-dg-acento" aria-hidden="true" />
                  <div class="col">
                    <div class="etiqueta-detalle text-dg-texto-tenue">Recogió</div>
                    <div class="valor-detalle text-dg-texto">
                      {{ documentoSeleccionado.recibeCliente || '—' }}
                    </div>
                  </div>
                </div>
                <div class="campo-detalle">
                  <q-icon name="person" size="20px" class="text-dg-acento" aria-hidden="true" />
                  <div class="col">
                    <div class="etiqueta-detalle text-dg-texto-tenue">Entregó</div>
                    <div class="valor-detalle text-dg-texto">
                      {{ documentoSeleccionado.entregadoClientePor || '—' }}
                    </div>
                  </div>
                </div>
              </div>
            </template>
            <div v-if="documentoSeleccionado.observaciones" class="bloque-texto-detalle">
              <div class="campo-detalle">
                <q-icon name="notes" size="20px" class="text-dg-acento" aria-hidden="true" />
                <div class="col">
                  <div class="etiqueta-detalle text-dg-texto-tenue">Observaciones</div>
                  <div class="texto-largo-detalle text-dg-texto">
                    {{ documentoSeleccionado.observaciones }}
                  </div>
                </div>
              </div>
            </div>
          </q-card-section>

          <q-card-actions align="right" class="acciones-detalle q-pr-md q-py-sm">
            <q-btn
              no-caps
              flat
              label="Cerrar"
              v-close-popup
              class="boton-tonal control-touch boton-presionable"
            />
          </q-card-actions>
        </q-card>
      </q-dialog>
      <div class="sr-only" aria-live="polite" aria-atomic="true">
        Mostrando {{ rowsFiltrados.length }} documentos por entregar
      </div>
    </SeccionAnimada>
  </q-page>

  <Teleport to="body">
    <div ref="zonaImpresion" class="zona-impresion" aria-hidden="true">
      <div class="pagina-relacion">
        <header class="encabezado-relacion">
          <h1 class="titulo-monument">Relación de Documentos por Entregar</h1>
          <p class="subtitulo">Grupo Delgrow — Direccionamiento y Recepción Contable</p>
        </header>
        <p class="fecha-emision">Fecha de emisión: {{ fechaEmision }}</p>
        <table class="tabla-relacion">
          <thead>
            <tr>
              <th>Folio</th>
              <th>Cliente</th>
              <th>Tipo</th>
              <th>Prioridad</th>
              <th>Contador asignado</th>
              <th>Fecha límite</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in rowsFiltrados" :key="row.id">
              <td>{{ row.folio }}</td>
              <td>{{ row.cliente }}</td>
              <td>{{ row.tipo }}</td>
              <td>{{ row.prioridad }}</td>
              <td>{{ row.contador || 'Sin asignar' }}</td>
              <td>{{ formatearDia(row.fechaLimite) }}</td>
            </tr>
          </tbody>
        </table>
        <p class="pie-relacion">Total de documentos: {{ rowsFiltrados.length }}</p>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import TooltipRecortado from '@/components/TooltipRecortado.vue'
import SeccionAnimada from '@/modulos/documentos/components/SeccionAnimada.vue'
import EntregasClientePanel from '@/modulos/documentos/components/EntregasClientePanel.vue'
import AcuseInterno from '@/modulos/documentos/components/AcuseInterno.vue'
import AvisoSoloLectura from '@/components/AvisoSoloLectura.vue'
import { useRoute, useRouter } from 'vue-router'
import { useSessionStore } from '@/stores/session.js'
import { nivelEn } from '@/utils/permisos.js'
import { ref, computed, nextTick, watch, onMounted, onBeforeUnmount, reactive } from 'vue'
import { useQuasar } from 'quasar'
import {
  formatearFecha,
  formatearPeriodo,
  periodoDe,
  ultimosPeriodos,
} from '@/modulos/documentos/composables/fechas'
import html2pdf from 'html2pdf.js'
import {
  obtenerCatalogos,
  obtenerDireccionamiento,
  obtenerEntregados,
  entregarDocumento,
  subirAcuseInterno,
} from '@/modulos/documentos/servicios/api.js'
import { mensajeParaUsuario } from '@/modulos/documentos/servicios/cliente.js'
import {
  resumirPendientes,
  textoAtraso,
  vencidosPrimero,
} from '@/modulos/documentos/composables/resumenDireccionamiento.js'
import { textoRfc } from '@/modulos/documentos/composables/clientesVista.js'
import { estiloDeEstadoDocumento } from '@/modulos/documentos/composables/estadoDocumentoVista.js'
import { estiloDePrioridadDocumento } from '@/modulos/documentos/composables/prioridadVista.js'
import { etiquetaDePrioridad } from '@/modulos/documentos/composables/etiquetaPrioridad.js'
import { combinarFilas, filtrarFilas } from '@/modulos/documentos/composables/entregadosVista.js'
import { crearLienzoFirma, tintaDePaleta } from '@/modulos/documentos/composables/lienzoFirma.js'

const $q = useQuasar()
const sesionApp = useSessionStore()
const puedeEntregar = computed(
  () => nivelEn(sesionApp, 'documentos', 'direccionamiento') === 'edicion',
)

// Pestaña en la URL (?tab=cliente): al recargar se vuelve a la misma lista.
const route = useRoute()
const router = useRouter()
const pestana = computed({
  get: () => (route.query.tab === 'cliente' ? 'cliente' : 'contador'),
  set: (valor) => router.replace({ query: { ...route.query, tab: valor } }),
})
const panelCliente = ref(null)

const zonaImpresion = ref(null)
const generando = ref(false)

// Catálogo de contadores (activos, rol Contador) para el diálogo de entrega
const catalogoContadores = ref([])
const cargandoCatalogo = ref(false)

// Datos reales
const rows = ref([])
const cargando = ref(false)
const error = ref(null)

const resumen = computed(() => resumirPendientes(rows.value, new Date()))

const busqueda = ref('')
const filtroCliente = ref(null)
const filtroContador = ref(null)
// Menús de los filtros abiertos: mientras uno está abierto no se muestra su tooltip.
const menuClienteAbierto = ref(false)
const menuContadorAbierto = ref(false)

const filasConsultables = computed(() =>
  mostrarEntregados.value ? [...rows.value, ...entregados.value] : rows.value,
)
const opcionesClientes = computed(() => [...new Set(filasConsultables.value.map((r) => r.cliente))])
const opcionesContadores = computed(() => [
  ...new Set(filasConsultables.value.map((r) => r.contador).filter(Boolean)),
])

const criterios = () => ({
  texto: busqueda.value,
  cliente: filtroCliente.value,
  contador: filtroContador.value,
})

// Solo lo pendiente: de aquí salen la relación imprimible y el aviso de lectura
const rowsFiltrados = computed(() => filtrarFilas(rows.value, criterios()))

// Lo entregado del mes elegido, con los mismos filtros (solo con el toggle encendido)
const entregadosFiltrados = computed(() => filtrarFilas(entregados.value, criterios()))

// Filas de la tabla: primero lo por entregar y, con el toggle, lo entregado del mes
const filasTabla = computed(() =>
  combinarFilas(
    vencidosPrimero(rowsFiltrados.value, new Date()),
    mostrarEntregados.value ? entregadosFiltrados.value : [],
  ),
)

const hoyDia = computed(() => {
  const h = new Date()
  return `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, '0')}-${String(h.getDate()).padStart(2, '0')}`
})

const fechaEmision = computed(() => {
  const h = new Date()
  const fmt = new Intl.DateTimeFormat('es-MX', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
  return fmt.format(h)
})

const estaVencida = (row) => row?.fechaLimite != null && row.fechaLimite.slice(0, 10) < hoyDia.value

// Lo ya entregado al contador no está atrasado, aunque su fecha límite haya pasado.
const atrasoDe = (row) =>
  row.situacion === 'entregado' ? '' : textoAtraso(row.fechaLimite, new Date())

const formatearDia = (valor) => (valor ? formatearFecha(valor.slice(0, 10)) : '—')

const LOCALE = 'es-MX'
const fmtFechaHora = new Intl.DateTimeFormat(LOCALE, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})
const formatearFechaHora = (valor) => (valor ? fmtFechaHora.format(new Date(valor)) : '—')

const columns = [
  {
    name: 'folio',
    label: 'Folio',
    field: 'folio',
    align: 'left',
    sortable: true,
    classes: 'ocultar-en-xs',
    headerClasses: 'ocultar-en-xs',
  },
  {
    name: 'cliente',
    label: 'Cliente / RFC',
    field: 'cliente',
    align: 'left',
    sortable: true,
    classes: 'celda-cliente',
  },
  {
    name: 'situacion',
    label: 'Situación',
    field: 'situacion',
    align: 'left',
    classes: 'celda-texto celda-situacion ocultar-en-xs',
    headerClasses: 'ocultar-en-xs',
  },
  {
    name: 'tipo',
    label: 'Tipo de Documento',
    field: 'tipo',
    align: 'left',
    classes: 'celda-texto celda-tipo ocultar-bajo-xl',
    headerClasses: 'ocultar-bajo-xl',
  },
  {
    name: 'fechaRecepcion',
    label: 'Recepción',
    field: 'fechaRecepcion',
    align: 'left',
    sortable: true,
    classes: 'ocultar-bajo-lg',
    headerClasses: 'ocultar-bajo-lg',
  },
  {
    name: 'prioridad',
    label: 'Prioridad',
    field: 'prioridad',
    align: 'center',
    sortable: true,
    classes: 'ocultar-bajo-lg',
    headerClasses: 'ocultar-bajo-lg',
  },
  {
    name: 'contador',
    label: 'Contador asignado',
    field: 'contador',
    align: 'left',
    classes: 'celda-texto celda-contador ocultar-bajo-md',
    headerClasses: 'ocultar-bajo-md',
  },
  {
    name: 'fechaLimite',
    label: 'Fecha límite',
    field: 'fechaLimite',
    align: 'left',
    sortable: true,
    classes: 'ocultar-bajo-xl',
    headerClasses: 'ocultar-bajo-xl',
  },
  { name: 'acciones', label: 'Acciones', field: 'acciones', align: 'center' },
]

// Texto de la situación de una fila (para el subtítulo en móvil y el tooltip)
const textoSituacion = (fila) =>
  fila.situacion === 'entregado'
    ? `Entregado el ${formatearFechaHora(fila.fechaEntrega)}`
    : 'Por entregar'

const mensajeTablaVacia = computed(() => {
  if (error.value) return error.value
  if (busqueda.value.trim() || filtroCliente.value || filtroContador.value) {
    return 'No hay documentos que coincidan con el filtro'
  }
  if (mostrarEntregados.value) {
    return `No hay documentos pendientes de entrega ni entregados en ${formatearPeriodo(mesEntrega.value)}`
  }
  return 'No hay documentos pendientes de entrega'
})

const etiquetaPaginacion = (inicio, fin, total) => `${inicio}–${fin} de ${total}`

// Carga real de pendientes
const cargarPendientes = async () => {
  cargando.value = true
  error.value = null
  try {
    const respuesta = await obtenerDireccionamiento()
    rows.value = respuesta.documentos || []
  } catch (err) {
    rows.value = []
    error.value = mensajeParaUsuario(err, 'No se pudieron cargar los documentos por entregar')
    $q.notify({ type: 'negative', message: error.value, position: 'top-right' })
  } finally {
    cargando.value = false
  }
}

const actualizarTabla = () => {
  if (pestana.value === 'cliente') {
    panelCliente.value?.recargar()
    return
  }
  cargarPendientes()
  cargarEntregados()
}

// Toggle «Mostrar entregados»: agrega a la tabla lo entregado en el mes elegido (por omisión, el actual)
const mesActual = periodoDe(new Date())
const mostrarEntregados = ref(false)
const mesEntrega = ref(mesActual)
const opcionesMesEntrega = ultimosPeriodos(new Date(), 12)
const entregados = ref([])
const cargandoEntregados = ref(false)

const cargarEntregados = async () => {
  if (!mostrarEntregados.value) return
  cargandoEntregados.value = true
  try {
    const respuesta = await obtenerEntregados(mesEntrega.value)
    entregados.value = respuesta.documentos || []
  } catch (err) {
    entregados.value = []
    $q.notify({
      type: 'negative',
      message: mensajeParaUsuario(err, 'No se pudieron cargar los documentos entregados'),
      position: 'top-right',
    })
  } finally {
    cargandoEntregados.value = false
  }
}

watch([mostrarEntregados, mesEntrega], cargarEntregados)

const verDetalle = (row) => {
  documentoSeleccionado.value = row
  mostrarDetalle.value = true
}

// Diálogo de entrega y firmas
const mostrarDialogoEntrega = ref(false)
const mostrarConfirmacionCierre = ref(false)
const mostrarDetalle = ref(false)
const documentoSeleccionado = ref({})
// Si el documento ya trae contador (el de la recepción o, en los anteriores, el
// habitual del cliente), recibe ese y no se elige otro.
const contadorFijo = computed(() => !!documentoSeleccionado.value?.contadorId)
const contadorEntrega = ref(null)
const contadorInicial = ref(null)
const observacionesEntrega = ref('')
const guardando = ref(false)

// Acuse interno de la entrega (103): datos de la hoja y bandera de reentrada del guardado.
const acuseInterno = ref({})
const acuseInternoComp = ref(null)
const guardandoAcuseInterno = ref(false)

const canvasRecepcionista = ref(null)
const canvasContador = ref(null)
const selectContador = ref(null)
const firmaRecepcionistaVacia = ref(true)
const firmaContadorVacia = ref(true)
const erroresCampo = reactive({
  contadorEntrega: null,
  recepcionista: null,
  contador: null,
})

// Guarda de cambios: firmas dibujadas, observaciones escritas o contador cambiado.
const hayDatosSinGuardar = computed(
  () =>
    !firmaRecepcionistaVacia.value ||
    !firmaContadorVacia.value ||
    observacionesEntrega.value.trim() !== '' ||
    (!contadorFijo.value && contadorEntrega.value !== contadorInicial.value),
)

const limpiarErrores = () => {
  erroresCampo.contadorEntrega = null
  erroresCampo.recepcionista = null
  erroresCampo.contador = null
}

const validarEntrega = () => {
  erroresCampo.contadorEntrega = contadorEntrega.value
    ? null
    : 'Elige el contador que recibe la documentación.'
  erroresCampo.recepcionista = firmaRecepcionistaVacia.value
    ? 'Falta la firma de Recepción Delgrow (Entrega).'
    : null
  erroresCampo.contador = firmaContadorVacia.value ? 'Falta la firma del contador.' : null
  return !erroresCampo.contadorEntrega && !erroresCampo.recepcionista && !erroresCampo.contador
}

const enfocarPrimerError = () => {
  if (erroresCampo.contadorEntrega) {
    selectContador.value?.focus()
    return
  }
  if (erroresCampo.recepcionista) {
    canvasRecepcionista.value?.focus()
    return
  }
  if (erroresCampo.contador) canvasContador.value?.focus()
}

// La tinta de las firmas sigue a la paleta (`--q-primary`); si faltara, usa el
// color de texto de `$dg-colores` en vez de un hexadecimal fijo.
const tintaInstitucional = () => tintaDePaleta(getComputedStyle(document.documentElement))

// Lienzo compartido con Recepción; `alDibujar` quita el error de campo en cuanto se empieza a firmar.
const lienzoRecepcionista = crearLienzoFirma({
  canvas: canvasRecepcionista,
  vacia: firmaRecepcionistaVacia,
  tinta: tintaInstitucional,
  alDibujar: () => {
    erroresCampo.recepcionista = null
  },
})
const lienzoContador = crearLienzoFirma({
  canvas: canvasContador,
  vacia: firmaContadorVacia,
  tinta: tintaInstitucional,
  alDibujar: () => {
    erroresCampo.contador = null
  },
})
const empezarRecepcionista = lienzoRecepcionista.empezar
const dibujarRecepcionista = lienzoRecepcionista.dibujar
const terminarRecepcionista = lienzoRecepcionista.terminar
const empezarContador = lienzoContador.empezar
const dibujarContador = lienzoContador.dibujar
const terminarContador = lienzoContador.terminar

let observadoresLienzo = []
const iniciarLienzos = async () => {
  await nextTick()
  // Se sueltan justo antes de reemplazarlos: dos llamadas solapadas no dejan observadores sin soltar.
  observadoresLienzo.forEach((o) => o?.disconnect())
  observadoresLienzo = [lienzoRecepcionista.iniciar(), lienzoContador.iniciar()].filter(Boolean)
}
onBeforeUnmount(() => observadoresLienzo.forEach((o) => o?.disconnect()))

const abrirDialogoEntrega = async (row) => {
  documentoSeleccionado.value = row
  contadorEntrega.value = row.contadorId ?? null
  contadorInicial.value = row.contadorId ?? null
  observacionesEntrega.value = ''
  limpiarErrores()
  guardando.value = false
  mostrarDialogoEntrega.value = true
  await iniciarLienzos()
}

const cerrarDialogoEntrega = () => {
  // Con la entrega en vuelo no se puede descartar: si fallara, se perderían las firmas.
  if (guardando.value) return
  if (hayDatosSinGuardar.value) {
    mostrarConfirmacionCierre.value = true
    return
  }
  mostrarDialogoEntrega.value = false
  limpiarFirmas()
  observacionesEntrega.value = ''
  limpiarErrores()
}

// El clic fuera o Escape con datos lanza `shake`: se pregunta antes de descartar.
const pedirDescartar = () => {
  if (!guardando.value) cerrarDialogoEntrega()
}

const confirmarDescarte = () => {
  mostrarConfirmacionCierre.value = false
  mostrarDialogoEntrega.value = false
  limpiarFirmas()
  observacionesEntrega.value = ''
  limpiarErrores()
}

const limpiarFirmas = () => {
  lienzoRecepcionista.limpiar()
  lienzoContador.limpiar()
}

const imprimirRelacion = async () => {
  if (generando.value) return
  generando.value = true
  try {
    if (!zonaImpresion.value) {
      console.error('No se encontró la zona de impresión de la relación')
      return
    }
    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready.catch(() => {})
    }
    await html2pdf()
      .from(zonaImpresion.value)
      .set({
        margin: [8, 8, 8, 8],
        filename: 'relacion-documentos-por-entregar.pdf',
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'landscape' },
      })
      .save()
  } catch (e) {
    console.error('Error al generar el PDF de la relación:', e)
    $q.notify({
      type: 'negative',
      message: 'No se pudo generar el PDF de la relación.',
      position: 'top-right',
    })
  } finally {
    generando.value = false
  }
}

// Genera el PDF del acuse interno y lo sube a la carpeta del cliente. Si falla, «Reintentar» solo
// repite esto: la entrega ya quedó registrada y no se vuelve a enviar.
const guardarAcuseInterno = async (datos) => {
  if (guardandoAcuseInterno.value) return
  guardandoAcuseInterno.value = true
  try {
    acuseInterno.value = datos
    await nextTick()
    const pdf = await acuseInternoComp.value.generarPdf()
    await subirAcuseInterno(datos.documentoId, pdf, datos.folio)
    $q.notify({
      type: 'positive',
      message: 'El acuse interno quedó guardado en la carpeta del cliente.',
      position: 'top-right',
    })
  } catch (err) {
    $q.notify({
      type: 'negative',
      message: `La entrega quedó registrada, pero ${mensajeParaUsuario(err, 'no se pudo guardar el acuse interno en la carpeta del cliente')}`,
      position: 'top-right',
      timeout: 0,
      actions: [
        { label: 'Reintentar', color: 'white', handler: () => guardarAcuseInterno(datos) },
        { label: 'Cerrar', color: 'white' },
      ],
    })
  } finally {
    guardandoAcuseInterno.value = false
  }
}

const confirmarEntrega = async () => {
  if (guardando.value) return
  if (!validarEntrega()) {
    enfocarPrimerError()
    return
  }

  guardando.value = true
  try {
    const firmaEntrega = canvasRecepcionista.value.toDataURL()
    const firmaContador = canvasContador.value.toDataURL()
    const nombreContador =
      (contadorFijo.value
        ? documentoSeleccionado.value.contador
        : catalogoContadores.value.find((c) => c.value === contadorEntrega.value)?.label) ||
      'el contador'
    // Los datos del acuse interno se arman ahora: las firmas se leen de los lienzos antes de limpiarlos.
    const fila = documentoSeleccionado.value
    const datosAcuseInterno = {
      documentoId: fila.id,
      folio: fila.folio,
      cliente: fila.cliente,
      asunto: fila.asunto,
      periodo: fila.periodo,
      fechaRecepcion: fila.fechaRecepcion,
      contador: nombreContador,
      entregadoPor: sesionApp.nombreVisible,
      fechaEntrega: new Date(),
      firmaContadorUrl: firmaContador,
      firmaEntregaUrl: firmaEntrega,
    }

    await entregarDocumento(documentoSeleccionado.value.id, {
      contadorId: contadorEntrega.value,
      firmaEntrega,
      firmaContador,
      observaciones: observacionesEntrega.value.trim() || undefined,
    })

    mostrarDialogoEntrega.value = false
    limpiarFirmas()
    observacionesEntrega.value = ''
    limpiarErrores()
    $q.notify({
      type: 'positive',
      message: `Documento ${documentoSeleccionado.value.folio} entregado a ${nombreContador}. Estado: En Proceso.`,
      position: 'top-right',
    })
    await Promise.all([cargarPendientes(), cargarEntregados()])
    await guardarAcuseInterno(datosAcuseInterno)
  } catch (err) {
    $q.notify({
      type: 'negative',
      message: mensajeParaUsuario(err, 'No se pudo confirmar la entrega del documento'),
      position: 'top-right',
    })
  } finally {
    guardando.value = false
  }
}

// Carga inicial
const cargarCatalogo = async () => {
  cargandoCatalogo.value = true
  try {
    const respuesta = await obtenerCatalogos()
    const contadores = (respuesta.contadores || []).map((c) => ({ value: c.id, label: c.nombre }))
    catalogoContadores.value = contadores
  } catch {
    catalogoContadores.value = []
  } finally {
    cargandoCatalogo.value = false
  }
}

onMounted(() => {
  cargarCatalogo()
  cargarPendientes()
})
</script>

<style scoped lang="scss">
/* Fondo de la página con un neutro de la paleta institucional (en lugar de `bg-grey-2`) */
/* Franja de color de cada tarjeta de cifras, igual que en el dashboard de control */
.border-left-warning {
  border-left: 5px solid $warning;
}
.border-left-negative {
  border-left: 5px solid $negative;
}
.border-left-info {
  border-left: 5px solid $info;
}

/* En celular las tres cifras van en una fila, sin icono: la lista entra en la primera pantalla. */
@media (max-width: 599px) {
  .direccionamiento__cifras {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
    margin: 0 0 16px;
  }

  .direccionamiento__cifras > div {
    width: auto;
    max-width: none;
    padding: 0;
  }

  .direccionamiento__cifras .q-card {
    height: 100%;
  }

  .direccionamiento__cifras .q-card__section {
    padding: 8px 10px;
  }

  .direccionamiento__cifras .q-avatar {
    display: none;
  }

  .direccionamiento__cifras .text-h4 {
    font-size: 1.4rem;
    line-height: 1.3;
  }
}

/* Diálogos: las medidas van en clase, no en estilo en línea */
.dialogo-entrega {
  width: 700px;
  max-width: 95vw;
  max-height: 85vh;
  overscroll-behavior: contain;
}

.dialogo-detalle {
  width: 560px;
  max-width: 95vw;
  max-height: 85vh;
  display: flex;
  flex-direction: column;
  border-radius: 12px;
  background-color: var(--dg-superficie);
}

.encabezado-detalle {
  border-bottom: 1px solid var(--dg-borde);
}

.titulo-detalle {
  min-width: 0;
  overflow-wrap: anywhere;
}

.boton-cerrar-detalle {
  flex: none;
}

.cuerpo-detalle {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.acciones-detalle {
  border-top: 1px solid var(--dg-borde);
}

/* Banda del folio con la situación del documento */
.banda-detalle {
  background-color: var(--dg-fondo-seleccion);
  border: 1px solid var(--dg-acento);
  border-radius: 8px;
  gap: 8px;
}

/* Chips de la banda: envuelven en celular */
.chips-detalle {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.cifras-detalle {
  font-variant-numeric: tabular-nums;
}

.titulo-seccion-detalle {
  font-size: 0.8rem;
  font-weight: 700;
  margin-bottom: 8px;
}

.separador-detalle {
  background-color: var(--dg-borde);
}

/* Rejilla de campos: dos columnas en escritorio, una en celular */
.rejilla-detalle {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px 16px;
}

.campo-detalle {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  min-width: 0;
}

.etiqueta-detalle {
  font-size: 0.75rem;
}

.valor-detalle {
  font-weight: 600;
  overflow-wrap: anywhere;
}

/* Textos largos (observaciones): recuadro con scroll propio */
.texto-largo-detalle {
  background-color: var(--dg-fondo-panel);
  border: 1px solid var(--dg-borde);
  border-radius: 8px;
  padding: 8px 12px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  max-height: 120px;
  overflow-y: auto;
}

@media (max-width: 599px) {
  .rejilla-detalle {
    grid-template-columns: 1fr;
  }
}

/* El diálogo de confirmación no necesita ancho fijo: se ajusta a su contenido */
.dialogo-confirmacion {
  max-width: 90vw;
}

/* Banda de contexto del cliente y tipo de documento. Antes `bg-blue-1` (#e3f2fd),
   un azul de Material que no pertenece a la paleta institucional. */
.banda-info {
  background-color: var(--dg-info-fondo);
}

/* Panel donde se dibuja la firma (antes `bg-grey-1`, #fafafa, de Material).
   El borde sí se conserva: delimita el área de dibujo, no es un borde redundante. */
.panel-firma {
  background-color: $secondary-white-alternative;
}

/* Marca de firma obligatoria faltante (antes era un hex literal `#c10015`) */
.borde-error {
  border: 2px solid $negative;
}

/* Columnas que se ocultan según el ancho para que la tabla no desborde; lo que se oculta
   se ve en «Ver detalle». En móvil, folio y situación pasan a un subtítulo bajo el cliente. */
.solo-en-xs {
  display: none;
}

@media (max-width: 1599.98px) {
  :deep(.ocultar-bajo-xl) {
    display: none;
  }
}

@media (max-width: 1199.98px) {
  :deep(.ocultar-bajo-lg) {
    display: none;
  }
}

@media (max-width: 899.98px) {
  :deep(.ocultar-bajo-md) {
    display: none;
  }
}

@media (max-width: 599.98px) {
  .solo-en-xs {
    display: block;
  }
}

/* Selector del mes de entrega (aparece con el toggle «Mostrar entregados») */
.selector-mes-entrega {
  width: 224px;
}

/* Anchos de los filtros, para que no se compriman en pantallas medianas */
.filtro-cliente,
.filtro-busqueda {
  flex: 1 1 220px;
  min-width: 0;
  max-width: 100%;
}

.filtro-contador {
  flex: 0 1 220px;
  min-width: 160px;
  max-width: 100%;
}

.style-signature-canvas {
  touch-action: none;
  cursor: crosshair;
  width: 100%;
  height: 120px;
}

/* Columnas de texto largo. Sin esto la tabla medía 1355px dentro de un contenedor
   de 1124px en un monitor de 1440px y las columnas Estado y Acciones quedaban
   fuera de la pantalla: los botones de formalizar la entrega, que son el motivo de
   esta vista, había que buscarlos con barra de desplazamiento horizontal.
   El texto completo sigue disponible en el tooltip y en los diálogos. */
.celda-texto {
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.celda-cliente {
  max-width: 190px;
}

.celda-tipo {
  max-width: 180px;
}

.celda-contador {
  max-width: 125px;
}

.celda-situacion {
  max-width: 200px;
}

/* En móvil se ocultan Tipo, Prioridad y Contador: con 8 columnas la tabla medía
   1318px dentro de un contenedor de 419px. Se usa `:deep` porque las celdas las
   renderiza QTable, fuera del ámbito del template del componente.
   (Quasar no incluye un helper `hidden-xs`.) */
@media (max-width: 599.98px) {
  :deep(.ocultar-en-xs) {
    display: none;
  }

  /* Los nombres de cliente son largos y empujaban el estado y las acciones
     fuera de la pantalla. Se recortan aquí; el nombre completo sigue visible
     en el detalle del documento. */
  :deep(.celda-cliente) {
    max-width: 140px;

    @media (max-width: 359.98px) {
      max-width: 112px;
      white-space: normal;
    }
  }

  @media (max-width: 359.98px) {
    :deep(.q-table th),
    :deep(.q-table td) {
      padding-right: 10px;
      padding-left: 10px;
    }
  }

  /* Los filtros ocupan el ancho completo en vez de apiñar tres controles */
  .filtro-cliente,
  .filtro-contador,
  .filtro-busqueda,
  .selector-mes-entrega {
    min-width: 0;
    width: 100%;
  }
}
.zona-impresion {
  position: fixed;
  left: -10000px;
  top: 0;
  width: 277mm;
  background-color: #ffffff;
  color: $primary;
  font-family: 'Matter', 'Roboto', sans-serif;
}

.pagina-relacion {
  box-sizing: border-box;
  width: 100%;
  padding: 10mm 8mm;
  background-color: #ffffff;
}

.encabezado-relacion {
  background-color: $primary;
  color: #ffffff;
  padding: 7mm 6mm;
  border-radius: 4px 4px 0 0;
}

.titulo-monument {
  font-family: 'MonumentExtended', sans-serif;
  font-weight: 700;
  font-size: 18pt;
  line-height: 1.15;
  margin: 0 0 2mm 0;
  color: #ffffff;
}

.subtitulo {
  font-size: 9pt;
  margin: 0;
  color: #ffffff;
}

.fecha-emision {
  font-size: 9pt;
  margin: 4mm 0;
  color: $primary;
}

.tabla-relacion {
  width: 100%;
  border-collapse: collapse;
  font-size: 8.5pt;
}

.tabla-relacion th,
.tabla-relacion td {
  border: 0.5pt solid $secondary-white;
  padding: 2mm 2.5mm;
  text-align: left;
}

.tabla-relacion th {
  background-color: $secondary;
  color: $secondary-black;
  font-weight: 700;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
</style>
