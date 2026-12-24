<template>
  <q-page class="auxiliares-page">
    <div class="perfil-page__rejilla">
      <q-card
        flat
        bordered
        class="perfil-page__tarjeta perfil-page__cuenta"
        :class="{ 'perfil-page__cuenta--sola': !hayColumnaDerecha }"
        aria-labelledby="perfil-titulo-cuenta"
      >
        <q-card-section>
          <h2 id="perfil-titulo-cuenta" class="perfil-page__titulo-seccion">Mi cuenta</h2>

          <div class="perfil-cuenta__identidad">
            <q-avatar
              class="perfil-cuenta__avatar"
              size="44px"
              font-size="0.95rem"
              aria-hidden="true"
              >{{ inicialesCuenta }}</q-avatar
            >
            <div class="perfil-cuenta__textos">
              <p class="perfil-cuenta__nombre">{{ perfil?.nombre ?? session.nombreVisible }}</p>
              <p class="perfil-cuenta__rol">{{ formatearRol(perfil?.rol ?? session.rol) }}</p>
            </div>
          </div>

          <ErrorState
            v-if="errorPerfil"
            :nivel-titulo="3"
            :detail="mensajeErrorPerfil"
            @retry="cargarPerfil"
          />

          <q-list v-else class="perfil-cuenta__datos" aria-label="Datos de tu cuenta">
            <q-item class="perfil-dato">
              <q-item-section avatar>
                <q-icon name="mail" class="text-dg-texto-tenue" aria-hidden="true" />
              </q-item-section>
              <q-item-section>
                <q-item-label caption class="perfil-dato__etiqueta">Correo</q-item-label>
                <q-skeleton v-if="cargandoPerfil" type="text" width="70%" />
                <q-item-label v-else class="perfil-dato__valor">{{ perfil?.correo }}</q-item-label>
              </q-item-section>
            </q-item>
            <q-item class="perfil-dato">
              <q-item-section avatar>
                <q-icon name="event" class="text-dg-texto-tenue" aria-hidden="true" />
              </q-item-section>
              <q-item-section>
                <q-item-label caption class="perfil-dato__etiqueta">Cuenta creada el</q-item-label>
                <q-skeleton v-if="cargandoPerfil" type="text" width="50%" />
                <q-item-label v-else class="perfil-dato__valor">{{ cuentaCreada }}</q-item-label>
              </q-item-section>
            </q-item>
            <q-item class="perfil-dato">
              <q-item-section avatar>
                <q-icon name="login" class="text-dg-texto-tenue" aria-hidden="true" />
              </q-item-section>
              <q-item-section>
                <q-item-label caption class="perfil-dato__etiqueta"
                  >Último inicio de sesión</q-item-label
                >
                <q-skeleton v-if="cargandoPerfil" type="text" width="60%" />
                <q-item-label v-else class="perfil-dato__valor">{{
                  ultimoInicio || 'Sin registro'
                }}</q-item-label>
              </q-item-section>
            </q-item>
          </q-list>

          <div v-if="notificador.soportado" class="perfil-avisos">
            <q-toggle
              :model-value="avisosActivos"
              :disable="avisosBloqueados"
              label="Avisos en este equipo"
              class="control-touch"
              @update:model-value="cambiarAvisos"
            >
              <q-tooltip
                >Recibe una notificación en este equipo cuando llegue un aviso y no estés viendo la
                app. Si instalaste la app en tu teléfono, también llega con la app
                cerrada.</q-tooltip
              >
            </q-toggle>
            <p class="perfil-avisos__ayuda">{{ textoAyudaAvisos }}</p>
          </div>

          <q-btn
            outline
            no-caps
            color="primary"
            icon="campaign"
            :label="`Novedades (versión ${VERSION_ACTUAL})`"
            class="control-touch boton-presionable perfil-cuenta__cambiar-contrasena"
            @click="abrirNovedades"
          />

          <q-btn
            v-if="CAMBIO_CONTRASENA_HABILITADO"
            outline
            no-caps
            color="primary"
            icon="lock_reset"
            label="Cambiar contraseña"
            class="control-touch boton-presionable perfil-cuenta__cambiar-contrasena"
            @click="dialogoContrasenaAbierto = true"
          >
            <q-tooltip>Cambia tu contraseña escribiendo primero la actual.</q-tooltip>
          </q-btn>
        </q-card-section>
      </q-card>

      <div v-if="hayColumnaDerecha" class="perfil-page__derecha">
        <section v-if="session.esContador" aria-labelledby="perfil-titulo-auxiliares">
          <q-card flat bordered class="perfil-page__tarjeta">
            <q-card-section>
              <div class="perfil-seccion__cabecera">
                <div class="perfil-seccion__titulos">
                  <h2 id="perfil-titulo-auxiliares" class="perfil-page__titulo-seccion">
                    Mis auxiliares
                  </h2>
                </div>
                <q-btn
                  outline
                  no-caps
                  color="primary"
                  icon-right="person_add"
                  label="Agregar auxiliar"
                  class="control-touch boton-presionable"
                  @click="dialogoAgregarAbierto = true"
                >
                </q-btn>
                <p class="auxiliares-page__lead">
                  Aquí están los auxiliares que te apoyan con tus casos. Pueden cambiar el estado de
                  tus casos y tú recibirás un aviso cada vez que lo hagan. Tú puedes agregar o
                  quitar auxiliares, y el despacho también puede hacerlo; si lo hace, te llegará un
                  aviso.
                </p>
              </div>

              <ScreenLoader
                v-if="screenStateName === SCREEN_STATES.loading"
                text="Cargando tus auxiliares…"
              />

              <ErrorState
                v-else-if="screenStateName === SCREEN_STATES.error"
                :nivel-titulo="3"
                :detail="mensajeError"
                @retry="retry"
              />

              <div v-else class="auxiliares-page__lista">
                <q-item-label header class="auxiliares-page__lista-titulo">
                  Tus auxiliares actuales
                </q-item-label>

                <q-list
                  v-if="auxiliares.auxiliares.length > 0"
                  bordered
                  separator
                  class="auxiliares-page__q-list"
                  aria-label="Tus auxiliares"
                >
                  <q-item
                    v-for="auxiliar in auxiliares.auxiliares"
                    :key="auxiliar.id"
                    class="auxiliar-item"
                  >
                    <q-item-section avatar>
                      <q-avatar
                        class="auxiliar-item__avatar"
                        size="36px"
                        font-size="0.8rem"
                        aria-hidden="true"
                        >{{ inicialesDe(auxiliar.nombre) }}</q-avatar
                      >
                    </q-item-section>
                    <q-item-section>
                      <q-item-label class="auxiliar-item__nombre">{{
                        auxiliar.nombre
                      }}</q-item-label>
                    </q-item-section>
                    <q-item-section side>
                      <q-btn
                        flat
                        no-caps
                        dense
                        icon="person_remove"
                        label="Quitar"
                        class="accion-tonal accion-tonal--error control-touch boton-presionable"
                        :aria-label="`Quitar a ${auxiliar.nombre} como auxiliar`"
                        :disable="guardando"
                        @click="confirmarQuitar(auxiliar)"
                      >
                      </q-btn>
                    </q-item-section>
                  </q-item>
                </q-list>

                <EmptyState
                  v-else
                  :nivel-titulo="3"
                  title="Todavía no tienes auxiliares"
                  message="Agrega a quienes te ayudarán: verán tus casos y podrán cambiar su estado."
                  action-label="Agregar auxiliar"
                  @action="dialogoAgregarAbierto = true"
                />
              </div>
            </q-card-section>
          </q-card>
        </section>

        <section v-if="session.esAuxiliar" aria-labelledby="perfil-titulo-contador">
          <q-card flat bordered class="perfil-page__tarjeta">
            <q-card-section>
              <h2 id="perfil-titulo-contador" class="perfil-page__titulo-seccion">
                Contador que apoyas
              </h2>

              <q-list v-if="cargandoContadores" aria-label="Cargando el contador que apoyas">
                <q-item>
                  <q-item-section avatar>
                    <q-skeleton type="QAvatar" />
                  </q-item-section>
                  <q-item-section>
                    <q-skeleton type="text" width="60%" />
                    <q-skeleton type="text" width="90%" />
                  </q-item-section>
                </q-item>
              </q-list>

              <ErrorState
                v-else-if="errorContadores"
                :nivel-titulo="3"
                :detail="errorContadores.mensaje ?? 'el contador que apoyas.'"
                @retry="cargarContadoresQueApoyo"
              />

              <q-list
                v-else-if="contadoresQueApoyo.length > 0"
                bordered
                separator
                class="auxiliares-page__q-list"
                aria-label="Contador que apoyas"
              >
                <q-item
                  v-for="contador in contadoresQueApoyo"
                  :key="contador.id"
                  class="auxiliar-item"
                >
                  <q-item-section avatar>
                    <q-avatar
                      class="auxiliar-item__avatar"
                      size="36px"
                      font-size="0.8rem"
                      aria-hidden="true"
                      >{{ inicialesDe(contador.nombre) }}</q-avatar
                    >
                  </q-item-section>
                  <q-item-section>
                    <q-item-label class="auxiliar-item__nombre">{{ contador.nombre }}</q-item-label>
                    <q-item-label caption class="perfil-dato__etiqueta">
                      Apoyas a {{ contador.nombre }} con sus casos: ves sus casos y puedes cambiar
                      su estado.
                    </q-item-label>
                  </q-item-section>
                </q-item>
              </q-list>

              <EmptyState
                v-else
                :nivel-titulo="3"
                title="Todavía no apoyas a ningún contador"
                message="El despacho o un contador puede agregarte a su equipo; te llegará un aviso."
              />
            </q-card-section>
          </q-card>
        </section>

        <section v-if="session.trabajaCasos" aria-labelledby="perfil-titulo-cartera">
          <q-card flat bordered class="perfil-page__tarjeta">
            <q-card-section>
              <div class="perfil-seccion__cabecera">
                <div class="perfil-seccion__titulos">
                  <h2 id="perfil-titulo-cartera" class="perfil-page__titulo-seccion">
                    Mi cartera de clientes
                  </h2>
                  <span v-if="!carteraCargando && !carteraError" class="cartera__total">{{
                    textoTotalClientes
                  }}</span>
                </div>
                <q-btn
                  v-if="!carteraCargando && !carteraError && puedeDarDeAlta"
                  outline
                  no-caps
                  color="primary"
                  icon-right="add"
                  label="Nuevo cliente"
                  class="control-touch boton-presionable cartera__nuevo"
                  aria-label="Dar de alta un cliente nuevo en tu cartera"
                  @click="abrirNuevoCliente"
                >
                </q-btn>
                <q-btn
                  v-if="!carteraCargando && !carteraError"
                  outline
                  no-caps
                  color="primary"
                  icon-right="add_business"
                  label="Vincular clientes"
                  class="control-touch boton-presionable cartera__vincular"
                  @click="dialogoVincularAbierto = true"
                  aria-label="Vincular clientes del catálogo a tu cartera"
                >
                </q-btn>
                <p class="auxiliares-page__lead cartera__ayuda">
                  Cada caso ligado a un cliente del catálogo cuenta para ese cliente. Los casos sin
                  cliente del catálogo se cuentan por nombre y pueden no aparecer; para ligarlos,
                  usa el aviso de
                  <router-link :to="{ name: 'contador-casos' }" class="cartera__enlace"
                    >«Mis casos»</router-link
                  >.
                </p>
              </div>

              <ScreenLoader v-if="carteraCargando" text="Cargando tu cartera de clientes…" />

              <ErrorState
                v-else-if="carteraError"
                :nivel-titulo="3"
                :detail="carteraError.mensaje ?? 'tu cartera de clientes.'"
                @retry="retryCartera"
              />

              <EmptyState
                v-else-if="cartera.length === 0"
                :nivel-titulo="3"
                title="Todavía no tienes clientes en tu cartera"
                message="Vincula los que atiendes con «Vincular clientes»."
              >
                <template #action>
                  <q-btn
                    unelevated
                    no-caps
                    color="primary"
                    label="Vincular clientes"
                    class="boton-moderno control-touch boton-presionable"
                    @click="dialogoVincularAbierto = true"
                  >
                  </q-btn>
                </template>
              </EmptyState>

              <div v-else class="auxiliares-page__lista">
                <q-input
                  v-if="cartera.length > CLIENTES_SIN_BUSCADOR"
                  v-model="busquedaCliente"
                  dense
                  outlined
                  clearable
                  label="Buscar cliente"
                  for="cartera-buscar"
                  name="buscar-cliente"
                  autocomplete="off"
                  spellcheck="false"
                  class="cartera__buscador"
                >
                  <template #prepend>
                    <q-icon name="search" aria-hidden="true" />
                  </template>
                  <q-tooltip
                    >Escribe parte del nombre; no importan mayúsculas ni acentos.</q-tooltip
                  >
                </q-input>

                <p
                  v-if="clientesVisibles.length === 0"
                  class="cartera__sin-resultados"
                  role="status"
                >
                  Ningún cliente coincide con «{{ busquedaCliente }}». Revisa el nombre o borra la
                  búsqueda.
                </p>

                <q-list
                  v-else
                  bordered
                  separator
                  class="auxiliares-page__q-list"
                  :class="{ 'cartera__lista--scroll': cartera.length > CLIENTES_SIN_BUSCADOR }"
                  aria-label="Tus clientes"
                >
                  <q-item
                    v-for="cliente in clientesVisibles"
                    :key="cliente.id"
                    class="cartera-item"
                  >
                    <q-item-section class="cartera-item__datos">
                      <q-item-label class="cartera-item__nombre">{{ cliente.nombre }}</q-item-label>
                      <q-item-label v-if="cliente.clave === null" class="cartera-item__sin-clave">
                        <q-chip
                          dense
                          outline
                          color="dg-texto-tenue"
                          label="Sin clave"
                          class="cartera-item__chip-sin-clave"
                        >
                          <q-tooltip>Este cliente no tiene clave de carpeta asignada.</q-tooltip>
                        </q-chip>
                      </q-item-label>
                      <q-item-label v-if="esDeMiContador(cliente)" caption>
                        Cliente de tu contador
                      </q-item-label>
                      <q-item-label v-if="!cliente.activo" class="cartera-item__inactivo">
                        <q-chip
                          dense
                          outline
                          color="dg-error"
                          label="Inactivo"
                          class="cartera-item__chip-inactivo"
                        >
                          <q-tooltip
                            >Cliente inactivo: no se ofrece en Recepción ni en nuevos
                            documentos.</q-tooltip
                          >
                        </q-chip>
                      </q-item-label>
                      <q-item-label v-if="cliente.importante" class="cartera-item__marca">
                        <q-chip dense square icon="star" class="cartera-item__importante">
                          <!-- QChip no clicable ignora tabindex: el span enfocable deja ver el tooltip con teclado -->
                          <span tabindex="0" class="chip-con-ayuda">
                            Importante
                            <q-tooltip
                              >Tiene al menos un caso abierto marcado como importante.</q-tooltip
                            >
                          </span>
                        </q-chip>
                      </q-item-label>
                    </q-item-section>
                    <q-item-section side class="cartera-item__acciones">
                      <div class="cartera-item__cifras">
                        <span
                          class="cartera-item__abiertos"
                          :class="{ 'cartera-item__abiertos--sin': cliente.abiertos === 0 }"
                          >{{ textoAbiertos(cliente.abiertos) }}</span
                        >
                        <span class="cartera-item__finalizados">{{
                          textoFinalizados(cliente.finalizados)
                        }}</span>
                      </div>
                      <q-btn
                        v-if="puedeEditarCartera"
                        flat
                        dense
                        no-caps
                        icon="edit"
                        label="Editar"
                        class="accion-tonal accion-tonal--info control-touch boton-presionable cartera-item__editar"
                        :aria-label="`Editar los datos de ${cliente.nombre}`"
                        :disable="quitandoClienteId !== null"
                        @click="abrirEditarCliente(cliente)"
                      >
                      </q-btn>
                      <q-btn
                        v-if="!esDeMiContador(cliente)"
                        flat
                        dense
                        no-caps
                        icon="domain_disabled"
                        label="Quitar"
                        class="accion-tonal accion-tonal--error control-touch boton-presionable cartera-item__quitar"
                        :aria-label="`Quitar a ${cliente.nombre} de tu cartera`"
                        :loading="quitandoClienteId === cliente.id"
                        :disable="quitandoClienteId !== null"
                        @click="confirmarQuitarDeCartera(cliente)"
                      >
                        <q-tooltip
                          >Dejas de verlo en tu cartera, Mis actividades y Documentos. El cliente no
                          se borra.</q-tooltip
                        >
                      </q-btn>
                    </q-item-section>
                  </q-item>
                </q-list>
              </div>
            </q-card-section>
          </q-card>
        </section>
      </div>
    </div>

    <AgregarAuxiliaresDialog
      v-if="session.esContador"
      v-model="dialogoAgregarAbierto"
      @asignados="alAsignar"
    />
    <CambiarContrasenaDialog
      v-if="CAMBIO_CONTRASENA_HABILITADO"
      v-model="dialogoContrasenaAbierto"
    />
    <NovedadesDialog v-model="dialogoNovedadesAbierto" :versiones="novedadesVisibles" />
    <VincularClientesDialog v-model="dialogoVincularAbierto" @vinculados="alVincular" />
    <ClienteCarteraDialog
      v-if="puedeEditarCartera"
      v-model="dialogoClienteAbierto"
      :cliente="clienteEnEdicion"
      @guardado="alGuardarCliente"
    />
  </q-page>
