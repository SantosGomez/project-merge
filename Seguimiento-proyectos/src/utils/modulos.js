// Módulos de la app unida (status-conta + Recepción de documentos). Funciones puras, sin Vue.
// El backend decide qué módulos tiene cada cuenta (`modulos` del login y del perfil); aquí solo
// se ordena la pantalla: a dónde ir al entrar, qué menú mostrar y qué permiso pide cada vista.

import { PROFILES, RUTA_PRINCIPAL_POR_ROL } from './constants.js'
import { puedeVerHonorarios } from './honorarios.js'
import { nivelEn, tieneNivel } from './permisos.js'

export const MODULOS = Object.freeze({
  seguimiento: 'seguimiento',
  documentos: 'documentos',
  sat: 'sat',
  rh: 'rh',
})

/** Selector de módulos: pantalla a la que llega toda cuenta al entrar. */
export const RUTA_SELECTOR_MODULOS = '/modulos'

/** Pantalla de entrada del módulo de documentos (elige la vista según el rol). */
export const RUTA_DOCUMENTOS = '/documentos'

/** Pantalla de entrada del módulo de Monitoreo SAT. */
export const RUTA_SAT = '/sat'

/** Pantalla de entrada del módulo de Recursos Humanos (lleva a la primera sección con acceso). */
export const RUTA_RH = '/rh'

/** Datos de cada módulo para el selector y el menú. */
export const DATOS_MODULO = Object.freeze({
  [MODULOS.seguimiento]: Object.freeze({
    nombre: 'Seguimiento de Proyectos',
    descripcion: 'Casos, auditorías, calendario y actividades del equipo',
    icono: 'assignment',
  }),
  [MODULOS.documentos]: Object.freeze({
    nombre: 'Recepción de documentos',
    descripcion: 'Recepción, entrega al contador y seguimiento de papelería de clientes',
    icono: 'inventory_2',
  }),
  [MODULOS.sat]: Object.freeze({
    nombre: 'Monitoreo SAT',
    descripcion: 'Constancia, opinión 32-D y e.firma de los clientes',
    icono: 'verified_user',
  }),
  [MODULOS.rh]: Object.freeze({
    nombre: 'Solicitud de Permisos',
    descripcion: 'Permisos, vacaciones e incapacidades del equipo',
    icono: 'groups',
  }),
})

// Rol del módulo (minúsculas, como en usuario_modulos) → nombre que usan los permisos de documentos.
const ROL_DOCUMENTOS = Object.freeze({
  administrador: 'Administrador',
  contador: 'Contador',
  recepcionista: 'Recepcionista',
  practicante: 'Practicante',
  sistemas: 'Sistemas',
  cliente: 'Cliente',
})

/**
 * Rol dentro de documentos con el nombre de sus permisos, o null si no tiene el módulo.
 * @param {Array<{ modulo: string, rol: string|null }>} modulos
 */
export const rolDocumentosDe = (modulos) => {
  const documentos = (modulos ?? []).find((m) => m.modulo === MODULOS.documentos)
  return (documentos && ROL_DOCUMENTOS[documentos.rol]) ?? null
}

/** Vistas del módulo de documentos en orden de menú, con la sección (65c) que cada una pide. */
const VISTAS_DOCUMENTOS = Object.freeze([
  ['doc-recepcion', 'recepcion'],
  ['doc-direccionamiento', 'direccionamiento'],
  ['doc-dashboard', 'dashboard'],
  ['doc-clientes', 'clientes'],
  ['doc-seguimiento', 'seguimiento'],
  ['doc-resumen', 'resumen'],
  ['doc-borradores', 'borradores'],
])

/**
 * Primera vista del módulo de documentos a la que la sesión tiene acceso (al menos lectura),
 * en el orden del menú: recepción, direccionamiento, documentos, clientes y seguimiento.
 * @param {{ permisos?: Object }|null} sesion - store de sesión.
 * @returns {string|null} nombre de ruta, o null si no tiene ninguna sección.
 */
