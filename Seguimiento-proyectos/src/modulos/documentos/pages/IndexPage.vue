<template>
  <q-page class="q-pa-md fondo-pagina">
    <SeccionAnimada>
      <div class="row justify-center">
        <div class="col-12 col-md-10 col-lg-8">
          <!-- Encabezado de la Vista -->
          <q-card class="q-mb-md bg-white shadow-1 rounded-borders">
            <q-card-section class="row items-center q-col-gutter-sm q-pb-none">
              <div class="col-12 col-sm">
                <div class="text-h5 text-weight-bold text-primary">Recepción de documentos</div>
                <div class="text-subtitle2 text-grey-8">
                  Registra lo que entrega el cliente y genera su acuse firmado.
                </div>
                <!-- El folio lo asigna el servidor al guardar (T26). Antes esta vista
                   inventaba uno con números aleatorios y mostraba un folio que
                   nunca existió: `DCA-2026-9817` con el folio real `DCA-2026-10003`.
                   El texto del comentario no repite el nombre de la función que
                   sortea, para que el `git grep` de ese nombre siga dando vacío. -->
                <div class="text-caption text-grey-8">El folio se asigna al registrar.</div>
              </div>
              <!-- El acuse ya no se pierde al cerrarlo: se puede volver a abrir hasta el siguiente registro -->
              <div v-if="acuseData.folio" class="col-12 col-sm-auto">
                <q-btn
                  flat
                  no-caps
                  icon="receipt_long"
                  color="primary"
                  :label="`Ver último acuse (${acuseData.folio})`"
                  class="control-touch boton-presionable full-width"
                  @click="mostrarAcuse = true"
                >
                  <q-tooltip>Volver a abrir el acuse de la última recepción registrada</q-tooltip>
                </q-btn>
              </div>
            </q-card-section>
            <q-separator class="q-mt-md" />
          </q-card>

          <!-- Con nivel «lectura» en recepción el formulario se ve, pero no se puede registrar -->
          <AvisoSoloLectura
            seccion="el formulario de recepción"
            accion="registrar documentos"
            v-if="soloLectura"
          />

          <!-- Banner de bloqueo si falta catálogo obligatorio -->
          <q-banner
            v-if="catalogoFaltante"
            class="bg-negative text-white q-mb-md"
            icon="warning"
            dense
          >
            {{ mensajeBloqueo }}. El formulario está deshabilitado hasta que se complete el
            catálogo.
          </q-banner>

          <!-- Archivos que no llegaron a la carpeta del cliente: sigue visible al cerrar el acuse -->
          <q-banner
            v-if="archivosPendientes.length && !mostrarAcuse"
            class="aviso-pendientes q-mb-md"
            rounded
          >
            <template #avatar>
              <q-icon name="cloud_off" />
            </template>
            {{ textoArchivosPendientes(archivosPendientes) }} El documento sí quedó registrado.
            <template #action>
              <q-btn
                flat
                no-caps
                icon="refresh"
                label="Reintentar"
                :loading="reintentando"
                :disable="subiendoArchivos"
                @click="reintentarPendientes"
                class="control-touch boton-presionable"
              >
                <q-tooltip
                  >Volver a intentar guardar estos archivos en la carpeta del cliente</q-tooltip
                >
              </q-btn>
            </template>
          </q-banner>

          <!-- Formulario Principal -->
          <q-card class="shadow-2 bg-white rounded-borders">
            <q-card-section>
              <q-form ref="formulario" @submit="onSubmit" class="q-gutter-y-md">
                <!-- Sección 1: Datos de la Entidad -->
                <!-- Autollenar va junto al título de la sección 1: es lo primero que
                   se decide (cliente frecuente) y al pie del formulario no se veía. -->
                <div class="row items-center q-col-gutter-sm q-mb-md">
                  <div class="col-12 col-sm text-h6 text-weight-bold text-grey-8 row items-center">
                    <q-icon name="business" class="q-mr-xs text-primary" size="20px" />
                    1. Cliente y empresa que recibe
                  </div>
                  <div class="col-12 col-sm-auto">
                    <q-btn
                      label="Autollenar"
                      color="primary"
                      outline
                      no-caps
                      icon="replay"
                      class="control-touch full-width boton-presionable"
                      :disable="!clientesFrecuentes.length || formularioBloqueado"
                      @click="mostrarAutollenado = true"
                    >
                      <q-tooltip>{{
                        clientesFrecuentes.length
                          ? 'Repetir la última recepción de un cliente'
                          : 'Se activa cuando haya clientes con recepciones registradas'
                      }}</q-tooltip>
                    </q-btn>
                  </div>
                </div>

                <div class="row q-col-gutter-md">
                  <div class="col-12 col-sm-6">
                    <q-select
                      v-model="form.empresaDca"
                      :options="opcionesEmpresasDca"
                      label="Empresa del grupo que recibe *"
                      name="empresaDca"
                      autocomplete="off"
                      outlined
                      dense
                      options-dense
                      dropdown-icon="expand_more"
                      popup-content-class="menu-seleccion-custom"
                      transition-show="jump-down"
                      transition-hide="jump-up"
                      class="selector-moderno"
                      :disable="formularioBloqueado"
                      :rules="[(val) => !!val || 'Elige la empresa que recibe']"
                    >
                      <template #prepend>
                        <q-icon name="account_balance" color="primary" />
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
                              name="corporate_fare"
                              size="18px"
                              :class="selected ? 'text-primary' : 'text-grey-8'"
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
                  </div>

                  <div v-if="opcionesGrupos.length" class="col-12">
                    <q-select
                      v-model="form.grupoId"
                      :options="opcionesGrupos"
                      emit-value
                      map-options
                      clearable
                      label="Grupo de clientes (opcional)"
                      name="grupo"
                      outlined
                      dense
                      options-dense
                      dropdown-icon="expand_more"
                      popup-content-class="menu-seleccion-custom"
                      transition-show="jump-down"
                      transition-hide="jump-up"
                      class="selector-moderno"
                      :disable="formularioBloqueado"
                      hint="Elige un grupo cuando el patrón entrega los documentos de varias empresas juntas"
                    >
                      <template #prepend>
                        <q-icon name="groups" color="primary" />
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
                              name="groups"
                              size="18px"
                              :class="selected ? 'text-primary' : 'text-grey-8'"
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
                    <q-tooltip anchor="top middle" self="bottom middle">
                      Los grupos se arman en Ajustes → Clientes → Grupos
                    </q-tooltip>
                  </div>

                  <div v-if="form.grupoId" class="col-12">
                    <div class="text-caption text-dg-texto-tenue q-mb-xs">¿Cómo se registra?</div>
                    <q-option-group
                      v-model="form.modoGrupo"
                      type="radio"
                      color="primary"
                      :disable="formularioBloqueado"
                      :options="[
                        { value: 'EMPRESAS', label: 'Un folio por empresa del grupo' },
                        { value: 'GRUPO', label: 'Un solo folio para todo el grupo' },
                      ]"
                    />
                    <div class="text-caption text-dg-texto-tenue q-mt-xs">
                      {{
                        form.modoGrupo === 'EMPRESAS'
                          ? 'Se crea un documento y un folio por cada empresa marcada, con los mismos datos, firmas y archivos. Cada empresa lo ve en su contador y en su carpeta.'
                          : 'Se crea un solo documento a nombre de la empresa principal que elijas; el acuse dice el nombre del grupo.'
                      }}
                    </div>
                  </div>

                  <div v-if="usaVariasEmpresas" class="col-12">
                    <div class="text-caption text-dg-texto-tenue q-mb-xs">
                      Empresas que reciben folio *
                    </div>
                    <q-option-group
                      v-model="form.clientesGrupo"
                      type="checkbox"
                      color="primary"
                      :disable="formularioBloqueado"
                      :options="
                        opcionesEmpresasDelGrupo.map((o) => ({ value: o.value, label: o.label }))
                      "
                    />
                    <div
                      v-if="submitted && !form.clientesGrupo.length"
                      class="text-negative text-caption q-mt-xs"
                      role="alert"
                    >
                      Marca al menos una empresa del grupo
                    </div>
                  </div>

                  <div v-if="!usaVariasEmpresas" class="col-12 col-sm-6">
                    <!--
                    El cliente se elige en un modal con búsqueda y cuadrícula
                    (`SelectorClienteDialogo`). El campo es de solo lectura:
                    clic, Enter o Espacio lo abren.
                  -->
                    <q-input
                      :model-value="etiquetaCliente"
                      :label="form.grupoId ? 'Empresa principal del grupo *' : 'Cliente *'"
                      name="cliente"
                      placeholder="Haz clic para buscar y elegir"
                      outlined
                      dense
                      readonly
                      ref="campoCliente"
                      class="campo-cliente selector-moderno"
                      lazy-rules="ondemand"
                      :disable="formularioBloqueado"
                      :rules="[(val) => !!val || 'Elige un cliente']"
                      @click="abrirSelectorCliente"
                      @keydown.enter.prevent="abrirSelectorCliente"
                      @keydown.space.prevent="abrirSelectorCliente"
                    >
                      <template #prepend>
                        <q-icon name="person" color="primary" />
                      </template>
                      <template #append>
                        <q-btn
                          icon="search"
                          flat
                          round
                          dense
                          color="primary"
                          aria-label="Buscar y elegir cliente"
                          :disable="formularioBloqueado"
                          @click.stop="abrirSelectorCliente"
                          class="control-touch boton-presionable"
                        >
                          <q-tooltip>Buscar y elegir cliente</q-tooltip>
                        </q-btn>
                      </template>
                    </q-input>
                    <SelectorClienteDialogo
                      v-model="mostrarSelectorCliente"
                      :clientes="opcionesClientesElegibles"
                      :seleccionado="form.cliente"
                      @elegir="elegirCliente"
                    />
                  </div>
                </div>
                <!-- Fuera del bloque del cliente: con «un folio por empresa» ese bloque se oculta. -->
                <AutollenadoDialogo
                  v-model="mostrarAutollenado"
                  :clientes="opcionesClientesFrecuentes"
                  :ultimas="ultimasRecepciones"
                  @confirmar="onAutollenadoConfirmar"
                />

                <!-- Sección 2: Clasificación Contable -->
                <div class="text-h6 text-weight-bold text-grey-8 row items-center q-pt-sm">
                  <q-icon name="folder" class="q-mr-xs text-primary" size="20px" />
                  2. Clasificación y periodo
                </div>

                <div class="row q-col-gutter-md">
                  <div class="col-12 col-sm-6">
                    <q-input
                      v-model="form.asunto"
                      label="Asunto del documento *"
                      name="asunto"
                      autocomplete="off"
                      outlined
                      dense
                      :disable="formularioBloqueado"
                      :rules="[(val) => !!val || 'Escribe el asunto']"
                    />
                  </div>
                  <div class="col-12 col-sm-6">
                    <q-select
                      v-model="form.departamento"
                      :options="opcionesDepartamentos"
                      label="Departamento *"
                      name="departamento"
                      autocomplete="off"
                      outlined
                      dense
                      options-dense
                      dropdown-icon="expand_more"
                      popup-content-class="menu-seleccion-custom"
                      transition-show="jump-down"
                      transition-hide="jump-up"
                      class="selector-moderno"
                      :disable="formularioBloqueado"
                      :rules="[(val) => !!val || 'Elige el departamento']"
                    >
                      <template #prepend>
                        <q-icon name="account_tree" color="primary" size="18px" />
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
                              name="folder"
                              size="18px"
                              :class="selected ? 'text-primary' : 'text-grey-8'"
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
                  </div>
                </div>

                <div class="row q-col-gutter-md">
                  <!-- Selector de Tipo con ellipsis y tooltip -->
                  <div class="col-12 col-sm">
                    <!-- El tipo se elige en un modal con búsqueda y tarjetas, igual que el cliente. -->
                    <q-input
                      :model-value="textoTiposElegidos"
                      label="Tipos de documento *"
                      name="tipoDocumento"
                      placeholder="Haz clic para buscar y elegir uno o más"
                      outlined
                      dense
                      readonly
                      ref="campoTipo"
                      class="campo-cliente selector-moderno"
                      lazy-rules="ondemand"
                      :disable="formularioBloqueado"
                      :rules="[(val) => !!val || 'Elige al menos un tipo de documento']"
                      @click="abrirSelectorTipo"
                      @keydown.enter.prevent="abrirSelectorTipo"
                      @keydown.space.prevent="abrirSelectorTipo"
                    >
                      <template #prepend>
                        <q-icon name="article" color="primary" />
                      </template>
                      <template #append>
                        <q-btn
                          icon="search"
                          flat
                          round
                          dense
                          color="primary"
                          aria-label="Buscar y elegir tipos de documento"
                          :disable="formularioBloqueado"
                          @click.stop="abrirSelectorTipo"
                          class="control-touch boton-presionable"
                        >
                          <q-tooltip>Buscar y elegir tipos de documento</q-tooltip>
                        </q-btn>
                      </template>
                    </q-input>
                    <SelectorTipoDocumentoDialogo
                      v-model="mostrarSelectorTipo"
                      :tipos="catalogos.tiposDocumento"
                      :seleccionados="form.tiposDocumento"
                      @alternar="alternarTipo"
                    />
                  </div>

                  <div class="col-12 col-sm-6">
                    <q-input
                      v-model="form.periodo"
                      mask="####-##"
                      label="Periodo (AAAA-MM) *"
                      name="periodo"
                      autocomplete="off"
                      outlined
                      dense
                      :disable="formularioBloqueado"
                      :rules="[
                        (val) => !!val || 'Escribe el periodo',
                        (val) =>
                          /^\d{4}-(0[1-9]|1[0-2])$/.test(val) ||
                          'El periodo va como AAAA-MM, por ejemplo 2026-11',
                      ]"
                    >
                      <template #prepend>
                        <q-icon name="calendar_month" color="primary" />
                      </template>
                    </q-input>
                  </div>
                </div>

                <!-- Sección 3: Vía de Entrega y Prioridad -->
                <div class="text-h6 text-weight-bold text-grey-8 row items-center q-pt-sm">
                  <q-icon name="assignment_late" class="q-mr-xs text-primary" size="20px" />
                  3. Prioridad y entrega
                </div>

                <div class="row q-col-gutter-md">
                  <div class="col-12 col-sm-6 col-md-4">
                    <q-select
                      v-model="form.prioridad"
                      :options="opcionesPrioridades"
                      emit-value
                      map-options
                      label="Prioridad *"
                      name="prioridad"
                      autocomplete="off"
                      outlined
                      dense
                      options-dense
                      dropdown-icon="expand_more"
                      popup-content-class="menu-seleccion-custom"
                      transition-show="jump-down"
                      transition-hide="jump-up"
                      class="selector-moderno"
                      :disable="formularioBloqueado"
                    >
                      <template #prepend>
                        <q-icon name="flag" color="primary" size="18px" />
                      </template>
                      <!-- La muestra de color es una señal redundante: el nivel sigue
                         escrito, así que el color nunca es el único canal. -->
                      <template #selected-item="scope">
                        <span class="row items-center no-wrap">
                          <span
                            class="punto-estado-sm"
                            :class="getPrioridadFondo(scope.opt?.value ?? scope.opt)"
                            aria-hidden="true"
                          />
                          <span class="text-weight-medium text-primary ellipsis">
                            {{ scope.opt?.label ?? scope.opt }}
                          </span>
                        </span>
                      </template>
                      <template #option="{ itemProps, opt, selected }">
                        <q-item
                          v-bind="itemProps"
                          :class="['item-opcion-custom', { 'opcion-seleccionada': selected }]"
                        >
                          <q-item-section avatar class="item-seccion-icono">
                            <span
                              class="punto-estado"
                              :class="getPrioridadFondo(opt?.value ?? opt)"
                              aria-hidden="true"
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
                  </div>
                  <div class="col-12 col-sm-6 col-md-4">
                    <q-input
                      :model-value="formatearFecha(form.fechaLimiteSla)"
                      label="Fecha límite de atención"
                      name="fechaLimiteSla"
                      autocomplete="off"
                      outlined
                      dense
                      readonly
                      hint="Se calcula con la prioridad"
                    />
                  </div>
                  <div class="col-12 col-sm-6 col-md-4">
                    <q-select
                      v-model="form.contadorAsignado"
                      :options="opcionesContadores"
                      emit-value
                      map-options
                      :label="contadorObligatorio ? 'Contador asignado *' : 'Contador asignado'"
                      :hint="
                        usaVariasEmpresas
                          ? 'Cada empresa usa su contador habitual; este solo cubre a las que no tienen'
                          : undefined
                      "
                      name="contadorAsignado"
                      autocomplete="off"
                      outlined
                      dense
                      options-dense
                      use-input
                      dropdown-icon="expand_more"
                      popup-content-class="menu-seleccion-custom"
                      transition-show="jump-down"
                      transition-hide="jump-up"
                      class="selector-moderno"
                      :disable="formularioBloqueado || opcionesContadores.length === 0"
                      :rules="[
                        (val) => !contadorObligatorio || !!val || 'Elige el contador asignado',
                      ]"
                    >
                      <template #prepend>
                        <q-icon name="person_search" color="primary" size="18px" />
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
                              :class="selected ? 'text-primary' : 'text-grey-8'"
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
                  </div>
                </div>

                <div class="row q-col-gutter-md">
                  <div class="col-12 col-sm-6">
                    <q-select
                      v-model="form.viaEntrega"
                      :options="['Digital', 'Físico', 'Correo Electrónico']"
                      label="Vía de entrega *"
                      name="viaEntrega"
                      autocomplete="off"
                      outlined
                      dense
                      options-dense
                      dropdown-icon="expand_more"
                      popup-content-class="menu-seleccion-custom"
                      transition-show="jump-down"
                      transition-hide="jump-up"
                      class="selector-moderno"
                      :disable="formularioBloqueado"
                    >
                      <template #prepend>
                        <q-icon name="local_shipping" color="primary" size="18px" />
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
                              name="send"
                              size="18px"
                              :class="selected ? 'text-primary' : 'text-grey-8'"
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
                  </div>
                  <div class="col-12 col-sm-6">
                    <q-input
                      v-model.number="form.numCarpetas"
                      type="number"
                      min="1"
                      max="999"
                      :label="
                        form.viaEntrega === 'Físico'
                          ? 'Carpetas que se dejan *'
                          : 'Carpetas que se dejan'
                      "
                      name="numCarpetas"
                      autocomplete="off"
                      outlined
                      dense
                      :disable="formularioBloqueado"
                      :rules="[
                        (val) => {
                          const vacio = val === null || val === undefined || val === ''
                          if (vacio) {
                            return (
                              form.viaEntrega !== 'Físico' || 'Escribe cuántas carpetas se dejan'
                            )
                          }
                          return (
                            (Number.isInteger(Number(val)) &&
                              Number(val) >= 1 &&
                              Number(val) <= 999) ||
                            'Las carpetas van como número entero, de 1 a 999'
                          )
                        },
                      ]"
                    >
                      <template #prepend>
                        <q-icon name="folder_copy" color="primary" size="18px" />
                      </template>
                    </q-input>
                  </div>
                  <div class="col-12 col-sm-6">
                    <q-toggle
                      v-model="form.notificarCorreo"
                      label="Avisar al cliente por correo (recepción, trabajo listo y entrega)"
                      name="notificarCorreo"
                      color="primary"
                      :disable="formularioBloqueado"
                    >
                      <q-tooltip>
                        Envía un correo automático al cliente al recibir, completar y entregar su
                        documentación
                      </q-tooltip>
                    </q-toggle>
                    <div
                      v-if="form.notificarCorreo && clienteSeleccionadoSinCorreo"
                      class="text-caption text-dg-advertencia q-mt-xs"
                      role="status"
                    >
                      Este cliente no tiene correo registrado: no recibirá avisos. Agrégalo en
                      Ajustes → Clientes.
                    </div>
                  </div>
                </div>

                <!-- Archivos y firmas... -->
                <div class="text-h6 text-weight-bold text-grey-8 row items-center q-pt-sm">
                  <q-icon name="draw" class="q-mr-xs text-primary" size="20px" />
                  4. Archivos, observaciones y firmas
                </div>

                <div class="q-my-sm">
                  <q-file
                    v-model="form.archivos"
                    label="Elige o arrastra los archivos"
                    name="archivos"
                    autocomplete="off"
                    outlined
                    multiple
                    use-chips
                    append
                    bottom-slots
                    accept=".pdf, .xml, .zip, .jpg, .jpeg, .png"
                    @update:model-value="validarTamañoArchivos"
                    :disable="formularioBloqueado"
                  >
                    <template #prepend>
                      <q-icon name="attach_file" color="primary" />
                    </template>
                    <template #hint> PDF, XML, ZIP, JPG o PNG. Máximo 25 MB por archivo. </template>
                  </q-file>
                </div>

                <q-input
                  v-model="form.observaciones"
                  type="textarea"
                  rows="2"
                  label="Observaciones"
                  name="observaciones"
                  autocomplete="off"
                  outlined
                  dense
                  class="q-mb-md"
                  :disable="formularioBloqueado"
                />

                <!-- Las firmas van al final: el cliente firma cuando la entrega ya está
                   completa (archivos y observaciones incluidos). -->
                <div class="row q-col-gutter-md">
                  <div class="col-12 col-sm-6">
                    <q-card
                      ref="tarjetaFirmaCliente"
                      flat
                      bordered
                      :class="[
                        'q-pa-sm style-firma-fondo',
                        { 'border-negative': firmaClienteVacia && submitted },
                      ]"
                    >
                      <div class="row items-center justify-between q-mb-xs">
                        <div
                          class="text-caption text-weight-bold"
                          :class="[
                            firmaClienteVacia && submitted ? 'text-negative' : 'text-grey-8',
                          ]"
                        >
                          Firma de quien entrega (cliente) *
                        </div>
                        <q-btn
                          flat
                          dense
                          class="control-touch boton-presionable boton-borrar-firma"
                          color="dg-texto-tenue"
                          icon="restart_alt"
                          label="Borrar firma"
                          no-caps
                          @click="limpiarFirmaCliente"
                          :disable="formularioBloqueado"
                        >
                          <q-tooltip>Borrar la firma del cliente</q-tooltip>
                        </q-btn>
                      </div>
                      <canvas
                        ref="canvasCliente"
                        class="bg-white rounded-borders style-signature-canvas"
                        role="img"
                        aria-label="Firma del cliente, zona para dibujar con el dedo o el ratón"
                        @pointerdown="startDrawingCliente"
                        @pointermove="drawCliente"
                        @pointerup="stopDrawingCliente"
                        @pointercancel="stopDrawingCliente"
                        :style="{
                          pointerEvents: formularioBloqueado ? 'none' : 'auto',
                          opacity: formularioBloqueado ? 0.5 : 1,
                        }"
                      ></canvas>
                      <div class="text-caption text-grey-8 text-center q-mt-xs">
                        <q-icon name="gesture" /> Dibuja la firma con el dedo o el ratón
                      </div>
                    </q-card>
                  </div>
                  <div class="col-12 col-sm-6">
                    <q-card
                      ref="tarjetaFirmaRecepcion"
                      flat
                      bordered
                      :class="[
                        'q-pa-sm style-firma-fondo',
                        { 'border-negative': firmaRecepcionVacia && submitted },
                      ]"
                    >
                      <div class="row items-center justify-between q-mb-xs">
                        <div
                          class="text-caption text-weight-bold"
                          :class="[
                            firmaRecepcionVacia && submitted ? 'text-negative' : 'text-grey-8',
                          ]"
                        >
                          Firma de quien recibe (Delgrow) *
                        </div>
                        <q-btn
                          flat
                          dense
                          class="control-touch boton-presionable boton-borrar-firma"
                          color="dg-texto-tenue"
                          icon="restart_alt"
                          label="Borrar firma"
                          no-caps
                          @click="limpiarFirmaRecepcion"
                          :disable="formularioBloqueado"
                        >
                          <q-tooltip>Borrar la firma de quien recibe</q-tooltip>
                        </q-btn>
                      </div>
                      <canvas
                        ref="canvasRecepcion"
                        class="bg-white rounded-borders style-signature-canvas"
                        role="img"
                        aria-label="Firma del usuario recepcionista, zona para dibujar con el dedo o el ratón"
                        @pointerdown="startDrawingRecepcion"
                        @pointermove="drawRecepcion"
                        @pointerup="stopDrawingRecepcion"
                        @pointercancel="stopDrawingRecepcion"
                        :style="{
                          pointerEvents: formularioBloqueado ? 'none' : 'auto',
                          opacity: formularioBloqueado ? 0.5 : 1,
                        }"
                      ></canvas>
                      <div class="text-caption text-grey-8 text-center q-mt-xs">
                        <q-icon name="gesture" /> Dibuja la firma con el dedo o el ratón
                      </div>
                    </q-card>
                  </div>
                </div>

                <div class="row justify-end q-gutter-sm">
                  <q-btn
                    label="Limpiar"
                    no-caps
                    flat
                    @click="limpiarFormulario"
                    :disable="formularioBloqueado || guardando"
                    class="boton-tonal control-touch boton-presionable"
                  >
                    <q-tooltip>Vaciar el formulario para empezar otra recepción</q-tooltip>
                  </q-btn>
                  <q-btn
                    unelevated
                    type="submit"
                    label="Registrar y generar acuse"
                    no-caps
                    color="primary"
                    icon-right="receipt_long"
                    class="boton-moderno q-px-md control-touch boton-presionable"
                    :disable="formularioBloqueado"
                    :loading="guardando"
                  >
                    <template #loading>
                      <q-spinner size="18px" class="q-mr-sm" />
                      {{ textoProgreso }}
                    </template>
                    <q-tooltip>Registrar la entrega y generar el acuse de recepción</q-tooltip>
                  </q-btn>
                </div>
                <div v-if="guardando" class="sr-only" aria-live="polite">{{ textoProgreso }}</div>
              </q-form>
            </q-card-section>
          </q-card>

          <!-- Modal Acuse -->
          <q-dialog
            v-model="mostrarAcuse"
            transition-show="dialogo-entra"
            transition-hide="dialogo-sale"
            :transition-duration="220"
            aria-label="Acuse digital de recepción"
            persistent
            @show="guardarAcuseEnCarpeta"
            @hide="alCerrarAcuse"
          >
            <q-card class="dialogo-acuse">
              <q-card-section class="encabezado-acuse row items-center no-wrap">
                <q-avatar size="40px" class="bg-dg-fondo-seleccion text-dg-acento q-mr-sm">
                  <q-icon name="verified" size="24px" aria-hidden="true" />
                </q-avatar>
                <div class="col">
                  <div class="text-h6 text-weight-bold text-dg-texto">Acuse de recepción</div>
                  <div class="text-caption text-dg-texto-tenue">
                    Grupo Delgrow — Recepción de Documentación
                  </div>
                  <div aria-live="polite" class="q-mt-xs">
                    <q-chip
                      v-if="subiendoArchivos"
                      dense
                      class="chip-guardado bg-dg-fondo-seleccion text-dg-texto"
                      aria-label="Guardando los archivos y el acuse en la carpeta del cliente…"
                    >
                      <q-spinner color="dg-acento" size="14px" class="q-mr-xs" />
                      Guardando…
                      <q-tooltip
                        >Guardando los archivos y el acuse en la carpeta del cliente…</q-tooltip
                      >
                    </q-chip>
                    <q-chip
                      v-else-if="archivosGuardados"
                      dense
                      class="chip-guardado bg-dg-exito-fondo text-dg-exito"
                      aria-label="Los archivos y el acuse quedaron guardados en la carpeta del cliente."
                    >
                      <q-icon name="check_circle" size="16px" class="q-mr-xs" aria-hidden="true" />
                      Guardado en la carpeta del cliente
                      <q-tooltip
                        >Los archivos y el acuse quedaron guardados en la carpeta del
                        cliente.</q-tooltip
                      >
                    </q-chip>
                  </div>
                </div>
                <q-btn
                  icon="close"
                  flat
                  round
                  dense
                  color="dg-texto-tenue"
                  aria-label="Cerrar acuse de recepción"
                  v-close-popup
                  class="control-touch boton-presionable"
                >
                  <q-tooltip>Cerrar acuse de recepción</q-tooltip>
                </q-btn>
              </q-card-section>

              <q-card-section class="cuerpo-acuse q-pt-md">
                <q-banner
                  v-if="!subiendoArchivos && !archivosGuardados && archivosPendientes.length"
                  class="bg-dg-importante-fondo text-dg-importante-texto q-mb-md"
                  rounded
                  role="alert"
                >
                  <template #avatar>
                    <q-icon name="cloud_off" aria-hidden="true" />
                  </template>
                  {{ textoArchivosPendientes(archivosPendientes) }} El documento sí quedó
                  registrado.
                  <template #action>
                    <q-btn
                      flat
                      no-caps
                      icon="refresh"
                      label="Reintentar"
                      :loading="reintentando"
                      @click="reintentarPendientes"
                      class="control-touch boton-presionable"
                    >
                      <q-tooltip
                        >Volver a intentar guardar estos archivos en la carpeta del
                        cliente</q-tooltip
                      >
                    </q-btn>
                  </template>
                </q-banner>

                <div
                  class="row justify-between items-center q-mb-md banda-acuse q-pa-sm rounded-borders"
                >
                  <div>
                    <span class="text-caption text-dg-texto-tenue">Folio</span><br />
                    <strong class="text-h6 text-dg-acento cifras-acuse">{{
                      acuseData.folios.length > 1
                        ? `${acuseData.folios.length} folios`
                        : acuseData.folio
                    }}</strong>
                  </div>
                  <div class="text-right">
                    <span class="text-caption text-dg-texto-tenue">Fecha y hora</span><br />
                    <strong class="text-dg-texto cifras-acuse">{{
                      formatearFechaHora(acuseData.fechaRecepcion)
                    }}</strong>
                  </div>
                </div>

                <div class="titulo-seccion-acuse text-dg-texto-tenue">Documento</div>
                <div class="rejilla-acuse q-mb-md">
                  <div class="campo-acuse">
                    <q-icon name="subject" size="20px" class="text-dg-acento" aria-hidden="true" />
                    <div class="col">
                      <div class="etiqueta-acuse text-dg-texto-tenue">Asunto</div>
                      <div class="valor-acuse text-dg-texto">{{ acuseData.asunto }}</div>
                    </div>
                  </div>
                  <div class="campo-acuse">
                    <q-icon name="article" size="20px" class="text-dg-acento" aria-hidden="true" />
                    <div class="col">
                      <div class="etiqueta-acuse text-dg-texto-tenue">Tipos de documento</div>
                      <div class="valor-acuse text-dg-texto">
                        {{ (acuseData.tiposDocumento || []).join(', ') }}
                      </div>
                    </div>
                  </div>
                  <div class="campo-acuse">
                    <q-icon name="event" size="20px" class="text-dg-acento" aria-hidden="true" />
                    <div class="col">
                      <div class="etiqueta-acuse text-dg-texto-tenue">Periodo</div>
                      <div class="valor-acuse text-dg-texto">{{ acuseData.periodo }}</div>
                    </div>
                  </div>
                  <div class="campo-acuse">
                    <q-icon
                      name="apartment"
                      size="20px"
                      class="text-dg-acento"
                      aria-hidden="true"
                    />
                    <div class="col">
                      <div class="etiqueta-acuse text-dg-texto-tenue">Departamento</div>
                      <div class="valor-acuse text-dg-texto">{{ acuseData.departamento }}</div>
                    </div>
                  </div>
                  <div class="campo-acuse">
                    <q-icon name="flag" size="20px" class="text-dg-acento" aria-hidden="true" />
                    <div class="col">
                      <div class="etiqueta-acuse text-dg-texto-tenue">Prioridad</div>
                      <div class="valor-acuse text-dg-texto">
                        <q-chip
                          :class="estiloDePrioridadDocumento(acuseData.prioridad).chip"
                          size="sm"
                          class="q-ma-none"
                          >{{ etiquetaDePrioridad(acuseData.prioridad) }}</q-chip
                        >
                      </div>
                    </div>
                  </div>
                  <div class="campo-acuse">
                    <q-icon
                      name="attach_file"
                      size="20px"
                      class="text-dg-acento"
                      aria-hidden="true"
                    />
                    <div class="col">
                      <div class="etiqueta-acuse text-dg-texto-tenue">Archivos</div>
                      <div class="valor-acuse text-dg-texto">
                        {{ acuseData.archivos + ' archivo(s)' }}
                      </div>
                    </div>
                  </div>
                  <div class="campo-acuse">
                    <q-icon name="schedule" size="20px" class="text-dg-acento" aria-hidden="true" />
                    <div class="col">
                      <div class="etiqueta-acuse text-dg-texto-tenue">Fecha límite de atención</div>
                      <div class="valor-acuse text-dg-texto cifras-acuse">
                        {{ formatearFecha(acuseData.fechaLimite) }}
                      </div>
                    </div>
                  </div>
                </div>

                <q-separator color="dg-borde" class="q-mb-md" />

                <div class="titulo-seccion-acuse text-dg-texto-tenue">Entrega</div>
                <div class="rejilla-acuse">
                  <div class="campo-acuse">
                    <q-icon name="person" size="20px" class="text-dg-acento" aria-hidden="true" />
                    <div class="col">
                      <div class="etiqueta-acuse text-dg-texto-tenue">
                        {{ acuseData.grupo ? 'Grupo' : 'Cliente' }}
                      </div>
                      <div class="valor-acuse text-dg-texto">
                        {{ acuseData.grupo || acuseData.cliente }}
                      </div>
                    </div>
                  </div>
                  <div v-if="acuseData.grupo && acuseData.folios.length <= 1" class="campo-acuse">
                    <q-icon name="star" size="20px" class="text-dg-acento" aria-hidden="true" />
                    <div class="col">
                      <div class="etiqueta-acuse text-dg-texto-tenue">Empresa principal</div>
                      <div class="valor-acuse text-dg-texto">{{ acuseData.cliente }}</div>
                    </div>
                  </div>
                  <div v-if="acuseData.folios.length > 1" class="campo-acuse">
                    <q-icon name="tag" size="20px" class="text-dg-acento" aria-hidden="true" />
                    <div class="col">
                      <div class="etiqueta-acuse text-dg-texto-tenue">Folio de cada empresa</div>
                      <div
                        v-for="f in acuseData.folios"
                        :key="f.folio"
                        class="valor-acuse text-dg-texto"
                      >
                        {{ f.folio }} — {{ f.cliente }}
                      </div>
                    </div>
                  </div>
                  <div class="campo-acuse">
                    <q-icon name="business" size="20px" class="text-dg-acento" aria-hidden="true" />
                    <div class="col">
                      <div class="etiqueta-acuse text-dg-texto-tenue">Empresa</div>
                      <div class="valor-acuse text-dg-texto">{{ acuseData.empresa }}</div>
                    </div>
                  </div>
                  <div class="campo-acuse">
                    <q-icon
                      name="local_shipping"
                      size="20px"
                      class="text-dg-acento"
                      aria-hidden="true"
                    />
                    <div class="col">
                      <div class="etiqueta-acuse text-dg-texto-tenue">Vía de entrega</div>
                      <div class="valor-acuse text-dg-texto">{{ acuseData.viaEntrega }}</div>
                    </div>
                  </div>
                  <div v-if="acuseData.numCarpetas" class="campo-acuse">
                    <q-icon
                      name="folder_copy"
                      size="20px"
                      class="text-dg-acento"
                      aria-hidden="true"
                    />
                    <div class="col">
                      <div class="etiqueta-acuse text-dg-texto-tenue">Carpetas que se dejan</div>
                      <div class="valor-acuse text-dg-texto">{{ acuseData.numCarpetas }}</div>
                    </div>
                  </div>
                  <div v-if="acuseData.observaciones" class="campo-acuse campo-acuse--ancho">
                    <q-icon name="notes" size="20px" class="text-dg-acento" aria-hidden="true" />
                    <div class="col">
                      <div class="etiqueta-acuse text-dg-texto-tenue">Observaciones</div>
                      <div class="valor-acuse valor-acuse--lineas text-dg-texto">
                        {{ acuseData.observaciones }}
                      </div>
                    </div>
                  </div>
                </div>

                <q-separator color="dg-borde" class="q-my-md" />

                <!-- Sección de Firmas Estampadas en el Acuse -->
                <div class="titulo-seccion-acuse text-dg-texto-tenue">Firmas de conformidad</div>
                <div class="row q-col-gutter-sm q-mt-xs">
                  <div class="col-6 text-center">
                    <div class="borde-firma q-pa-xs">
                      <img
                        v-if="acuseData.firmaClienteUrl"
                        :src="acuseData.firmaClienteUrl"
                        alt="Firma del cliente registrada"
                        width="240"
                        height="60"
                        class="firma-imagen"
                      />
                      <div v-else class="sin-firma">Sin firma dibujada</div>
                    </div>
                    <div class="text-caption text-weight-bold q-mt-xs text-dg-texto">Entregó</div>
                    <div class="pie-firma text-dg-texto-tenue">
                      {{ acuseData.grupo || acuseData.cliente || 'Cliente' }}
                    </div>
                  </div>

                  <div class="col-6 text-center">
                    <div class="borde-firma q-pa-xs">
                      <img
                        v-if="acuseData.firmaRecepcionUrl"
                        :src="acuseData.firmaRecepcionUrl"
                        alt="Firma del usuario recepcionista registrada"
                        width="240"
                        height="60"
                        class="firma-imagen"
                      />
                      <div v-else class="sin-firma">Sin firma dibujada</div>
                    </div>
                    <div class="text-caption text-weight-bold q-mt-xs text-dg-texto">Recibió</div>
                    <div class="pie-firma text-dg-texto-tenue">
                      {{ acuseData.empresa || 'Recepción Delgrow' }}
                    </div>
                  </div>
                </div>

                <div class="q-mt-md nota-acuse row no-wrap items-start text-dg-texto-tenue">
                  <q-icon name="info" size="18px" class="q-mr-xs" aria-hidden="true" />
                  <span
                    >Este acuse confirma que el Grupo Delgrow recibió la documentación para su
                    revisión contable.</span
                  >
                </div>
              </q-card-section>

              <q-card-actions align="right" class="acciones-acuse q-pr-md q-py-sm">
                <q-btn
                  flat
                  no-caps
                  label="Cerrar"
                  v-close-popup
                  class="boton-tonal control-touch boton-presionable"
                />
                <AcuseImprimir ref="acuseComp" :acuse-data="acuseData" />
              </q-card-actions>
            </q-card>
          </q-dialog>
        </div>
      </div>
    </SeccionAnimada>
  </q-page>
