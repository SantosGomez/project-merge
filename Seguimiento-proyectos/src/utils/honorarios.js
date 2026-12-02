// Honorarios por mes (rebanada 66c). Funciones puras, sin Vue.
// Los montos llegan de la API como texto con dos decimales y los totales los suma el backend: aquí solo se muestran.

import { fechaParaFormulario } from './fechasCaso.js'
import { nivelEn } from './permisos.js'

/** Nombres de los meses, de enero a diciembre. */
export const NOMBRES_DE_MESES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
]

const SIN_DATO = '—'

const formatoPesos = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' })

/**
 * ¿La sesión puede ver «Honorarios»? Con nivel `edicion`, siempre; con `lectura`, solo si es la persona
 * encargada de al menos una fila (`honorarios_propios` del login y del perfil). El backend lo vuelve a comprobar.
 * @param {{ permisos?: Object, honorariosPropios?: boolean }|null|undefined} sesion - store de sesión.
 * @returns {boolean}
 */
export const puedeVerHonorarios = (sesion) => {
  const nivel = nivelEn(sesion, 'seguimiento', 'honorarios')
  if (nivel === 'edicion') return true
  return nivel === 'lectura' && sesion?.honorariosPropios === true
}

/**
 * Monto en pesos mexicanos a partir del texto de la API («80000.00» → «$80,000.00»).
 * @param {string|null|undefined} texto
 * @returns {string} el monto, o un guion si no hay un monto válido.
 */
export const formatearMonto = (texto) => {
  if (typeof texto !== 'string' || !/^\d+(\.\d+)?$/.test(texto.trim())) return SIN_DATO
  return formatoPesos.format(texto.trim())
}

/**
 * Tiempo de trabajo en horas y minutos (450 → «7 h 30 min»; 480 → «8 h»).
 * @param {number|null|undefined} minutos
 * @returns {string} el tiempo, o un guion si no hay dato.
 */
export const formatearTiempo = (minutos) => {
  if (!Number.isInteger(minutos) || minutos < 0) return SIN_DATO
  const horas = Math.floor(minutos / 60)
  const resto = minutos % 60
  if (horas === 0) return `${resto} min`
  return resto === 0 ? `${horas} h` : `${horas} h ${resto} min`
}

/**
 * Texto del cobro: nunca solo color.
 * @param {string|null|undefined} fechaCobro - AAAA-MM-DD, o vacío si está por cobrar.
 * @returns {string} «Cobrado el DD-MM-AAAA» o «Por cobrar».
 */
export const etiquetaCobro = (fechaCobro) => {
  const fecha = fechaParaFormulario(fechaCobro)
  return fecha ? `Cobrado el ${fecha}` : 'Por cobrar'
}

/**
 * @param {string} periodo - AAAA-MM.
 * @returns {string} «Junio 2026».
 */
export const mesDePeriodo = (periodo) => {
  const [anio, mes] = String(periodo).split('-')
  return `${NOMBRES_DE_MESES[Number(mes) - 1]} ${anio}`
}

/**
 * Mes de hoy en hora local (nunca `new Date('AAAA-MM-DD')`, que se lee como UTC).
 * @param {Date} [hoy]
 * @returns {string} AAAA-MM.
 */
export const mesActual = (hoy = new Date()) =>
  `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}`

const moverMes = (periodo, pasos) => {
  const [anio, mes] = periodo.split('-').map(Number)
  const indice = anio * 12 + (mes - 1) + pasos
  return `${Math.floor(indice / 12)}-${String((indice % 12) + 1).padStart(2, '0')}`
}

/** @param {string} periodo - AAAA-MM. @returns {string} el mes anterior, AAAA-MM. */
export const mesAnterior = (periodo) => moverMes(periodo, -1)

/** @param {string} periodo - AAAA-MM. @returns {string} el mes siguiente, AAAA-MM. */
export const mesSiguiente = (periodo) => moverMes(periodo, 1)

/**
 * @param {{ encargado_id: number, encargado_nombre: string }} fila
 * @param {string|number|null} sesionId - id de la sesión (en el store es texto).
 * @returns {string} «Tú» si la persona encargada es la sesión; si no, su nombre.
 */
export const encargadoDeFila = (fila, sesionId) =>
  sesionId !== null && sesionId !== undefined && Number(sesionId) === Number(fila.encargado_id)
    ? 'Tú'
    : fila.encargado_nombre

/**
 * @param {{ cliente_clave?: string|null, cliente_nombre: string }} fila
 * @returns {string} «CLAVE · Razón social», o solo la razón social si el cliente no tiene clave.
 */
export const clienteDeFila = (fila) =>
  fila.cliente_clave ? `${fila.cliente_clave} · ${fila.cliente_nombre}` : fila.cliente_nombre