export const vistaInicialDocumentos = (sesion) =>
  VISTAS_DOCUMENTOS.find(([, seccion]) =>
    tieneNivel(sesion, MODULOS.documentos, seccion, 'lectura'),
  )?.[0] ?? null

/**
 * Si la cuenta puede abrir «Recepción de documentos» desde el selector: tiene el módulo y alguna sección con
 * acceso (74: el rol sistemas conserva el módulo pero no tiene ninguna). Una sesión vieja sin permisos de
 * documentos se decide por el rol, como antes.
 * @param {{ modulos?: Array, permisos?: Object }|null} sesion - store de sesión.
 */
export const tieneAccesoDocumentos = (sesion) => {
  if (!rolDocumentosDe(sesion?.modulos)) return false
  if (Object.keys(sesion?.permisos?.[MODULOS.documentos] ?? {}).length === 0) return true
  return vistaInicialDocumentos(sesion) !== null
}

/**
 * Si la cuenta puede abrir «Monitoreo SAT» desde el selector: tiene el módulo y alguna sección con acceso.
 * Los permisos de la sesión ya traen el módulo apagado como `sin_acceso`.
 * @param {{ modulos?: Array, permisos?: Object }|null} sesion - store de sesión.
 */
export const tieneAccesoSat = (sesion) =>
  (sesion?.modulos ?? []).some((m) => m.modulo === MODULOS.sat) &&
  nivelEn(sesion, MODULOS.sat, 'monitoreo') !== 'sin_acceso'

/*
 * Secciones de Recursos Humanos (139), en el orden del menú: cada una con su vista y los textos de su opción.
 * Su nivel sale de los permisos de la sesión (`rh` en `permisos`).
 */
export const SECCIONES_RH = Object.freeze(
  [
    [
      'mis_solicitudes',
      'rh-mis-solicitudes',
      '/rh/mis-solicitudes',
      'Mis solicitudes',
      'Permisos y vacaciones',
      'edit_calendar',
      'Ir a mis solicitudes',
    ],
    [
      'aprobaciones',
      'rh-aprobaciones',
      '/rh/aprobaciones',
      'Aprobaciones',
      'Solicitudes por resolver',
      'fact_check',
      'Ir a aprobaciones',
    ],
    [
      'incapacidades',
      'rh-incapacidades',
      '/rh/incapacidades',
      'Incapacidades',
      'Registro de incapacidades',
      'medical_services',
      'Ir a incapacidades',
    ],
    [
      'calendario_ausencias',
      'rh-calendario-ausencias',
      '/rh/calendario-ausencias',
      'Calendario de ausencias',
      'Quién falta y cuándo',
      'event_busy',
      'Ir al calendario de ausencias',
    ],
    [
      'vacaciones_ajustes',
      'rh-vacaciones-ajustes',
      '/rh/ajustes-vacaciones',
      'Ajustes de vacaciones',
      'Días y reglas de vacaciones',
      'tune',
      'Ir a los ajustes de vacaciones',
    ],
    [
      'reposiciones',
      'rh-horas-repuestas',
      '/rh/horas-repuestas',
      'Horas repuestas',
      'Confirmar quién ya las repuso',
      'more_time',
      'Ir a horas repuestas',
    ],
  ].map(([seccion, ruta, path, nombre, descripcion, icono, ariaLabel]) =>
    Object.freeze({ seccion, ruta, path, nombre, descripcion, icono, ariaLabel }),
  ),
)

/**
 * Opciones del menú de Recursos Humanos a las que la sesión tiene acceso (al menos lectura), en el orden del menú.
 * @param {{ permisos?: Object }|null} sesion - store de sesión.
 */
export const opcionesRh = (sesion) =>
  SECCIONES_RH.filter(({ seccion }) => nivelEn(sesion, MODULOS.rh, seccion) !== 'sin_acceso')

/**
 * Primera vista de Recursos Humanos a la que la sesión tiene acceso.
 * @param {{ permisos?: Object }|null} sesion - store de sesión.
 * @returns {string|null} nombre de ruta, o null si no tiene ninguna sección.
 */