</template>

<script setup>
import SeccionAnimada from '@/modulos/documentos/components/SeccionAnimada.vue'
import AvisoSoloLectura from '@/components/AvisoSoloLectura.vue'
import { useSessionStore } from '@/stores/session.js'
import { nivelEn } from '@/utils/permisos.js'
import { ref, reactive, onMounted, onBeforeUnmount, computed, watch, nextTick } from 'vue'
import { crearLienzoFirma, tintaDePaleta } from '@/modulos/documentos/composables/lienzoFirma.js'
import { useQuasar } from 'quasar'
import {
  obtenerCatalogos,
  crearDocumento,
  subirArchivo,
  subirAcuse,
  obtenerClientesFrecuentes,
} from '@/modulos/documentos/servicios/api.js'
import { periodoDe, formatearFecha } from '@/modulos/documentos/composables/fechas.js'
import { plazoDeEntrega } from '@/modulos/documentos/composables/plazoEntrega.js'
import { etiquetaDePrioridad } from '@/modulos/documentos/composables/etiquetaPrioridad.js'
import { opcionesDeClientes } from '@/modulos/documentos/composables/clientesVista.js'
import {
  subirEnOrden,
  textoArchivosPendientes,
} from '@/modulos/documentos/composables/subidaArchivos.js'
import {
  aplicarUltimaRecepcion,
  contadorPropuesto,
} from '@/modulos/documentos/composables/autollenado.js'
import { esErrorHTTP, detallesDeError } from '@/modulos/documentos/servicios/cliente.js'
import { estiloDePrioridadDocumento } from '@/modulos/documentos/composables/prioridadVista.js'
import AcuseImprimir from '@/modulos/documentos/components/AcuseImprimir.vue'
import SelectorClienteDialogo from '@/modulos/documentos/components/SelectorClienteDialogo.vue'
import SelectorTipoDocumentoDialogo from '@/modulos/documentos/components/SelectorTipoDocumentoDialogo.vue'
import AutollenadoDialogo from '@/modulos/documentos/components/AutollenadoDialogo.vue'

