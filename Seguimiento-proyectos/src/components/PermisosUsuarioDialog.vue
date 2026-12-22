<template>
  <q-dialog
    v-model="dialogoAbierto"
    :persistent="guardando || hayDatosSinGuardar"
    transition-show="dialogo-entra"
    transition-hide="dialogo-sale"
    :transition-duration="220"
    aria-labelledby="permisos-titulo"
    @before-show="cargar"
    @hide="limpiar"
    @shake="pedirDescartar"
  >
    <q-card class="permisos-dialogo">
      <q-card-section class="permisos-dialogo__cabecera">
        <h2 id="permisos-titulo" class="permisos-dialogo__titulo">
          Permisos de {{ cuenta?.nombre }}
        </h2>
        <p class="permisos-dialogo__ayuda">
          Elige a qué módulos y secciones entra esta persona. Cada sección parte del nivel que da su
          rol; si eliges otro, se guarda como excepción. Los cambios se aplican en su siguiente
          petición, y el menú se actualiza cuando recargue su perfil.
        </p>
      </q-card-section>

      <q-tabs
        v-if="form"
        v-model="pestana"
        align="left"
        mobile-arrows
        outside-arrows
        active-color="primary"
        indicator-color="primary"
        class="permisos-pestanas"
      >
        <q-tab
          v-for="modulo in form.modulos"
          :key="modulo.modulo"
          :name="modulo.modulo"
          no-caps
          class="permisos-pestana"
        >
          <div class="permisos-pestana__contenido">
            <span>{{ NOMBRES_MODULO[modulo.modulo] }}</span>
            <q-badge
              v-if="excepcionesDe(modulo) > 0"
              color="dg-aviso-fondo"
              text-color="dg-aviso-texto"
              :label="excepcionesDe(modulo)"
              :aria-label="`${excepcionesDe(modulo)} secciones distintas del rol`"
            >
              <q-tooltip>Secciones con un nivel distinto al de su rol</q-tooltip>
            </q-badge>
            <template v-if="!modulo.tieneAcceso">
              <q-icon name="block" size="xs" aria-hidden="true" />
              <span class="sr-only">Sin acceso</span>
            </template>
          </div>
        </q-tab>
      </q-tabs>

      <q-card-section class="permisos-dialogo__cuerpo">
        <q-skeleton v-if="cargando" type="rect" height="160px" />
        <div v-else-if="error" class="error-banner permisos-dialogo__error" role="alert">
          <span>{{ error }}</span>
          <q-btn
            flat
            no-caps
            dense
            icon="refresh"
            label="Reintentar"
            class="boton-tonal control-touch boton-presionable"
            @click="cargar"
          />
        </div>

        <template v-else-if="form">
          <q-tab-panels v-model="pestana" animated class="permisos-paneles">
            <q-tab-panel
              v-for="modulo in form.modulos"
              :key="modulo.modulo"
              :name="modulo.modulo"
              class="permisos-modulo"
            >
              <div class="permisos-modulo__cabecera">
                <h3 class="permisos-modulo__titulo">{{ NOMBRES_MODULO[modulo.modulo] }}</h3>
                <div v-if="modulo.modulo === 'seguimiento'" class="permisos-modulo__controles">
                  <q-toggle
                    :model-value="modulo.tieneAcceso"
                    label="Tiene acceso"
                    :disable="guardando || esAdministrador || esSistemas"
                    @update:model-value="(valor) => cambiarAccesoSeguimiento(form, valor)"
                  >
                    <q-tooltip>
                      {{
                        esAdministrador
                          ? 'Una cuenta administradora siempre tiene acceso a Seguimiento.'
                          : esSistemas
                            ? 'Sistemas entra a Seguimiento por sus secciones; cámbialas abajo.'
                            : 'Quita o devuelve el acceso de esta persona a Seguimiento. No cambia su rol general.'
                      }}
                    </q-tooltip>
                  </q-toggle>
                </div>
                <div v-else-if="modulo.modulo === 'sat'" class="permisos-modulo__controles">
                  <q-toggle
                    :model-value="modulo.tieneAcceso"
                    label="Tiene acceso"
                    :disable="guardando || esAdministrador"
                    @update:model-value="(valor) => cambiarAccesoSat(form, valor)"
                  >
                    <q-tooltip>
                      {{
                        esAdministrador
                          ? 'Una cuenta administradora siempre tiene acceso a Monitoreo SAT.'
                          : 'Quita o devuelve el acceso de esta persona a Monitoreo SAT. No cambia su rol general.'
                      }}
                    </q-tooltip>
                  </q-toggle>
                </div>
                <div v-else-if="modulo.modulo === 'documentos'" class="permisos-modulo__controles">
                  <q-toggle
                    :model-value="modulo.tieneAcceso"
                    label="Tiene acceso"
                    :disable="guardando || esAdministrador"
                    @update:model-value="(valor) => cambiarAccesoDocumentos(form, valor)"
                  >
                    <q-tooltip>
                      {{
                        esAdministrador
                          ? 'Una cuenta administradora siempre tiene acceso a Documentos.'
                          : 'Activa o quita el acceso de esta persona a Recepción de documentos.'
                      }}
                    </q-tooltip>
                  </q-toggle>
                  <q-select
                    :model-value="modulo.rol"
                    :options="OPCIONES_ROL_DOCUMENTOS"
                    label="Rol en Documentos"
                    emit-value
                    map-options
                    outlined
                    dense
                    options-dense
                    dropdown-icon="expand_more"
                    popup-content-class="menu-seleccion-custom"
                    transition-show="jump-down"
                    transition-hide="jump-up"
                    :transition-duration="180"
                    class="selector-moderno permisos-modulo__rol"
                    :disable="guardando || !modulo.tieneAcceso"
                    @update:model-value="(rol) => cambiarRolDocumentos(form, rol)"
                    @popup-show="selectorAbierto = true"
                    @popup-hide="selectorAbierto = false"
                  >
                    <template #prepend><q-icon name="badge" aria-hidden="true" /></template>
                    <q-tooltip v-if="!selectorAbierto">
                      El rol da el nivel de cada sección; abajo puedes cambiar secciones sueltas.
                    </q-tooltip>
                  </q-select>
                </div>
                <div v-else-if="modulo.modulo === 'rh'" class="permisos-modulo__controles">
                  <q-toggle
                    :model-value="modulo.tieneAcceso"
                    label="Tiene acceso"
                    :disable="guardando || esAdministrador"
                    @update:model-value="(valor) => cambiarAccesoRh(form, valor)"
                  >
                    <q-tooltip>
                      {{
                        esAdministrador
                          ? 'Una cuenta administradora siempre tiene acceso a Solicitud de Permisos.'
                          : 'Activa o quita el acceso de esta persona a Solicitud de Permisos.'
                      }}
                    </q-tooltip>
                  </q-toggle>
                  <q-select
                    :model-value="modulo.rol"
                    :options="OPCIONES_ROL_RH"
                    label="Rol en RH"
                    emit-value
                    map-options
                    outlined
                    dense
                    options-dense
                    dropdown-icon="expand_more"
                    popup-content-class="menu-seleccion-custom"
                    transition-show="jump-down"
                    transition-hide="jump-up"
                    :transition-duration="180"
                    class="selector-moderno permisos-modulo__rol"
                    :disable="guardando || !modulo.tieneAcceso"
                    @update:model-value="(rol) => cambiarRolRh(form, rol)"
                    @popup-show="selectorAbierto = true"
                    @popup-hide="selectorAbierto = false"
                  >
                    <template #prepend><q-icon name="badge" aria-hidden="true" /></template>
                    <q-tooltip v-if="!selectorAbierto">
                      RH aprueba y gestiona; Empleado pide y consulta. Abajo puedes cambiar
                      secciones sueltas.
                    </q-tooltip>
                  </q-select>
                </div>
              </div>

              <p v-if="modulo.modulo === 'seguimiento'" class="permisos-modulo__nota">
                <template v-if="esAdministrador">
                  Es una cuenta administradora: siempre tiene acceso a Seguimiento. Aquí solo
                  ajustas cada sección.
                </template>
                <template v-else-if="esSistemas">
                  Sistemas entra a Seguimiento solo por las secciones de abajo (por su rol, Mi
                  Calendario). Para quitárselo, cambia esas secciones; su rol general no cambia.
                </template>
                <template v-else-if="modulo.tieneAcceso">
                  Su rol general es {{ formatearRol(modulo.rol) }} y no cambia. Si quitas el acceso,
                  todas las secciones quedan en «Sin acceso»; al volver a darlo, cada una regresa al
                  nivel de su rol.
                </template>
                <template v-else>
                  Sin acceso a Seguimiento. Activa «Tiene acceso» para que cada sección vuelva al
                  nivel de su rol ({{ formatearRol(modulo.rol) }}).
                </template>
              </p>
              <p v-else-if="modulo.modulo === 'sat'" class="permisos-modulo__nota">
                <template v-if="esAdministrador">
                  Es una cuenta administradora: siempre tiene acceso a Monitoreo SAT. Aquí solo
                  ajustas la sección.
                </template>
                <template v-else-if="modulo.tieneAcceso">
                  Su rol general es {{ formatearRol(modulo.rol) }} y no cambia. Si quitas el acceso,
                  la sección queda en «Sin acceso»; al volver a darlo, regresa al nivel de su rol.
                </template>
                <template v-else>
                  Sin acceso a Monitoreo SAT. Activa «Tiene acceso» para que la sección tome el
                  nivel de su rol ({{ formatearRol(modulo.rol) }}).
                </template>
              </p>
              <p v-else-if="modulo.modulo === 'rh'" class="permisos-modulo__nota">
                <template v-if="esAdministrador">
                  Es una cuenta administradora: siempre tiene acceso a Solicitud de Permisos con el
                  rol RH. Puedes darle otro rol dentro del módulo.
                </template>
                <template v-else-if="!modulo.tieneAcceso">
                  Sin acceso a Solicitud de Permisos. Activa «Tiene acceso» para elegir su rol y sus
                  secciones.
                </template>
                <template v-else>
                  Solo el rol RH aprueba solicitudes y gestiona incapacidades y vacaciones; un
                  empleado pide y consulta.
                </template>
              </p>
              <p v-else-if="esAdministrador" class="permisos-modulo__nota">
                Es una cuenta administradora: siempre tiene acceso a Documentos. Puedes darle otro
                rol dentro del módulo.
              </p>
              <p v-else-if="!modulo.tieneAcceso" class="permisos-modulo__nota">
                Sin acceso a Documentos. Activa «Tiene acceso» para elegir su rol y sus secciones.
              </p>

              <q-list separator class="permisos-modulo__lista">
                <q-item
                  v-for="seccion in modulo.secciones"
                  :key="seccion.seccion"
                  class="permisos-seccion"
                >
                  <q-item-section class="permisos-seccion__texto">
                    <q-item-label class="permisos-seccion__nombre">
                      {{ nombreDeSeccion(modulo.modulo, seccion.seccion) }}
                    </q-item-label>
                    <q-item-label caption>
                      {{ ayudaDeSeccion(modulo.modulo, seccion.seccion) }}
                    </q-item-label>
                    <q-item-label caption class="permisos-seccion__rol">
                      Según su rol: {{ etiquetaNivel(seccion.nivelDelRol) }}
                      <q-chip
                        v-if="modulo.tieneAcceso && seccion.nivel !== seccion.nivelDelRol"
                        dense
                        square
                        icon="tune"
                        color="dg-aviso-fondo"
                        text-color="dg-aviso-texto"
                        label="Distinto del rol"
                        class="permisos-seccion__distinto"
                      />
                    </q-item-label>
                    <q-item-label
                      v-if="notaDeSeccion(modulo.modulo, modulo.rol, seccion.seccion)"
                      caption
                      class="permisos-seccion__nota"
                    >
                      {{ notaDeSeccion(modulo.modulo, modulo.rol, seccion.seccion) }}
                    </q-item-label>
                  </q-item-section>
                  <q-item-section class="permisos-seccion__control">
                    <q-select
                      v-model="seccion.nivel"
                      :options="
                        opcionesDeNivel(modulo.modulo, modulo.rol, seccion.seccion, seccion.nivel)
                      "
                      :aria-label="`Nivel de acceso a ${nombreDeSeccion(modulo.modulo, seccion.seccion)}`"
                      emit-value
                      map-options
                      outlined
                      dense
                      options-dense
                      dropdown-icon="expand_more"
                      popup-content-class="menu-seleccion-custom"
                      transition-show="jump-down"
                      transition-hide="jump-up"
                      :transition-duration="180"
                      class="selector-moderno"
                      :disable="guardando || !modulo.tieneAcceso"
                      @popup-show="selectorAbierto = true"
                      @popup-hide="selectorAbierto = false"
                    >
                      <q-tooltip v-if="!selectorAbierto">
                        Elige qué puede hacer en «{{
                          nombreDeSeccion(modulo.modulo, seccion.seccion)
                        }}».
                      </q-tooltip>
                    </q-select>
                  </q-item-section>
                </q-item>
              </q-list>
            </q-tab-panel>
          </q-tab-panels>
        </template>
      </q-card-section>

      <q-card-actions class="permisos-dialogo__acciones">
        <q-btn
          flat
          no-caps
          icon="restart_alt"
          label="Restablecer según el rol"
          class="boton-tonal control-touch boton-presionable permisos-dialogo__restablecer"
          :disable="guardando || !form || !hayDiferenciasConElRol(form)"
          @click="restablecer"
        >
        </q-btn>
        <q-space />
        <q-btn
          flat
          no-caps
          label="Cancelar"
          class="boton-tonal control-touch boton-presionable"
          :disable="guardando"
          @click="cerrar"
        />
        <q-btn
          unelevated
          no-caps
          label="Guardar"
          color="primary"
          class="boton-moderno control-touch boton-presionable"
          :disable="cargando || Boolean(error) || !form"
          :loading="guardando"
          @click="guardar"
        />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useQuasar } from 'quasar'

