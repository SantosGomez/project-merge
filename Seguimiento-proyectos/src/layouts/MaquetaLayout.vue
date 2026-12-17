<template>
  <q-layout view="lHh Lpr lFf">
    <!-- Primer elemento con foco: con teclado evita cruzar todo el menú en cada pantalla. -->
    <q-btn
      unelevated
      no-caps
      color="primary"
      label="Saltar al contenido"
      class="saltar-contenido"
      :inert="fondoBloqueado"
      @click="saltarAlContenido"
    />

    <q-header
      v-if="$q.screen.lt.md"
      elevated
      class="bg-primary text-dg-texto-claro"
      :inert="fondoBloqueado"
    >
      <div class="layout-bar">
        <div class="layout-bar__row">
          <q-btn
            ref="botonMenu"
            v-if="!session.sesionCaducada && !perfilDesdeModulos"
            flat
            icon="menu"
            aria-label="Abrir menú de navegación"
            :aria-expanded="drawerOpen ? 'true' : 'false'"
            aria-controls="menu-lateral"
            class="layout-bar__menu control-touch"
            @click="drawerOpen = !drawerOpen"
          />

          <q-btn
            v-if="perfilDesdeModulos"
            flat
            no-caps
            icon="arrow_back"
            label="Volver"
            aria-label="Volver a módulos"
            class="layout-bar__menu control-touch boton-presionable"
            @click="volverAModulos"
          >
          </q-btn>

          <h1 class="layout-bar__title">{{ pageTitle }}</h1>

          <CampanaAvisos v-if="session.veCampana" clara />
        </div>
      </div>
    </q-header>

    <!-- Prueba en «experimento»: en escritorio el menú es un dock flotante; en celular, el de siempre. -->
    <MenuDock
      v-if="usarDock"
      :opciones="opcionesDock"
      :iniciales="iniciales"
      :nombre-usuario="session.nombreVisible"
      :rol="rolLegible"
      :perfil-to="session.tienePerfil ? rutaPerfil : null"
      :logo-to="{ name: 'modulos' }"
      :perfil-activo="route.name === 'mi-perfil'"
      :cerrando-sesion="cerrandoSesion"
      :inert="fondoBloqueado"
      @cerrar-sesion="abrirDialogoCierre"
    />

    <!-- Con la sesión cerrada no hay menú: solo queda el aviso para volver a entrar. -->
    <q-drawer
      v-if="!usarDock && !session.sesionCaducada && !perfilDesdeModulos"
      id="menu-lateral"
      v-model="drawerOpen"
      show-if-above
      :breakpoint="1023"
      :width="250"
      :mini="menuCompacto"
      :mini-to-overlay="!menuFijado"
      :mini-width="96"
      @mouseenter="alEntrarCursor"
      @mouseleave="alSalirCursor"
      @focusin="alEntrarFoco"
      @focusout="alSalirFoco"
      @keydown.esc="cerrarMenuMovil"
      class="bg-primary menu-lateral"
      :class="{ 'menu-lateral--al-instante': esEscritorio && !cursorEnMenu && !acompanarMenu }"
    >
      <div class="drawer-marca">
        <!-- Siempre el mismo botón: crearlo o destruirlo al cruzar 1024 px perdía el foco. -->
        <q-btn
          flat
          unelevated
          padding="0"
          :ripple="false"
          type="button"
          class="drawer-marca__logo-boton"
          aria-label="Fijar menú abierto"
          :aria-pressed="menuFijado"
          @click="alternarMenuFijado"
        >
          <img
            class="drawer-marca__logo"
            src="logos/PNG/DELGROW_ISOTIPO-OF_T.png"
            alt=""
            width="64"
            height="64"
          />
          <q-tooltip v-if="esEscritorio">{{ textoBotonMenu }}</q-tooltip>
        </q-btn>
        <div class="drawer-marca__textos">
          <p class="drawer-marca__empresa">Grupo DelGrow S.C.</p>
          <p class="drawer-marca__app">
            {{ nombreDelModulo }}
          </p>
        </div>
      </div>

      <q-scroll-area class="drawer-nav">
        <!-- El menú es la navegación principal: así lo anuncian los lectores de pantalla. -->
        <nav aria-label="Navegación principal">
          <q-list padding>
            <!-- Punto que se desliza hasta la opción activa (idea de PillNav); solo decorativo. -->
            <span
              class="indicador-activo"
              :class="{ 'indicador-activo--visible': indicador.visible }"
              :style="{ transform: `translateY(${indicador.y}px)` }"
              aria-hidden="true"
            />
            <!-- Menú de Seguimiento de Proyectos (fuera del módulo de documentos). -->
            <template v-if="!enDocumentos && !enSat">
              <template v-if="session.esAdministrador">
                <q-item-label header>Administración</q-item-label>

                <q-item
                  clickable
                  v-ripple
                  class="q-item--nav"
                  active-class="q-item--nav-activo"
                  :to="{ name: 'admin-dashboard' }"
                  v-if="veSeccion('resumen_equipo')"
                  :aria-current="paginaActual('admin-dashboard')"
                  aria-label="Ir al resumen del equipo"
                >
                  <q-item-section avatar>
                    <q-icon name="dashboard" />
                  </q-item-section>
                  <q-item-section>
                    <q-item-label>Resumen del equipo</q-item-label>
                    <q-item-label caption>Ver conteos y casos</q-item-label>
                  </q-item-section>
                </q-item>

                <q-item
                  clickable
                  v-ripple
                  class="q-item--nav"
                  active-class="q-item--nav-activo"
                  :to="{ name: 'auditorias' }"
                  v-if="veSeccion('auditorias')"
                  :active="enAuditorias"
                  :aria-current="enAuditorias ? 'page' : undefined"
                  aria-label="Ir a auditorías"
                >
                  <q-item-section avatar>
                    <q-icon name="fact_check" />
                  </q-item-section>
                  <q-item-section>
                    <q-item-label>Auditorías</q-item-label>
                    <q-item-label caption>Registrar y dar seguimiento</q-item-label>
                  </q-item-section>
                </q-item>

                <q-item
                  v-if="veSeccion('cumplimientos')"
                  clickable
                  v-ripple
                  class="q-item--nav"
                  active-class="q-item--nav-activo"
                  :to="{ name: 'cumplimientos' }"
                  :aria-current="paginaActual('cumplimientos')"
                  aria-label="Ir a Cumplimientos"
                >
                  <q-item-section avatar>
                    <q-icon name="event_available" />
                  </q-item-section>
                  <q-item-section>
                    <q-item-label>Cumplimientos</q-item-label>
                    <q-item-label caption>Obligaciones fiscales por mes</q-item-label>
                  </q-item-section>
                </q-item>

                <q-item
                  clickable
                  v-ripple
                  class="q-item--nav"
                  active-class="q-item--nav-activo"
                  :to="{ name: 'juntas' }"
                  v-if="veSeccion('calendario')"
                  :aria-current="paginaActual('juntas')"
                  aria-label="Ir a Mi Calendario"
                >
                  <q-item-section avatar>
                    <q-icon name="event" />
                  </q-item-section>
                  <q-item-section>
                    <q-item-label>Mi Calendario</q-item-label>
                    <q-item-label caption>Juntas y vencimientos</q-item-label>
                  </q-item-section>
                </q-item>

                <q-item
                  clickable
                  v-ripple
                  class="q-item--nav"
                  active-class="q-item--nav-activo"
                  :to="{ name: 'honorarios' }"
                  v-if="veSeccion('honorarios')"
                  :aria-current="paginaActual('honorarios')"
                  aria-label="Ir a Honorarios"
                >
                  <q-item-section avatar>
                    <q-icon name="payments" />
                  </q-item-section>
                  <q-item-section>
                    <q-item-label>Honorarios</q-item-label>
                    <q-item-label caption>Honorarios por mes y su reparto</q-item-label>
                  </q-item-section>
                </q-item>
              </template>

              <template v-if="session.trabajaCasos">
                <q-item-label header>Mi trabajo</q-item-label>

                <q-item
                  clickable
                  v-ripple
                  class="q-item--nav"
                  active-class="q-item--nav-activo"
                  :to="{ name: 'contador-dashboard' }"
                  v-if="veSeccion('mi_resumen')"
                  :aria-current="paginaActual('contador-dashboard')"
                  aria-label="Ir a mi resumen"
                >
                  <q-item-section avatar>
                    <q-icon name="insights" />
                  </q-item-section>
                  <q-item-section>
                    <q-item-label>Mi resumen</q-item-label>
                    <q-item-label caption>Gráficas de casos y auditorías</q-item-label>
                  </q-item-section>
                </q-item>

                <q-item
                  clickable
                  v-ripple
                  class="q-item--nav"
                  active-class="q-item--nav-activo"
                  :to="{ name: 'contador-casos' }"
                  v-if="veSeccion('mi_trabajo')"
                  :aria-current="paginaActual('contador-casos')"
                  aria-label="Ir a mi trabajo"
                >
                  <q-item-section avatar>
                    <q-icon name="list_alt" />
                  </q-item-section>
                  <q-item-section>
                    <q-item-label>Mi trabajo</q-item-label>
                    <q-item-label caption>Registrar, revisar y editar</q-item-label>
                  </q-item-section>
                </q-item>

                <!-- Solo el contador entra a auditorías; el auxiliar, no (si la sección se le quita, se oculta). -->
                <q-item
                  v-if="session.esContador"
                  v-show="veSeccion('auditorias')"
                  clickable
                  v-ripple
                  class="q-item--nav"
                  active-class="q-item--nav-activo"
                  :to="{ name: 'auditorias' }"
                  :active="enAuditorias"
                  :aria-current="enAuditorias ? 'page' : undefined"
                  aria-label="Ir a auditorías"
                >
                  <q-item-section avatar>
                    <q-icon name="fact_check" />
                  </q-item-section>
                  <q-item-section>
                    <q-item-label>Auditorías</q-item-label>
                    <q-item-label caption>Registrar y dar seguimiento</q-item-label>
                  </q-item-section>
                </q-item>

                <q-item
                  v-if="session.esContador"
                  v-show="veSeccion('cumplimientos')"
                  clickable
                  v-ripple
                  class="q-item--nav"
                  active-class="q-item--nav-activo"
                  :to="{ name: 'cumplimientos' }"
                  :aria-current="paginaActual('cumplimientos')"
                  aria-label="Ir a Cumplimientos"
                >
                  <q-item-section avatar>
                    <q-icon name="event_available" />
                  </q-item-section>
                  <q-item-section>
                    <q-item-label>Cumplimientos</q-item-label>
                    <q-item-label caption>Obligaciones fiscales por mes</q-item-label>
                  </q-item-section>
                </q-item>

                <q-item
                  clickable
                  v-ripple
                  class="q-item--nav"
                  active-class="q-item--nav-activo"
                  :to="{ name: 'juntas' }"
                  v-if="veSeccion('calendario')"
                  :aria-current="paginaActual('juntas')"
                  aria-label="Ir a Mi Calendario"
                >
                  <q-item-section avatar>
                    <q-icon name="event" />
                  </q-item-section>
                  <q-item-section>
                    <q-item-label>Mi Calendario</q-item-label>
                    <q-item-label caption>Juntas y vencimientos</q-item-label>
                  </q-item-section>
                </q-item>

                <q-item
                  clickable
                  v-ripple
                  class="q-item--nav"
                  active-class="q-item--nav-activo"
                  :to="{ name: 'honorarios' }"
                  v-if="veSeccion('honorarios')"
                  :aria-current="paginaActual('honorarios')"
                  aria-label="Ir a Honorarios"
                >
                  <q-item-section avatar>
                    <q-icon name="payments" />
                  </q-item-section>
                  <q-item-section>
                    <q-item-label>Honorarios</q-item-label>
                    <q-item-label caption>Honorarios por mes y su reparto</q-item-label>
                  </q-item-section>
                </q-item>
              </template>

              <template v-if="session.esRecepcionista">
                <q-item-label header>Recepción</q-item-label>

                <q-item
                  clickable
                  v-ripple
                  class="q-item--nav"
                  active-class="q-item--nav-activo"
                  :to="{ name: 'juntas' }"
                  v-if="veSeccion('calendario')"
                  :aria-current="paginaActual('juntas')"
                  aria-label="Ir a Mi Calendario"
                >
                  <q-item-section avatar>
                    <q-icon name="event" />
                  </q-item-section>
                  <q-item-section>
                    <q-item-label>Mi Calendario</q-item-label>
                    <q-item-label caption>Juntas y vencimientos</q-item-label>
                  </q-item-section>
                </q-item>

                <q-item
                  clickable
                  v-ripple
                  class="q-item--nav"
                  active-class="q-item--nav-activo"
                  :to="{ name: 'admin-directorio' }"
                  v-if="veSeccion('directorio')"
                  :aria-current="paginaActual('admin-directorio')"
                  aria-label="Ir al directorio de usuarios"
                >
                  <q-item-section avatar>
                    <q-icon name="group" />
                  </q-item-section>
                  <q-item-section>
                    <q-item-label>Directorio</q-item-label>
                    <q-item-label caption>Consultar cuentas del equipo</q-item-label>
                  </q-item-section>
                </q-item>
              </template>

              <template v-if="session.esAdministrativo">
                <q-item-label header>Agenda</q-item-label>

                <q-item
                  clickable
                  v-ripple
                  class="q-item--nav"
                  active-class="q-item--nav-activo"
                  :to="{ name: 'juntas' }"
                  v-if="veSeccion('calendario')"
                  :aria-current="paginaActual('juntas')"
                  aria-label="Ir a Mi Calendario"
                >
                  <q-item-section avatar>
                    <q-icon name="event" />
                  </q-item-section>
                  <q-item-section>
                    <q-item-label>Mi Calendario</q-item-label>
                    <q-item-label caption>Juntas y vencimientos</q-item-label>
                  </q-item-section>
                </q-item>

                <q-item
                  clickable
                  v-ripple
                  class="q-item--nav"
                  active-class="q-item--nav-activo"
                  :to="{ name: 'honorarios' }"
                  v-if="veSeccion('honorarios')"
                  :aria-current="paginaActual('honorarios')"
                  aria-label="Ir a Honorarios"
                >
                  <q-item-section avatar>
                    <q-icon name="payments" />
                  </q-item-section>
                  <q-item-section>
                    <q-item-label>Honorarios</q-item-label>
                    <q-item-label caption>Honorarios por mes y su reparto</q-item-label>
                  </q-item-section>
                </q-item>
              </template>

              <template v-if="session.esUsuarioSistema">
                <template v-if="veSeccion('calendario')">
                  <q-item-label header>Sistema</q-item-label>

                  <q-item
                    clickable
                    v-ripple
                    class="q-item--nav"
                    active-class="q-item--nav-activo"
                    :to="{ name: 'juntas' }"
                    :aria-current="paginaActual('juntas')"
                    aria-label="Ir a Mi Calendario"
                  >
                    <q-item-section avatar>
                      <q-icon name="event" />
                    </q-item-section>
                    <q-item-section>
                      <q-item-label>Mi Calendario</q-item-label>
                      <q-item-label caption>Juntas y vencimientos</q-item-label>
                    </q-item-section>
                  </q-item>
                </template>
              </template>
            </template>

            <!-- Secciones que la cuenta recibió por una excepción de permisos y que su rol no trae (65d). -->
            <template v-if="opcionesExtraSeguimiento.length > 0">
              <q-item-label header>Otras secciones</q-item-label>
              <q-item
                v-for="opcion in opcionesExtraSeguimiento"
                :key="opcion.clave"
                clickable
                v-ripple
                class="q-item--nav"
                active-class="q-item--nav-activo"
                :to="opcion.to"
                :active="opcion.activa"
                :aria-current="opcion.activa ? 'page' : undefined"
                :aria-label="opcion.ariaLabel"
              >
                <q-item-section avatar>
                  <q-icon :name="opcion.icono" />
                </q-item-section>
                <q-item-section>
                  <q-item-label>{{ opcion.nombre }}</q-item-label>
                  <q-item-label caption>{{ opcion.descripcion }}</q-item-label>
                </q-item-section>
              </q-item>
            </template>

            <!-- Monitoreo SAT: por ahora una sola opción. -->
            <template v-if="enSat">
              <q-item-label header>Monitoreo SAT</q-item-label>
              <q-item
                v-for="opcion in opcionesSat"
                :key="opcion.clave"
                clickable
                v-ripple
                class="q-item--nav"
                active-class="q-item--nav-activo"
                :to="opcion.to"
                :aria-current="opcion.activa ? 'page' : undefined"
                :aria-label="opcion.ariaLabel"
              >
                <q-item-section avatar>
                  <q-icon :name="opcion.icono" />
                </q-item-section>
                <q-item-section>
                  <q-item-label>{{ opcion.nombre }}</q-item-label>
                  <q-item-label caption>{{ opcion.descripcion }}</q-item-label>
                </q-item-section>
              </q-item>
            </template>

            <!-- Proyectos especiales (128): lo ve quien tiene nivel lectura o edición en la sección, sea cual sea su rol. -->
            <template v-if="!enDocumentos && !enSat && veSeccion('proyectos')">
              <q-item-label header>Proyectos</q-item-label>
              <q-item
                clickable
                v-ripple
                class="q-item--nav"
                active-class="q-item--nav-activo"
                :to="{ name: 'proyectos' }"
                :aria-current="paginaActual('proyectos')"
                aria-label="Ir a Proyectos especiales"
              >
                <q-item-section avatar>
                  <q-icon name="folder_special" />
                </q-item-section>
                <q-item-section>
                  <q-item-label>Proyectos</q-item-label>
                  <q-item-label caption>Proyectos especiales del despacho</q-item-label>
                </q-item-section>
              </q-item>
            </template>

            <!-- Unión con documentos: menú del módulo de documentos (según el rol dentro del módulo). -->
            <template v-if="enDocumentos">
              <q-item-label header>Recepción de documentos</q-item-label>
              <q-item
                v-for="opcion in opcionesDocumentos"
                :key="opcion.clave"
                clickable
                v-ripple
                class="q-item--nav"
                active-class="q-item--nav-activo"
                :to="opcion.to"
                :aria-current="opcion.activa ? 'page' : undefined"
                :aria-label="opcion.ariaLabel"
              >
                <q-item-section avatar>
                  <q-icon :name="opcion.icono" />
                </q-item-section>
                <q-item-section>
                  <q-item-label>{{ opcion.nombre }}</q-item-label>
                  <q-item-label caption>{{ opcion.descripcion }}</q-item-label>
                </q-item-section>
              </q-item>
            </template>
          </q-list>
        </nav>
      </q-scroll-area>

      <div class="drawer-usuario" v-if="session.autenticado">
        <!-- Todos los roles entran a «Mi perfil» desde su nombre. -->
        <router-link
          v-if="session.nombreVisible && session.tienePerfil"
          :to="rutaPerfil"
          :aria-current="paginaActual('mi-perfil')"
          aria-label="Ir a mi perfil"
          class="drawer-usuario__fila drawer-usuario__fila--enlace"
          active-class="drawer-usuario__fila--activa"
        >
          <div class="drawer-usuario__avatar" aria-hidden="true">{{ iniciales }}</div>
          <div class="drawer-usuario__datos">
            <p class="drawer-usuario__nombre">{{ session.nombreVisible }}</p>
            <p class="drawer-usuario__rol">{{ rolLegible }}</p>
          </div>
        </router-link>
        <div v-else-if="session.nombreVisible" class="drawer-usuario__fila">
          <div class="drawer-usuario__avatar" aria-hidden="true">{{ iniciales }}</div>
          <div class="drawer-usuario__datos">
            <p class="drawer-usuario__nombre">{{ session.nombreVisible }}</p>
            <p class="drawer-usuario__rol">{{ rolLegible }}</p>
          </div>
        </div>

        <div class="drawer-usuario__salir">
          <q-item
            clickable
            v-ripple
            class="q-item--nav"
            aria-label="Cerrar sesión"
            :disable="cerrandoSesion"
            @click="abrirDialogoCierre"
          >
            <q-item-section avatar>
              <q-icon name="logout" />
            </q-item-section>
            <q-item-section>
              <q-item-label>Cerrar sesión</q-item-label>
            </q-item-section>
          </q-item>
        </div>
      </div>
    </q-drawer>

    <q-page-container
      id="contenido-principal"
      tabindex="-1"
      class="contenedor-paginas"
      :class="{
        'contenedor-paginas--acompana-menu': acompanarMenu,
        'contenedor-paginas--con-dock': usarDock,
      }"
      :inert="fondoBloqueado"
    >
      <header v-if="$q.screen.gt.sm" class="page-header">
        <q-btn
          v-if="perfilDesdeModulos"
          flat
          no-caps
          color="primary"
          icon="arrow_back"
          label="Volver"
          aria-label="Volver a módulos"
          class="control-touch boton-presionable"
          @click="volverAModulos"
        >
        </q-btn>
        <h1 class="page-header__title">{{ pageTitle }}</h1>
        <CampanaAvisos v-if="session.veCampana" class="page-header__campana" />
      </header>

      <q-page v-if="session.sesionCaducada" class="access-page">
        <AvisoSesionCaducada />
      </q-page>
      <q-page v-else-if="accessDenied" class="access-page">
        <AccessDenied />
      </q-page>
      <!-- Prueba en «experimento»: cada página entra con `v-aparecer`; los dashboards tienen la suya. -->
      <router-view v-else #default="{ Component, route: rutaActual }">
        <component
          :is="Component"
          v-aparecer="{ apagado: RUTAS_CON_ENTRADA_PROPIA.includes(rutaActual.name) }"
        />
      </router-view>
    </q-page-container>

    <!-- Fundido corto: nada aparece desde escala 0. Quasar pone el rol de diálogo; aquí solo el nombre. -->
    <q-dialog
      v-model="dialogoCierreAbierto"
      transition-show="dialogo-entra"
      transition-hide="dialogo-sale"
      :transition-duration="220"
      aria-labelledby="dialogo-cierre-titulo"
      @hide="alCerrarDialogo"
    >
      <q-card class="dialogo-cierre">
        <q-card-section>
          <h2 id="dialogo-cierre-titulo" class="dialogo-cierre__titulo">¿Cerrar sesión?</h2>
          <p class="dialogo-cierre__texto">Tendrás que iniciar sesión de nuevo.</p>
        </q-card-section>

        <q-card-actions align="right">
          <q-btn
            autofocus
            flat
            no-caps
            label="Cancelar"
            class="control-touch boton-presionable"
            :disable="cerrandoSesion"
            @click="cancelarCierre"
          >
          </q-btn>
          <q-btn
            color="primary"
            no-caps
            label="Cerrar sesión"
            class="control-touch boton-presionable"
            :loading="cerrandoSesion"
            :disable="cerrandoSesion"
            @click="confirmarCierre"
          >
          </q-btn>
        </q-card-actions>
      </q-card>
    </q-dialog>
  </q-layout>