const $q = useQuasar()
const submitted = ref(false)

// Catálogos desde la base de datos
const catalogos = reactive({
  empresas: [],
  tiposDocumento: [],
  departamentos: [],
  contadores: [],
  clientes: [],
  grupos: [],
})

// Estado de bloqueo del formulario: falta un catálogo obligatorio o la persona solo tiene lectura (65c)
const catalogoFaltante = ref(false)
const mensajeBloqueo = ref('')
const sesionApp = useSessionStore()
const soloLectura = computed(() => nivelEn(sesionApp, 'documentos', 'recepcion') !== 'edicion')
const formularioBloqueado = computed(() => catalogoFaltante.value || soloLectura.value)

// Envío en curso. Sin esta bandera el botón se apagaba pero no la función: dos
// clics seguidos llegaban al servidor y quedaban dos documentos con folios distintos.
const guardando = ref(false)
// Avance del registro: con un grupo y «un folio por empresa» se crean varios documentos seguidos.
const progresoRegistro = reactive({ actual: 0, total: 0 })
const textoProgreso = computed(() =>
  progresoRegistro.total > 1
    ? `Registrando ${progresoRegistro.actual} de ${progresoRegistro.total}…`
    : 'Registrando…',
)
// Tarjetas de firma: si falta una al registrar, la vista se desplaza hasta ella.
const formulario = ref(null)
const tarjetaFirmaCliente = ref(null)
const tarjetaFirmaRecepcion = ref(null)

