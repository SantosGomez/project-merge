import { defineRouter } from '#q-app'
import {
  createMemoryHistory,
  createRouter,
  createWebHashHistory,
  createWebHistory,
} from 'vue-router'

import AdminDashboardPage from '../pages/AdminDashboardPage.vue'
import AuditoriaFichaPage from '../pages/AuditoriaFichaPage.vue'
import AuditoriasPage from '../pages/AuditoriasPage.vue'
import CumplimientosPage from '../pages/CumplimientosPage.vue'
import CambiarContrasenaPage from '../pages/CambiarContrasenaPage.vue'
import ContadorDashboardPage from '../pages/ContadorDashboardPage.vue'
import AjustesPage from '../pages/AjustesPage.vue'
import CountersDirectoryPage from '../pages/CountersDirectoryPage.vue'
import HonorariosPage from '../pages/HonorariosPage.vue'
import ProyectosPage from '../pages/ProyectosPage.vue'
import JuntasPage from '../pages/JuntasPage.vue'
import LoginPage from '../pages/LoginPage.vue'
import MyCasesPage from '../pages/MyCasesPage.vue'
import ContadorAuxiliaresPage from '../pages/ContadorAuxiliaresPage.vue'
import PaginaNoEncontrada from '../pages/[...path].vue'
import AjustesLayout from '../layouts/AjustesLayout.vue'
import LoginLayout from '../layouts/LoginLayout.vue'
import MaquetaLayout from '../layouts/MaquetaLayout.vue'
import { SCREEN_IDS, useMaquetaStore } from '../stores/maqueta.js'
import { useSessionStore } from '../stores/session.js'
import { decidirAcceso } from '../utils/accessRules.js'
import { PROFILES } from '../utils/constants.js'
import { accessDenied, arranqueFallido } from './accessState.js'
import ModulosPage from '../pages/ModulosPage.vue'
import {
  MODULOS,
  nivelDeSeccionSeguimiento,
  puedeAbrirAjustes,
  vistaInicialDocumentos,
  vistaInicialRh,
} from '../utils/modulos.js'
import { puedeVerHonorarios } from '../utils/honorarios.js'
import { nivelEn } from '../utils/permisos.js'

/*
 * Las vistas de Seguimiento declaran su sección (meta.seccion, 65d): el nivel que da la sesión decide si se ve
 * (el `perfil` de cada ruta es solo el acceso habitual del rol: una excepción puede subirlo o bajarlo).
 */

/*
 * Unión con documentos: vistas del módulo «Recepción de documentos». Cada una declara su sección
 * (meta.seccion): sin acceso a ella (nivel `sin_acceso`) la guardia muestra el aviso de acceso denegado.
 */
const rutaDocumentos = (path, name, componente, seccion, titulo) => ({
  path: `documentos/${path}`,
  name,
  component: componente,
  meta: { requiereSesion: true, modulo: MODULOS.documentos, seccion, titulo },
})

/*
 * Recursos Humanos (139): una vista por sección, cada una con su sección declarada (meta.seccion).
 */
const rutaRh = (path, name, componente, seccion, titulo) => ({
  path: `rh/${path}`,
  name,
  component: componente,
  meta: { requiereSesion: true, modulo: MODULOS.rh, seccion, titulo },
})

/*
 * Rutas de la aplicación (plan 003, sección 2).
 * P-1 usa `LoginLayout` (sin menú interno); P-2 a P-5 comparten `MaquetaLayout`
 * (título, regreso y, hasta T7, los controles de simulación de la maqueta 001).
 * La raíz siempre lleva a P-1.
 */
