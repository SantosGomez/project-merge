<template>
  <q-page class="q-pa-md fondo-pagina">
    <SeccionAnimada>
      <!-- Encabezado -->
      <div class="row items-center justify-between q-mb-md">
        <div class="col-12 col-sm">
          <div class="text-h5 text-weight-bold text-primary">Dashboard de Control Contable</div>
          <div class="text-subtitle2 text-grey-8">
            Documentos recibidos en el mes elegido y todo lo que sigue pendiente de meses anteriores
          </div>
        </div>
        <div class="col-12 col-sm-auto row items-center q-gutter-sm">
          <!-- El periodo manda en las tarjetas y en la tabla: al cambiarlo se recargan las dos -->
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
              <q-icon name="calendar_month" size="18px" class="text-primary" />
            </template>
            <template #selected-item="scope">
              <span class="text-weight-medium text-primary text-capitalize ellipsis">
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
                    :name="esMesActual(opt.value) ? 'today' : 'event'"
                    size="18px"
                    :class="selected ? 'text-primary' : 'text-grey-8'"
                  />
                </q-item-section>
                <q-item-section>
                  <q-item-label class="text-capitalize text-weight-medium">
                    {{ opt.label }}
                  </q-item-label>
                </q-item-section>
                <q-item-section v-if="esMesActual(opt.value)" side>
                  <q-badge color="primary" label="Actual" rounded class="badge-mes-actual" />
                </q-item-section>
                <q-item-section v-else-if="selected" side>
                  <q-icon name="check" size="16px" color="primary" />
                </q-item-section>
              </q-item>
            </template>
            <q-tooltip>Mes al que pertenecen los documentos que se muestran</q-tooltip>
          </q-select>
          <q-btn
            icon="refresh"
            flat
            label="Actualizar"
            :loading="cargando"
            @click="cargarDocumentos"
            class="boton-tonal control-touch boton-presionable"
          >
            <q-tooltip>Actualizar indicadores y lista de documentos</q-tooltip>
          </q-btn>
          <q-btn
            unelevated
            v-if="puedeRecepcionar"
            icon="add"
            color="primary"
            label="Nueva Recepción"
            :to="{ name: 'doc-recepcion' }"
            class="boton-moderno control-touch boton-presionable"
          >
            <q-tooltip>Ir al formulario de recepción de documentos</q-tooltip>
          </q-btn>
        </div>
      </div>

      <!-- Con nivel «lectura» en esta sección se consultan los documentos, sin cambiar su estado -->
      <AvisoSoloLectura
        seccion="los documentos recibidos"
        accion="cambiar su estado"
        v-if="!puedeCambiarEstado"
      />

      <!-- Tarjetas: una por estado, con cuántos documentos cargados hay en él (resumenDocumentos.js),
         sin el filtro de la tabla. Cada tarjeta es un botón: al pulsarla el selector «Estado» se
         pone en ese estado, y otra vez vuelve a «Todos». -->
      <div class="row q-col-gutter-md q-mb-lg">
        <div v-for="tarjeta in tarjetas" :key="tarjeta.estado" class="col-12 col-sm-6 col-md-3">
          <q-card
            :class="[
              'shadow-1 rounded-borders bg-white tarjeta-filtro cursor-pointer',
              tarjeta.borde,
              { 'tarjeta-activa': filtroEstado === tarjeta.estado },
            ]"
            role="button"
            tabindex="0"
            :aria-pressed="filtroEstado === tarjeta.estado"
            :aria-label="`${tarjeta.titulo}: ${resumen[tarjeta.estado]}. ${tarjeta.ayuda}`"
            @click="alternarTarjeta(tarjeta.estado)"
            @keydown.enter.prevent="alternarTarjeta(tarjeta.estado)"
            @keydown.space.prevent="alternarTarjeta(tarjeta.estado)"
          >
            <q-card-section class="row items-center justify-between no-wrap">
              <div>
                <div class="text-caption text-weight-bold text-grey-8">{{ tarjeta.titulo }}</div>
                <div class="text-h4 text-weight-bolder text-primary">
                  {{ resumen[tarjeta.estado] }}
                </div>
                <div class="text-caption text-grey-8">{{ tarjeta.pie }}</div>
              </div>
              <q-avatar
                :icon="tarjeta.icono"
                :color="tarjeta.colorIcono"
                :text-color="tarjeta.textoIcono"
                size="48px"
              />
            </q-card-section>
            <q-tooltip>{{ tarjeta.ayuda }}</q-tooltip>
          </q-card>
        </div>
      </div>

      <!-- Tabla de Control con Semáforo -->
      <q-card class="shadow-2 rounded-borders bg-white">
        <q-card-section class="row items-center justify-between q-pb-none">
          <div class="row items-center q-gutter-sm">
            <div class="text-h6 text-weight-bold text-grey-8">Documentos</div>
          </div>

          <!-- Búsqueda y Filtros -->
          <div class="barra-filtros q-mt-xs-sm q-mt-md-none">
            <q-toggle
              v-if="esContador"
              v-model="soloMisDocumentos"
              label="Mis documentos"
              color="primary"
              dense
              class="text-weight-medium text-grey-8"
            />

            <q-input
              v-model="filter"
              dense
              outlined
              aria-label="Buscar por cliente o folio"
              name="busqueda"
              autocomplete="off"
              placeholder="Buscar cliente o folio…"
              class="input-busqueda-moderno"
            >
              <template #prepend>
                <q-icon name="search" size="18px" class="text-grey-8" />
              </template>
            </q-input>

            <label for="documentos-filtro-estado" class="sr-only">Estado</label>
            <q-select
              :model-value="filtroEstado"
              for="documentos-filtro-estado"
              :options="opcionesEstado"
              emit-value
              map-options
              dense
              outlined
              options-dense
              dropdown-icon="expand_more"
              :hide-dropdown-icon="filtroEstado !== 'Todos'"
              prefix="Estado:"
              aria-label="Filtrar documentos por estado"
              name="estado"
              class="filtro-pildora selector-filtro-estado"
              :class="{ 'filtro-pildora--activo': filtroEstado !== 'Todos' }"
              popup-content-class="menu-seleccion-custom"
              transition-show="jump-down"
              transition-hide="jump-up"
              :transition-duration="180"
              @update:model-value="(v) => (filtroEstado = v ?? 'Todos')"
              @popup-show="menuEstadoAbierto = true"
              @popup-hide="menuEstadoAbierto = false"
            >
              <template #prepend>
                <q-icon name="tune" size="18px" class="text-grey-8" />
              </template>
              <template #selected-item="scope">
                <div class="row items-center no-wrap q-gutter-xs">
                  <span
                    v-if="scope.opt?.value && scope.opt.value !== 'Todos'"
                    :class="['punto-estado-sm', estiloDeEstadoDocumento(scope.opt.value).fondo]"
                  />
                  <span class="text-primary text-weight-medium ellipsis">
                    {{ scope.opt?.label ?? scope.opt }}
                  </span>
                </div>
              </template>
              <template #option="{ itemProps, opt, selected }">
                <q-item
                  v-bind="itemProps"
                  :class="['item-opcion-custom', { 'opcion-seleccionada': selected }]"
                >
                  <q-item-section avatar class="item-seccion-icono">
                    <span
                      v-if="opt.value !== 'Todos'"
                      :class="['punto-estado', estiloDeEstadoDocumento(opt.value).fondo]"
                    />
                    <q-icon v-else name="apps" size="16px" class="text-grey-8" />
                  </q-item-section>
                  <q-item-section>
                    <q-item-label class="text-weight-medium">{{ opt.label }}</q-item-label>
                  </q-item-section>
                  <q-item-section v-if="selected" side>
                    <q-icon name="check" size="16px" color="primary" />
                  </q-item-section>
                </q-item>
              </template>
              <template #append>
                <q-btn
                  v-if="filtroEstado !== 'Todos'"
                  flat
                  round
                  dense
                  icon="close"
                  aria-label="Quitar el filtro de estado"
                  class="filtro-pildora__quitar control-touch boton-presionable"
                  @click.stop.prevent="filtroEstado = 'Todos'"
                  @mousedown.stop
                  @touchstart.stop
                >
                  <q-tooltip :delay="500">Quita este filtro y muestra todos</q-tooltip>
                </q-btn>
              </template>
              <q-tooltip v-if="!menuEstadoAbierto" :delay="500"
                >Muestra solo los documentos que están en el estado elegido.</q-tooltip
              >
            </q-select>

            <label for="documentos-filtro-tipo" class="sr-only">Tipo de documento</label>
            <q-select
              :model-value="filtroTipo"
              for="documentos-filtro-tipo"
              :options="opcionesTipo"
              emit-value
              map-options
              dense
              outlined
              options-dense
              dropdown-icon="expand_more"
              :hide-dropdown-icon="filtroTipo !== null"
              prefix="Tipo:"
              aria-label="Filtrar documentos por tipo de documento"
              name="tipo"
              class="filtro-pildora selector-filtro-tipo"
              :class="{ 'filtro-pildora--activo': filtroTipo !== null }"
              popup-content-class="menu-seleccion-custom"
              transition-show="jump-down"
              transition-hide="jump-up"
              :transition-duration="180"
              @update:model-value="(v) => (filtroTipo = v ?? null)"
              @popup-show="menuTipoAbierto = true"
              @popup-hide="menuTipoAbierto = false"
            >
              <template #prepend>
                <q-icon name="description" size="18px" class="text-grey-8" />
              </template>
              <template #selected-item="scope">
                <span class="text-primary text-weight-medium ellipsis">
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
                      :name="opt.value ? 'article' : 'category'"
                      size="16px"
                      :class="selected ? 'text-primary' : 'text-grey-8'"
                    />
                  </q-item-section>
                  <q-item-section>
                    <q-item-label class="text-weight-medium ellipsis">{{ opt.label }}</q-item-label>
                  </q-item-section>
                  <q-item-section v-if="selected" side>
                    <q-icon name="check" size="16px" color="primary" />
                  </q-item-section>
                </q-item>
              </template>
              <template #append>
                <q-btn
                  v-if="filtroTipo !== null"
                  flat
                  round
                  dense
                  icon="close"
                  aria-label="Quitar el filtro de tipo"
                  class="filtro-pildora__quitar control-touch boton-presionable"
                  @click.stop.prevent="filtroTipo = null"
                  @mousedown.stop
                  @touchstart.stop
                >
                  <q-tooltip :delay="500">Quita este filtro y muestra todos</q-tooltip>
                </q-btn>
              </template>
              <q-tooltip v-if="!menuTipoAbierto" :delay="500"
                >Muestra solo los documentos del tipo elegido.</q-tooltip
              >
            </q-select>
          </div>
        </q-card-section>

        <q-card-section>
          <q-table
            :rows="filteredRows"
            :columns="columns"
            row-key="id"
            flat
            bordered
            :loading="cargando"
            loading-label="Cargando documentos…"
            :no-data-label="mensajeTablaVacia"
            :pagination="{ rowsPerPage: 6 }"
            rows-per-page-label="Documentos por página:"
            :pagination-label="etiquetaPaginacion"
            :grid="$q.screen.width < 1024"
          >
            <!-- Por debajo de 1024px la tabla no cabe (a 800px sobraban 322px con cinco columnas):
               cada documento se muestra como una tarjeta (modo grid de QTable). -->
            <template #item="props">
              <div class="col-12 q-pa-xs">
                <q-card flat bordered>
                  <q-card-section class="q-pb-xs">
                    <div class="row items-center no-wrap q-gutter-x-sm">
                      <div class="col texto-recortado text-weight-bold text-primary">
                        {{ props.row.folio }}
                      </div>
                      <q-chip
                        :class="estiloDeEstadoDocumento(props.row.estado).chip"
                        size="sm"
                        :icon="estiloDeEstadoDocumento(props.row.estado).icono"
                      >
                        {{ estiloDeEstadoDocumento(props.row.estado).etiqueta }}
                      </q-chip>
                    </div>
                    <div class="texto-recortado text-grey-8">{{ props.row.cliente }}</div>
                    <div class="texto-recortado text-caption text-grey-8">
                      {{ props.row.tipo }} ·
                      {{ formatearPeriodo(props.row.periodo, { mes: 'short' }) }} · Prioridad
                      {{ textoPrioridad(props.row.prioridad) }}
                    </div>
                    <div
                      v-if="textoDelPlazo(props.row, hoy)"
                      :class="[
                        'text-caption',
                        esVencido(props.row) ? 'text-negative text-weight-bold' : 'text-grey-8',
                      ]"
                    >
                      {{ textoDelPlazo(props.row, hoy) }}
                    </div>
                  </q-card-section>
                  <q-card-actions align="right" class="q-pt-none">
                    <q-btn
                      flat
                      round
                      dense
                      icon="visibility"
                      :aria-label="`Ver detalle del documento ${props.row.folio}`"
                      @click="verDetalles(props.row)"
                      class="accion-tonal accion-tonal--info control-touch boton-presionable"
                    >
                      <q-tooltip>Ver detalle del documento</q-tooltip>
                    </q-btn>
                    <q-btn
                      v-if="puedeCambiarDocumento(props.row)"
                      flat
                      round
                      dense
                      icon="edit"
                      :aria-label="`Cambiar estado contable de ${props.row.folio}`"
                      @click="cambiarEstado(props.row)"
                      class="accion-tonal accion-tonal--info control-touch boton-presionable"
                    >
                      <q-tooltip>Cambiar estado contable</q-tooltip>
                    </q-btn>
                  </q-card-actions>
                </q-card>
              </div>
            </template>

            <!-- Celda de Folio -->
            <template #body-cell-folio="props">
              <q-td :props="props">
                <span class="text-weight-bold text-primary">{{ props.value }}</span>
                <!-- Sin la columna Periodo (bajo 1440px), el periodo va bajo el folio -->
                <div class="lt-lg text-caption text-grey-8">
                  {{ formatearPeriodo(props.row.periodo, { mes: 'short' }) }}
                </div>
              </q-td>
            </template>

            <!-- Cliente y Tipo se recortan con puntos suspensivos; el texto completo va en el tooltip -->
            <template #body-cell-cliente="props">
              <q-td :props="props">
                {{ props.value }}
                <q-tooltip>{{ props.value }}</q-tooltip>
              </q-td>
            </template>

            <template #body-cell-tipo="props">
              <q-td :props="props">
                {{ props.value }}
                <q-tooltip>{{ props.value }}</q-tooltip>
              </q-td>
            </template>

            <!-- Celdas de Periodo y Fecha (se formatean con Intl, no en crudo) -->
            <template #body-cell-periodo="props">
              <q-td :props="props">{{ formatearPeriodo(props.value, { mes: 'short' }) }}</q-td>
            </template>

            <template #body-cell-fecha="props">
              <q-td :props="props">{{ formatearFechaHora(props.value) }}</q-td>
            </template>

            <!-- Fecha límite con lo que falta o lo que lleva de atraso; el atraso en rojo (6.41:1) -->
            <template #body-cell-limite="props">
              <q-td :props="props">
                <div>{{ formatearFecha(props.value?.slice(0, 10)) }}</div>
                <div
                  v-if="textoDelPlazo(props.row, hoy)"
                  :class="[
                    'text-caption',
                    esVencido(props.row) ? 'text-negative text-weight-bold' : 'text-grey-8',
                  ]"
                >
                  {{ textoDelPlazo(props.row, hoy) }}
                </div>
              </q-td>
            </template>

            <!-- Prioridad como texto: el color por prioridad vive en otras dos vistas y no se copia aquí -->
            <template #body-cell-prioridad="props">
              <q-td :props="props">{{ textoPrioridad(props.value) }}</q-td>
            </template>

            <!-- Celda de Semáforo / Estado -->
            <template #body-cell-estado="props">
              <q-td :props="props">
                <q-chip
                  :class="estiloDeEstadoDocumento(props.value).chip"
                  size="sm"
                  :icon="estiloDeEstadoDocumento(props.value).icono"
                >
                  {{ estiloDeEstadoDocumento(props.value).etiqueta }}
                </q-chip>
              </q-td>
            </template>

            <!-- Celda de Acciones -->
            <template #body-cell-acciones="props">
              <q-td :props="props" class="text-center">
                <q-btn
                  flat
                  round
                  dense
                  icon="visibility"
                  :aria-label="`Ver detalle del documento ${props.row.folio}`"
                  @click="verDetalles(props.row)"
                  class="accion-tonal accion-tonal--info control-touch boton-presionable"
                >
                  <q-tooltip>Ver detalle del documento</q-tooltip>
                </q-btn>
                <q-btn
                  v-if="puedeCambiarDocumento(props.row)"
                  flat
                  round
                  dense
                  icon="edit"
                  :aria-label="`Cambiar estado contable de ${props.row.folio}`"
                  @click="cambiarEstado(props.row)"
                  class="accion-tonal accion-tonal--info control-touch boton-presionable"
                >
                  <q-tooltip>Cambiar estado contable</q-tooltip>
                </q-btn>
              </q-td>
            </template>
          </q-table>
        </q-card-section>
      </q-card>

      <!-- Modal Ver Detalle de Documento -->
      <q-dialog
        v-model="mostrarDetalle"
        transition-show="dialogo-entra"
        transition-hide="dialogo-sale"
        :transition-duration="220"
        aria-label="Detalle del documento"
      >
        <q-card class="dialogo-doc">
          <q-card-section class="cabecera-doc row items-center no-wrap">
            <q-avatar size="40px" class="bg-dg-fondo-seleccion text-dg-acento q-mr-sm">
              <q-icon name="description" size="24px" aria-hidden="true" />
            </q-avatar>
            <div class="col titulo-doc text-h6 text-weight-bold text-dg-texto">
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
              class="control-touch boton-presionable boton-cerrar-doc"
            >
              <q-tooltip>Cerrar detalle del documento</q-tooltip>
            </q-btn>
          </q-card-section>
          <q-card-section v-if="docSeleccionado" class="cuerpo-doc q-pt-md">
            <div class="row items-center justify-between banda-doc q-pa-sm q-mb-md">
              <div>
                <div class="text-caption text-dg-texto-tenue">Folio</div>
                <strong class="text-h6 text-dg-acento cifras-doc">{{
                  docSeleccionado.folio
                }}</strong>
              </div>
              <div class="chips-doc">
                <q-chip
                  :class="estiloDeEstadoDocumento(docSeleccionado.estado).chip"
                  size="sm"
                  class="q-ma-none"
                >
                  {{ estiloDeEstadoDocumento(docSeleccionado.estado).etiqueta }}
                </q-chip>
                <q-chip
                  v-if="docSeleccionado.fechaEntregaCliente"
                  size="sm"
                  icon="how_to_reg"
                  class="chip-doc chip-doc--entregado q-ma-none"
                >
                  Entregado al cliente el
                  {{ formatearFechaHora(docSeleccionado.fechaEntregaCliente) }}
                </q-chip>
              </div>
            </div>

            <div class="titulo-seccion-doc text-dg-texto-tenue">Documento</div>
            <div class="rejilla-doc q-mb-md">
              <div class="campo-doc">
                <q-icon name="business" size="20px" class="text-dg-acento" aria-hidden="true" />
                <div class="col">
                  <div class="etiqueta-doc text-dg-texto-tenue">Cliente</div>
                  <div class="valor-doc text-dg-texto">{{ docSeleccionado.cliente }}</div>
                </div>
              </div>
              <div class="campo-doc">
                <q-icon name="article" size="20px" class="text-dg-acento" aria-hidden="true" />
                <div class="col">
                  <div class="etiqueta-doc text-dg-texto-tenue">Tipo</div>
                  <div class="valor-doc text-dg-texto">{{ docSeleccionado.tipo }}</div>
                </div>
              </div>
              <div class="campo-doc">
                <q-icon name="event" size="20px" class="text-dg-acento" aria-hidden="true" />
                <div class="col">
                  <div class="etiqueta-doc text-dg-texto-tenue">Periodo</div>
                  <div class="valor-doc text-dg-texto">
                    {{ formatearPeriodo(docSeleccionado.periodo, { mes: 'short' }) }}
                  </div>
                </div>
              </div>
              <div class="campo-doc">
                <q-icon name="flag" size="20px" class="text-dg-acento" aria-hidden="true" />
                <div class="col">
                  <div class="etiqueta-doc text-dg-texto-tenue">Prioridad</div>
                  <div class="valor-doc text-dg-texto">
                    <q-chip
                      :class="estiloDePrioridadDocumento(docSeleccionado.prioridad).chip"
                      size="sm"
                      class="q-ma-none"
                    >
                      {{ textoPrioridad(docSeleccionado.prioridad) }}
                    </q-chip>
                  </div>
                </div>
              </div>
              <div class="campo-doc">
                <q-icon name="schedule" size="20px" class="text-dg-acento" aria-hidden="true" />
                <div class="col">
                  <div class="etiqueta-doc text-dg-texto-tenue">Fecha límite</div>
                  <div class="valor-doc text-dg-texto">
                    {{ formatearFecha(docSeleccionado.fechaLimite?.slice(0, 10)) }}
                    <span
                      v-if="textoDelPlazo(docSeleccionado, hoy)"
                      :class="
                        esVencido(docSeleccionado)
                          ? 'text-dg-error text-weight-bold'
                          : 'text-dg-texto-tenue'
                      "
                    >
                      ({{ textoDelPlazo(docSeleccionado, hoy) }})
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <q-separator class="separador-doc q-mb-md" />
            <div class="titulo-seccion-doc text-dg-texto-tenue">Recepción</div>
            <div class="rejilla-doc q-mb-md">
              <div class="campo-doc">
                <q-icon
                  name="move_to_inbox"
                  size="20px"
                  class="text-dg-acento"
                  aria-hidden="true"
                />
                <div class="col">
                  <div class="etiqueta-doc text-dg-texto-tenue">Fecha de recepción</div>
                  <div class="valor-doc text-dg-texto cifras-doc">
                    {{ formatearFechaHora(docSeleccionado.fechaRecepcion) }}
                  </div>
                </div>
              </div>
            </div>

            <template v-if="docSeleccionado.fechaEntregaCliente">
              <q-separator class="separador-doc q-mb-md" />
              <div class="titulo-seccion-doc text-dg-texto-tenue">Entrega al cliente</div>
              <div class="rejilla-doc q-mb-md">
                <div class="campo-doc">
                  <q-icon name="how_to_reg" size="20px" class="text-dg-acento" aria-hidden="true" />
                  <div class="col">
                    <div class="etiqueta-doc text-dg-texto-tenue">Entregado el</div>
                    <div class="valor-doc text-dg-texto cifras-doc">
                      {{ formatearFechaHora(docSeleccionado.fechaEntregaCliente) }}
                    </div>
                  </div>
                </div>
                <div class="campo-doc">
                  <q-icon name="person_pin" size="20px" class="text-dg-acento" aria-hidden="true" />
                  <div class="col">
                    <div class="etiqueta-doc text-dg-texto-tenue">Recogió</div>
                    <div class="valor-doc text-dg-texto">
                      {{ docSeleccionado.recibeCliente || '—' }}
                    </div>
                  </div>
                </div>
                <div class="campo-doc">
                  <q-icon name="person" size="20px" class="text-dg-acento" aria-hidden="true" />
                  <div class="col">
                    <div class="etiqueta-doc text-dg-texto-tenue">Entregó</div>
                    <div class="valor-doc text-dg-texto">
                      {{ docSeleccionado.entregadoClientePor || '—' }}
                    </div>
                  </div>
                </div>
              </div>
            </template>

            <!-- Explica por qué no hay botón de cambio: la entrega firmada es en Direccionamiento -->
            <div
              v-if="puedeCambiarEstado && docSeleccionado.estado === 'RECEPCIONADO'"
              class="text-caption text-dg-texto-tenue q-mb-md"
            >
              Pasa a «En proceso» cuando se entrega a un contador en Direccionamiento.
            </div>

            <div class="campo-doc">
              <q-icon name="notes" size="20px" class="text-dg-acento" aria-hidden="true" />
              <div class="col">
                <div class="etiqueta-doc text-dg-texto-tenue">Observaciones</div>
                <div class="texto-largo-doc text-dg-texto">
                  {{ docSeleccionado.observaciones || 'Sin observaciones registradas.' }}
                </div>
              </div>
            </div>
          </q-card-section>
          <q-card-actions align="right" class="acciones-doc q-pr-md q-py-sm">
            <q-btn
              flat
              label="Cerrar"
              v-close-popup
              class="boton-tonal control-touch boton-presionable"
            />
            <q-btn
              unelevated
              v-if="puedeCambiarDocumento(docSeleccionado)"
              label="Cambiar estado"
              color="primary"
              @click="cambiarEstado(docSeleccionado)"
              class="boton-moderno control-touch boton-presionable"
            />
          </q-card-actions>
        </q-card>
      </q-dialog>

      <!-- Modal Cambiar Estado: guarda en la base y deja la fila en el historial -->
      <q-dialog
        v-model="mostrarCambioEstado"
        transition-show="dialogo-entra"
        transition-hide="dialogo-sale"
        :transition-duration="220"
        aria-label="Cambiar el estado del documento"
      >
        <q-card class="dialogo-detalle">
          <q-card-section class="bg-primary text-white row items-center">
            <div class="text-h6">Cambiar estado</div>
            <q-space />
            <q-btn
              icon="close"
              flat
              round
              dense
              aria-label="Cerrar sin cambiar el estado"
              :disable="guardandoEstado"
              v-close-popup
              class="control-touch boton-presionable"
            >
              <q-tooltip>Cerrar sin cambiar el estado</q-tooltip>
            </q-btn>
          </q-card-section>
          <q-card-section v-if="docCambio" class="q-gutter-y-md">
            <div>
              <strong>Folio:</strong> {{ docCambio.folio }} ·
              <strong>Estado actual:</strong>
              {{ estiloDeEstadoDocumento(docCambio.estado).etiqueta }}
            </div>
            <q-select
              v-model="estadoNuevo"
              :options="opcionesEstadoNuevo"
              emit-value
              map-options
              outlined
              dense
              dropdown-icon="expand_more"
              label="Nuevo estado *"
              aria-label="Elegir el nuevo estado del documento"
              name="estado-nuevo"
              class="selector-moderno"
              popup-content-class="menu-seleccion-custom"
              transition-show="jump-down"
              transition-hide="jump-up"
            >
              <template #prepend>
                <q-icon name="sync_alt" size="18px" class="text-primary" />
              </template>
              <template #selected-item="scope">
                <div class="row items-center no-wrap q-gutter-xs">
                  <span
                    v-if="scope.opt?.value"
                    :class="['punto-estado-sm', estiloDeEstadoDocumento(scope.opt.value).fondo]"
                  />
                  <span class="text-primary text-weight-medium">
                    {{ scope.opt?.label ?? scope.opt }}
                  </span>
                </div>
              </template>
              <template #option="{ itemProps, opt, selected }">
                <q-item
                  v-bind="itemProps"
                  :class="['item-opcion-custom', { 'opcion-seleccionada': selected }]"
                >
                  <q-item-section avatar class="item-seccion-icono">
                    <span :class="['punto-estado', estiloDeEstadoDocumento(opt.value).fondo]" />
                  </q-item-section>
                  <q-item-section>
                    <q-item-label class="text-weight-medium">{{ opt.label }}</q-item-label>
                  </q-item-section>
                  <q-item-section v-if="selected" side>
                    <q-icon name="check" size="16px" color="primary" />
                  </q-item-section>
                </q-item>
              </template>
            </q-select>
            <q-input
              v-model="comentarioEstado"
              type="textarea"
              autogrow
              outlined
              label="Comentario (opcional)"
              name="comentario-estado"
              hint="Queda guardado en el historial del documento"
            />
          </q-card-section>
          <q-card-actions align="right">
            <q-btn
              flat
              label="Cancelar"
              :disable="guardandoEstado"
              v-close-popup
              class="boton-tonal control-touch boton-presionable"
            />
            <q-btn
              unelevated
              label="Guardar estado"
              color="primary"
              :loading="guardandoEstado"
              :disable="!estadoNuevo"
              @click="guardarEstado"
              class="boton-moderno control-touch boton-presionable"
            />
          </q-card-actions>
        </q-card>
      </q-dialog>
    </SeccionAnimada>
  </q-page>