</template>

<script setup>
import { computed, ref } from 'vue'
import { nextTick, onBeforeUnmount, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useQuasar } from 'quasar'

import AccessDenied from '../components/AccessDenied.vue'
import CampanaAvisos from '../components/CampanaAvisos.vue'
import MenuDock from '../components/MenuDock.vue'
import { vAparecer } from '../utils/aparecer.js'

/** Pantallas que ya entran por bloques con `v-aparecer`: el layout no las anima otra vez. */
const RUTAS_CON_ENTRADA_PROPIA = ['admin-dashboard', 'contador-dashboard']
import AvisoSesionCaducada from '../components/AvisoSesionCaducada.vue'
import { accessDenied } from '../router/accessState.js'
import { eventos } from '../services/eventosService.js'
import { useCasesStore } from '../stores/cases.js'
import { useCountersStore } from '../stores/counters.js'
import { useSessionStore } from '../stores/session.js'
import { auditoriaConChatAbierto, avisoDeMensaje } from '../utils/avisosChat.js'
import { formatearIniciales, formatearRol } from '../utils/formateadores.js'
import { guardarMenuFijado, leerMenuFijado } from '../utils/preferenciaMenu.js'
import { puedeVerHonorarios } from '../utils/honorarios.js'
import {
  MODULOS,
  nivelDeSeccionSeguimiento,
  opcionesSeguimiento,
  seccionDeRuta,
} from '../utils/modulos.js'
import { nivelPorOmision } from '../utils/permisosCatalogo.js'
import { nivelEn } from '../utils/permisos.js'