const routes = [
  {
    path: '/login',
    component: LoginLayout,
    children: [
      {
        path: '',
        name: 'login',
        component: LoginPage,
        meta: { titulo: 'Inicio de sesión' },
      },
    ],
  },
  {
    path: '/modulos',
    component: LoginLayout,
    children: [
      {
        path: '',
        name: 'modulos',
        component: ModulosPage,
        meta: { requiereSesion: true, titulo: 'Inicio', comun: true },
      },
    ],
  },
  {
    // Ajustes: usuarios y clientes del despacho. Pantalla propia, fuera de Seguimiento y Documentos.
    path: '/ajustes',
    component: AjustesLayout,
    children: [
      {
        path: '',
        name: 'ajustes',
        component: AjustesPage,
        meta: {
          requiereSesion: true,
          perfil: [PROFILES.administrador, PROFILES.sistema, PROFILES.recepcionista],
          // Contador y administrativo con «Modificar clientes (Ajustes)» (75) también entran, aunque su perfil no esté arriba.
          ajustes: true,
          titulo: 'Ajustes',
        },
      },
    ],
  },
  {
    // Tras entrar con la contraseña que asignó el administrador, la persona crea la suya.
    path: '/cambiar-contrasena',
    component: LoginLayout,
    children: [
      {
        path: '',
        name: 'cambiar-contrasena',
        component: CambiarContrasenaPage,
        meta: { requiereSesion: true, titulo: 'Crea tu contraseña' },
      },
    ],
  },
  {
    path: '/',
    component: MaquetaLayout,
    children: [
      // Abrir la aplicación sin dirección concreta lleva siempre a P-1 (RF-01).
      { path: '', redirect: { name: 'login' } },
      {
        path: 'admin/dashboard',
        name: 'admin-dashboard',
        component: AdminDashboardPage,
        meta: {
          requiereSesion: true,
          perfil: PROFILES.administrador,
          modulo: MODULOS.seguimiento,
          seccion: 'resumen_equipo',
          screenId: SCREEN_IDS.dashboard,
          titulo: 'Resumen del despacho',
          volverA: 'ajustes',
        },
      },
      {
        // El directorio de seguimiento es solo de la recepcionista (le ayuda a agendar juntas).
        // El administrador y sistemas lo usan desde Ajustes, así que su enlace viejo los lleva allá.
        path: 'admin/directorio',
        name: 'admin-directorio',
        component: CountersDirectoryPage,
        beforeEnter: () => {
          const sesion = useSessionStore()
          if (sesion.esAdministrador || sesion.esUsuarioSistema) {
            return { name: 'ajustes', query: { tab: 'usuarios' }, replace: true }
          }
          return true
        },
        meta: {
          requiereSesion: true,
          perfil: [PROFILES.recepcionista],
          modulo: MODULOS.seguimiento,
          seccion: 'directorio',
          screenId: SCREEN_IDS.directory,
          titulo: 'Directorio de usuarios',
        },
      },
      {
        path: 'auditorias',
        name: 'auditorias',
        component: AuditoriasPage,
        meta: {
          requiereSesion: true,
          perfil: [PROFILES.administrador, PROFILES.contador],
          modulo: MODULOS.seguimiento,
          seccion: 'auditorias',
          titulo: 'Auditorías',
        },
      },
      {
        path: 'auditorias/:id(\\d+)',
        name: 'auditoria-ficha',
        component: AuditoriaFichaPage,
        meta: {
          requiereSesion: true,
          perfil: [PROFILES.administrador, PROFILES.contador],
          modulo: MODULOS.seguimiento,
          seccion: 'auditorias',
          titulo: 'Ficha de auditoría',
        },
      },
      {
        path: 'cumplimientos',
        name: 'cumplimientos',
        component: CumplimientosPage,
        meta: {
          requiereSesion: true,
          perfil: [PROFILES.administrador, PROFILES.contador],
          modulo: MODULOS.seguimiento,
          seccion: 'cumplimientos',
          titulo: 'Cumplimientos',
        },
      },
      // «Monitoreo SAT» (maqueta con datos de ejemplo): su sección decide quién la ve (rebanada 105).
      {
        path: 'sat',
        name: 'sat-monitoreo',
        component: () => import('../modulos/sat/pages/MonitoreoSatPage.vue'),
        meta: {
          requiereSesion: true,
          modulo: MODULOS.sat,
          seccion: 'monitoreo',
          titulo: 'Monitoreo SAT',
        },
      },
      {
        path: 'sat/visor',
        name: 'sat-visor',
        component: () => import('../modulos/sat/pages/VisorSatPage.vue'),
        meta: {
          requiereSesion: true,
          modulo: MODULOS.sat,
          seccion: 'monitoreo',
          titulo: 'Visor de PDFs',
        },
      },
      {
        path: 'sat/repse',
        name: 'sat-repse',
        component: () => import('../modulos/sat/pages/RepsePage.vue'),
        meta: {
          requiereSesion: true,
          modulo: MODULOS.sat,
          seccion: 'repse',
          titulo: 'Seguridad social',
        },
      },
      // Entrada del módulo de Recursos Humanos: lleva a la primera sección con acceso.
      {
        path: 'rh',
        name: 'rh',
        redirect: () => {
          const vista = vistaInicialRh(useSessionStore())
          return vista ? { name: vista } : { name: 'modulos' }
        },
      },
      rutaRh(
        'mis-solicitudes',
        'rh-mis-solicitudes',
        () => import('../modulos/rh/pages/MisSolicitudesPage.vue'),
        'mis_solicitudes',
        'Mis solicitudes',
      ),
      rutaRh(
        'aprobaciones',
        'rh-aprobaciones',
        () => import('../modulos/rh/pages/AprobacionesPage.vue'),
        'aprobaciones',
        'Aprobaciones',
      ),
      rutaRh(
        'calendario-ausencias',
        'rh-calendario-ausencias',
        () => import('../modulos/rh/pages/CalendarioAusenciasPage.vue'),
        'calendario_ausencias',
        'Calendario de ausencias',
      ),
      rutaRh(
        'ajustes-vacaciones',
        'rh-vacaciones-ajustes',
        () => import('../modulos/rh/pages/VacacionesAjustesPage.vue'),
        'vacaciones_ajustes',
        'Ajustes de vacaciones',
      ),
      rutaRh(
        'horas-repuestas',
        'rh-horas-repuestas',
        () => import('../modulos/rh/pages/HorasRepuestasPage.vue'),
        'reposiciones',
        'Horas repuestas',
      ),
      {
        path: 'juntas',
        name: 'juntas',
        component: JuntasPage,
        meta: {
          requiereSesion: true,
          perfil: [
            PROFILES.administrador,
            PROFILES.contador,
            PROFILES.auxiliar,
            PROFILES.recepcionista,
            PROFILES.administrativo,
            PROFILES.sistema,
          ],
          modulo: MODULOS.seguimiento,
          seccion: 'calendario',
          titulo: 'Mi Calendario',
        },
      },
      {
        // Honorarios por mes (66c). Desde la 107 solo entra quien tiene nivel `edicion` (lo decide la guardia).
        path: 'honorarios',
        name: 'honorarios',
        component: HonorariosPage,
        meta: {
          requiereSesion: true,
          perfil: [PROFILES.administrador, PROFILES.administrativo, PROFILES.contador],
          modulo: MODULOS.seguimiento,
          seccion: 'honorarios',
          titulo: 'Honorarios',
        },
      },
      {
        // Proyectos especiales (128). El nivel de la sección decide: `lectura` consulta y `edicion` crea y edita.
        path: 'proyectos',
        name: 'proyectos',
        component: ProyectosPage,
        meta: {
          requiereSesion: true,
          perfil: [PROFILES.administrador, PROFILES.administrativo, PROFILES.contador],
          modulo: MODULOS.seguimiento,
          seccion: 'proyectos',
          titulo: 'Proyectos especiales',
        },
      },
      {
        path: 'contador/registro',
        // La pantalla de registro se unificó en «Mis casos» como diálogo.
        redirect: { name: 'contador-casos' },
      },
      {
        path: 'contador/casos',
        name: 'contador-casos',
        component: MyCasesPage,
        meta: {
          requiereSesion: true,
          perfil: [PROFILES.contador, PROFILES.auxiliar],
          modulo: MODULOS.seguimiento,
          seccion: 'mi_trabajo',
          screenId: SCREEN_IDS.myCases,
          titulo: 'Mis casos',
        },
      },
      {
        path: 'contador/auxiliares',
        // «Mis auxiliares» vive ahora dentro de «Mi perfil».
        redirect: { name: 'mi-perfil' },
      },
      {
        path: 'perfil',
        name: 'mi-perfil',
        component: ContadorAuxiliaresPage,
        meta: {
          requiereSesion: true,
          comun: true,
          perfil: Object.values(PROFILES),
          titulo: 'Mi perfil',
        },
      },
      {
        path: 'contador/dashboard',
        name: 'contador-dashboard',
        component: ContadorDashboardPage,
        meta: {
          requiereSesion: true,
          perfil: [PROFILES.contador, PROFILES.auxiliar],
          modulo: MODULOS.seguimiento,
          seccion: 'mi_resumen',
          titulo: 'Mi resumen',
        },
      },
      // El alta y el restablecimiento de cuentas se hacen en diálogos del directorio.
      // Entrada del módulo de documentos: la vista depende del rol dentro del módulo.
      {
        path: 'documentos',
        name: 'documentos',
        redirect: () => {
          const vista = vistaInicialDocumentos(useSessionStore())
          return vista ? { name: vista } : { name: 'modulos' }
        },
      },
      rutaDocumentos(
        'recepcion',
        'doc-recepcion',
        () => import('../modulos/documentos/pages/IndexPage.vue'),
        'recepcion',
        'Nueva recepción',
      ),
      rutaDocumentos(
        'direccionamiento',
        'doc-direccionamiento',
        () => import('../modulos/documentos/pages/DireccionamientoPage.vue'),
        'direccionamiento',
        'Direccionamiento',
      ),
      rutaDocumentos(
        'dashboard',
        'doc-dashboard',
        () => import('../modulos/documentos/pages/DashboardPage.vue'),
        'dashboard',
        'Documentos',
      ),
      rutaDocumentos(
        'clientes',
        'doc-clientes',
        () => import('../modulos/documentos/pages/ClientesPage.vue'),
        'clientes',
        'Clientes',
      ),
      rutaDocumentos(
        'seguimiento',
        'doc-seguimiento',
        () => import('../modulos/documentos/pages/SeguimientoPage.vue'),
        'seguimiento',
        'Seguimiento de documentos',
      ),
      rutaDocumentos(
        'resumen',
        'doc-resumen',
        () => import('../modulos/documentos/pages/ResumenPage.vue'),
        'resumen',
        'Resumen de documentos',
      ),
      // Rebanada 132: la misma pantalla de recepción en modo borrador (sin firmas, archivos ni registro).
      rutaDocumentos(
        'borradores',
        'doc-borradores',
        () => import('../modulos/documentos/pages/IndexPage.vue'),
        'borradores',
        'Borradores de recepción',
      ),
      // El acceso a módulos ahora se da con «Permisos» en la pestaña «Usuarios» de Ajustes; el enlace viejo sigue funcionando.
      {
        path: 'documentos/accesos',
        name: 'doc-accesos',
        redirect: { name: 'ajustes', query: { tab: 'usuarios' } },
      },
      { path: 'usuarios/alta', redirect: { name: 'admin-directorio' } },
      { path: 'usuarios/restablecer-contrasena', redirect: { name: 'admin-directorio' } },
    ],
  },
  {
    // Cualquier otra dirección: página 404 con salida, en vez de una pantalla en blanco.
    path: '/:pathMatch(.*)*',
    component: LoginLayout,
    children: [
      {
        path: '',
        name: 'no-encontrada',
        component: PaginaNoEncontrada,
        meta: { titulo: 'Página no encontrada' },
      },
    ],
  },
]

