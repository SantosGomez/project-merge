// Visto bueno del encargado (rebanada 157): a quién espera cada solicitud, datos de la persona y lista de
// encargados. Funciones puras, sin Vue ni Quasar.

import { fechaParaFormulario } from '../../../utils/fechasCaso.js'
import { validarFechaIngreso } from './vacaciones.js'

/** Largo máximo del área (igual que la columna). */
export const AREA_MAXIMA = 80

/** Opción de «Cambiar encargado» que manda la solicitud directo a Recursos Humanos. */
export const DIRECTO_A_RH = Object.freeze({
  value: 'rh',
  label: 'Pasar directo a Recursos Humanos',
})

/**
 * @param {Object} solicitud - Solicitud de la API (con `paso`).
 * @returns {string} A quién espera, o vacío si ya terminó.
 */
export const textoDeEspera = ({ paso, nombre_encargado: encargado }) => {
  if (paso === 'encargado') return `Espera a ${encargado ?? 'su encargado'}`
  return paso === 'rh' ? 'Espera a Recursos Humanos' : ''
}

/**
 * @param {Object} solicitud - Solicitud de la API.
 * @returns {string} «Autorizada por Lucía el 22-12-2026»; vacío si no hubo visto bueno o el encargado la rechazó.
 */
export const textoDeVistoBueno = (solicitud) => {
  const { estado, nombre_encargado: encargado, encargado_resuelto_en: cuando } = solicitud
  const laRechazo = estado === 'rechazada' && solicitud.nombre_resuelto_por === encargado
  if (!cuando || !encargado || laRechazo) return ''
  return `Autorizada por ${encargado} el ${fechaParaFormulario(cuando)}`
}

/** ¿Puede Recursos Humanos resolverla ya? Mientras espera al encargado, solo ese encargado. */
export const puedeResolverEnRh = (solicitud, usuarioId) =>
  solicitud.paso !== 'encargado' || Number(solicitud.encargado_id) === Number(usuarioId)

/**
 * Aviso al enviar una solicitud nueva: dice a quién le llegó.
 * @param {Object} solicitud - La que devolvió la API.
 * @param {{ vacaciones?: boolean }} [opciones]
 * @returns {string}
 */
export const textoDeEnvio = (solicitud, { vacaciones = false } = {}) => {
  const queSeEnvio = vacaciones ? 'Tus vacaciones se enviaron' : 'Tu solicitud se envió'
  if (solicitud?.paso !== 'encargado') return `${queSeEnvio} a Recursos Humanos.`
  const autorice = vacaciones ? 'las autorice' : 'la autorice'
  return `${queSeEnvio} a ${solicitud.nombre_encargado ?? 'tu encargado'} para que ${autorice}.`
}

/**
 * @param {Array<{ id: number, nombre: string }>} personas
 * @param {Array<number|null>} [excluidas] - Ids que no se pueden elegir.
 * @returns {Array<{ value: number, label: string }>} Opciones de un `q-select`.
 */
export const opcionesDePersonas = (personas, excluidas = []) =>
  personas
    .filter((p) => !excluidas.some((id) => id != null && Number(id) === Number(p.id)))
    .map((p) => ({ value: p.id, label: p.nombre }))

/**
 * ¿El encargado guardado ya no tiene acceso al módulo? Entonces no puede autorizar y las solicitudes nuevas van
 * directo a Recursos Humanos.
 * @param {number|null} encargadoId
 * @param {Array<{ id: number }>} personas - Todas las personas con acceso al módulo.
 */
export const encargadoSinAcceso = (encargadoId, personas) =>
  encargadoId != null && !personas.some((p) => Number(p.id) === Number(encargadoId))

const sinAcentos = (texto) =>
  String(texto)
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

/** Opciones cuyo nombre contiene lo escrito, sin importar acentos ni mayúsculas. */
export const filtrarPersonas = (opciones, texto) => {
  const buscado = sinAcentos(texto ?? '').trim()
  return opciones.filter((o) => sinAcentos(o.label).includes(buscado))
}

const areaLimpia = (area) => String(area ?? '').trim() || null

/**
 * @param {{ fecha: string, area: string|null, encargado_id: number|null }} form - fecha en DD-MM-AAAA.
 * @param {Date} [hoy] - Hoy en hora local (inyectable en pruebas).
 * @returns {{ valido: boolean, errores: Object<string, string>, fechaIngreso: string|null, area: string|null, encargado_id: number|null }}
 */
export const validarDatosDePersona = (form, hoy = new Date()) => {
  const errores = {}
  const ingreso = validarFechaIngreso(form.fecha, hoy)
  if (!ingreso.valido) errores.fecha = ingreso.error
  const area = areaLimpia(form.area)
  if (area && area.length > AREA_MAXIMA) {
    errores.area = `El área es muy larga: resúmela en ${AREA_MAXIMA} letras o menos.`
  }
  return {
    valido: Object.keys(errores).length === 0,
    errores,
    fechaIngreso: ingreso.fecha,
    area,
    encargado_id: form.encargado_id ?? null,
  }
}

/** ¿Cambió algo en el diálogo de la persona? Los espacios sobrantes no cuentan. */
export const hayCambiosEnPersona = (actual, inicial) =>
  String(actual.fecha ?? '').trim() !== String(inicial.fecha ?? '').trim() ||
  areaLimpia(actual.area) !== areaLimpia(inicial.area) ||
  (actual.encargado_id ?? null) !== (inicial.encargado_id ?? null)