</template>

<script setup>
import { computed, ref, onBeforeUnmount, onMounted } from 'vue'
import { useQuasar } from 'quasar'

import AgregarAuxiliaresDialog from '../components/AgregarAuxiliaresDialog.vue'
import CambiarContrasenaDialog from '../components/CambiarContrasenaDialog.vue'
import ClienteCarteraDialog from '../components/ClienteCarteraDialog.vue'
import EmptyState from '../components/EmptyState.vue'
import ErrorState from '../components/ErrorState.vue'
import NovedadesDialog from '../components/NovedadesDialog.vue'
import ScreenLoader from '../components/ScreenLoader.vue'
import VincularClientesDialog from '../components/VincularClientesDialog.vue'
import { SCREEN_STATES } from '../utils/screenState.js'
import { combinarCarteraConCasos, filtrarClientes } from '../utils/carteraClientes.js'
import { fechaParaFormulario } from '../utils/fechasCaso.js'
import { formatearIniciales, formatearRol } from '../utils/formateadores.js'
import { crearNotificadorNavegador, mensajeDeActivacion } from '../utils/notificacionesNavegador.js'
import { crearNotificadorPush } from '../utils/notificacionesPush.js'
import { obtenerPerfil } from '../services/authService.js'
import { eventos } from '../services/eventosService.js'
import { listarMiCartera, quitarVinculo } from '../services/carteraService.js'
import { useAuxiliaresStore } from '../stores/auxiliares.js'
import { useCasesStore } from '../stores/cases.js'
import { useSessionStore } from '../stores/session.js'
import { nivelEn } from '../utils/permisos.js'
import { VERSION_ACTUAL, novedadesParaMostrar } from '../utils/novedades.js'
import { puedeDarDeAltaClientesPropios, puedeEditarClientesPropios } from '../utils/modulos.js'