/*
 * Compatibilidad intermedia (T5 a T8): `MaquetaLayout` y `AccessDenied.vue` todavía
 * leen la identidad de `maqueta.js` para elegir la vuelta a la pantalla principal.
 * El guard mantiene esa copia sincronizada con la sesión real; los datos de las
 * pantallas siguen siendo los de ejemplo hasta que T6 a T8 los conecten.
 */
const sincronizarIdentidadMaqueta = (sesion) => {
  const maqueta = useMaquetaStore()

  maqueta.session = sesion.autenticado
    ? { profile: sesion.rol, account: sesion.nombreVisible, counterId: sesion.id }
    : null
}

/*
 * If not building with SSR mode, you can
 * directly export the Router instantiation;
 *
 * The function below can be async too; either use
 * async/await or return a Promise which resolves
 * with the Router instance.
 */

export default defineRouter((/* { store, ssrContext } */) => {
  const createHistory = import.meta.env.QUASAR_SERVER
    ? createMemoryHistory
    : import.meta.env.QUASAR_VUE_ROUTER_MODE === 'history'
      ? createWebHistory
      : createWebHashHistory

  const Router = createRouter({
    // Si solo cambia la consulta (pestaña, vista, fecha) la página no se mueve; al cambiar de pantalla sube al inicio.
    scrollBehavior: (to, from) => (to.path === from.path ? false : { left: 0, top: 0 }),
    routes,

    // Leave this as is and make changes in quasar.conf.js instead!
    // quasar.conf.js -> build -> vueRouterMode
    // quasar.conf.js -> build -> publicPath
    history: createHistory(import.meta.env.QUASAR_VUE_ROUTER_BASE),
  })

  // Arranque único por carga de la aplicación (plan 4.3): conectar los ganchos de
  // api.js y restaurar la sesión guardada antes de decidir la primera navegación.
  let arranque = null

  // Guard único de acceso: sesión (RF-05), perfil (RF-06) y P-1 abierta con sesión (RF-10).
  Router.beforeEach(async (to) => {
    const sesion = useSessionStore()

    accessDenied.value = false

    // El perfil de la sesión se lee del almacén en cada navegación (RF-42); el token va en cookie HttpOnly.
    sesion.aplicarSesionGuardada()

    if (arranque === null) {
      sesion.conectarServicios()
      arranque = sesion.restaurarSesion()

      const resultado = await arranque

      if (resultado.estado === 'caducada') {
        // Sesión vencida o 401: P-1 muestra el aviso de sesión caducada (RF-07, RF-42/43).
        const query =
          to.meta.requiereSesion && to.fullPath && to.fullPath !== '/'
            ? { redirect: to.fullPath }
            : undefined
        return { name: 'login', ...(query ? { query } : {}), replace: true }
      }

      if (resultado.estado === 'error') {
        // Red o servidor caídos: no se borra la sesión; P-1 ofrece reintentar (RF-36).
        arranqueFallido.value = resultado.error
        return { name: 'login', replace: true }
      }

      if (resultado.estado === 'acceso_denegado') {
        // Perfil sin pantalla asignada: vuelve a P-1 a iniciar sesión con otra cuenta.
        return { name: 'login', query: { aviso: 'perfil' }, replace: true }
      }

      // Recarga con sesión vigente: respeta ?redirect= si es ruta interna, o abre la pantalla principal del perfil (RF-44).
      if (resultado.estado === 'valida' && to.name === 'login') {
        const redir = to.query?.redirect
        const destino =
          typeof redir === 'string' && redir.startsWith('/') && !redir.startsWith('//')
            ? redir
            : resultado.pantallaPrincipal
        return { path: destino, replace: true }
      }
    } else {
      await arranque
    }

    sincronizarIdentidadMaqueta(sesion)

    // Con la contraseña asignada solo se puede crear la propia (o volver al login).
    if (
      sesion.autenticado &&
      sesion.debeCambiarContrasena &&
      !['cambiar-contrasena', 'login'].includes(to.name)
    ) {
      return { name: 'cambiar-contrasena', replace: true }
    }
    if (to.name === 'cambiar-contrasena' && !sesion.debeCambiarContrasena) {
      return sesion.pantallaPrincipal
        ? { path: sesion.pantallaPrincipal, replace: true }
        : { name: 'login', replace: true }
    }

    // Con sección declarada (65d), el nivel de la sesión decide; el perfil por rol ya no bloquea.
    // Ajustes también lo abre quien tiene «Modificar clientes (Ajustes)» (75).
    const abreAjustes = to.meta.ajustes === true && puedeAbrirAjustes(sesion.rol, sesion)
    const decision = decidirAcceso({
      ruta: {
        requiereSesion: to.meta.requiereSesion === true,
        perfil: to.meta.seccion || abreAjustes ? null : (to.meta.perfil ?? null),
      },
      sesion: { autenticado: sesion.autenticado, rol: sesion.rol },
    })

    if (decision.accion === 'ir_login') {
      const query = { aviso: 'sesion' }
      if (to.fullPath && to.fullPath !== '/' && to.name !== 'login') {
        query.redirect = to.fullPath
      }
      return { name: 'login', query, replace: true }
    }

    if (decision.accion === 'denegar') {
      // La dirección se conserva; el layout muestra el aviso con la vuelta al perfil (RF-06).
      accessDenied.value = true
    }

    // Unión con documentos: el nivel de cada sección (permisos de la sesión) decide si se ve la vista;
    // las vistas de seguimiento piden ese módulo (si la sesión ya trae la lista de módulos).
    if (sesion.autenticado && to.meta.requiereSesion === true && !to.meta.comun) {
      if (
        ![MODULOS.documentos, MODULOS.sat, MODULOS.rh].includes(to.meta.modulo) &&
        sesion.modulos.length > 0 &&
        !sesion.tieneModulo(MODULOS.seguimiento)
      ) {
        return { name: 'documentos', replace: true }
      }
      if (to.meta.seccion) {
        // En Seguimiento, «Resumen del despacho» (105) también abre «Resumen del equipo».
        const nivel =
          to.meta.modulo === MODULOS.seguimiento
            ? nivelDeSeccionSeguimiento(sesion, to.meta.seccion)
            : nivelEn(sesion, to.meta.modulo, to.meta.seccion)
        if (nivel === 'sin_acceso') accessDenied.value = true
      }
      // «Honorarios» solo con nivel `edicion` (el backend responde 403 al resto).
      if (to.meta.seccion === 'honorarios' && !puedeVerHonorarios(sesion)) {
        accessDenied.value = true
      }
    }
    return true
  })

  Router.afterEach((to) => {
    const titulo = to.meta?.titulo
    document.title = titulo ? `${titulo} | Delgrow Flow` : 'Delgrow Flow'
  })

  return Router
})