const $q = useQuasar()
const route = useRoute()
const router = useRouter()
const session = useSessionStore()
const counters = useCountersStore()
const cases = useCasesStore()

const drawerOpen = ref(false)
const menuFijado = ref(leerMenuFijado())
// Cursor y foco se siguen por separado: el menú se compacta solo sin ninguno de los dos.
const cursorEnMenu = ref(false)
const focoEnMenu = ref(false)
const menuCompacto = computed(() => !menuFijado.value && !cursorEnMenu.value && !focoEnMenu.value)

// Pasar el cursor por el borde no es intención: el menú se despliega si el cursor se queda un momento.
const ESPERA_CURSOR_MS = 150
let esperaCursor = null

const alEntrarCursor = () => {
  clearTimeout(esperaCursor)
  esperaCursor = setTimeout(() => {
    cursorEnMenu.value = true
  }, ESPERA_CURSOR_MS)
}

const alSalirCursor = () => {
  clearTimeout(esperaCursor)
  cursorEnMenu.value = false
}

const alEntrarFoco = (evento) => {
  // Solo el foco de teclado despliega: el que QDialog devuelve tras un clic no es visible.
  focoEnMenu.value = evento.target.matches(':focus-visible')
}

const alSalirFoco = (evento) => {
  // Al tabular dentro del menú el foco sigue contenido.
  if (!evento.currentTarget.contains(evento.relatedTarget)) {
    focoEnMenu.value = false
  }
}