</template>

<script setup>
import SeccionAnimada from '@/modulos/documentos/components/SeccionAnimada.vue'
import AvisoSoloLectura from '@/components/AvisoSoloLectura.vue'
import { useSessionStore } from '@/stores/session.js'
import { nivelEn } from '@/utils/permisos.js'
import { ref, computed, watch, onMounted } from 'vue'
import { useQuasar } from 'quasar'
import {
  formatearFecha,
  formatearPeriodo,
  periodoDe,
  ultimosPeriodos,
} from '@/modulos/documentos/composables/fechas'
import { obtenerDocumentos, cambiarEstadoDocumento } from '@/modulos/documentos/servicios/api.js'
import { mensajeParaUsuario } from '@/modulos/documentos/servicios/cliente.js'
import { useSesion } from '@/modulos/documentos/composables/sesion.js'
import { estadosPermitidos } from '../logica/estadosDocumento.js'
import { estiloDeEstadoDocumento } from '@/modulos/documentos/composables/estadoDocumentoVista.js'
import { estiloDePrioridadDocumento } from '@/modulos/documentos/composables/prioridadVista.js'
import {
  contarPorEstado,
  esVencido as esDocumentoVencido,
  textoDelPlazo,
} from '@/modulos/documentos/composables/resumenDocumentos.js'