export const vistaInicialRh = (sesion) => opcionesRh(sesion)[0]?.ruta ?? null

/**
 * Si la cuenta puede abrir «Recursos Humanos» desde el selector: tiene el módulo y alguna sección con acceso.
 * @param {{ modulos?: Array, permisos?: Object }|null} sesion - store de sesión.
 */
export const tieneAccesoRh = (sesion) =>
  (sesion?.modulos ?? []).some((m) => m.modulo === MODULOS.rh) && vistaInicialRh(sesion) !== null

const ROL_RH = Object.freeze({ rh: 'RH', empleado: 'Empleado' })

/**
 * Rol dentro de Recursos Humanos con su nombre legible, o null si no tiene el módulo.
 * @param {Array<{ modulo: string, rol: string|null }>} modulos
 */
export const rolRhDe = (modulos) => {
  const rh = (modulos ?? []).find((m) => m.modulo === MODULOS.rh)
  return (rh && ROL_RH[rh.rol]) ?? null
}

/*
 * Secciones de Seguimiento (65d), en el orden del menú: cada una con su vista y los textos de su opción.
 * Reproducen el menú de cada rol (administrador: resumen, auditorías, calendario; contador: resumen, trabajo,
 * auditorías, calendario; auxiliar: resumen, trabajo, calendario; recepcionista: calendario, directorio).
 */
export const SECCIONES_SEGUIMIENTO = Object.freeze(
  [
    [
      'resumen_equipo',
      'admin-dashboard',
      '/admin/dashboard',
      'Resumen del despacho',
      'Ver conteos y casos',
      'dashboard',
      'Ir al resumen del despacho',
    ],
    [
      'mi_resumen',
      'contador-dashboard',
      '/contador/dashboard',
      'Mi resumen',
      'Gráficas de casos y auditorías',
      'insights',
      'Ir a mi resumen',
    ],
    [
      'mi_trabajo',
      'contador-casos',
      '/contador/casos',
      'Mi trabajo',
      'Registrar, revisar y editar',
      'list_alt',
      'Ir a mi trabajo',
    ],
    [
      'auditorias',
      'auditorias',
      '/auditorias',
      'Auditorías',
      'Registrar y dar seguimiento',
      'fact_check',
      'Ir a auditorías',
    ],
    [
      'cumplimientos',
      'cumplimientos',
      '/cumplimientos',
      'Cumplimientos',
      'Obligaciones fiscales por mes',
      'event_available',
      'Ir a Cumplimientos',
    ],
    [
      'calendario',
      'juntas',
      '/juntas',
      'Mi Calendario',
      'Juntas y vencimientos',
      'event',
      'Ir a Mi Calendario',
    ],
    [
      'honorarios',
      'honorarios',
      '/honorarios',
      'Honorarios',
      'Honorarios por mes y su reparto',
      'payments',
      'Ir a Honorarios',
    ],
    [
      'directorio',
      'admin-directorio',
      '/admin/directorio',
      'Directorio',
      'Consultar cuentas del equipo',
      'group',
      'Ir al directorio de usuarios',
    ],
  ].map(([seccion, ruta, path, nombre, descripcion, icono, ariaLabel]) =>
    Object.freeze({ seccion, ruta, path, nombre, descripcion, icono, ariaLabel }),
  ),
)

/**
 * Sección de Seguimiento que abre una ruta del menú.
 * @param {string} ruta - nombre de la ruta ('juntas').
 * @returns {string|undefined} sección ('calendario'), o undefined si la ruta no es de una sección.
 */
export const seccionDeRuta = (ruta) => SECCIONES_SEGUIMIENTO.find((s) => s.ruta === ruta)?.seccion

