// Servicio de Monitoreo SAT (rebanada 105): resumen de la última revisión de cada cliente y PDFs vigentes.
// Sin Vue, sin Quasar y sin stores; la api se puede inyectar en pruebas.

import { api as apiPorDefecto, crearErrorInesperado } from './api.js'

export const TIPOS_PDF = Object.freeze({ constancia: 'csf', opinion: '32d' })

/**
 * @param {Object} [opciones] - inyección para pruebas.
 * @param {Object} [opciones.api] - instancia de axios (o api falsa).
 * @returns {Object} funciones del servicio de Monitoreo SAT.
 */
export const crearSatService = (opciones = {}) => {
  const api = opciones.api ?? apiPorDefecto

  /**
   * GET /sat/resumen: una fila por RFC con su última revisión.
   * @returns {Promise<{ revisiones: Array<Object>, ultimaRevision: string|null }>}
   */
  const obtenerResumen = async () => {
    const { data } = await api.get('/sat/resumen')
    if (!Array.isArray(data?.revisiones)) throw crearErrorInesperado('el resumen del SAT')
    return { revisiones: data.revisiones, ultimaRevision: data.ultimaRevision ?? null }
  }

  /**
   * GET /sat/clientes/:rfc/pdf/:tipo: PDF vigente del cliente.
   * @param {string} rfc
   * @param {'csf'|'32d'} tipo
   * @returns {Promise<Blob>}
   */
  const obtenerPdf = async (rfc, tipo) => {
    const { data } = await api.get(`/sat/clientes/${encodeURIComponent(rfc)}/pdf/${tipo}`, {
      responseType: 'blob',
    })
    if (!(data instanceof Blob)) throw crearErrorInesperado('el PDF del SAT')
    return data
  }

  /**
   * POST /sat/importar/revisiones: guarda un lote de revisiones leídas de la carpeta elegida.
   * @param {Array<Object>} revisiones
   * @returns {Promise<Array<{ id: number, rfc: string }>>} ids en el mismo orden.
   */
  const importarRevisiones = async (revisiones) => {
    const { data } = await api.post('/sat/importar/revisiones', { revisiones })
    if (!Array.isArray(data?.revisiones) || data.revisiones.length !== revisiones.length)
      throw crearErrorInesperado('la importación del SAT')
    return data.revisiones
  }

  /**
   * PUT /sat/importar/revisiones/:id/pdf/:tipo: sube el PDF de una revisión.
   * @param {number} id
   * @param {'csf'|'32d'} tipo
   * @param {Blob} archivo
   */
  const importarPdf = async (id, tipo, archivo) => {
    await api.put(`/sat/importar/revisiones/${id}/pdf/${tipo}`, archivo, {
      headers: { 'Content-Type': 'application/pdf' },
    })
  }

  return { obtenerResumen, obtenerPdf, importarRevisiones, importarPdf }
}

const servicioPorDefecto = crearSatService()

export const obtenerResumen = servicioPorDefecto.obtenerResumen
export const obtenerPdf = servicioPorDefecto.obtenerPdf
export const importarRevisiones = servicioPorDefecto.importarRevisiones
export const importarPdf = servicioPorDefecto.importarPdf