const textoBotonMenu = computed(() =>
  menuFijado.value ? 'Volver a menú compacto' : 'Fijar menú abierto',
)

// Por debajo de 1024 px el menú se abre con el botón de la barra y el logo no fija nada.
const esEscritorio = computed(() => $q.screen.gt.sm)

// Al fijar o desfijar cambia el espacio que deja el menú: el contenido se desliza con él.
const DURACION_MENU_MS = 150
const acompanarMenu = ref(false)
let esperaAcompanar = null

const alternarMenuFijado = () => {
  if (!esEscritorio.value) {
    // Todas las cuentas tienen selector de módulos: el logo lleva a él.
    drawerOpen.value = false
    void router.push({ name: 'modulos' })
    return
  }
  clearTimeout(esperaAcompanar)
  acompanarMenu.value = true
  esperaAcompanar = setTimeout(() => {
    acompanarMenu.value = false
  }, DURACION_MENU_MS)
  menuFijado.value = !menuFijado.value
  guardarMenuFijado(menuFijado.value)
}

// En el celular: al abrir el menú el foco entra a la primera opción; al cerrarlo vuelve al botón.
const botonMenu = ref(null)

// Con el menú del celular abierto, la barra y el contenido quedan inertes: el foco no sale del menú.
const fondoBloqueado = computed(() => !esEscritorio.value && drawerOpen.value)