const auxiliares = useAuxiliaresStore()
const session = useSessionStore()

// Los casos los lee quien tiene acceso a «Mi trabajo», «Mi resumen» o «Mi Calendario» (65d); sin ninguna, el servidor responde 403.
const leeCasos = computed(() =>
  ['mi_trabajo', 'mi_resumen', 'calendario'].some(
    (seccion) => nivelEn(session, 'seguimiento', seccion) !== 'sin_acceso',
  ),
)
const cases = useCasesStore()
const $q = useQuasar()

const dialogoAgregarAbierto = ref(false)
const dialogoContrasenaAbierto = ref(false)
// Todas las versiones con novedades para esta cuenta (desde la 0.0.0), para releerlas cuando quiera.
const dialogoNovedadesAbierto = ref(false)
const novedadesVisibles = ref([])
const abrirNovedades = () => {
  novedadesVisibles.value = novedadesParaMostrar(session, '0.0.0')
  dialogoNovedadesAbierto.value = true
}
const dialogoVincularAbierto = ref(false)
const dialogoClienteAbierto = ref(false)
// Cliente que se edita en el diálogo (con RFC, correo y teléfono); null abre el alta.
const clienteEnEdicion = ref(null)

// Alta y edición de clientes de la cartera (rebanada 100): permiso por persona «Modificar mi cartera de clientes».
const puedeDarDeAlta = computed(() => puedeDarDeAltaClientesPropios(session))
const puedeEditarCartera = computed(() => puedeEditarClientesPropios(session))

