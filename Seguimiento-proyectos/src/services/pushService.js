// Servicio de avisos push: la clave pública del servidor y alta/baja de este equipo.
// Sin Vue: la api se puede inyectar para probarlo.

import { api as apiPorDefecto, crearErrorInesperado } from './api.js'

/**
 * Crea el servicio de avisos push con la api inyectable.
 * @param {Object} [opciones] - inyección para pruebas.
 * @param {Object} [opciones.api] - instancia de axios (o api falsa).
 * @returns {{ obtenerClave: Function, suscribir: Function, desuscribir: Function }}
 */
export const crearPushService = (opciones = {}) => {
  const api = opciones.api ?? apiPorDefecto

  /**
   * GET /push/clave: clave pública VAPID que el navegador necesita para suscribirse.
   * @returns {Promise<string>}
   */
  const obtenerClave = async () => {
    const { data } = await api.get('/push/clave')
    if (!data || typeof data.clave !== 'string' || data.clave === '') {
      throw crearErrorInesperado('los avisos en este equipo')
    }
    return data.clave
  }

  /**
   * POST /push/suscripciones: guarda la suscripción de este equipo para la cuenta con sesión.
   * @param {{ endpoint: string, keys: { p256dh: string, auth: string } }} suscripcion - `toJSON()` de la suscripción del navegador.
   */
  const suscribir = async (suscripcion) => {
    await api.post('/push/suscripciones', suscripcion)
  }

  /**
   * DELETE /push/suscripciones: quita la suscripción de este equipo.
   * @param {string} endpoint - dirección de la suscripción del navegador.
   */
  const desuscribir = async (endpoint) => {
    await api.delete('/push/suscripciones', { data: { endpoint } })
  }

  return { obtenerClave, suscribir, desuscribir }
}

// Servicio por defecto con la instancia de axios real.
const servicioPorDefecto = crearPushService()

export const obtenerClave = servicioPorDefecto.obtenerClave
export const suscribir = servicioPorDefecto.suscribir
export const desuscribir = servicioPorDefecto.desuscribir
