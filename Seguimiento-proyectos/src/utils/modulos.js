// Módulos de la app unida (status-conta + Recepción de documentos). Funciones puras, sin Vue.
// El backend decide qué módulos tiene cada cuenta (`modulos` del login y del perfil); aquí solo
// se ordena la pantalla: a dónde ir al entrar, qué menú mostrar y qué permiso pide cada vista.

import { PROFILES, RUTA_PRINCIPAL_POR_ROL } from './constants.js'
import { tieneNivel } from './permisos.js'

export const MODULOS = Object.freeze({
  seguimiento: 'seguimiento',
  documentos: 'documentos',
})

/** Selector de módulos: pantalla a la que llega toda cuenta al entrar. */
export const RUTA_SELECTOR_MODULOS = '/modulos'

/** Pantalla de entrada del módulo de documentos (elige la vista según el rol). */
export const RUTA_DOCUMENTOS = '/documentos'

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
 * A dónde ir al entrar: todas las cuentas pasan primero por el selector de módulos, tengan uno
 * o varios. Desde ahí eligen un módulo (o «Ajustes»); el selector avisa si no tienen acceso.
 * @returns {string}
 */
export const destinoTrasEntrar = () => RUTA_SELECTOR_MODULOS

/**
 * Quién ve el botón «Ajustes» del selector: administrador, sistemas y recepcionista.
 * @param {string|null|undefined} rol - rol general de la cuenta.
 */
export const puedeAbrirAjustes = (rol) =>
  [PROFILES.administrador, PROFILES.sistema, PROFILES.recepcionista].includes(rol)

/**
 * Quién da de alta clientes en Ajustes: administrador, sistemas y recepcionista (igual que el backend).
 * @param {string|null|undefined} rol - rol general de la cuenta.
 */
export const puedeAgregarClientes = (rol) =>
  [PROFILES.administrador, PROFILES.sistema, PROFILES.recepcionista].includes(rol)

/**
 * Quién edita clientes, los activa o desactiva y les asigna contadores: administrador y sistemas.
 * @param {string|null|undefined} rol - rol general de la cuenta.
 */
export const puedeEditarClientes = (rol) => [PROFILES.administrador, PROFILES.sistema].includes(rol)

/**
 * Si la cuenta puede entrar a Seguimiento desde el selector. Sistemas tiene el módulo pero su
 * trabajo está en Ajustes. Sin rol, o con un rol sin pantalla, no hay a dónde ir: sin acceso.
 * Una sesión vieja sin lista de módulos pero con rol válido se trata como con acceso.
 * @param {Array<{ modulo: string }>} modulos
 * @param {string|null|undefined} rol
 */
export const tieneAccesoSeguimiento = (modulos, rol) =>
  Boolean(RUTA_PRINCIPAL_POR_ROL[rol]) &&
  rol !== PROFILES.sistema &&
  ((modulos ?? []).length === 0 || modulos.some((m) => m.modulo === MODULOS.seguimiento))

/** Aviso de tres partes (qué pasó, por qué, qué hacer) al pulsar un módulo sin acceso. */
export const mensajeSinAccesoModulo = (nombreModulo) =>
  `No tienes acceso a ${nombreModulo}. Tu cuenta no tiene permiso para entrar ahí: pide a un administrador que te lo asigne.`
