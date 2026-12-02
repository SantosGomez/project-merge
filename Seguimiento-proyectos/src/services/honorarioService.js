// Servicio de honorarios (rebanada 66c): consulta por mes.
// Sin Vue, sin Quasar y sin stores; la api se puede inyectar en pruebas.

import { api as apiPorDefecto, crearErrorInesperado } from './api.js'

/**
 * @param {Object} [opciones] - inyección para pruebas.
 * @param {Object} [opciones.api] - instancia de axios (o api falsa).
 * @returns {Object} funciones del servicio de honorarios.
 */
export const crearHonorarioService = (opciones = {}) => {
  const api = opciones.api ?? apiPorDefecto

  /**
   * GET /honorarios?periodo=AAAA-MM: filas del mes y sus totales (los montos llegan como texto).
   * @param {string} periodo - AAAA-MM.
   * @returns {Promise<{ periodo: string, honorarios: Object[], totales: Object }>}
   */
  const listar = async (periodo) => {
    const { data } = await api.get('/honorarios', { params: { periodo } })
    if (
      !data ||
      !Array.isArray(data.honorarios) ||
      typeof data.totales !== 'object' ||
      data.totales === null
    ) {
      throw crearErrorInesperado('los honorarios')
    }
    return data
  }

  return { listar }
}

const servicioPorDefecto = crearHonorarioService()

export const listar = servicioPorDefecto.listar