/** Escape cierra el menú del celular también con el foco dentro (Quasar no lo hace). */
const cerrarMenuMovil = () => {
  if (esEscritorio.value || !drawerOpen.value) return
  drawerOpen.value = false
}
watch(
  () => drawerOpen.value,
  async (abierto, antes) => {
    if (esEscritorio.value) return
    await nextTick()
    if (abierto) {
      document.querySelector('#menu-lateral .q-item--nav')?.focus()
    } else if (antes && document.getElementById('menu-lateral')?.contains(document.activeElement)) {
      botonMenu.value?.$el?.focus()
    }
  },
)

const dialogoCierreAbierto = ref(false)
const cerrandoSesion = ref(false)

const pageTitle = computed(() => route.meta.titulo ?? 'Pantalla')

/** `aria-current` de cada opción del menú: el lector anuncia en qué pantalla estás. */
const paginaActual = (nombre) => (route.name === nombre ? 'page' : undefined)

/*
 * Punto de la opción activa: se mide la posición del ítem activo dentro de la lista y el punto
 * se desliza hasta ahí (con un pequeño rebote en CSS). Se vuelve a medir al cambiar de ruta y
 * cuando la lista cambia de tamaño (menú compacto, ventana).
 */
const indicador = ref({ y: 0, visible: false })
const TAMANO_INDICADOR = 8
const listaDelMenu = () => document.querySelector('#menu-lateral nav > .q-list')

const medirIndicador = () => {
  const activo = listaDelMenu()?.querySelector('.q-item--nav-activo')
  // Sin alto todavía (menú sin acomodar u oculto): se deja como está y se mide después.
  if (activo && activo.offsetHeight === 0) return
  if (!activo) {
    indicador.value = { ...indicador.value, visible: false }
    return
  }
  indicador.value = {
    y: activo.offsetTop + activo.offsetHeight / 2 - TAMANO_INDICADOR / 2,
    visible: true,
  }
}

// Las animaciones del menú (compacto ↔ abierto, móvil) duran ~300 ms: se mide al empezar y al acabar.
const DURACION_ANIMACION_MENU = 350
let medidaPendiente = 0
const medirTrasAnimacion = () => {
  nextTick(medirIndicador)
  clearTimeout(medidaPendiente)
  medidaPendiente = setTimeout(medirIndicador, DURACION_ANIMACION_MENU)
}

watch(() => route.fullPath, medirTrasAnimacion)
watch([menuCompacto, drawerOpen], medirTrasAnimacion)

let observadorLista = null
onMounted(() => {
  medirTrasAnimacion()
  const lista = listaDelMenu()
  if (typeof ResizeObserver !== 'undefined' && lista) {
    observadorLista = new ResizeObserver(medirIndicador)
    observadorLista.observe(lista)
  }
})
onBeforeUnmount(() => {
  clearTimeout(medidaPendiente)
  observadorLista?.disconnect()
})

/** La ficha de una auditoría es una ruta hermana: «Auditorías» sigue marcado como activo. */
const enAuditorias = computed(() => ['auditorias', 'auditoria-ficha'].includes(route.name))

/** «Saltar al contenido»: lleva el foco al contenido de la página. */
const saltarAlContenido = () => {
  document.getElementById('contenido-principal')?.focus()
}

const iniciales = computed(() => formatearIniciales(session.nombreVisible))
const rolLegible = computed(() =>
  enDocumentos.value && session.rolDocumentos ? session.rolDocumentos : formatearRol(session.rol),
)

/*
 * Dock de escritorio (prueba en «experimento»): las mismas opciones del menú lateral por rol,
 * como datos. En celular se sigue usando el menú lateral.
 */
const perfilDesdeModulos = computed(
  () => route.name === 'mi-perfil' && route.query.desde === 'modulos',
)
const volverAModulos = () => router.push({ name: 'modulos' })
const usarDock = computed(
  () => esEscritorio.value && session.autenticado && !perfilDesdeModulos.value,
)

/*
 * Unión con documentos: módulo en el que está la pantalla y opciones de su menú.
 * «Mi perfil» es compartido: al abrirse desde documentos conserva su menú y su rol.
 */
const desdeDocumentos = computed(
  () => route.name === 'mi-perfil' && route.query.desde === 'documentos',
)
const enDocumentos = computed(
  () => route.meta?.modulo === MODULOS.documentos || desdeDocumentos.value,
)
// «Mi perfil» abierto desde Monitoreo SAT conserva ese módulo (menú y dock), igual que en documentos.
const desdeSat = computed(() => route.name === 'mi-perfil' && route.query.desde === 'sat')
const enSat = computed(() => route.meta?.modulo === MODULOS.sat || desdeSat.value)
const nombreDelModulo = computed(() =>
  enDocumentos.value
    ? 'Recepción de documentos'
    : enSat.value
      ? 'Monitoreo SAT'
      : 'Seguimiento de Proyectos',
)
/** Opciones del menú de Monitoreo SAT (formato del menú lateral y del dock). */
const opcionesSat = computed(() => [
  {
    clave: 'sat-monitoreo',
    nombre: 'Monitoreo SAT',
    descripcion: 'Constancia, opinión 32-D y e.firma',
    icono: 'verified_user',
    to: { name: 'sat-monitoreo' },
    ariaLabel: 'Ir a Monitoreo SAT',
    activa: route.name === 'sat-monitoreo',
  },
])
const rutaPerfil = computed(() => ({
  name: 'mi-perfil',
  query: enDocumentos.value ? { desde: 'documentos' } : enSat.value ? { desde: 'sat' } : undefined,
}))
const opcionesDocumentos = computed(() => {
  const opcion = (clave, nombre, descripcion, icono, seccion) => ({
    clave,
    nombre,
    descripcion,
    icono,
    to: { name: clave },
    ariaLabel: `Ir a ${nombre}`,
    activa: route.name === clave,
    permitida: nivelEn(session, MODULOS.documentos, seccion) !== 'sin_acceso',
  })
  return [
    opcion(
      'doc-recepcion',
      'Nueva recepción',
      'Registrar documentos con firma',
      'move_to_inbox',
      'recepcion',
    ),
    opcion(
      'doc-direccionamiento',
      'Direccionamiento',
      'Entregar al contador',
      'forward_to_inbox',
      'direccionamiento',
    ),
    opcion('doc-dashboard', 'Documentos', 'Recibidos del periodo', 'dashboard', 'dashboard'),
    opcion('doc-clientes', 'Clientes', 'Semáforo por cliente', 'business', 'clientes'),
    opcion(
      'doc-seguimiento',
      'Seguimiento',
      'Buscar por folio o RFC',
      'manage_search',
      'seguimiento',
    ),
    opcion('doc-resumen', 'Resumen', 'Carga por contador y pendientes', 'analytics', 'resumen'),
  ].filter((o) => o.permitida)
})