import { guardarPermisosDeCuenta, obtenerPermisosDeCuenta } from '../services/ajustesService.js'
import { formatearRol } from '../utils/formateadores.js'
import {
  NOMBRES_MODULO,
  OPCIONES_ROL_DOCUMENTOS,
  OPCIONES_ROL_RH,
  ayudaDeSeccion,
  cambiarAccesoDocumentos,
  cambiarAccesoRh,
  cambiarAccesoSat,
  cambiarAccesoSeguimiento,
  cambiarRolDocumentos,
  cambiarRolRh,
  cuerpoParaGuardar,
  etiquetaNivel,
  formularioDesdeDetalle,
  hayCambiosDePermisos,
  hayDiferenciasConElRol,
  nombreDeSeccion,
  notaDeSeccion,
  opcionesDeNivel,
  restablecerSegunRol,
} from '../utils/permisosUsuario.js'

/*
 * Directorio de Usuarios: módulos y secciones a los que entra una cuenta, con su nivel (sin acceso,
 * solo lectura o puede editar). El rol da el nivel de partida; por persona se guardan solo las
 * excepciones. Cada módulo tiene su interruptor «Tiene acceso»; el de Seguimiento no cambia el rol general:
 * apagarlo deja todas sus secciones en «Sin acceso» y encenderlo las devuelve al nivel del rol.
 */
