// Servicio del mapeo asistido (rebanada 63c): los casos y auditorías propios que aún no tienen cliente del
// catálogo y su ligado uno por uno. Sin Vue, sin Quasar y sin stores; la api se puede inyectar en pruebas.
//
// Ligar solo pone el vínculo con el cliente: el texto que ya tenía el caso o la auditoría no cambia.

import {
  ESTADOS_ERROR,
  api as apiPorDefecto,
  crearErrorFrontend,
  crearErrorInesperado,
} from './api.js'

/** Qué se puede ligar y dónde viven sus rutas. */
const RUTAS = Object.freeze({
  casos: '/casos',
  auditorias: '/auditorias',
})

const errorDeTipoInvalido = () =>
  crearErrorFrontend(
    ESTADOS_ERROR.DATOS_INVALIDOS,
    'No se sabe qué ligar',
    'el tipo de registro',
    'Elige casos o auditorías',
  )

const errorDeClienteInvalido = () =>
  crearErrorFrontend(
    ESTADOS_ERROR.DATOS_INVALIDOS,
    'El cliente no es válido',
    'el cliente',
    'Elige un cliente del catálogo',
  )

/**
 * Crea el servicio del mapeo con api inyectable.
 * @param {Object} [opciones] - inyección para pruebas.
 * @param {Object} [opciones.api] - instancia de axios (o api falsa).
 * @returns {Object} funciones del servicio.
 */
export const crearMapeoClientesService = (opciones = {}) => {
  const api = opciones.api ?? apiPorDefecto

  /**
   * Casos o auditorías propios sin cliente del catálogo, con su texto actual y hasta tres sugerencias.
   * @param {'casos'|'auditorias'} tipo
   * @returns {Promise<Array<{ id: number, cliente: string, sugerencias: Array<{ id: number, clave: string|null, nombre: string }> }>>}
   */
  const listarSinCliente = async (tipo) => {
    const ruta = RUTAS[tipo]
    if (!ruta) throw errorDeTipoInvalido()
    const { data } = await api.get(`${ruta}/sin-cliente`)
    if (!Array.isArray(data?.[tipo])) throw crearErrorInesperado(`la lista de ${tipo} sin cliente`)
    return data[tipo]
  }

  /**
   * Liga un caso o una auditoría con un cliente del catálogo (PUT /…/:id/cliente).
   * @param {'casos'|'auditorias'} tipo
   * @param {number|string} id - caso o auditoría.
   * @param {number} clienteId - cliente del catálogo elegido.
   * @returns {Promise<Object>} cuerpo de la respuesta del servidor.
   */
  const ligar = async (tipo, id, clienteId) => {
    const ruta = RUTAS[tipo]
    if (!ruta) throw errorDeTipoInvalido()
    if (!Number.isSafeInteger(clienteId) || clienteId <= 0) throw errorDeClienteInvalido()
    const { data } = await api.put(`${ruta}/${id}/cliente`, { cliente_id: clienteId })
    return data
  }

  return { listarSinCliente, ligar }
}

// Servicio por defecto con la instancia de axios real.
const servicioPorDefecto = crearMapeoClientesService()

export const listarSinCliente = servicioPorDefecto.listarSinCliente
export const ligar = servicioPorDefecto.ligar