/** ¿La sesión tiene acceso (lectura o edición) a la sección de Seguimiento? Lo que no, no sale en el menú (65d). */
const veSeccion = (seccion) =>
  seccion === 'honorarios'
    ? puedeVerHonorarios(session)
    : nivelDeSeccionSeguimiento(session, seccion) !== 'sin_acceso'

/** Opción de Seguimiento (de `opcionesSeguimiento`) en el formato del menú lateral y del dock. */
const opcionDeSeccion = (opcion) => ({
  clave: opcion.ruta,
  nombre: opcion.nombre,
  descripcion: opcion.descripcion,
  icono: opcion.icono,
  to: { name: opcion.ruta },
  ariaLabel: opcion.ariaLabel,
  activa: opcion.ruta === 'auditorias' ? enAuditorias.value : route.name === opcion.ruta,
})

/**
 * Honorarios ya sale en el menú de quien trabaja casos (contador y auxiliar) y en el del rol
 * administrativo, siempre que `veSeccion` lo permita (también con una excepción): no se repite en
 * «Otras secciones».
 */
const yaEstaEnElMenuDelRol = (opcion) =>
  opcion.seccion === 'honorarios' && (session.trabajaCasos || session.esAdministrativo)

/** Secciones con acceso que el rol de la cuenta no trae: se subieron con una excepción. */
const opcionesExtraSeguimiento = computed(() =>
  opcionesSeguimiento(session)
    .filter(
      (opcion) =>
        nivelPorOmision(MODULOS.seguimiento, session.rol, opcion.seccion) === 'sin_acceso' &&
        !yaEstaEnElMenuDelRol(opcion),
    )
    .map(opcionDeSeccion),
)

const opcionesDock = computed(() => {
  if (enDocumentos.value) {
    return opcionesDocumentos.value
  }
  if (enSat.value) {
    return opcionesSat.value
  }
  const opcion = (clave, nombre, descripcion, icono, ruta, ariaLabel, activa) => ({
    clave,
    nombre,
    descripcion,
    icono,
    to: { name: ruta },
    ariaLabel,
    activa: activa ?? route.name === ruta,
  })
  const calendario = opcion(
    'juntas',
    'Mi Calendario',
    'Juntas y vencimientos',
    'event',
    'juntas',
    'Ir a Mi Calendario',
  )
  const honorarios = opcion(
    'honorarios',
    'Honorarios',
    'Honorarios por mes y su reparto',
    'payments',
    'honorarios',
    'Ir a Honorarios',
  )
  const auditorias = opcion(
    'auditorias',
    'Auditorías',
    'Registrar y dar seguimiento',
    'fact_check',
    'auditorias',
    'Ir a auditorías',
    enAuditorias.value,
  )
  const cumplimientos = opcion(
    'cumplimientos',
    'Cumplimientos',
    'Obligaciones fiscales por mes',
    'event_available',
    'cumplimientos',
    'Ir a Cumplimientos',
  )
  const lista = []
  if (session.esAdministrador) {
    lista.push(
      opcion(
        'admin-dashboard',
        'Resumen del equipo',
        'Ver conteos y casos',
        'dashboard',
        'admin-dashboard',
        'Ir al resumen del equipo',
      ),
      auditorias,
      cumplimientos,
      calendario,
      honorarios,
    )
  }
  if (session.trabajaCasos) {
    lista.push(
      opcion(
        'contador-dashboard',
        'Mi resumen',
        'Gráficas de casos y auditorías',
        'insights',
        'contador-dashboard',
        'Ir a mi resumen',
      ),
      opcion(
        'contador-casos',
        'Mi trabajo',
        'Registrar, revisar y editar',
        'list_alt',
        'contador-casos',
        'Ir a mi trabajo',
      ),
    )
    if (session.esContador) lista.push(auditorias, cumplimientos)
    lista.push(calendario, honorarios)
  }
  if (session.esRecepcionista) {
    lista.push(
      calendario,
      opcion(
        'admin-directorio',
        'Directorio',
        'Consultar cuentas del equipo',
        'group',
        'admin-directorio',
        'Ir al directorio de usuarios',
      ),
    )
  }
  if (session.esAdministrativo) {
    lista.push(calendario, honorarios)
  }
  if (session.esUsuarioSistema) {
    lista.push(calendario)
  }
  // Las secciones sin acceso se ocultan y las que se subieron con una excepción se agregan al final (65d).
  // Proyectos especiales (128) sale a quien tiene la sección, con cualquier rol.
  const proyectos = opcion(
    'proyectos',
    'Proyectos',
    'Proyectos especiales del despacho',
    'folder_special',
    'proyectos',
    'Ir a Proyectos especiales',
  )
  return [
    ...lista.filter((o) => veSeccion(seccionDeRuta(o.clave))),
    ...opcionesExtraSeguimiento.value,
    ...(veSeccion('proyectos') ? [proyectos] : []),
  ]
})

const abrirDialogoCierre = () => {
  dialogoCierreAbierto.value = true
}

const cancelarCierre = () => {
  dialogoCierreAbierto.value = false
}

const confirmarCierre = async () => {
  if (cerrandoSesion.value) return
  cerrandoSesion.value = true
  try {
    await session.cerrarSesionVoluntaria()
    counters.reiniciar()
    cases.reiniciar()
    await router.replace({ name: 'login' })
  } finally {
    cerrandoSesion.value = false
    dialogoCierreAbierto.value = false
  }
}

const alCerrarDialogo = () => {
  // Si se cierra con Escape o clic fuera, se considera cancelación.
  if (cerrandoSesion.value) return
  dialogoCierreAbierto.value = false
}

const manejarActividad = () => {
  session.marcarActividad()
}

// Tiempo real: el servidor puede avisar que la sesión ya no vale (vencida o revocada)
const dejarDeEscucharSesion = eventos.escuchar('sesion-cerrada', () => session.caducarSesion())

/**
 * Mensaje nuevo del chat: aviso emergente con «Ver mensajes» para el contador, en cualquier
 * pantalla. El aviso también queda en la campana (lo guarda el backend).
 */
const alRecibirMensajeDelChat = (datos) => {
  const aviso = avisoDeMensaje(datos, {
    esContador: session.esContador,
    usuarioId: session.id,
    chatAbiertoId: auditoriaConChatAbierto.value,
  })
  if (!aviso) return
  $q.notify({
    icon: 'forum',
    color: 'primary',
    message: aviso.titulo,
    caption: aviso.texto,
    position: 'top-right',
    timeout: 8000,
    actions: [
      {
        label: 'Ver mensajes',
        color: 'dg-texto-claro',
        noCaps: true,
        handler: () =>
          router.push({
            name: 'auditoria-ficha',
            params: { id: aviso.auditoriaId },
            query: { chat: '1' },
          }),
      },
    ],
  })
}
const dejarDeEscucharChat = eventos.escuchar('mensaje-auditoria', alRecibirMensajeDelChat)