// «Cambiar contraseña» está desactivado de momento (decisión del usuario, 2026-11-11).
// Para volver a mostrar el botón y el diálogo basta con poner true.
const CAMBIO_CONTRASENA_HABILITADO = false

// «Avisos en este equipo»: la preferencia es por equipo (la guarda el notificador en localStorage).
const notificador = crearNotificadorNavegador()
// Web Push: al apagar el interruptor también se quita la suscripción de este equipo.
const notificadorPush = crearNotificadorPush()
const avisosActivos = ref(notificador.activas())
const avisosBloqueados = ref(notificador.permiso() === 'denied')
// Último resultado al pedir el permiso: si la ventana se cerró o el navegador no contestó, se explica aquí.
const resultadoActivacion = ref('')
// Administrador, sistemas y recepcionista no tienen secciones a la derecha: solo «Mi cuenta».
const hayColumnaDerecha = computed(
  () => session.esContador || session.esAuxiliar || session.trabajaCasos,
)

const textoAyudaAvisos = computed(() => {
  if (avisosBloqueados.value) return mensajeDeActivacion('denied')
  return (
    mensajeDeActivacion(resultadoActivacion.value) ||
    'Recibe una notificación en este equipo cuando llegue un aviso y no estés viendo la app. Al apagarlo dejarás de recibirlas en este equipo, pero el permiso del navegador sigue concedido: para retirarlo usa la configuración del sitio (candado junto a la dirección).'
  )
})