/**
 * Nivel efectivo de una sección de Seguimiento para el menú y las rutas. «Resumen del despacho» (105) abre
 * también «Resumen del equipo»: vale el mayor de los dos niveles. Las demás secciones valen lo que dice la sesión.
 * @param {{ permisos?: Object }|null} sesion - store de sesión.
 * @param {string} seccion - sección de Seguimiento.
 * @returns {'sin_acceso'|'lectura'|'edicion'}
 */
export const nivelDeSeccionSeguimiento = (sesion, seccion) => {
  const propio = nivelEn(sesion, MODULOS.seguimiento, seccion)
  if (seccion !== 'resumen_equipo') return propio
  const despacho = nivelEn(sesion, MODULOS.seguimiento, 'resumen_despacho')
  if (propio === 'edicion' || despacho === 'edicion') return 'edicion'
  return propio === 'lectura' || despacho === 'lectura' ? 'lectura' : 'sin_acceso'
}

/**
 * Con «Resumen del despacho» (105) el contador consulta todas las auditorías, pero solo edita en las que está
 * asignado: en las demás la pantalla queda en consulta (sin «Editar», chat solo de lectura, ficha sin escribir).
 * El administrador y el contador sin la excepción no cambian.
 * @param {{ id?: string|number, rol?: string, permisos?: Object }|null} sesion - store de sesión.
 * @param {Array<{ id?: number }>} [contadores] - contadores asignados a la auditoría.
 * @returns {boolean}
 */
export const soloConsultaPorDespacho = (sesion, contadores) =>
  sesion?.rol === PROFILES.contador &&
  nivelEn(sesion, MODULOS.seguimiento, 'resumen_despacho') !== 'sin_acceso' &&
  !(contadores ?? []).some((c) => Number(c.id) === Number(sesion.id))

/**
 * Personas a las que el contador con «Resumen del despacho» en edición puede pasar un caso desde el dashboard:
 * todos los contadores menos el dueño actual; quien pasa sale como «A mí».
 * @param {Array<{ id: number, nombre: string }>} contadores - contadores del despacho.
 * @param {number|string} miId - id de quien pasa el caso.
 * @param {number|string|null} duenioId - contador_id del caso.
 * @returns {Array<{ id: number, nombre: string, esPropio: boolean }>}
 */
export const destinosParaPasarDelDespacho = (contadores, miId, duenioId) =>
  (contadores ?? [])
    .filter((c) => Number(c.id) !== Number(duenioId))
    .map((c) => ({ id: Number(c.id), nombre: c.nombre, esPropio: Number(c.id) === Number(miId) }))

/**
 * Opciones del menú de Seguimiento a las que la sesión tiene acceso (al menos lectura), en el orden del menú.
 * El directorio no se ofrece al administrador ni a sistemas: lo usan desde Ajustes.
 * @param {{ rol?: string, permisos?: Object }|null} sesion - store de sesión.
 * @returns {Array<{ seccion: string, ruta: string, path: string, nombre: string, descripcion: string, icono: string, ariaLabel: string }>}
 */
export const opcionesSeguimiento = (sesion) =>
  SECCIONES_SEGUIMIENTO.filter(
    ({ seccion }) =>
      nivelDeSeccionSeguimiento(sesion, seccion) !== 'sin_acceso' &&
      // «Honorarios» solo se ofrece con nivel `edicion` (107).
      (seccion !== 'honorarios' || puedeVerHonorarios(sesion)) &&
      !(
        seccion === 'directorio' && [PROFILES.administrador, PROFILES.sistema].includes(sesion?.rol)
      ),
  )

/**
 * Pantalla principal en Seguimiento: la de su rol si conserva el acceso a esa sección; si no, la primera
 * sección con acceso. Sistemas trabaja en Ajustes, pero si tiene alguna sección de Seguimiento (73) entra
 * por la primera. Sin rol con pantalla: null.
 * @param {{ rol?: string, permisos?: Object }|null} sesion - store de sesión.
 * @returns {string|null} ruta (path).
 */