// Al caducar o cerrar sesión se corta la conexión; al volver a entrar se abre otra
watch(
  () => session.autenticado,
  (autenticado) => (autenticado ? eventos.conectar() : eventos.desconectar()),
)

onMounted(() => {
  // Reinicio del contador de inactividad con la interacción del usuario (RNF-02, RF-07).
  window.addEventListener('click', manejarActividad, true)
  window.addEventListener('keydown', manejarActividad, true)
  window.addEventListener('pointerdown', manejarActividad, true)
  window.addEventListener('touchstart', manejarActividad, true)

  // El temporizador solo se arranca si hay sesión viva y no está caducada.
  if (session.autenticado && !session.sesionCaducada) {
    session.iniciarTemporizador()
    eventos.conectar()
  }
})

onBeforeUnmount(() => {
  eventos.desconectar()
  dejarDeEscucharSesion()
  dejarDeEscucharChat()
  window.removeEventListener('click', manejarActividad, true)
  window.removeEventListener('keydown', manejarActividad, true)
  window.removeEventListener('pointerdown', manejarActividad, true)
  window.removeEventListener('touchstart', manejarActividad, true)
})
</script>

<style scoped>
/* «Saltar al contenido»: invisible hasta que recibe el foco con el teclado; entonces aparece arriba. */
.saltar-contenido {
  position: fixed;
  top: 8px;
  left: 8px;
  z-index: 3000;
}

.saltar-contenido:not(:focus) {
  clip: rect(0 0 0 0);
  clip-path: inset(50%);
  width: 1px;
  height: 1px;
  overflow: hidden;
  white-space: nowrap;
}

.saltar-contenido:focus-visible {
  outline: 3px solid var(--dg-foco) !important;
  outline-offset: 2px;
}

/*
 * El menú compacto anima su ancho solo cuando lo despliega el cursor; con el teclado cambia al
 * instante (las acciones de teclado no se animan). La regla de Quasar lleva !important y se
 * aplica al <aside class="q-drawer">, mientras que nuestras clases quedan en su contenido.
 */
/*
 * Curva de salida de la app ($curva-salida) en lugar del `ease` de Quasar. Quasar quita la
 * clase de animación a los 155 ms, así que la duración no puede pasar de 150 ms.
 */
:global(.q-body--layout-animate .q-drawer:has(> .menu-lateral)) {
  transition:
    transform 150ms var(--dg-curva-salida),
    width 150ms var(--dg-curva-salida) !important;
}

:global(.q-body--layout-animate .q-drawer:has(> .menu-lateral--al-instante)) {
  transition: none !important;
}

/* Al fijar o desfijar, el contenido se desliza al mismo ritmo que el menú. */
.contenedor-paginas--acompana-menu {
  transition: padding-left 150ms var(--dg-curva-salida) !important;
}

@media (prefers-reduced-motion: reduce) {
  :global(.q-body--layout-animate .q-drawer:has(> .menu-lateral)),
  .contenedor-paginas--acompana-menu {
    transition: none !important;
  }
}

/* El contenido recibe el foco del salto sin dibujar un anillo alrededor de toda la página. */
.contenedor-paginas:focus {
  outline: none;
}

.layout-bar {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 4px 12px;
}

/* Alto fijo del botón de menú: la barra no se encoge cuando el botón no está (sesión cerrada). */
.layout-bar__row {
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: 8px;
  min-height: 44px;
}