const cambiarAvisos = async (encender) => {
  if (!encender) {
    notificador.desactivar()
    avisosActivos.value = false
    await notificadorPush.desactivar()
    return
  }
  resultadoActivacion.value = ''
  const resultado = await notificador.activar()
  avisosActivos.value = notificador.activas()
  avisosBloqueados.value = resultado === 'denied'
  resultadoActivacion.value = resultado
  if (resultado === 'granted') {
    const conPush = (await notificadorPush.activar()) === 'suscrito'
    $q.notify({
      type: 'positive',
      message: conPush
        ? 'Listo: te avisaremos aunque la app esté cerrada'
        : 'Listo: te avisaremos aunque no estés viendo la app',
    })
  }
}

// «Mi cuenta»: datos de la cuenta de la sesión. Si fallan, solo esa sección muestra el error.
const perfil = ref(null)
const cargandoPerfil = ref(true)
const errorPerfil = ref(null)

const mensajeErrorPerfil = computed(() => errorPerfil.value?.mensaje ?? 'los datos de tu cuenta.')
const inicialesCuenta = computed(() =>
  formatearIniciales(perfil.value?.nombre ?? session.nombreVisible),
)
const cuentaCreada = computed(() => fechaParaFormulario(perfil.value?.creado_en))
// DD-MM-AAAA HH:mm; la API entrega AAAA-MM-DD HH:mm:ss en hora local.
const ultimoInicio = computed(() => {
  const texto = perfil.value?.ultimo_acceso_en
  return texto ? `${fechaParaFormulario(texto)} ${texto.slice(11, 16)}` : ''
})

const cargarPerfil = async () => {
  cargandoPerfil.value = true
  errorPerfil.value = null
  try {
    perfil.value = await obtenerPerfil()
  } catch (error) {
    errorPerfil.value = error ?? {}
  } finally {
    cargandoPerfil.value = false
  }
}

// «Contador que apoyas» (solo auxiliar): la acción del store no guarda estado, la lista es de esta vista.
const contadoresQueApoyo = ref([])
const cargandoContadores = ref(false)
const errorContadores = ref(null)

const cargarContadoresQueApoyo = async () => {
  cargandoContadores.value = true
  errorContadores.value = null
  const resultado = await auxiliares.listarContadoresQueMeTienenComoAuxiliar(Number(session.id))
  if (resultado.ok) {
    contadoresQueApoyo.value = resultado.contadores ?? []
  } else {
    errorContadores.value = resultado.error ?? {}
  }
  cargandoContadores.value = false
}

// «Mi cartera de clientes»: cartera real del catálogo + cifras de casos por cliente_id (por nombre solo los casos sin ligar).
const CLIENTES_SIN_BUSCADOR = 8
const busquedaCliente = ref('')

const carteraCatalogo = ref([])
const carteraCargando = ref(true)
const carteraError = ref(null)

const cartera = computed(() =>
  combinarCarteraConCasos(carteraCatalogo.value, cases.casos, Number(session.id)),
)
const clientesVisibles = computed(() => filtrarClientes(cartera.value, busquedaCliente.value ?? ''))
const textoTotalClientes = computed(() =>
  cartera.value.length === 1 ? '1 cliente' : `${cartera.value.length} clientes`,
)
const textoAbiertos = (n) =>
  n === 0 ? 'Sin casos abiertos' : n === 1 ? '1 abierto' : `${n} abiertos`
const textoFinalizados = (n) => (n === 1 ? '1 finalizado' : `${n} finalizados`)

async function cargarCartera() {
  if (!session.trabajaCasos) return
  carteraCargando.value = true
  carteraError.value = null
  try {
    carteraCatalogo.value = await listarMiCartera({ detalle: puedeEditarCartera.value })
  } catch (error) {
    carteraError.value = error
  } finally {
    carteraCargando.value = false
  }
}

async function recargarCarteraEnSilencio() {
  if (!session.trabajaCasos) return
  try {
    carteraCatalogo.value = await listarMiCartera({ detalle: puedeEditarCartera.value })
  } catch {
    // Silencioso: no se presenta como fallo del guardado
  }
}

const screenStateName = computed(() => {
  if (auxiliares.cargando) return SCREEN_STATES.loading
  if (auxiliares.error) return SCREEN_STATES.error
  return SCREEN_STATES.content
})

const mensajeError = computed(() => auxiliares.error?.mensaje ?? 'tus auxiliares.')
const guardando = computed(() => auxiliares.guardando)

