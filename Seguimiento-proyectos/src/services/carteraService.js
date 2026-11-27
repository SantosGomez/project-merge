// Servicio de cartera propia de clientes (/clientes/mi-cartera, /clientes/catalogo, /clientes/vinculos).
// Sin Vue, sin Quasar y sin stores; la api se puede inyectar en pruebas.

import { api as apiPorDefecto, crearErrorInesperado } from './api.js'

/**
 * Crea el servicio de cartera propia con api inyectable.
 * @param {Object} [opciones] - inyección para pruebas.
 * @param {Object} [opciones.api] - instancia de axios (o api falsa).
 * @returns {Object} funciones del servicio de cartera.
 */
export const crearCarteraService = (opciones = {}) => {
  const api = opciones.api ?? apiPorDefecto

  /**
   * GET /clientes/mi-cartera: clientes vinculados a la cuenta actual.
   * @returns {Promise<Array<{ id: number, clave: string|null, nombre: string, activo: boolean }>>}
   */
  const listarMiCartera = async () => {
    const { data } = await api.get('/clientes/mi-cartera')
    if (!Array.isArray(data?.clientes)) throw crearErrorInesperado('tu cartera de clientes')
    return data.clientes
  }

  /**
   * GET /clientes/catalogo: busca clientes activos del catálogo para vincularlos.
   * @param {{ q?: string, limite?: number }} [params]
   * @returns {Promise<Array<{ id: number, clave: string|null, nombre: string, vinculado: boolean }>>}
   */
  const buscarEnCatalogo = async ({ q = '', limite = 25 } = {}) => {
    const { data } = await api.get('/clientes/catalogo', { params: { q, limite } })
    if (!Array.isArray(data?.clientes)) throw crearErrorInesperado('el catálogo de clientes')
    return data.clientes
  }

  /**
   * POST /clientes/vinculos: vincula de 1 a 50 clientes activos (todo o nada).
   * @param {Array<number>} clienteIds
   * @returns {Promise<{ vinculados: number, yaEstaban: number }>}
   */
  const vincularClientes = async (clienteIds) => {
    const { data } = await api.post('/clientes/vinculos', { clienteIds })
    if (typeof data?.vinculados !== 'number') throw crearErrorInesperado('el resultado de vincular')
    return { vinculados: data.vinculados, yaEstaban: Number(data.yaEstaban ?? 0) }
  }

  /**
   * DELETE /clientes/vinculos/:clienteId: quita solo el vínculo propio.
   * Un 404 (no estaba en la cartera) se trata como ya hecho.
   * @param {number} clienteId
   * @returns {Promise<{ desvinculado: boolean }>}
   */
  const quitarVinculo = async (clienteId) => {
    try {
      const { data } = await api.delete(`/clientes/vinculos/${clienteId}`)
      return { desvinculado: Boolean(data?.desvinculado ?? true) }
    } catch (error) {
      // api.js normaliza el 404 como `estado: 'no_encontrado'` con `codigoHttp: 404`.
      if (error?.codigoHttp === 404 || error?.estado === 'no_encontrado') {
        return { desvinculado: true }
      }
      throw error
    }
  }

  return { listarMiCartera, buscarEnCatalogo, vincularClientes, quitarVinculo }
}

const servicioPorDefecto = crearCarteraService()

export const listarMiCartera = servicioPorDefecto.listarMiCartera
export const buscarEnCatalogo = servicioPorDefecto.buscarEnCatalogo
export const vincularClientes = servicioPorDefecto.vincularClientes
export const quitarVinculo = servicioPorDefecto.quitarVinculo