.layout-bar__title {
  flex: 1 1 180px;
  min-width: 0;
  margin: 0;
  font-size: clamp(1.05rem, 4vw, 1.4rem);
  font-weight: 600;
  line-height: 1.2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/*
 * QPage calcula su alto mínimo sin contar el encabezado de escritorio, lo que dejaba
 * un scroll de sobra. El contenedor reparte la ventana: el encabezado toma su alto y
 * la página se estira con el resto.
 */
/*
 * Fondo general (prueba en «experimento», idea de Uiverse): degradado radial desde la esquina
 * inferior izquierda con los azules claros de la paleta, hasta blanco arriba a la derecha.
 * Solo la esquina (hasta el 22 %) es más oscura que `degradado-2`: fuera de ella todo texto
 * suelto sigue en 4.5:1. `fixed` lo deja quieto respecto a la ventana en páginas largas.
 */
.contenedor-paginas {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  background: radial-gradient(
    125% 125% at -2% 101%,
    var(--dg-degradado-1) 10.5%,
    var(--dg-degradado-2) 22%,
    var(--dg-fondo-seleccion) 50%,
    var(--dg-fondo-hover) 75%,
    var(--dg-superficie) 100%
  );
  background-attachment: fixed;
}

/* Con el dock flotante: deja libre su ancho (72 px) más el margen a cada lado.
   `!important` porque QPageContainer pone su padding en línea según el menú lateral. */
.contenedor-paginas--con-dock {
  padding-left: 104px !important;
}

.contenedor-paginas > :deep(.q-page) {
  flex: 1 1 auto;
  min-height: 0 !important;
}

/* Encabezado de escritorio: mismo orden que la barra y el relleno horizontal de las páginas. */
.page-header {
  flex: 0 0 auto;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 20px 24px 0;
}

/* La campanita del contador va al extremo derecho del encabezado. */
.page-header__campana {
  margin-left: auto;
}

.page-header__title {
  flex: 1 1 180px;
  min-width: 0;
  margin: 0;
  color: var(--dg-texto);
  font-size: 1.4rem;
  font-weight: 600;
  line-height: 1.2;
}

.layout-bar__menu {
  min-width: 44px;
  min-height: 44px;
}

.access-page {
  padding: 24px 16px;
}

/* La marca ocupa el alto que necesita; la lista se queda con el resto y hace su propio scroll. */
:deep(.menu-lateral) {
  display: flex;
  flex-direction: column;
}

.drawer-marca {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 12px;
  padding: 16px;
}

.drawer-marca__logo {
  width: 64px;
  height: 64px;
  object-fit: contain;
}

.drawer-marca__logo-boton {
  display: flex;
  flex: 0 0 auto;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: transparent;
  cursor: pointer;
}

.drawer-marca__logo-boton[aria-disabled='true'] {
  cursor: default;
}

/* La regla global de q-btn (app.scss) usa !important; aquí se conserva el anillo secundario. */
.drawer-marca__logo-boton:focus-visible {
  outline: 3px solid var(--q-secondary) !important;
  outline-offset: 2px;
}

/* Sin el sombreado de q-btn al pasar el puntero: el logo se ve igual que antes. */
.drawer-marca__logo-boton :deep(.q-focus-helper) {
  display: none;
}

.drawer-marca__textos {
  min-width: 0;
}

.drawer-marca__empresa,
.drawer-marca__app {
  margin: 0;
  line-height: 1.2;
}

.drawer-marca__empresa {
  color: var(--dg-texto-claro);
  font-size: 0.95rem;
  font-weight: 600;
}

.drawer-marca__app {
  color: var(--dg-texto-claro-tenue);
  font-size: 0.8rem;
}

.drawer-nav {
  flex: 1 1 auto;
  min-height: 0;
}

.drawer-usuario {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  gap: 4px;
  padding: 12px 16px;
  border-top: 1px solid var(--dg-borde-menu);
}

.drawer-usuario__fila {
  display: flex;
  align-items: center;
  gap: 12px;
}

/* El bloque del usuario es un enlace a «Mi perfil» para quien trabaja casos. */
.drawer-usuario__fila--enlace {
  min-height: 44px;
  padding: 4px 8px;
  margin: 0 -8px;
  border-radius: 8px;
  color: inherit;
  text-decoration: none;
}

/* Solo con ratón: en pantallas táctiles el hover se queda pegado tras tocar. */
@media (hover: hover) and (pointer: fine) {
  .drawer-usuario__fila--enlace:hover {
    background: var(--dg-fondo-menu-activo);
  }
}

.drawer-usuario__fila--enlace:focus-visible {
  outline: 2px solid var(--q-secondary) !important;
  outline-offset: -2px;
}

.drawer-usuario__fila--activa {
  background: var(--dg-fondo-menu-activo);
  box-shadow: inset 3px 0 0 var(--q-secondary);
}

.drawer-usuario__salir {
  margin: 0 -16px;
}

.drawer-usuario__avatar {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: var(--q-secondary);
  color: var(--q-primary);
  font-size: 0.8rem;
  font-weight: 600;
  line-height: 1;
}

.drawer-usuario__datos {
  min-width: 0;
}

.drawer-usuario__nombre {
  color: var(--dg-texto-claro);
  font-size: 0.9rem;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.drawer-usuario__rol {
  color: var(--q-secondary);
  font-size: 0.78rem;
  overflow-wrap: anywhere;
}

.drawer-usuario__nombre,
.drawer-usuario__rol {
  margin: 0;
  line-height: 1.2;
}

.drawer-nav .q-item__label--header {
  color: var(--q-secondary);
}

/*
 * Ítems como píldoras (prueba en «experimento», idea de PillNav de Vue Bits): al pasar el
 * puntero o enfocar con teclado, un círculo celeste sube y llena la píldora y los textos pasan
 * a azul marino para conservar el contraste sobre el celeste.
 */
.drawer-nav .q-list {
  position: relative;
}

.q-item--nav {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  margin: 2px 12px 2px 18px;
  border-radius: 999px;
  color: var(--dg-texto-claro);
}

.q-item--nav::before {
  content: '';
  position: absolute;
  left: 50%;
  bottom: 0;
  z-index: -1;
  width: 160%;
  aspect-ratio: 1;
  border-radius: 50%;
  background: var(--q-secondary);
  transform: translate(-50%, 100%) scale(0.4);
  transition: transform 450ms var(--dg-curva-salida);
}

.q-item--nav .q-icon {
  color: var(--q-secondary);
  transition: color 200ms var(--dg-curva-salida);
}

.q-item--nav .q-item__label--caption {
  color: var(--dg-texto-claro-tenue);
  transition: color 200ms var(--dg-curva-salida);
}

.q-item--nav {
  transition: color 200ms var(--dg-curva-salida);
}

.q-item--nav:focus-visible::before {
  transform: translate(-50%, 30%) scale(1);
}

.q-item--nav:focus-visible,
.q-item--nav:focus-visible .q-icon,
.q-item--nav:focus-visible .q-item__label--caption {
  color: var(--q-primary);
}

/* Con ratón; en pantallas táctiles el :hover se queda pegado después de tocar. */
@media (hover: hover) and (pointer: fine) {
  .q-item--nav:hover::before {
    transform: translate(-50%, 30%) scale(1);
  }

  .q-item--nav:hover,
  .q-item--nav:hover .q-icon,
  .q-item--nav:hover .q-item__label--caption {
    color: var(--q-primary);
  }
}

/* Sin el sombreado gris de Quasar al pasar el puntero: el relleno ya marca el hover. */
.q-item--nav :deep(.q-focus-helper) {
  display: none;
}

/* Foco celeste en los ítems, como el logo. */
.q-item--nav:focus-visible {
  outline: 2px solid var(--q-secondary) !important;
  outline-offset: -2px;
}

/* Activa: fondo claro y contorno celeste; el punto que se desliza es solo decorativo. */
.q-item--nav-activo {
  background: var(--dg-fondo-menu-activo);
  box-shadow: inset 0 0 0 1px var(--q-secondary);
}

/* Punto de la opción activa: se desliza en vertical con un pequeño rebote. */
.indicador-activo {
  position: absolute;
  top: 0;
  left: 6px;
  z-index: 1;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--q-secondary);
  opacity: 0;
  pointer-events: none;
  transition:
    transform 500ms var(--dg-curva-rebote),
    opacity 200ms var(--dg-curva-salida);
}

.indicador-activo--visible {
  opacity: 1;
}

/* El logo da una vuelta al pasar el puntero (solo con ratón). */
.drawer-marca__logo {
  transition: transform 700ms var(--dg-curva-salida);
}

@media (hover: hover) and (pointer: fine) {
  .drawer-marca__logo-boton:not([aria-disabled='true']):hover .drawer-marca__logo {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .q-item--nav,
  .q-item--nav::before,
  .q-item--nav .q-icon,
  .q-item--nav .q-item__label--caption,
  .indicador-activo,
  .drawer-marca__logo {
    transition: none;
  }

  .drawer-marca__logo-boton:hover .drawer-marca__logo {
    transform: none;
  }
}

/*
 * Modo compacto: solo el logo, los iconos y las iniciales. Se cuelga de la clase que
 * QDrawer pone únicamente en escritorio; q-mini-drawer-hide también oculta en móvil.
 */
.q-drawer--mini .drawer-marca__textos,
.q-drawer--mini .drawer-nav .q-item__label--header,
.q-drawer--mini .drawer-usuario__datos {
  display: none;
}

.q-drawer--mini .drawer-usuario__fila {
  justify-content: center;
}

/*
 * Compacto: la píldora es un círculo centrado alrededor del icono; el punto queda a su izquierda.
 * Mismo selector que Quasar usa para fijar el ancho del ítem compacto, para poder ganarle.
 */
.q-drawer-container:not(.q-drawer--mini-animate) .q-drawer--mini .q-item--nav {
  justify-content: center;
  width: 56px;
  min-width: 56px;
  margin: 2px auto;
  padding-right: 0;
  padding-left: 0;
}

.q-drawer--mini .drawer-usuario__fila--enlace {
  margin: 0;
  padding: 4px 0;
}

.dialogo-cierre {
  min-width: 280px;
  max-width: 90vw;
}

.dialogo-cierre__titulo {
  margin: 0 0 8px;
  color: var(--dg-texto);
  font-size: 1.15rem;
  font-weight: 600;
  line-height: 1.3;
}

.dialogo-cierre__texto {
  margin: 0;
  color: var(--dg-texto-secundario);
  line-height: 1.5;
}
</style>