const $q = useQuasar()

// Cada persona ve solo los botones que su nivel en cada sección le permite, con los mismos
// permisos que la guardia y el menú. El servidor vuelve a comprobarlo en cada petición.
const sesion = useSesion()
const sesionApp = useSessionStore()
const puedeRecepcionar = computed(() => nivelEn(sesionApp, 'documentos', 'recepcion') === 'edicion')
const puedeCambiarEstado = computed(
  () => nivelEn(sesionApp, 'documentos', 'dashboard') === 'edicion',
)
// El filtro «Mis documentos» es de quien tiene rol Contador en Documentos, sin depender de sus permisos (65e).
const esContador = computed(() => sesionApp.rolDocumentos === 'Contador')
const soloMisDocumentos = ref(false)

// Además del rol, el documento: solo lo cambia su contador asignado o un
// administrador, y solo por los caminos permitidos (la regla es la del servidor).
const usuarioSesion = computed(() => sesion.usuario.value)
const puedeCambiarDocumento = (row) =>
  puedeCambiarEstado.value && estadosPermitidos(row, usuarioSesion.value).length > 0
const filter = ref('')
// Un solo filtro de estado: lo comparten el selector «Estado» y las tarjetas.
const filtroEstado = ref('Todos')
const filtroTipo = ref(null)
// Menús de los filtros abiertos: mientras uno está abierto no se muestra su tooltip.
const menuEstadoAbierto = ref(false)
const menuTipoAbierto = ref(false)
const mostrarDetalle = ref(false)
const docSeleccionado = ref(null)