const dialogoAbierto = defineModel({ type: Boolean, default: false })
const props = defineProps({
  /** Fila del directorio `{ id, nombre }`. */
  cuenta: { type: Object, default: null },
})
const emit = defineEmits(['guardado'])

const $q = useQuasar()
const DIALOGO = {
  transitionShow: 'dialogo-entra',
  transitionHide: 'dialogo-sale',
  transitionDuration: 220,
}

// Con una lista abierta no se muestra su tooltip: en celular quedaba pegado sobre las opciones.
const selectorAbierto = ref(false)

/** Lo que se cargó del servidor: contra él se calcula qué cambió. */
const original = ref(null)
/** Copia que edita el diálogo. */
const form = ref(null)
const cargando = ref(false)
const guardando = ref(false)
const error = ref('')

/** Módulo que se ve en las pestañas; al cargar se abre el primero. */
const pestana = ref('')

/** Secciones de un módulo con acceso cuyo nivel es distinto al de su rol (el número de la pestaña). */
const excepcionesDe = (modulo) =>
  modulo.tieneAcceso ? modulo.secciones.filter((s) => s.nivel !== s.nivelDelRol).length : 0

const rolGeneral = computed(() => form.value?.modulos.find((m) => m.modulo === 'seguimiento')?.rol)