const inicialesDe = (nombre) => {
  return nombre
    .split(' ')
    .filter(Boolean)
    .map((p) => p[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)
}

// Resultado del diálogo «Agregar auxiliares»: si alguno falló, se dice cuál y por qué.
const alAsignar = ({ asignados, fallidos }) => {
  if (asignados > 0) {
    $q.notify({
      type: 'positive',
      message: asignados === 1 ? 'Auxiliar asignado.' : `${asignados} auxiliares asignados.`,
    })
  }
  if (fallidos.length > 0) {
    $q.notify({
      type: 'negative',
      message:
        fallidos.length === 1
          ? 'No se pudo asignar a un auxiliar.'
          : `No se pudo asignar a ${fallidos.length} auxiliares.`,
      caption: fallidos[0].error?.mensaje ?? 'Revisa tu conexión y vuelve a intentarlo.',
      timeout: 8000,
    })
  }
}

const DIALOGO = {
  transitionShow: 'dialogo-entra',
  transitionHide: 'dialogo-sale',
  transitionDuration: 220,
}

// Quitar se confirma: un toque basta y el auxiliar deja de ver tus casos.
const confirmarQuitar = (auxiliar) => {
  $q.dialog({
    ...DIALOGO,
    title: '¿Quitar auxiliar?',
    message: `${auxiliar.nombre} dejará de ver tus casos y de poder cambiar su estado. Se le avisará, y también a los administradores.`,
    cancel: {
      label: 'Cancelar',
      flat: true,
      noCaps: true,
      class: 'control-touch boton-presionable',
    },
    ok: {
      label: 'Quitar',
      color: 'dg-error',
      noCaps: true,
      unelevated: true,
      class: 'control-touch boton-presionable',
    },
    focus: 'cancel',
  }).onOk(async () => {
    const resultado = await auxiliares.quitarAuxiliar(Number(session.id), auxiliar.id)
    if (resultado.ok) {
      $q.notify({ type: 'positive', message: `${auxiliar.nombre} ya no es tu auxiliar.` })
    } else {
      $q.notify({
        type: 'negative',
        message: 'No se pudo quitar el auxiliar.',
        caption: resultado.error?.mensaje ?? 'Revisa tu conexión y vuelve a intentarlo.',
        timeout: 8000,
      })
    }
  })
}

const retry = () => {
  auxiliares.reintentar()
}

const retryCartera = () => {
  cargarCartera()
}

const alVincular = async (resultado) => {
  $q.notify({
    type: 'positive',
    message:
      resultado.vinculados === 1
        ? 'Se vinculó 1 cliente.'
        : `Se vincularon ${resultado.vinculados} clientes.`,
    caption:
      resultado.yaEstaban > 0
        ? `${resultado.yaEstaban} ${resultado.yaEstaban === 1 ? 'ya estaba' : 'ya estaban'} en tu cartera.`
        : undefined,
  })
  await recargarCarteraEnSilencio()
}

// Un auxiliar con permiso también ve los clientes de su contador: puede editarlos, pero el vínculo no es suyo.
const esDeMiContador = (cliente) =>
  carteraCatalogo.value.find((fila) => fila.id === cliente.id)?.es_de_mi_contador === true

const abrirNuevoCliente = () => {
  clienteEnEdicion.value = null
  dialogoClienteAbierto.value = true
}

const abrirEditarCliente = (cliente) => {
  // Se pasa la fila del catálogo (con sus datos completos), no la que trae las cifras de casos.
  clienteEnEdicion.value = carteraCatalogo.value.find((fila) => fila.id === cliente.id) ?? null
  if (clienteEnEdicion.value) dialogoClienteAbierto.value = true
}

const alGuardarCliente = async (cliente, fueEdicion) => {
  $q.notify({
    type: 'positive',
    message: fueEdicion
      ? `Se guardaron los datos de «${cliente.nombre}».`
      : `Se agregó «${cliente.nombre}» a tu cartera con la clave ${cliente.clave}.`,
  })
  await recargarCarteraEnSilencio()
}

// Reentrada de «Quitar»: una confirmación abierta o una petición en curso bloquean otra pulsación.
const quitandoClienteId = ref(null)
let confirmandoQuitar = false

async function confirmarQuitarDeCartera(cliente) {
  if (quitandoClienteId.value !== null || confirmandoQuitar) return
  confirmandoQuitar = true
  const inactivo = !cliente.activo
  const mensajeBase = `Dejarás de verlo en Mi cartera, Mis actividades y Documentos. El cliente no se borra.`
  const mensaje = inactivo
    ? `${mensajeBase} Está inactivo: no podrás volver a vincularlo hasta que un administrador lo active.`
    : mensajeBase

  $q.dialog({
    ...DIALOGO,
    title: `¿Quitar a «${cliente.nombre}» de tu cartera?`,
    message: mensaje,
    cancel: {
      label: 'Cancelar',
      flat: true,
      noCaps: true,
      class: 'control-touch boton-presionable',
    },
    ok: {
      label: 'Quitar',
      color: 'dg-error',
      noCaps: true,
      unelevated: true,
      class: 'control-touch boton-presionable',
    },
    focus: 'cancel',
  })
    .onOk(async () => {
      // Un segundo clic en «Quitar» mientras el diálogo se cierra vuelve a disparar onOk.
      if (quitandoClienteId.value !== null) return
      quitandoClienteId.value = cliente.id
      try {
        await quitarVinculo(cliente.id)
        $q.notify({
          type: 'positive',
          message: `Cliente «${cliente.nombre}» quitado de tu cartera.`,
        })
        await recargarCarteraEnSilencio()
      } catch (error) {
        if (error?.codigoHttp === 404 || error?.estado === 'no_encontrado') {
          $q.notify({ type: 'info', message: 'Ese cliente ya no estaba en tu cartera.' })
          await recargarCarteraEnSilencio()
          return
        }
        $q.notify({
          type: 'negative',
          message: `No se pudo quitar a «${cliente.nombre}».`,
          caption: error?.mensaje ?? 'Revisa tu conexión y vuelve a intentarlo.',
          timeout: 8000,
          actions: [
            {
              label: 'Reintentar',
              color: 'dg-texto-claro',
              noCaps: true,
              handler: () => confirmarQuitarDeCartera(cliente),
            },
          ],
        })
      } finally {
        quitandoClienteId.value = null
      }
    })
    .onDismiss(() => {
      confirmandoQuitar = false
    })
}

onMounted(() => {
  cargarPerfil()
  if (session.trabajaCasos && leeCasos.value) cases.cargarCasos()
  if (session.trabajaCasos) cargarCartera()
  // El auxiliar no gestiona auxiliares: no se piden sus datos.
  if (session.esContador) {
    auxiliares.cargarAuxiliares(Number(session.id))
  }
  if (session.esAuxiliar) {
    cargarContadoresQueApoyo()
  }
})

/*
 * Tiempo real sin esqueletos: al volver a la ventana o con un aviso (por ejemplo, el despacho
 * cambió tu equipo) se releen cuenta, cartera y equipo. Un fallo conserva lo que ya se ve.
 */
const refrescarEnSilencio = async () => {
  if (session.trabajaCasos && leeCasos.value) {
    cases.refrescarEnSilencio()
    await recargarCarteraEnSilencio()
  }
  if (session.esContador) auxiliares.refrescarAuxiliaresEnSilencio(Number(session.id))
  if (session.esAuxiliar && !cargandoContadores.value) {
    const resultado = await auxiliares.listarContadoresQueMeTienenComoAuxiliar(Number(session.id))
    if (resultado.ok) {
      contadoresQueApoyo.value = resultado.contadores ?? []
      errorContadores.value = null
    }
  }
  if (!cargandoPerfil.value) {
    try {
      perfil.value = await obtenerPerfil()
      errorPerfil.value = null
    } catch {
      // Se conservan los datos de la cuenta que ya se ven.
    }
  }
}

const alVolver = () => {
  if (document.visibilityState === 'visible') refrescarEnSilencio()
}
document.addEventListener('visibilitychange', alVolver)

const dejarDeEscuchar = [
  eventos.escuchar('aviso-nuevo', refrescarEnSilencio),
  // Si la conexión se cayó, pudo perderse algún aviso
  eventos.escuchar('reconectado', refrescarEnSilencio),
]
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', alVolver)
  dejarDeEscuchar.forEach((dejar) => dejar())
})
</script>