// Formato de fecha con Intl, para no depender de un formato escrito a mano.
// Los datos se guardan en ISO 8601 (así los entregará el backend).
// ⚠️ Zona horaria, dos trampas distintas:
//   · `2026-10-08T10:15:00` (con hora y sin offset) se interpreta como HORA LOCAL.
//   · `2026-10-01` (solo fecha) se interpreta como UTC, y en México (UTC-6)
//     retrocede al día y al mes anteriores. Por eso el periodo se ancla a mediodía.
// Los formateadores se crean una sola vez, no en cada render.
// El formateo del periodo y de la fecha lo pone el módulo compartido
// (`@/composables/fechas`), que ya vive en `formatearPeriodo` y `formatearFecha`.
const LOCALE = 'es-MX'
const fmtFechaHora = new Intl.DateTimeFormat(LOCALE, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})
const fmtMesAnio = new Intl.DateTimeFormat(LOCALE, { month: 'long', year: 'numeric' })

const formatearFechaHora = (valor) => (valor ? fmtFechaHora.format(new Date(valor)) : '—')
const anclaMesLocal = (periodo) => new Date(`${periodo}-01T12:00:00`)
const formatearMesAnio = (valor) => (valor ? fmtMesAnio.format(anclaMesLocal(valor)) : '—')