/** Una cuenta administradora siempre tiene Seguimiento y Documentos: no se le quita el acceso. */
const esAdministrador = computed(() => rolGeneral.value === 'administrador')

/** Sistemas entra a Seguimiento solo por sus secciones (Mi Calendario): su interruptor va bloqueado. */
const esSistemas = computed(() => rolGeneral.value === 'usuarios_de_sistema')

const hayDatosSinGuardar = computed(
  () =>
    !cargando.value &&
    !error.value &&
    form.value !== null &&
    hayCambiosDePermisos(original.value, form.value),
)

const pedirDescartar = () => {
  if (guardando.value) return
  $q.dialog({
    ...DIALOGO,
    title: '¿Descartar los cambios?',
    message: 'Los permisos que cambiaste no se guardarán.',
    cancel: {
      label: 'Seguir editando',
      flat: true,
      noCaps: true,
      class: 'control-touch boton-presionable',
    },
    ok: {
      label: 'Descartar',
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
  if (guardando.value) return
  if (hayDatosSinGuardar.value) pedirDescartar()
  else dialogoAbierto.value = false
}

// Al cerrar se borra lo cargado: al abrir otra cuenta nunca se ven (ni se guardan) datos de la anterior.
const limpiar = () => {
  peticion++
  form.value = null
  original.value = null
  error.value = ''
  cargando.value = false
}

// Número de la última carga: una respuesta vieja (de otra cuenta) no pisa a la actual.
let peticion = 0

const cargar = async () => {
  const actual = ++peticion
  cargando.value = true
  error.value = ''
  form.value = null
  try {
    const detalle = await obtenerPermisosDeCuenta(props.cuenta.id)
    if (actual !== peticion) return
    original.value = formularioDesdeDetalle(detalle)
    form.value = formularioDesdeDetalle(detalle)
    pestana.value = form.value.modulos[0]?.modulo ?? ''
  } catch (fallo) {
    if (actual !== peticion) return
    error.value =
      fallo?.mensaje ?? 'No se pudieron cargar los permisos de esta cuenta. Intenta de nuevo.'
  } finally {
    if (actual === peticion) cargando.value = false
  }
}

const restablecer = () => {
  restablecerSegunRol(form.value)
}

const guardar = async () => {
  if (guardando.value) return
  if (!hayDatosSinGuardar.value) {
    dialogoAbierto.value = false
    return
  }
  guardando.value = true
  try {
    await guardarPermisosDeCuenta(
      props.cuenta.id,
      cuerpoParaGuardar(original.value, form.value).modulos,
    )
    dialogoAbierto.value = false
    $q.notify({ type: 'positive', message: `Permisos de ${props.cuenta.nombre} actualizados.` })
    emit('guardado', props.cuenta)
  } catch (fallo) {
    $q.notify({
      type: 'negative',
      message: 'No se guardaron los permisos.',
      caption: fallo?.mensaje,
      timeout: 8000,
    })
  } finally {
    guardando.value = false
  }
}
</script>

<style scoped>
.permisos-dialogo {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 720px;
  min-width: 0;
  /* Altura fija: al cambiar de pestaña el diálogo no se encoge ni crece. */
  height: min(90vh, 760px);
}

.permisos-pestanas {
  flex: 0 0 auto;
  border-bottom: 1px solid var(--dg-borde);
}

.permisos-pestana :deep(.q-tab__content) {
  min-height: 44px;
}

.permisos-pestana__contenido {
  display: flex;
  align-items: center;
  gap: 6px;
}

.permisos-paneles {
  background: transparent;
}

.permisos-dialogo__titulo {
  margin: 0 0 6px;
  color: var(--dg-texto);
  font-size: 1.15rem;
  line-height: 1.25;
  overflow-wrap: anywhere;
}

.permisos-dialogo__ayuda {
  margin: 0;
  color: var(--dg-texto-tenue);
  font-size: 0.85rem;
  line-height: 1.45;
}

.permisos-dialogo__cuerpo {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  gap: 12px;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
}

.permisos-dialogo__error {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.permisos-dialogo__acciones {
  flex-wrap: wrap;
  gap: 4px;
}

/* En celular: «Restablecer» arriba y «Cancelar» y «Guardar» juntos a la derecha. */
@media (max-width: 599.98px) {
  .permisos-dialogo__acciones {
    justify-content: flex-end;
  }

  .permisos-dialogo__restablecer {
    flex: 1 0 100%;
  }

  .permisos-dialogo__restablecer :deep(.q-btn__content) {
    justify-content: flex-start;
  }

  .permisos-dialogo__acciones :deep(.q-space) {
    display: none;
  }
}

.permisos-modulo {
  min-width: 0;
  padding: 4px 0 0;
}

.permisos-modulo__cabecera {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
}

.permisos-modulo__titulo {
  margin: 0;
  color: var(--dg-texto);
  font-size: 1rem;
  line-height: 1.3;
}

.permisos-modulo__controles {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
  min-width: 0;
}

.permisos-modulo__rol {
  min-width: 190px;
}

.permisos-modulo__nota {
  margin: 8px 0 0;
  color: var(--dg-texto-secundario);
  font-size: 0.85rem;
  line-height: 1.45;
}

.permisos-modulo__lista {
  margin-top: 8px;
}

.permisos-seccion {
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
  padding-left: 0;
  padding-right: 0;
}

.permisos-seccion__texto {
  flex: 1 1 220px;
  min-width: 0;
}

.permisos-seccion__nombre {
  color: var(--dg-texto);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.permisos-seccion__rol {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}

.permisos-seccion__distinto {
  margin: 0;
}

.permisos-seccion__control {
  flex: 0 0 200px;
  min-width: 0;
}

@media (max-width: 599px) {
  .permisos-seccion__control,
  .permisos-modulo__rol {
    flex: 1 1 100%;
    width: 100%;
    min-width: 0;
  }

  .permisos-modulo__controles {
    width: 100%;
  }
}
</style>