<style scoped>
.auxiliares-page {
  padding: 16px;
}

/* Cabecera de «Mis auxiliares» y «Mi cartera»: título (y cifra) a la izquierda, la acción a la
   derecha y el texto de ayuda debajo. Las dos acciones se ven igual (decisión del usuario). */
.perfil-seccion__cabecera {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
  margin-bottom: 16px;
}

.perfil-seccion__titulos {
  display: flex;
  flex: 1 1 auto;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 12px;
  min-width: 0;
}

.perfil-seccion__titulos .perfil-page__titulo-seccion {
  margin: 0;
}

/* Texto a la izquierda e icono en su propio bloque a la derecha, separado por una línea; al pasar
   el mouse el bloque cubre el botón (idea de Uiverse, EmaCoto/breezy-cobra-71). El relleno
   derecho deja sitio al bloque, que va encima del texto. */
.perfil-seccion__cabecera > .q-btn {
  flex: 0 0 auto;
  padding: 0 56px 0 16px;
}

.perfil-seccion__cabecera > .q-btn :deep(.q-btn__content) {
  flex-wrap: nowrap;
  justify-content: flex-start;
}

.perfil-seccion__cabecera > .q-btn :deep(.block) {
  transition: transform 300ms var(--dg-curva-salida);
}

.perfil-seccion__cabecera > .q-btn :deep(.on-right) {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  box-sizing: border-box;
  width: 44px;
  height: auto;
  margin: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 20px;
  /* Borde completo: el fondo del bloque tapaba el contorno del botón arriba, a la derecha y abajo. */
  border: 1px solid currentColor;
  border-radius: 0 4px 4px 0;
  background: var(--dg-fondo-seleccion);
  transition: width 300ms var(--dg-curva-salida);
}

/* Solo con mouse: en el celular el hover se queda pegado tras un toque. Con el foco del teclado
   no se anima, para no tapar el texto a quien navega con Tab. */
@media (hover: hover) and (pointer: fine) {
  .perfil-seccion__cabecera > .q-btn:hover :deep(.on-right) {
    width: 100%;
    border-radius: 4px;
  }

  .perfil-seccion__cabecera > .q-btn:hover :deep(.block) {
    transform: translateX(24px);
  }
}

@media (prefers-reduced-motion: reduce) {
  .perfil-seccion__cabecera > .q-btn :deep(.on-right),
  .perfil-seccion__cabecera > .q-btn :deep(.block) {
    transition: none;
  }
}

.perfil-seccion__cabecera > .auxiliares-page__lead {
  flex: 1 1 100%;
}