// Opciones para q-select (mapeadas desde catalogos)
const opcionesEmpresasDca = computed(() => catalogos.empresas.map((e) => e.nombre))
// Clientes: el valor es el id y la etiqueta «0001 · Razón social». Se eligen en
// el modal `SelectorClienteDialogo`; el formulario guarda solo el id.
const opcionesClientes = computed(() => opcionesDeClientes(catalogos.clientes))
const mostrarSelectorCliente = ref(false)

// Autollenado: clientes que ya tienen recepciones previas y los tipos de
// recepción del MVP. La lista se carga al montar; si falla, el botón queda
// apagado y el formulario sigue funcionando.
const mostrarAutollenado = ref(false)
const clientesFrecuentes = ref([])
// Última recepción de cada cliente frecuente, por id, para el resumen del autollenado.
const ultimasRecepciones = computed(() =>
  Object.fromEntries(clientesFrecuentes.value.map((c) => [c.id, c.ultima ?? null])),
)
const opcionesClientesFrecuentes = computed(() => opcionesDeClientes(clientesFrecuentes.value))
const etiquetaCliente = computed(
  () => opcionesClientes.value.find((o) => o.value === form.cliente)?.label ?? '',
)
const clienteSeleccionadoSinCorreo = computed(() => {
  if (!form.cliente) return false
  const opcion = opcionesClientes.value.find((o) => o.value === form.cliente)
  return opcion ? !opcion.tieneCorreo : false
})
const abrirSelectorCliente = () => {
  if (!formularioBloqueado.value) mostrarSelectorCliente.value = true
}
// El campo pierde el foco al abrir el modal: con la validación normal se
// pondría en rojo mientras se elige. Por eso valida solo al enviar
// (`lazy-rules="ondemand"`) y aquí se revalida para quitar un error anterior.
const campoCliente = ref(null)
const elegirCliente = async (id) => {
  form.cliente = id
  onClienteChange(id)
  await nextTick()
  campoCliente.value?.validate()
}
// Tipos de documento: se eligen (uno o varios) en el modal `SelectorTipoDocumentoDialogo`; el formulario guarda los nombres.
const mostrarSelectorTipo = ref(false)
const campoTipo = ref(null)
const abrirSelectorTipo = () => {
  if (!formularioBloqueado.value) mostrarSelectorTipo.value = true
}
// Igual que el cliente: el campo valida solo al enviar y aquí se revalida para quitar un error anterior.
const textoTiposElegidos = computed(() => form.tiposDocumento.join(', '))
const alternarTipo = async (nombre) => {
  const i = form.tiposDocumento.indexOf(nombre)
  if (i === -1) form.tiposDocumento.push(nombre)
  else form.tiposDocumento.splice(i, 1)
  await nextTick()
  campoTipo.value?.validate()
}
const opcionesDepartamentos = computed(() => catalogos.departamentos.map((d) => d.nombre))
const opcionesContadores = computed(() =>
  catalogos.contadores.map((c) => ({ value: c.id, label: c.nombre })),
)