// El color, la etiqueta y el icono de cada estado los pone `estadoDocumentoVista.js`.
// Filtro de estado: los seis valores del ENUM `documentos.estado`, con su etiqueta.
const opcionesEstado = [
  { label: 'Todos', value: 'Todos' },
  ...[
    'RECEPCIONADO',
    'EN_PROCESO',
    'PENDIENTE_CLIENTE',
    'COMPLETADO',
    'ENTREGADO_CLIENTE',
    'CANCELADO',
  ].map((estado) => ({
    label: estiloDeEstadoDocumento(estado).etiqueta,
    value: estado,
  })),
]

const opcionesTipo = computed(() => [
  { label: 'Todos los tipos', value: null },
  ...[...new Set(rows.value.map((r) => r.tipo).filter(Boolean))]
    .sort()
    .map((tipo) => ({ label: tipo, value: tipo })),
])
const columns = [
  { name: 'folio', label: 'Folio', field: 'folio', align: 'left', sortable: true },
  {
    name: 'cliente',
    label: 'Cliente',
    field: 'cliente',
    align: 'left',
    sortable: true,
    classes: 'celda-texto celda-cliente',
  },
  // Medido el 2026-11-04 con Fecha límite y Prioridad: a 1440px sobraban 98px
  // (Fecha Recepción pasa a verse solo desde 1920px) y a 1024px otros 98px
  // (Periodo se oculta y va bajo el folio). Todo sigue en el detalle.
  {
    name: 'tipo',
    label: 'Tipo Documento',
    field: 'tipo',
    align: 'left',
    classes: 'celda-texto celda-tipo ocultar-bajo-lg',
    headerClasses: 'ocultar-bajo-lg',
  },
  {
    name: 'periodo',
    label: 'Periodo',
    field: 'periodo',
    align: 'center',
    sortable: true,
    classes: 'ocultar-bajo-lg',
    headerClasses: 'ocultar-bajo-lg',
  },
  {
    name: 'fecha',
    label: 'Fecha Recepción',
    field: 'fechaRecepcion',
    align: 'center',
    classes: 'ocultar-bajo-xl',
    headerClasses: 'ocultar-bajo-xl',
  },
  { name: 'limite', label: 'Fecha límite', field: 'fechaLimite', align: 'left', sortable: true },
  {
    name: 'prioridad',
    label: 'Prioridad',
    field: 'prioridad',
    align: 'left',
    classes: 'ocultar-bajo-lg',
    headerClasses: 'ocultar-bajo-lg',
  },
  { name: 'estado', label: 'Estado', field: 'estado', align: 'center', sortable: true },
  { name: 'acciones', label: 'Acciones', field: 'acciones', align: 'center' },
]

