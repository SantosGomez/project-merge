// Servicio de clientes elegibles (GET /clientes/elegibles): los clientes activos que la persona
// puede elegir al registrar un caso, una auditoría o una junta. Sin Vue, sin Quasar y sin stores;
// la api se puede inyectar en pruebas.

import { api as apiPorDefecto, crearErrorInesperado } from './api.js'

/** Cuántos clientes se piden por búsqueda cuando quien llama no indica un límite. */
export const LIMITE_ELEGIBLES = 50

/**
 * Crea el servicio de clientes elegibles con api inyectable.
 * @param {Object} [opciones] - inyección para pruebas.
 * @param {Object} [opciones.api] - instancia de axios (o api falsa).
 * @returns {Object} funciones del servicio.
 */
export const crearClienteElegibleService = (opciones = {}) => {
  const api = opciones.api ?? apiPorDefecto

  /**
   * GET /clientes/elegibles: clientes activos que la persona puede elegir, por nombre.
   * La búsqueda por nombre o clave no distingue mayúsculas ni acentos (lo resuelve el servidor).
   * @param {{ q?: string, limite?: number }} [params]
   * @returns {Promise<Array<{ id: number, clave: string|null, nombre: string }>>}
   */
  const buscarClientesElegibles = async ({ q = '', limite = LIMITE_ELEGIBLES } = {}) => {
    const { data } = await api.get('/clientes/elegibles', { params: { q, limite } })
    if (!Array.isArray(data?.clientes)) throw crearErrorInesperado('la lista de clientes')
    return data.clientes
  }

  /**
   * POST /clientes/provisional: da de alta un cliente escrito a mano que aún no está en el catálogo.
   * @param {string} nombre - Nombre del cliente.
   * @returns {Promise<{ id: number, clave: string|null, nombre: string, provisional: boolean }>}
   */
  const crearClienteProvisional = async (nombre) => {
    const { data } = await api.post('/clientes/provisional', { nombre })
    if (!data?.cliente?.id) throw crearErrorInesperado('el cliente nuevo')
    return data.cliente
  }

  return { buscarClientesElegibles, crearClienteProvisional }
}

// Servicio por defecto con la instancia de axios real.
const servicioPorDefecto = crearClienteElegibleService()

export const buscarClientesElegibles = servicioPorDefecto.buscarClientesElegibles
export const crearClienteProvisional = servicioPorDefecto.crearClienteProvisional