export const rutaPrincipalSeguimiento = (sesion) => {
  const propia = RUTA_PRINCIPAL_POR_ROL[sesion?.rol] ?? null
  if (propia === null) return null
  if (sesion.rol === PROFILES.sistema) return opcionesSeguimiento(sesion)[0]?.path ?? propia
  const deSuRol = SECCIONES_SEGUIMIENTO.find((s) => s.path === propia)
  if (!deSuRol || tieneNivel(sesion, MODULOS.seguimiento, deSuRol.seccion, 'lectura')) return propia
  return opcionesSeguimiento(sesion)[0]?.path ?? propia
}

/**
 * A dónde ir al entrar: todas las cuentas pasan primero por el selector de módulos, tengan uno
 * o varios. Desde ahí eligen un módulo (o «Ajustes»); el selector avisa si no tienen acceso.
 * @returns {string}
 */
export const destinoTrasEntrar = () => RUTA_SELECTOR_MODULOS

/**
 * Si la sesión tiene «edicion» en «Modificar clientes (Ajustes)» (75): el permiso por persona de contador y
 * administrativo para editar los datos de los clientes; administrador y sistemas lo traen por su rol.
 * @param {{ permisos?: Object }|null|undefined} sesion - store de sesión.
 */
const tienePermisoDeClientes = (sesion) =>
  nivelEn(sesion, MODULOS.seguimiento, 'clientes_ajustes') === 'edicion'

/**
 * Si la sesión tiene «edicion» en «Días límite de obligaciones (Ajustes)» (121): administrador y sistemas lo
 * traen por su rol; un contador lo recibe por excepción. Con solo «lectura» no hay nada que hacer en la pestaña.
 * @param {{ permisos?: Object }|null|undefined} sesion - store de sesión.
 */
const tienePermisoDeObligaciones = (sesion) =>
  nivelEn(sesion, MODULOS.seguimiento, 'obligaciones_ajustes') === 'edicion'

/**
 * Quién ve el botón «Ajustes» del selector: administrador, sistemas, recepcionista y quien tiene
 * «Modificar clientes (Ajustes)» (solo ve la pestaña «Clientes») o «Días límite de obligaciones (Ajustes)»
 * (solo ve la pestaña «Obligaciones»).
 * @param {string|null|undefined} rol - rol general de la cuenta.
 * @param {{ permisos?: Object }|null} [sesion] - store de sesión (sin ella solo cuenta el rol).
 */
export const puedeAbrirAjustes = (rol, sesion) =>
  [PROFILES.administrador, PROFILES.sistema, PROFILES.recepcionista].includes(rol) ||
  tienePermisoDeClientes(sesion) ||
  tienePermisoDeObligaciones(sesion)

/**
 * Pestañas de Ajustes que ve la sesión. «Clientes»: administrador, sistemas, recepcionista y quien tiene
 * «Modificar clientes (Ajustes)». «Usuarios»: administrador, sistemas y la recepcionista con la sección
 * «Directorio» (65d); quien solo tiene el permiso de clientes no la ve. «Obligaciones» (121): quien tiene
 * «Días límite de obligaciones (Ajustes)» (administrador y sistemas por su rol, un contador por excepción).
 * @param {{ rol?: string, permisos?: Object }|null} sesion - store de sesión.
 * @returns {{ clientes: boolean, usuarios: boolean, obligaciones: boolean }}
 */
export const pestanasDeAjustes = (sesion) => {
  const rol = sesion?.rol
  const delDespacho = [PROFILES.administrador, PROFILES.sistema].includes(rol)
  const recepcionista = rol === PROFILES.recepcionista
  return {
    clientes: delDespacho || recepcionista || tienePermisoDeClientes(sesion),
    usuarios:
      delDespacho ||
      (recepcionista && nivelEn(sesion, MODULOS.seguimiento, 'directorio') !== 'sin_acceso'),
    obligaciones: delDespacho || tienePermisoDeObligaciones(sesion),
  }
}