// Mes de recepción elegido (por omisión, el mes en curso); el parámetro sigue llamándose `periodo` en la API
const periodo = ref(periodoDe(new Date()))
const opcionesPeriodo = ultimosPeriodos(new Date(), 12)
const rows = ref([])
const cargando = ref(false)
const error = ref(null)

// El día de referencia se fija al cargar: así la tarjeta, la fila y el texto
// del plazo usan el mismo «hoy» aunque la página quede abierta pasada la medianoche.
const hoy = ref(new Date())
const esMesActual = (val) => val === periodoDe(hoy.value)

// Las tarjetas cuentan todos los documentos cargados, no solo los filtrados
const resumen = computed(() => contarPorEstado(rows.value))

// Tarjeta resaltada: la del estado elegido en el selector («Todos» y «Cancelado» no tienen)
const alternarTarjeta = (estado) => {
  filtroEstado.value = filtroEstado.value === estado ? 'Todos' : estado
}

const tarjetas = computed(() => {
  const mes = formatearMesAnio(periodo.value)
  return [
    {
      estado: 'RECEPCIONADO',
      pie: `Recibidos en ${mes} y pendientes anteriores`,
      borde: 'border-left-info',
      icono: 'move_to_inbox',
      colorIcono: 'info',
    },
    {
      estado: 'EN_PROCESO',
      pie: 'Ya los atiende el contador',
      borde: 'border-left-info',
      icono: 'find_in_page',
      colorIcono: 'info',
    },
    {
      estado: 'PENDIENTE_CLIENTE',
      pie: 'Esperan algo del cliente',
      borde: 'border-left-warning',
      icono: 'schedule',
      colorIcono: 'warning',
      // El amarillo es claro: el icono va en azul marino para que contraste
      textoIcono: 'primary',
    },
    {
      estado: 'COMPLETADO',
      pie: `Recibidos en ${mes} y terminados`,
      borde: 'border-left-positive',
      icono: 'check_circle',
      colorIcono: 'positive',
    },
  ]
    .map((t) => {
      const titulo = estiloDeEstadoDocumento(t.estado).etiqueta
      return {
        textoIcono: 'white',
        ...t,
        titulo,
        ayuda: `Mostrar solo los documentos en estado «${titulo}»`,
      }
    })
    .map((t) =>
      // «Completado» no es el final: el trabajo sigue en recepción hasta que el cliente lo recoge.
      t.estado === 'COMPLETADO'
        ? { ...t, ayuda: `${t.ayuda}. Terminado: está en recepción, por entregar al cliente` }
        : t,
    )
})
const esVencido = (row) => esDocumentoVencido(row, hoy.value)