// Prioridad se queda hardcoded (no viene de catálogo)
const opcionesPrioridades = [
  { value: 'BAJA', label: 'Baja' },
  { value: 'MEDIA', label: 'Media' },
  { value: 'ALTA', label: 'Alta' },
  { value: 'URGENTE', label: 'Urgente' },
]

// Periodo: un único valor AAAA-MM, inicializado al mes en curso (ver onMounted)

// Formato de fecha con Intl, para no depender de un formato escrito a mano.
// El formateo de la fecha (sin hora) lo pone el módulo compartido
// (`@/composables/fechas`), que ya vive en `formatearFecha`.
const LOCALE = 'es-MX'
const fmtFechaHora = new Intl.DateTimeFormat(LOCALE, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

const formatearFechaHora = (valor) => (valor ? fmtFechaHora.format(new Date(valor)) : '—')

// Señal de urgencia de la prioridad, con el mismo escalón semántico que usa la
// columna de prioridad en `DireccionamientoPage.vue`. URGENTE $negative, ALTA
// $warning, MEDIA $info y BAJA neutro, porque es la que no requiere atención.
const getPrioridadFondo = (prioridad) => {
  if (prioridad === 'URGENTE') return 'bg-negative'
  if (prioridad === 'ALTA') return 'bg-warning'
  if (prioridad === 'MEDIA') return 'bg-info'
  return 'fondo-prioridad-baja'
}

const form = reactive({
  empresaDca: null,
  cliente: null,
  asunto: '',
  departamento: null,
  tiposDocumento: [],
  periodo: periodoDe(new Date()) || '',
  prioridad: 'MEDIA',
  fechaLimiteSla: '',
  contadorAsignado: null,
  viaEntrega: 'Digital',
  numCarpetas: null,
  // Grupo de clientes (opcional): «EMPRESAS» = un folio por empresa marcada; «GRUPO» = un solo
  // folio del grupo, a nombre de la empresa principal (`cliente`).
  grupoId: null,
  modoGrupo: 'EMPRESAS',
  clientesGrupo: [],
  notificarCorreo: false,
  recibidoPor: 'Recepción Delgrow',
  archivos: null,
  observaciones: '',
})

// Grupos de clientes: al elegir uno se marcan todas sus empresas; al quitarlo vuelve el cliente suelto.
const opcionesGrupos = computed(() =>
  catalogos.grupos.map((g) => ({ value: g.id, label: g.nombre })),
)
const empresasDelGrupo = computed(() =>
  form.grupoId ? catalogos.clientes.filter((c) => c.grupoId === form.grupoId) : [],
)
const usaVariasEmpresas = computed(() => !!form.grupoId && form.modoGrupo === 'EMPRESAS')
const opcionesEmpresasDelGrupo = computed(() => opcionesDeClientes(empresasDelGrupo.value))
// Con un grupo y un solo folio, la empresa principal solo se elige entre las del grupo.
const opcionesClientesElegibles = computed(() =>
  form.grupoId ? opcionesEmpresasDelGrupo.value : opcionesClientes.value,
)
watch(
  () => form.grupoId,
  () => {
    form.cliente = null
    form.contadorAsignado = null
    form.modoGrupo = 'EMPRESAS'
    form.clientesGrupo = empresasDelGrupo.value.map((c) => c.id)
  },
)
// El contador del formulario solo es obligatorio si alguna empresa a registrar no tiene uno habitual.
const contadorObligatorio = computed(
  () =>
    !usaVariasEmpresas.value ||
    form.clientesGrupo.some((id) => {
      const empresa = catalogos.clientes.find((c) => c.id === id)
      return contadorPropuesto(empresa, catalogos.contadores) == null
    }),
)

// Recalcular fecha límite cuando cambia la prioridad
watch(
  () => form.prioridad,
  (nuevaPrioridad) => {
    if (nuevaPrioridad) {
      try {
        const fecha = plazoDeEntrega(nuevaPrioridad, new Date())
        const f = fecha
        form.fechaLimiteSla = `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`
      } catch (e) {
        console.error('Error calculando SLA:', e)
        form.fechaLimiteSla = ''
      }
    }
  },
  { immediate: true },
)

const calcularSla = () => {
  // Ya no se usa directamente; el watch lo hace automáticamente.
  // Se mantiene por compatibilidad si se llama desde algún lado.
  try {
    const fecha = plazoDeEntrega(form.prioridad, new Date())
    const f = fecha
    form.fechaLimiteSla = `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`
  } catch (e) {
    console.error('Error calculando SLA:', e)
  }
}

// Al elegir cliente se propone su contador habitual; se puede cambiar.
const onClienteChange = (clienteId) => {
  const cliente = catalogos.clientes.find((c) => c.id === clienteId)
  form.contadorAsignado = contadorPropuesto(cliente, catalogos.contadores)
}

// Confirmación del modal de autollenado: repite la última recepción del cliente y lo
// fija. No toca periodo, archivos, observaciones ni firmas (son de cada entrega) y
// revalida el campo de cliente como al elegirlo a mano. El autollenado es de un solo
// cliente: si había un grupo elegido, se quita primero.
const onAutollenadoConfirmar = async ({ clienteId, ultima }) => {
  mostrarAutollenado.value = false
  if (form.grupoId) {
    form.grupoId = null
    await nextTick() // deja correr el watch del grupo, que vacía el cliente
  }
  form.cliente = clienteId
  onClienteChange(clienteId)
  // Gana el contador habitual del cliente; si no tiene, el de su última recepción.
  const habitual = form.contadorAsignado
  aplicarUltimaRecepcion(ultima, form, catalogos)
  if (habitual != null) form.contadorAsignado = habitual
  await nextTick()
  campoCliente.value?.validate()
}
const validarTamañoArchivos = (files) => {
  if (!files) return
  for (const file of files) {
    if (file.size > 25 * 1024 * 1024) {
      $q.notify({
        type: 'warning',
        message: `El archivo ${file.name} pasa de 25 MB y no se adjuntó.`,
      })
      form.archivos = form.archivos.filter((f) => f !== file)
    }
  }
}

// Cargar catálogos al montar
onMounted(async () => {
  try {
    // `cliente.js` (T15) devuelve el cuerpo pelado de la respuesta —sin envolver en
    // `{ status, body }`— y ya lanza en el error, así que los catálogos se leen de
    // la raíz del objeto. Antes se probaba `respuesta.status === 200 &&
    // respuesta.body`, que nunca era cierto: la respuesta se descartaba entera y el
    // formulario quedaba bloqueado con "Error desconocido".
    const respuesta = await obtenerCatalogos()
    catalogos.empresas = respuesta?.empresas ?? []
    catalogos.tiposDocumento = respuesta?.tiposDocumento ?? []
    catalogos.departamentos = respuesta?.departamentos ?? []
    catalogos.contadores = respuesta?.contadores ?? []
    catalogos.clientes = respuesta?.clientes ?? []
    catalogos.grupos = respuesta?.grupos ?? []

    // Verificar catálogos obligatorios
    const obligatorios = [
      { clave: 'empresas', nombre: 'empresas' },
      { clave: 'tiposDocumento', nombre: 'tipos de documento' },
      { clave: 'departamentos', nombre: 'departamentos' },
      { clave: 'clientes', nombre: 'clientes' },
    ]

    for (const cat of obligatorios) {
      if (catalogos[cat.clave].length === 0) {
        catalogoFaltante.value = true
        mensajeBloqueo.value = 'Falta catálogo: ' + cat.nombre
        break
      }
    }

    // Contadores: si vacío, el campo queda apagado y solo se avisa en consola
    if (catalogos.contadores.length === 0) {
      console.warn('Catálogo de contadores vacío')
    }

    // Periodo por defecto = mes actual
    form.periodo = periodoDe(new Date()) || ''

    // Empresa por defecto: la primera si existe
    if (catalogos.empresas.length > 0 && !form.empresaDca) {
      form.empresaDca = catalogos.empresas[0].nombre
    }

    // Clientes con recepciones previas para el autollenado. Va en su propio
    // try/catch: si el endpoint falla, el formulario sigue operativo y solo el
    // botón de autollenar queda apagado.
    try {
      const respuestaFrecuentes = await obtenerClientesFrecuentes()
      clientesFrecuentes.value = respuestaFrecuentes?.clientes ?? []
    } catch (error) {
      console.warn('No se pudieron cargar los clientes frecuentes:', error)
    }

    // Fecha límite SLA inicial (el watch ya lo hace, pero por si acaso)
    calcularSla()
  } catch (error) {
    console.error('Error cargando catálogos:', error)
    catalogoFaltante.value = true
    mensajeBloqueo.value = 'Error de conexión al cargar catálogos'
  }
})

const mostrarAcuse = ref(false)
// Al cerrar el acuse, el foco va al cliente: es lo primero de la siguiente recepción.
const alCerrarAcuse = async () => {
  await nextTick()
  campoCliente.value?.focus()
}
const acuseComp = ref(null)

// Archivos de la recepción (adjuntos y acuse) que se guardan en la carpeta del
// cliente. El documento ya está registrado: si un archivo falla, se avisa y se
// puede reintentar. Cada pendiente lleva el id y el folio de SU documento, para
// que reintentar nunca lo suba a otra recepción posterior.
let porGuardar = null
const archivosPendientes = ref([])
const subiendoArchivos = ref(false)
const archivosGuardados = ref(false)
const reintentando = ref(false)

const generarAcuse = async () => {
  const blob = await acuseComp.value?.generarPdf()
  if (!blob) throw new Error('Abre el acuse para volver a generarlo.')
  return blob
}

const subirElemento = async (elemento) => {
  if (elemento.tipo === 'acuse') {
    // Si el PDF no se pudo generar antes, se intenta otra vez aquí.
    if (!elemento.archivo) elemento.archivo = await generarAcuse()
    return subirAcuse(elemento.documentoId, elemento.archivo, elemento.folio)
  }
  return subirArchivo(elemento.documentoId, elemento.archivo)
}

const guardarAcuseEnCarpeta = async () => {
  const pendiente = porGuardar
  if (!pendiente) return
  porGuardar = null

  // El acuse se genera una sola vez y se guarda en la carpeta de cada documento, junto con
  // los adjuntos de la recepción.
  let pdfAcuse = null
  try {
    pdfAcuse = await generarAcuse()
  } catch {
    // Queda sin PDF: `subirElemento` lo vuelve a generar y, si falla, va a pendientes.
  }
  const elementos = pendiente.documentos.flatMap(({ documentoId, folio }) => [
    {
      nombre: `acuse-${folio}.pdf`,
      tipo: 'acuse',
      documentoId,
      folio,
      archivo: pdfAcuse,
    },
    ...pendiente.adjuntos.map((archivo) => ({
      nombre: archivo.name,
      tipo: 'adjunto',
      documentoId,
      folio,
      archivo,
    })),
  ])

  subiendoArchivos.value = true
  archivosGuardados.value = false
  try {
    const fallidos = await subirEnOrden(elementos, subirElemento)
    archivosPendientes.value = [...archivosPendientes.value, ...fallidos]
    archivosGuardados.value = fallidos.length === 0
  } finally {
    subiendoArchivos.value = false
  }
}

const reintentarPendientes = async () => {
  if (reintentando.value) return
  reintentando.value = true
  subiendoArchivos.value = true
  try {
    archivosPendientes.value = await subirEnOrden(archivosPendientes.value, subirElemento)
    if (archivosPendientes.value.length === 0) {
      archivosGuardados.value = true
      $q.notify({
        type: 'positive',
        message: 'Los archivos ya se guardaron en la carpeta del cliente',
      })
    }
  } finally {
    subiendoArchivos.value = false
    reintentando.value = false
  }
}
const acuseData = reactive({
  folio: '',
  // Un renglón por documento registrado (varios con «un folio por empresa» de un grupo).
  folios: [],
  grupo: '',
  periodo: '',
  fechaRecepcion: '',
  fechaLimite: '',
  // Las imágenes del comprobante. Van aquí y no en `firmaClienteUrl` /
  // `firmaRecepcionUrl` porque el diálogo se pinta después de `resetForm()`, que
  // vacía esos refs: leerlos mostraba siempre "Sin firma dibujada" aunque las
  // firmas sí estuvieran guardadas.
  firmaClienteUrl: '',
  firmaRecepcionUrl: '',
  archivos: 0,
  empresa: '',
  cliente: '',
  asunto: '',
  departamento: '',
  prioridad: '',
  viaEntrega: '',
  tiposDocumento: [],
  numCarpetas: null,
  notificarCorreo: false,
  observaciones: '',
})
const firmaClienteUrl = ref('')
const firmaRecepcionUrl = ref('')

// Canvas
const canvasCliente = ref(null)
const canvasRecepcion = ref(null)
const firmaClienteVacia = ref(true)
const firmaRecepcionVacia = ref(true)
// La tinta se toma de la variable CSS que Quasar publica con la paleta, en vez de
// un hexadecimal fijo, para que siga a $primary si algún día cambia. Si faltara,
// cae en el color de texto de la paleta.
const tintaInstitucional = () => tintaDePaleta(getComputedStyle(document.documentElement))

const lienzoCliente = crearLienzoFirma({
  canvas: canvasCliente,
  vacia: firmaClienteVacia,
  tinta: tintaInstitucional,
})
const lienzoRecepcion = crearLienzoFirma({
  canvas: canvasRecepcion,
  vacia: firmaRecepcionVacia,
  tinta: tintaInstitucional,
})
const startDrawingCliente = lienzoCliente.empezar
const drawCliente = lienzoCliente.dibujar
const stopDrawingCliente = lienzoCliente.terminar
const limpiarFirmaCliente = lienzoCliente.limpiar
const startDrawingRecepcion = lienzoRecepcion.empezar
const drawRecepcion = lienzoRecepcion.dibujar
const stopDrawingRecepcion = lienzoRecepcion.terminar
const limpiarFirmaRecepcion = lienzoRecepcion.limpiar

// Un solo punto de inicialización de los lienzos; los observadores se sueltan al salir
let observadoresLienzo = []
onMounted(() => {
  observadoresLienzo = [lienzoCliente.iniciar(), lienzoRecepcion.iniciar()].filter(Boolean)
})
onBeforeUnmount(() => {
  observadoresLienzo.forEach((o) => o.disconnect())
})

const onSubmit = async () => {
  // Guarda de reentrada: `:disable` apaga el botón, pero no cubre el envío en
  // curso, y dos clics seguidos llegaban al servidor con dos documentos distintos.
  if (guardando.value) return

  submitted.value = true
  if (firmaClienteVacia.value || firmaRecepcionVacia.value) {
    const faltaCliente = firmaClienteVacia.value
    $q.notify({
      type: 'warning',
      message: faltaCliente
        ? 'Falta la firma del cliente: pídele que firme antes de registrar.'
        : 'Falta la firma de quien recibe: firma antes de registrar.',
    })
    // Lleva la vista a la firma que falta, para no tener que buscarla.
    const tarjeta = (faltaCliente ? tarjetaFirmaCliente : tarjetaFirmaRecepcion).value?.$el
    tarjeta?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    return
  }

  // 1. Validación previa de adjuntos: separar los > 25 MB
  const LIMITE_BYTES = 25 * 1024 * 1024
  const archivosValidos = []
  const archivosRechazados = []

  if (form.archivos && form.archivos.length > 0) {
    for (const file of form.archivos) {
      if (file.size > LIMITE_BYTES) {
        archivosRechazados.push({
          nombre: file.name,
          tamanoMB: (file.size / (1024 * 1024)).toFixed(1),
        })
      } else {
        archivosValidos.push(file)
      }
    }
  }

  // Avisar de rechazados pero NO abortar
  if (archivosRechazados.length > 0) {
    for (const a of archivosRechazados) {
      $q.notify({
        type: 'warning',
        message: `El archivo ${a.nombre} pasa de 25 MB y no se adjuntó.`,
        timeout: 8000,
      })
    }
  }

  // 2. Leer los lienzos ANTES de armar el payload. Antes se leían 29 líneas más
  // abajo, así que `firmaClienteUrl.value` seguía vacío y el primer clic siempre
  // terminaba en un 400 VALIDACION con "faltan las firmas".
  const firmaClienteCapturada = canvasCliente.value.toDataURL()
  const firmaRecepcionCapturada = canvasRecepcion.value.toDataURL()
  firmaClienteUrl.value = firmaClienteCapturada
  firmaRecepcionUrl.value = firmaRecepcionCapturada

  // 3. Preparar datos para la API (usar IDs de catálogos, no nombres)
  const empresaSel = catalogos.empresas.find((e) => e.nombre === form.empresaDca)
  const clienteSel = catalogos.clientes.find((c) => c.id === form.cliente)
  const tiposSel = form.tiposDocumento
    .map((nombre) => catalogos.tiposDocumento.find((t) => t.nombre === nombre))
    .filter(Boolean)
  const deptoSel = catalogos.departamentos.find((d) => d.nombre === form.departamento)

  const datos = {
    clienteId: clienteSel?.id,
    empresaId: empresaSel?.id,
    tipoDocId: tiposSel[0]?.id,
    tiposDocIds: tiposSel.length ? tiposSel.map((t) => t.id) : undefined,
    numCarpetas: form.numCarpetas ? Number(form.numCarpetas) : undefined,
    departamentoId: deptoSel?.id,
    contadorId: form.contadorAsignado,
    asunto: form.asunto,
    prioridad: form.prioridad,
    periodo: form.periodo,
    viaEntrega:
      form.viaEntrega === 'Digital'
        ? 'DIGITAL'
        : form.viaEntrega === 'Físico'
          ? 'PRESENCIAL'
          : form.viaEntrega === 'Correo Electrónico'
            ? 'CORREO'
            : 'OTRO',
    observaciones: form.observaciones || null,
    fechaLimiteSla: form.fechaLimiteSla, // ya viene del watch con plazoDeEntrega, sin Z
    notificarCorreo: form.notificarCorreo,
    firmaCliente: firmaClienteCapturada,
    firmaRecep: firmaRecepcionCapturada,
    adjuntos: archivosValidos.map((f) => ({
      nombreOriginal: f.name,
      mimeType: f.type,
      tamanoBytes: f.size,
    })),
  }

  // Empresas que reciben folio: la elegida o, en un grupo con «un folio por empresa», las marcadas.
  const empresasDestino = usaVariasEmpresas.value
    ? form.clientesGrupo.map((id) => catalogos.clientes.find((c) => c.id === id)).filter(Boolean)
    : [clienteSel]
  if (usaVariasEmpresas.value && empresasDestino.length === 0) {
    $q.notify({ type: 'warning', message: 'Marca al menos una empresa del grupo.' })
    return
  }
  const grupoSel = catalogos.grupos.find((g) => g.id === form.grupoId)
  if (form.grupoId && form.modoGrupo === 'GRUPO') datos.grupoId = form.grupoId

  guardando.value = true
  progresoRegistro.total = empresasDestino.length
  progresoRegistro.actual = 0
  const creados = []
  let falloAlGuardar = null
  try {
    // 4. Llamada a la API, una vez por empresa (una sola si no hay grupo o es un folio del grupo).
    // Igual que los catálogos, `cliente.js` devuelve el cuerpo pelado: el folio y los
    // datos del acuse vienen en la raíz de la respuesta.
    for (const empresa of empresasDestino) {
      progresoRegistro.actual += 1
      try {
        const cuerpo = await crearDocumento({
          ...datos,
          clienteId: empresa.id,
          // Con varias empresas, cada una usa su contador habitual; si no lo tiene, el elegido.
          contadorId: usaVariasEmpresas.value
            ? (contadorPropuesto(empresa, catalogos.contadores) ?? form.contadorAsignado)
            : form.contadorAsignado,
        })
        if (!cuerpo || !cuerpo.folio) {
          throw new Error('Respuesta inesperada del servidor')
        }
        creados.push({ ...cuerpo, razonSocial: empresa.razonSocial, empresaId: empresa.id })
      } catch (error) {
        if (creados.length === 0) throw error
        falloAlGuardar = { empresa, error }
        break
      }
    }
    const cuerpo = creados[0]

    // 5. En éxito: guardar respuesta del servidor en acuseData
    acuseData.folio = cuerpo.folio
    acuseData.folios = creados.map((c) => ({ folio: c.folio, cliente: c.razonSocial }))
    acuseData.grupo = grupoSel?.nombre ?? ''
    acuseData.periodo = cuerpo.periodo
    acuseData.fechaRecepcion = cuerpo.fechaRecepcion
    acuseData.fechaLimite = cuerpo.fechaLimite
    // El comprobante guarda las MISMAS lecturas del lienzo que se acabaron de
    // enviar, no `cuerpo.firmas`: el servidor solo devuelve `true`/`true` (los
    // booleanos de `Backend/src/rutas/documentos.js`), nunca las imágenes.
    acuseData.firmaClienteUrl = firmaClienteCapturada
    acuseData.firmaRecepcionUrl = firmaRecepcionCapturada
    acuseData.archivos = archivosValidos.length
    acuseData.empresa = form.empresaDca
    acuseData.cliente = creados.map((c) => c.razonSocial).join(', ')
    acuseData.asunto = form.asunto
    acuseData.departamento = form.departamento
    acuseData.prioridad = form.prioridad
    acuseData.viaEntrega = form.viaEntrega
    acuseData.tiposDocumento = tiposSel.map((t) => t.nombre)
    acuseData.numCarpetas = datos.numCarpetas ?? null
    acuseData.notificarCorreo = form.notificarCorreo
    acuseData.observaciones = form.observaciones

    // Los archivos se guardan en la carpeta del cliente cuando el acuse ya se
    // mostró (`@show` del diálogo), porque el PDF se genera desde su hoja.
    // Los mismos archivos se copian a la carpeta de cada empresa que recibió folio.
    porGuardar = {
      documentos: creados.map((c) => ({ documentoId: c.id, folio: c.folio })),
      adjuntos: archivosValidos,
    }

    // Mostrar modal de acuse
    mostrarAcuse.value = true

    if (falloAlGuardar) {
      // Quedaron empresas sin registrar: se conserva el formulario con solo esas marcadas
      // para poder reintentar sin duplicar las que ya tienen folio.
      const yaRegistradas = new Set(creados.map((c) => c.empresaId))
      form.clientesGrupo = form.clientesGrupo.filter((id) => !yaRegistradas.has(id))
      $q.notify({
        type: 'negative',
        timeout: 10000,
        message:
          `Se registraron ${creados.length} de ${empresasDestino.length} folios. ` +
          `Falló «${falloAlGuardar.empresa.razonSocial}»: ${
            falloAlGuardar.error instanceof Error
              ? falloAlGuardar.error.message
              : 'error desconocido'
          }. Las empresas que faltan siguen marcadas para volver a intentar.`,
      })
    } else {
      // 6. Limpiar formulario siempre tras el registro: los adjuntos descartados ya se
      // avisaron arriba, y dejar el formulario lleno permitía registrar un duplicado.
      resetForm()
      $q.notify({
        type: 'positive',
        message:
          creados.length > 1
            ? `${creados.length} documentos registrados, uno por empresa`
            : 'Documento registrado con folio ' + cuerpo.folio,
      })
    }
  } catch (error) {
    // 7. En error: mensaje traducido del cliente.js, formulario NO se limpia
    let mensaje = 'Error al registrar el documento'
    if (esErrorHTTP(error)) {
      mensaje = error.message
      // Si es error de validación, mostrar campos faltantes
      if (error.codigo === 'VALIDACION') {
        const faltantes = detallesDeError(error)?.faltantes
        if (faltantes && faltantes.length > 0) {
          mensaje += ': ' + faltantes.join(', ')
        }
      }
    } else if (error instanceof Error) {
      mensaje = error.message
    }
    $q.notify({ type: 'negative', message: mensaje, timeout: 8000 })
  } finally {
    // El botón vuelve a encenderse pase lo que pase: si no, un error de red
    // dejaba el formulario bloqueado para siempre.
    guardando.value = false
  }
}

// Deja el formulario listo para el siguiente cliente: solo se conservan la empresa que
// recibe y el periodo, que casi nunca cambian entre una entrega y otra. Antes se
// quedaban el cliente, el grupo y los tipos, y era fácil registrar al cliente anterior.
const resetForm = async () => {
  submitted.value = false
  form.grupoId = null
  await nextTick() // el watch del grupo corre antes de vaciar lo demás
  form.cliente = null
  form.clientesGrupo = []
  form.modoGrupo = 'EMPRESAS'
  form.asunto = ''
  form.departamento = null
  form.tiposDocumento = []
  form.prioridad = 'MEDIA'
  form.contadorAsignado = null
  form.viaEntrega = 'Digital'
  form.numCarpetas = null
  form.notificarCorreo = false
  form.observaciones = ''
  form.archivos = null
  limpiarFirmaCliente()
  limpiarFirmaRecepcion()
  firmaClienteUrl.value = ''
  firmaRecepcionUrl.value = ''
  // Vaciar los campos dispara su validación: sin esto quedaban en rojo antes de capturar nada.
  // Se espera un ciclo más: Quasar valida el cambio de cada campo después del primer `nextTick`.
  await nextTick()
  await new Promise((listo) => setTimeout(listo, 0))
  formulario.value?.resetValidation()
}

// «Limpiar» pide confirmación si ya hay firmas o archivos: se pierden y el cliente
// tendría que volver a firmar.
const limpiarFormulario = () => {
  const hayTrabajo =
    !firmaClienteVacia.value || !firmaRecepcionVacia.value || (form.archivos?.length ?? 0) > 0
  if (!hayTrabajo) {
    resetForm()
    return
  }
  $q.dialog({
    title: '¿Descartar los cambios?',
    message: 'Se borran las firmas, los archivos y los datos capturados.',
    cancel: { label: 'Seguir capturando', flat: true, noCaps: true },
    ok: { label: 'Descartar', color: 'negative', unelevated: true, noCaps: true },
    persistent: true,
  }).onOk(resetForm)
}
</script>

<style lang="scss" scoped>
/* Fondo de la página con un neutro de la paleta institucional (en lugar de `bg-grey-2`) */
/* Aviso de archivos sin guardar: $warning con texto oscuro (9.88:1), como el semáforo */
.aviso-pendientes {
  background-color: $warning;
  color: $primary;
}

/* El campo de cliente abre el modal: que el cursor lo diga */
.campo-cliente :deep(.q-field__control),
.campo-cliente :deep(input) {
  cursor: pointer;
}

/* Diálogo del acuse: tarjeta en columna; encabezado y acciones fijos, solo el cuerpo hace scroll */
.dialogo-acuse {
  width: 580px;
  max-width: 95vw;
  max-height: 85vh;
  display: flex;
  flex-direction: column;
  border-radius: 12px;
  background-color: var(--dg-superficie);
}

.encabezado-acuse {
  border-bottom: 1px solid var(--dg-borde);
}

.cuerpo-acuse {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.acciones-acuse {
  border-top: 1px solid var(--dg-borde);
}

/* Banda del folio y la fecha dentro del acuse */
.banda-acuse {
  background-color: var(--dg-fondo-seleccion);
  border: 1px solid var(--dg-acento);
  border-radius: 8px;
}

.cifras-acuse {
  font-variant-numeric: tabular-nums;
}

.titulo-seccion-acuse {
  font-size: 0.8rem;
  font-weight: 700;
  margin-bottom: 8px;
}

/* Rejilla de campos: dos columnas en escritorio, una en celular */
.rejilla-acuse {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px 16px;
}

.campo-acuse {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  min-width: 0;
}

.etiqueta-acuse {
  font-size: 0.75rem;
}

.valor-acuse {
  font-weight: 600;
  overflow-wrap: anywhere;
}

/* Observaciones: a todo el ancho y respetando los saltos de línea que escribió la persona */
.campo-acuse--ancho {
  grid-column: 1 / -1;
}

.valor-acuse--lineas {
  white-space: pre-line;
}

@media (max-width: 599px) {
  .rejilla-acuse {
    grid-template-columns: 1fr;
  }
}

/* Prioridad BAJA: neutro institucional, porque es la que no requiere atención */
.fondo-prioridad-baja {
  background-color: $secondary-white-alternative;
}

/* Cifra pendiente con cliente: usa el blanco alternativo institucional */
.fondo-cifra-pendiente-cliente {
  background-color: $secondary-white-alternative;
}

/* Cifra neutra/sin categoría: fondo institucional neutro */
.fondo-cifra-neutra {
  background-color: $secondary-white-alternative;
}

/* Cada firma va sobre una línea; la imagen declara width y height en el marcado para que
   no salte al mostrarse y el CSS solo la adapta al ancho disponible. */
.borde-firma {
  border-bottom: 1px solid var(--dg-borde-fuerte);
}

.firma-imagen {
  max-width: 100%;
  object-fit: contain;
}

.sin-firma {
  height: 60px;
  line-height: 60px;
  color: var(--dg-texto-tenue);
}

/* Pie de firma: 0.8rem es más legible que el 0.7rem que llevaba en línea */
.pie-firma {
  font-size: 0.8rem;
  overflow-wrap: anywhere;
}

/* Nota al pie del acuse: sin fondo, en texto tenue */
.nota-acuse {
  font-size: 0.8rem;
}

.style-signature-canvas {
  touch-action: none;
  cursor: crosshair;
  width: 100%;
  /* Alto suficiente para firmar con el ratón o el dedo sin salirse */
  height: 180px;
}
/* «Borrar firma» es una acción menor: texto legible y neutro, no rojo de alarma */
.boton-borrar-firma {
  font-size: 13px;
}
.border-negative {
  border: 2px solid $negative;
}
/* Fondo de las tarjetas de firma: neutro institucional sólido, el mismo que
   usan las cajas de firma de `DireccionamientoPage.vue`. */
.style-firma-fondo {
  background-color: $secondary-white-alternative;
}
</style>
