<template>
  <section class="access-denied" role="alert" :aria-labelledby="titleId">
    <h2 :id="titleId" class="access-denied__title">Acceso denegado</h2>

    <p v-if="seccionSinPermiso" class="access-denied__message">
      No tienes acceso a {{ seccionSinPermiso }}.
      <template v-if="gestionaPermisos">
        Nadie puede cambiar sus propios permisos: pide a otra cuenta de administrador o de sistemas
        que te lo dé.
      </template>
      <template v-else>
        Tu cuenta no tiene permiso para esta sección: pide a un administrador que te lo dé.
      </template>
    </p>
    <p v-else class="access-denied__message">
      Esta dirección pertenece a una pantalla de otro perfil, así que no puedes verla. Vuelve a la
      pantalla principal de tu perfil para continuar.
    </p>

    <q-btn
      color="primary"
      no-caps
      icon="home"
      label="Volver a mi pantalla principal"
      class="access-denied__action control-touch boton-presionable"
      :to="homeRoute"
    >
    </q-btn>

    <!-- Ayuda siempre visible: se lee con puntero, con teclado y con toque (RNF-3). -->
    <section class="access-denied__help" aria-labelledby="access-denied-help-title">
      <h3 id="access-denied-help-title" class="access-denied__help-title">
        Por qué ves este aviso
      </h3>
      <q-list dense class="access-denied__help-list">
        <q-item class="access-denied__help-item">
          <q-item-section avatar class="access-denied__help-icono">
            <q-icon name="info" size="18px" color="dg-acento" aria-hidden="true" />
          </q-item-section>
          <q-item-section>
            <q-item-label v-if="sinAccesoAlModulo" class="access-denied__help-texto"
              >Tu cuenta no tiene acceso al módulo de
              <strong>Recepción de documentos</strong>.</q-item-label
            >
            <q-item-label v-else-if="enDocumentos" class="access-denied__help-texto"
              >Tu rol en Recepción de documentos es <strong>{{ profileLabel }}</strong> y esta
              pantalla no pertenece a ese perfil.</q-item-label
            >
            <q-item-label v-else-if="enSeccionDeSeguimiento" class="access-denied__help-texto"
              >Tu cuenta no tiene acceso a esta sección de
              <strong>Seguimiento de Proyectos</strong>.</q-item-label
            >
            <q-item-label v-else class="access-denied__help-texto"
              >Tu sesión es de perfil <strong>{{ profileLabel }}</strong> y esta pantalla no
              pertenece a ese perfil.</q-item-label
            >
          </q-item-section>
        </q-item>
        <q-item class="access-denied__help-item">
          <q-item-section avatar class="access-denied__help-icono">
            <q-icon name="info" size="18px" color="dg-acento" aria-hidden="true" />
          </q-item-section>
          <q-item-section>
            <q-item-label v-if="gestionaPermisos" class="access-denied__help-texto"
              >Si necesitas ver esta pantalla, pide a otra cuenta de administrador o de sistemas que
              revise tu perfil.</q-item-label
            >
            <!-- prettier-ignore -->
            <q-item-label v-else class="access-denied__help-texto">Si necesitas ver esta pantalla, pídele al administrador que revise tu perfil.</q-item-label>
          </q-item-section>
        </q-item>
      </q-list>
    </section>
  </section>
</template>

<script setup>
import { computed, useId } from 'vue'
import { useRoute } from 'vue-router'

import { useSessionStore } from '../stores/session.js'
import { formatearRol } from '../utils/formateadores.js'
import { MODULOS, vistaInicialDocumentos } from '../utils/modulos.js'
import { nivelEn } from '../utils/permisos.js'
import { nombreDeSeccion } from '../utils/permisosUsuario.js'

/*
 * Aviso de acceso denegado (RF-6): se muestra en la dirección solicitada, sin cambiar de pantalla,
 * y ofrece volver a la pantalla principal del perfil conectado (P-2 para administrador, P-5 para contador).
 */
const route = useRoute()
const sesion = useSessionStore()

