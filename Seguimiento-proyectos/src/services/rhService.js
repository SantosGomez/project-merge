// Servicio de Recursos Humanos (rebanada 140): solicitudes de permiso y su aprobación.
// Sin Vue, sin Quasar y sin stores; la api se puede inyectar en pruebas.

import { api as apiPorDefecto, crearErrorInesperado } from './api.js'

/**
 * @param {Object} [opciones] - inyección para pruebas.
 * @param {Object} [opciones.api] - instancia de axios (o api falsa).
 * @returns {Object} funciones del servicio de Recursos Humanos.
 */
export const crearRhService = (opciones = {}) => {
  const api = opciones.api ?? apiPorDefecto

  const comoLista = (data, sobreQue) => {
    if (!Array.isArray(data?.solicitudes)) throw crearErrorInesperado(sobreQue)
    return data.solicitudes
  }
  const comoSolicitud = (data) => {
    if (!data?.solicitud || typeof data.solicitud !== 'object') {
      throw crearErrorInesperado('la solicitud de permiso')
    }
    return data.solicitud
  }

  /**
   * GET /rh/solicitudes/mias: mis solicitudes, de la más reciente a la más antigua.
   * @returns {Promise<Array<Object>>}
   */
  const listarMias = async () => {
    const { data } = await api.get('/rh/solicitudes/mias')
    return comoLista(data, 'tus solicitudes')
  }

  /**
   * POST /rh/solicitudes: pide un permiso para mí.
   * @param {Object} cuerpo - fechas AAAA-MM-DD, horas HH:MM o null y motivo.
   * @returns {Promise<Object>} la solicitud creada.
   */
  const crearSolicitud = async (cuerpo) => {
    const { data } = await api.post('/rh/solicitudes', cuerpo)
    return comoSolicitud(data)
  }

  /**
   * PATCH /rh/solicitudes/:id/cancelar: cancela una solicitud mía que sigue pendiente.
   * @param {number|string} id
   * @returns {Promise<Object>} la solicitud cancelada.
   */
  const cancelarSolicitud = async (id) => {
    const { data } = await api.patch(`/rh/solicitudes/${id}/cancelar`, {})
    return comoSolicitud(data)
  }

  /**
   * GET /rh/solicitudes?estado=...: solicitudes de todos para Recursos Humanos.
   * @param {'pendiente'|'historial'} estado
   * @returns {Promise<Array<Object>>}
   */
  const listarParaAprobar = async (estado) => {
    const { data } = await api.get('/rh/solicitudes', { params: { estado } })
    return comoLista(data, 'las solicitudes por resolver')
  }

  /**
   * PATCH /rh/solicitudes/:id/resolver: aprueba o rechaza una solicitud pendiente.
   * @param {number|string} id
   * @param {{ decision: 'aprobar'|'rechazar', motivo_rechazo?: string }} cuerpo
   * @returns {Promise<Object>} la solicitud resuelta.
   */
  const resolverSolicitud = async (id, cuerpo) => {
    const { data } = await api.patch(`/rh/solicitudes/${id}/resolver`, cuerpo)
    return comoSolicitud(data)
  }

  return { listarMias, crearSolicitud, cancelarSolicitud, listarParaAprobar, resolverSolicitud }
}

const servicioPorDefecto = crearRhService()

export const listarMias = servicioPorDefecto.listarMias
export const crearSolicitud = servicioPorDefecto.crearSolicitud
export const cancelarSolicitud = servicioPorDefecto.cancelarSolicitud
export const listarParaAprobar = servicioPorDefecto.listarParaAprobar
export const resolverSolicitud = servicioPorDefecto.resolverSolicitud