// «URGENTE» → «Urgente»: solo el texto; el color por prioridad no se repite aquí
const textoPrioridad = (prioridad) =>
  prioridad ? prioridad.charAt(0) + prioridad.slice(1).toLowerCase() : '—'

const filteredRows = computed(() => {
  const q = filter.value.toLowerCase().trim()
  return rows.value.filter((r) => {
    const coincideTipo = !filtroTipo.value || r.tipo === filtroTipo.value
    const coincideTexto =
      !q || r.folio.toLowerCase().includes(q) || r.cliente.toLowerCase().includes(q)
    const coincideEstado = filtroEstado.value === 'Todos' || r.estado === filtroEstado.value
    return coincideEstado && coincideTipo && coincideTexto
  })
})

const verDetalles = (row) => {
  docSeleccionado.value = row
  mostrarDetalle.value = true
}

// Cambio de estado: el diálogo ofrece los otros cuatro estados (el actual no,
// porque el servidor lo rechazaría) y un comentario opcional para el historial.
const mostrarCambioEstado = ref(false)
const docCambio = ref(null)
const estadoNuevo = ref(null)
const comentarioEstado = ref('')
const guardandoEstado = ref(false)

const opcionesEstadoNuevo = computed(() =>
  estadosPermitidos(docCambio.value, usuarioSesion.value).map((estado) => ({
    label: estiloDeEstadoDocumento(estado).etiqueta,
    value: estado,
  })),
)

const cambiarEstado = (row) => {
  docCambio.value = row
  estadoNuevo.value = null
  comentarioEstado.value = ''
  mostrarDetalle.value = false
  mostrarCambioEstado.value = true
}

const guardarEstado = async () => {
  // Bandera de reentrada: un doble clic no debe dejar dos filas en el historial
  if (guardandoEstado.value || !estadoNuevo.value) return
  guardandoEstado.value = true
  try {
    await cambiarEstadoDocumento(docCambio.value.id, {
      estado: estadoNuevo.value,
      comentario: comentarioEstado.value.trim() || undefined,
    })
    mostrarCambioEstado.value = false
    $q.notify({
      type: 'positive',
      message: `El documento ${docCambio.value.folio} quedó como «${estiloDeEstadoDocumento(estadoNuevo.value).etiqueta}».`,
      position: 'top-right',
    })
    // Se recarga del servidor: tabla y tarjetas muestran lo que quedó guardado
    await cargarDocumentos()
  } catch (err) {
    $q.notify({
      type: 'negative',
      message: mensajeParaUsuario(err, 'No se pudo cambiar el estado del documento'),
      position: 'top-right',
    })
  } finally {
    guardandoEstado.value = false
  }
}

// Pie de la tabla en español: sin esta prop Quasar pinta «1–6 of 19»
const etiquetaPaginacion = (inicio, fin, total) => `${inicio}–${fin} de ${total}`

