// Servicio de clientes propios de «Mis actividades».
// Sin Vue, sin Quasar y sin stores; la api se puede inyectar en pruebas.

import { api as apiPorDefecto, crearErrorInesperado } from './api.js'

/**
 * Crea el servicio de clientes con api inyectable.
 * @param {Object} [opciones] - inyección para pruebas.
 * @param {Object} [opciones.api] - instancia de axios (o api falsa).
 * @returns {Object} funciones del servicio de clientes.
 */
export const crearClienteService = (opciones = {}) => {
  const api = opciones.api ?? apiPorDefecto

  /**
   * GET /clientes: clientes de la cuenta, activos primero.
   * @returns {Promise<Array<{ id: number, nombre: string, rfc: string|null, activo: boolean, creado_en: string }>>}
   */
  const listarClientes = async () => {
    const { data } = await api.get('/clientes')
    if (!Array.isArray(data?.clientes)) throw crearErrorInesperado('la lista de tus clientes')
    return data.clientes
  }

  return { listarClientes }
}

// Servicio por defecto con la instancia de axios real.
const servicioPorDefecto = crearClienteService()

export const listarClientes = servicioPorDefecto.listarClientes