/* Una columna en celular y tableta; desde 1024 px «Mi cuenta» queda fija a la izquierda. */
.perfil-page__rejilla {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.perfil-page__tarjeta {
  border-color: var(--dg-borde);
  border-radius: 8px;
}

/* Sin columna derecha, «Mi cuenta» no se estira a todo el ancho ni queda en 340 px. */
.perfil-page__cuenta--sola {
  width: 100%;
  max-width: 560px;
}

.perfil-page__titulo-seccion {
  margin: 0 0 12px;
  color: var(--dg-texto);
  font-size: 1.1rem;
  font-weight: 600;
}

.perfil-cuenta__identidad {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 8px;
}

.perfil-cuenta__avatar {
  flex: 0 0 auto;
  background: var(--dg-fondo-seleccion);
  color: var(--dg-acento);
  font-weight: 600;
}

.perfil-cuenta__textos {
  min-width: 0;
}

.perfil-cuenta__nombre,
.perfil-cuenta__rol {
  margin: 0;
  line-height: 1.3;
  overflow-wrap: anywhere;
}

.perfil-cuenta__nombre {
  color: var(--dg-texto);
  font-weight: 600;
}

.perfil-cuenta__rol {
  color: var(--dg-texto-secundario);
  font-size: 0.85rem;
}

.perfil-avisos {
  margin-top: 8px;
}

.perfil-avisos__ayuda {
  margin: 4px 0 0;
  color: var(--dg-texto-secundario);
  font-size: 0.85rem;
  line-height: 1.4;
}

.perfil-cuenta__cambiar-contrasena {
  margin-top: 12px;
}

.perfil-dato {
  padding-right: 0;
  padding-left: 0;
}

.perfil-dato__etiqueta {
  color: var(--dg-texto-secundario);
  font-size: 0.85rem;
}

.perfil-dato__valor {
  color: var(--dg-texto);
  overflow-wrap: anywhere;
}

.auxiliares-page__lead {
  margin: 0;
  color: var(--dg-texto-secundario);
  font-size: 0.95rem;
  line-height: 1.5;
  flex: 1 1 260px;
  min-width: 0;
}

.auxiliares-page__lista {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.auxiliares-page__lista-titulo {
  margin: 0;
  padding: 0;
  color: var(--dg-texto-secundario);
  font-size: 0.85rem;
  font-weight: 600;
}

/* El tamaño va en las props de q-avatar: un font-size aquí lo encogía a 14 px. */
.auxiliar-item__avatar {
  background: var(--dg-fondo-seleccion);
  color: var(--dg-acento);
  font-weight: 600;
}

.auxiliar-item__nombre {
  color: var(--dg-texto);
  overflow-wrap: anywhere;
}

.auxiliares-page__q-list {
  border-color: var(--dg-borde);
  border-radius: 6px;
  overflow: hidden;
}

/* En el celular la acción baja bajo el texto de ayuda y ocupa todo el ancho. */
@media (max-width: 599px) {
  .perfil-seccion__cabecera > .q-btn {
    order: 4;
    flex: 1 1 100%;
  }
}

@media (min-width: 1024px) {
  .auxiliares-page {
    padding: 20px 24px;
  }

  .perfil-page__rejilla {
    flex-direction: row;
    align-items: flex-start;
  }

  .perfil-page__cuenta {
    flex: 0 0 340px;
  }

  .perfil-page__cuenta--sola {
    flex: 1 1 auto;
  }

  .perfil-page__derecha {
    flex: 1 1 0;
    min-width: 0;
  }
}

/* Columna derecha: «Mis auxiliares» (solo contador) y «Mi cartera de clientes» una bajo otra. */
.perfil-page__derecha {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.cartera__total {
  color: var(--dg-texto-secundario);
  font-size: 0.9rem;
  font-variant-numeric: tabular-nums;
}

.cartera__enlace {
  color: var(--dg-acento);
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 2px;
}

.cartera__enlace:focus-visible {
  outline: 2px solid var(--dg-acento);
  outline-offset: 2px;
  border-radius: 2px;
}

.cartera__sin-resultados {
  margin: 0;
  padding: 12px 0;
  color: var(--dg-texto-secundario);
  overflow-wrap: anywhere;
}

/* Más de 8 clientes: la lista se desplaza dentro de la tarjeta. */
.cartera__lista--scroll {
  max-height: 420px;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.cartera-item__nombre {
  color: var(--dg-texto);
  font-weight: 500;
  overflow-wrap: anywhere;
}

.cartera-item__marca {
  margin-top: 4px;
}

/* Solo «Importante» lleva color, y siempre junto a su texto e icono. */
.cartera-item__importante {
  margin: 0;
  background: var(--dg-importante-fondo);
  color: var(--dg-importante-texto);
  font-weight: 600;
}

/* Abiertos y finalizados en bloques separados: sin flex se leían pegados («abiertos0»). */
.cartera-item__cifras {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  text-align: right;
  font-variant-numeric: tabular-nums;
  flex: 1 1 auto;
}

.cartera-item__abiertos {
  color: var(--dg-texto);
  font-size: 0.9rem;
  font-weight: 600;
}

/* Sin casos abiertos no hay nada que destacar: el peso queda para las filas con trabajo. */
.cartera-item__abiertos--sin {
  color: var(--dg-texto-secundario);
  font-weight: 400;
}

.cartera-item__finalizados {
  color: var(--dg-texto-secundario);
  font-size: 0.85rem;
}

/* Cifras y «Quitar» en una sola línea: la fila no crece al doble de alto. */
.cartera-item__acciones {
  display: flex;
  flex-direction: row;
  flex-wrap: nowrap;
  align-items: center;
  gap: 16px;
  min-width: 180px;
}

.cartera-item__quitar,
.cartera-item__editar {
  min-height: 44px;
  white-space: nowrap;
}

.cartera-item__sin-clave {
  margin-top: 4px;
}

.cartera-item__chip-sin-clave {
  margin: 0;
}

.cartera-item__inactivo {
  margin-top: 4px;
}

.cartera-item__chip-inactivo {
  margin: 0;
}

/*
 * Responsive: en móvil los datos ocupan la primera línea y las cifras con «Quitar» la segunda.
 * Antes la columna del nombre quedaba en 0 px y el nombre se partía letra por letra.
 */
@media (max-width: 599px) {
  .cartera-item {
    flex-wrap: wrap;
  }

  .cartera-item__datos {
    flex: 1 1 100%;
  }

  .cartera-item__acciones {
    flex: 1 1 100%;
    flex-direction: row;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    min-width: 0;
    margin-top: 8px;
    padding-left: 0;
  }

  .cartera-item__cifras {
    flex-direction: row;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0 8px;
    text-align: left;
  }

  .cartera-item__quitar,
  .cartera-item__editar {
    flex: 0 0 auto;
  }
}
</style>