// Con el filtrado en un computed la tabla no sabe si hay búsqueda activa:
// el mensaje de tabla vacía se calcula aquí (ver AGENTS.md).
const mensajeTablaVacia = computed(() => {
  if (error.value) return error.value
  if (filter.value.trim() || filtroEstado.value !== 'Todos' || filtroTipo.value) {
    return 'No hay documentos que coincidan con la búsqueda o el filtro'
  }
  return `No hay documentos recibidos en ${formatearMesAnio(periodo.value)} ni pendientes de meses anteriores`
})

// Cargar los documentos del periodo desde el servidor
const cargarDocumentos = async () => {
  cargando.value = true
  error.value = null
  try {
    const respuesta = await obtenerDocumentos(periodo.value, {
      misDocumentos: soloMisDocumentos.value,
    })
    hoy.value = new Date()
    rows.value = respuesta.documentos || []
  } catch (err) {
    rows.value = []
    error.value = mensajeParaUsuario(err, 'No se pudieron cargar los documentos')
    $q.notify({
      type: 'negative',
      message: error.value,
      position: 'top-right',
    })
  } finally {
    cargando.value = false
  }
}

onMounted(cargarDocumentos)
watch([periodo, soloMisDocumentos], cargarDocumentos)
</script>

<style scoped lang="scss">
/* Fondo de la página con un neutro de la paleta institucional (en lugar de `bg-grey-2`) */
/* Franja de color que identifica cada indicador del dashboard.
   Antes usaba hexadecimales literales: dos de ellos ni siquiera coincidían con
   la paleta (`primary` era #1976d2 en vez de $primary y `warning` #ffb300). */
.border-left-primary {
  border-left: 5px solid $primary;
}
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

/* Tarjetas que filtran: la pulsada lleva un borde completo, y el foco por
   teclado su propio anillo (la regla global de app.scss solo cubre botones e items). */
.tarjeta-filtro:focus-visible {
  outline: 2px solid $primary;
  outline-offset: 2px;
}
.tarjeta-activa {
  box-shadow: 0 0 0 2px $primary;
}

/* Selectores y campos modernos: definidos una sola vez en
   Frontend/src/css/app.scss (`.selector-moderno`,
   `.input-busqueda-moderno`, `.barra-filtros`). Aquí solo se
   respetan los anchos de cada filtro de esta vista. */

/* Ancho y comportamiento de selectores y filtros */
.selector-periodo {
  width: 224px;
}

.selector-filtro-estado {
  width: 195px;
}

.selector-filtro-tipo {
  width: 225px;
}

.input-busqueda-moderno {
  width: 220px;
}

@media (max-width: 599.98px) {
  .selector-periodo,
  .selector-filtro-estado,
  .selector-filtro-tipo,
  .input-busqueda-moderno {
    width: 100% !important;
  }
}

/* Diálogo de detalle: las medidas van en clase, no en estilo en línea */
.dialogo-detalle {
  width: 500px;
  max-width: 90vw;
  max-height: 85vh;
  overscroll-behavior: contain;
}

/* Detalle del documento: mismo estilo que el de Direccionamiento */
.dialogo-doc {
  width: 560px;
  max-width: 95vw;
  max-height: 85vh;
  display: flex;
  flex-direction: column;
  border-radius: 12px;
  background-color: var(--dg-superficie);
}

.cabecera-doc {
  border-bottom: 1px solid var(--dg-borde);
}

.titulo-doc {
  min-width: 0;
  overflow-wrap: anywhere;
}

.boton-cerrar-doc {
  flex: none;
}

.cuerpo-doc {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.acciones-doc {
  border-top: 1px solid var(--dg-borde);
}

.banda-doc {
  background-color: var(--dg-fondo-seleccion);
  border: 1px solid var(--dg-acento);
  border-radius: 8px;
  gap: 8px;
}

.chips-doc {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.cifras-doc {
  font-variant-numeric: tabular-nums;
}

.titulo-seccion-doc {
  font-size: 0.8rem;
  font-weight: 700;
  margin-bottom: 8px;
}

.separador-doc {
  background-color: var(--dg-borde);
}

.rejilla-doc {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px 16px;
}

.campo-doc {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  min-width: 0;
}

.etiqueta-doc {
  font-size: 0.75rem;
}

.valor-doc {
  font-weight: 600;
  overflow-wrap: anywhere;
}

/* Textos largos (observaciones): recuadro con scroll propio */
.texto-largo-doc {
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
  .rejilla-doc {
    grid-template-columns: 1fr;
  }
}

/* Cliente y Tipo son texto largo: se recortan con puntos suspensivos sobre el
   `q-td` (funciona con `table-layout: auto`) y el texto completo va en el tooltip.
   Se usa `:deep` porque las celdas las renderiza QTable, fuera del ámbito del
   template del componente. */
:deep(.celda-texto) {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
:deep(.celda-cliente) {
  max-width: 180px;
}
:deep(.celda-tipo) {
  max-width: 180px;
}

/* Por debajo de 1440px se ocultan Tipo, Periodo y Prioridad, y por debajo de
   1920px la Fecha Recepción, para que Acciones no quede fuera de la vista.
   Por debajo de 1024px la tabla pasa a tarjetas (`grid`). */
@media (max-width: 1919.98px) {
  :deep(.ocultar-bajo-xl) {
    display: none;
  }
}
@media (max-width: 1439.98px) {
  :deep(.ocultar-bajo-lg) {
    display: none;
  }
  /* A 1024px aún sobraban 5px: el cliente se recorta un poco más (el nombre va en el tooltip) */
  :deep(.celda-cliente) {
    max-width: 160px;
  }
}

/* En las tarjetas de móvil: recorte en una línea. `min-width: 0` deja encoger
   al hijo flex, que si no se niega y empuja el chip fuera de la tarjeta. */
.texto-recortado {
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
</style>