/**
 * Quién da de alta clientes en Ajustes: administrador, sistemas, recepcionista y quien tiene
 * «Modificar clientes (Ajustes)» (igual que el backend).
 * @param {string|null|undefined} rol - rol general de la cuenta.
 * @param {{ permisos?: Object }|null} [sesion] - store de sesión.
 */
export const puedeAgregarClientes = (rol, sesion) =>
  [PROFILES.administrador, PROFILES.sistema, PROFILES.recepcionista].includes(rol) ||
  tienePermisoDeClientes(sesion)

/**
 * Quién edita clientes, los activa o desactiva y les asigna contadores: administrador y sistemas.
 * @param {string|null|undefined} rol - rol general de la cuenta.
 */
export const puedeEditarClientes = (rol) => [PROFILES.administrador, PROFILES.sistema].includes(rol)

/**
 * Quién edita los datos de los clientes (razón social, clave, RFC, correo y teléfono): administrador, sistemas y
 * quien tiene «Modificar clientes (Ajustes)». Activar, desactivar y asignar contadores sigue en `puedeEditarClientes`.
 * @param {string|null|undefined} rol - rol general de la cuenta.
 * @param {{ permisos?: Object }|null} [sesion] - store de sesión.
 */
export const puedeEditarDatosDeClientes = (rol, sesion) =>
  puedeEditarClientes(rol) || tienePermisoDeClientes(sesion)

/**
 * Quién da de alta clientes desde «Mi cartera de clientes» (rebanada 100): el contador con «edicion» en
 * «Modificar mi cartera de clientes». El auxiliar no da de alta (igual que el backend).
 * @param {{ rol?: string, permisos?: Object }|null|undefined} sesion - store de sesión.
 */
export const puedeDarDeAltaClientesPropios = (sesion) =>
  sesion?.rol === PROFILES.contador &&
  nivelEn(sesion, MODULOS.seguimiento, 'cartera_clientes') === 'edicion'

/**
 * Quién edita los datos de los clientes de su cartera en «Mi perfil»: contador y auxiliar con «edicion».
 * @param {{ rol?: string, permisos?: Object }|null|undefined} sesion - store de sesión.
 */
export const puedeEditarClientesPropios = (sesion) =>
  [PROFILES.contador, PROFILES.auxiliar].includes(sesion?.rol) &&
  nivelEn(sesion, MODULOS.seguimiento, 'cartera_clientes') === 'edicion'

/**
 * Si la cuenta puede entrar a Seguimiento desde el selector. Sistemas tiene el módulo pero su
 * trabajo está en Ajustes. Sin rol, o con un rol sin pantalla, no hay a dónde ir: sin acceso.
 * Una sesión vieja sin lista de módulos pero con rol válido se trata como con acceso.
 * Con los permisos de la sesión (65d) basta con tener alguna sección de Seguimiento, y sistemas puede entrar si
 * le subieron una; sin permisos se decide por el rol, como antes.
 * @param {Array<{ modulo: string }>} modulos
 * @param {string|null|undefined} rol
 * @param {Object} [permisos] - `permisos` de la sesión ({ [modulo]: { [seccion]: nivel } }).
 */
export const tieneAccesoSeguimiento = (modulos, rol, permisos) => {
  const delModulo =
    (modulos ?? []).length === 0 || modulos.some((m) => m.modulo === MODULOS.seguimiento)
  if (!RUTA_PRINCIPAL_POR_ROL[rol] || !delModulo) return false
  if (Object.keys(permisos?.[MODULOS.seguimiento] ?? {}).length > 0) {
    return SECCIONES_SEGUIMIENTO.some(
      ({ seccion }) => nivelDeSeccionSeguimiento({ permisos }, seccion) !== 'sin_acceso',
    )
  }
  return rol !== PROFILES.sistema
}

/** Aviso de tres partes (qué pasó, por qué, qué hacer) al pulsar un módulo sin acceso. */
export const mensajeSinAccesoModulo = (nombreModulo) =>
  `No tienes acceso a ${nombreModulo}. Tu cuenta no tiene permiso para entrar ahí: pide a un administrador que te lo asigne.`