/** Quien da permisos a los demás no puede darse los suyos: el aviso lo manda con otra persona. */
const gestionaPermisos = computed(() => sesion.esAdministrador || sesion.esUsuarioSistema)

const enDocumentos = computed(() => route.meta?.modulo === MODULOS.documentos)
const sinAccesoAlModulo = computed(() => enDocumentos.value && !sesion.rolDocumentos)
/** Vista de Seguimiento que declara su sección: el acceso lo decide el nivel de la sesión (65d). */
const enSeccionDeSeguimiento = computed(
  () => route.meta?.modulo === MODULOS.seguimiento && Boolean(route.meta?.seccion),
)

/**
 * Nombre visible de la sección cuando el aviso se debe a su permiso (65e): la vista declara su sección y la
 * cuenta tiene el módulo pero esa sección en «sin acceso». Sin módulo, o en cualquier otra causa, es null y el
 * aviso conserva su texto.
 */
const seccionSinPermiso = computed(() => {
  const { modulo, seccion } = route.meta ?? {}
  if (!modulo || !seccion || nivelEn(sesion, modulo, seccion) !== 'sin_acceso') return null
  if (modulo === MODULOS.documentos && !sesion.rolDocumentos) return null
  return nombreDeSeccion(modulo, seccion)
})

/** Pantalla principal del perfil o módulo conectado. */
const homeRoute = computed(() => {
  if (enDocumentos.value && sesion.rolDocumentos) {
    const vistaDoc = vistaInicialDocumentos(sesion)
    if (vistaDoc) return { name: vistaDoc }
  }
  if (!sesion.tieneModulo(MODULOS.seguimiento) && sesion.rolDocumentos) {
    return { name: vistaInicialDocumentos(sesion) ?? 'modulos' }
  }
  // La pantalla principal ya considera las secciones a las que la sesión tiene acceso (65d).
  return sesion.pantallaPrincipal ? { path: sesion.pantallaPrincipal } : { name: 'modulos' }
})

/** Perfil de la sesión actual (en documentos usa el rol del módulo). */
const profileLabel = computed(() => {
  if (enDocumentos.value) {
    return sesion.rolDocumentos ? sesion.rolDocumentos.toLowerCase() : 'sin acceso'
  }
  return formatearRol(sesion.rol).toLowerCase()
})

const titleId = useId()
</script>

<style scoped>
.access-denied {
  max-width: 560px;
  margin: 0 auto;
  padding: 8px 0;
  text-align: center;
}

.access-denied__title {
  margin: 0 0 12px;
  color: var(--dg-error-oscuro);
  font-size: clamp(1.3rem, 5vw, 1.6rem);
  line-height: 1.2;
}

.access-denied__message {
  margin: 0 0 20px;
  color: var(--dg-texto-secundario);
  font-size: 1rem;
  line-height: 1.5;
}

/* El botón de Quasar trae la clase `no-outline`; el foco se refuerza a propósito (RNF-8). */
.access-denied__action:focus-visible {
  outline: 3px solid var(--dg-foco) !important;
  outline-offset: 2px;
}

.access-denied__help {
  margin-top: 24px;
  padding: 16px;
  border-radius: 8px;
  background: var(--dg-fondo-hover);
  text-align: left;
}

.access-denied__help-title {
  margin: 0 0 8px;
  color: var(--dg-texto);
  font-size: 1rem;
}

.access-denied__help-list {
  color: var(--dg-texto-secundario);
  font-size: 0.95rem;
  line-height: 1.5;
}

/* Sin el alto mínimo ni el relleno de q-item: cada punto ocupa lo que su texto. */
.access-denied__help-item {
  min-height: 0;
  padding: 0;
}

.access-denied__help-item + .access-denied__help-item {
  margin-top: 6px;
}

.access-denied__help-icono {
  min-width: 26px;
  padding-top: 2px;
  justify-content: flex-start;
}

/* q-item-label trae line-height de 1.2em con !important; se conserva el 1.5 de la ayuda. */
.access-denied__help-texto {
  line-height: 1.5 !important;
}
</style>
