// Servicio de cumplimientos fiscales (rebanadas 104a y 104b): catálogo, obligaciones de cada cliente, tablero del mes y captura.
// Sin Vue, sin Quasar y sin stores; la api se puede inyectar en pruebas.

import { api as apiPorDefecto, crearErrorInesperado } from './api.js'

/**
 * @param {Object} [opciones] - inyección para pruebas.
 * @param {Object} [opciones.api] - instancia de axios (o api falsa).
 * @returns {Object} funciones del servicio de cumplimientos.
 */
export const crearCumplimientosService = (opciones = {}) => {
  const api = opciones.api ?? apiPorDefecto

  /**
   * GET /cumplimientos/obligaciones: obligaciones activas del catálogo.
   * @returns {Promise<Array<{ id: number, nombre: string }>>}
   */
  const obtenerObligaciones = async () => {
    const { data } = await api.get('/cumplimientos/obligaciones')
    if (!Array.isArray(data?.obligaciones))
      throw crearErrorInesperado('el catálogo de obligaciones')
    return data.obligaciones
  }

  /**
   * GET /cumplimientos/clientes/:clienteId/obligaciones: ids de las obligaciones que le aplican al cliente.
   * @param {number} clienteId
   * @returns {Promise<number[]>}
   */
  const obtenerObligacionesDeCliente = async (clienteId) => {
    const { data } = await api.get(`/cumplimientos/clientes/${clienteId}/obligaciones`)
    if (!Array.isArray(data?.obligaciones))
      throw crearErrorInesperado('las obligaciones del cliente')
    return data.obligaciones
  }

  /**
   * PUT /cumplimientos/clientes/:clienteId/obligaciones: reemplaza el conjunto de obligaciones del cliente.
   * @param {number} clienteId
   * @param {number[]} obligaciones - ids elegidos del catálogo.
   * @returns {Promise<number[]>} los ids guardados.
   */
  const guardarObligacionesDeCliente = async (clienteId, obligaciones) => {
    const { data } = await api.put(`/cumplimientos/clientes/${clienteId}/obligaciones`, {
      obligaciones,
    })
    if (!Array.isArray(data?.obligaciones)) throw crearErrorInesperado('las obligaciones guardadas')
    return data.obligaciones
  }

  /**
   * GET /cumplimientos?periodo=AAAA-MM: clientes del alcance con sus obligaciones y el estado del mes (104b).
   * @param {{ periodo: string, q?: string, pagina?: number, limite?: number, contadorId?: number|null, semaforo?: string|null, orden?: 'nombre'|'fecha_limite' }} consulta
   *   `contadorId` y `semaforo` (104c): el primero solo lo acepta el backend con alcance total (administrador).
   *   `orden` (122): `fecha_limite` ordena por la fecha límite abierta más cercana; sin él, por nombre.
   * @returns {Promise<{ periodo: string, total: number, pagina: number, limite: number, clientes: Object[], totales?: Object }>}
   *   `totales` solo llega con alcance total.
   */
  const obtenerTablero = async ({ periodo, q, pagina, limite, contadorId, semaforo, orden }) => {
    const params = { periodo }
    if (typeof q === 'string' && q.trim() !== '') params.q = q.trim()
    if (pagina !== undefined) params.pagina = pagina
    if (limite !== undefined) params.limite = limite
    if (contadorId !== undefined && contadorId !== null) params.contadorId = contadorId
    if (semaforo) params.semaforo = semaforo
    // «nombre» es el orden por omisión del backend (122): solo se manda el distinto.
    if (orden === 'fecha_limite') params.orden = orden
    const { data } = await api.get('/cumplimientos', { params })
    if (!Array.isArray(data?.clientes)) throw crearErrorInesperado('el tablero de cumplimientos')
    return data
  }

  /**
   * GET /cumplimientos/contadores: contadores con clientes activos, para el filtro del administrador (104c).
   * @returns {Promise<Array<{ id: number, nombre: string }>>}
   */
  const obtenerContadores = async () => {
    const { data } = await api.get('/cumplimientos/contadores')
    if (!Array.isArray(data?.contadores)) throw crearErrorInesperado('la lista de contadores')
    return data.contadores
  }

  /**
   * GET /ajustes/obligaciones (121): obligaciones activas con su día límite (día del mes siguiente; null = captura manual).
   * @returns {Promise<Array<{ id: number, nombre: string, dia_limite: number|null }>>}
   */
  const obtenerObligacionesConDia = async () => {
    const { data } = await api.get('/ajustes/obligaciones')
    if (!Array.isArray(data?.obligaciones))
      throw crearErrorInesperado('los días límite de las obligaciones')
    return data.obligaciones
  }

  /**
   * PATCH /ajustes/obligaciones/:id (121): cambia solo el día límite de una obligación.
   * @param {number} id - Id de la obligación.
   * @param {number|null} diaLimite - Entero 1–31 o null (captura manual).
   * @returns {Promise<{ id: number, nombre: string, dia_limite: number|null }>}
   */
  const cambiarDiaLimite = async (id, diaLimite) => {
    const { data } = await api.patch(`/ajustes/obligaciones/${id}`, { dia_limite: diaLimite })
    if (!data?.obligacion) throw crearErrorInesperado('la obligación guardada')
    return data.obligacion
  }

  /**
   * PUT /cumplimientos/clientes/:clienteId/obligaciones/:obligacionId/:periodo: guarda la celda del mes.
   * @param {number} clienteId
   * @param {number} obligacionId
   * @param {string} periodo - AAAA-MM.
   * @param {{ estado: string, fecha_limite: string|null, fecha_cumplimiento: string|null, observaciones: string|null }} datos
   * @returns {Promise<Object>} la celda guardada.
   */
  const guardarCelda = async (clienteId, obligacionId, periodo, datos) => {
    const { data } = await api.put(
      `/cumplimientos/clientes/${clienteId}/obligaciones/${obligacionId}/${periodo}`,
      datos,
    )
    if (!data?.cumplimiento) throw crearErrorInesperado('el cumplimiento guardado')
    return data.cumplimiento
  }

  /**
   * POST /cumplimientos/masivo (123): marca una obligación como presentada o pagada en varios clientes del mes.
   * @param {{ periodo: string, obligacion_id: number, estado: 'presentado'|'pagado', fecha_cumplimiento: string, cliente_ids: number[] }} datos
   *   `fecha_cumplimiento` en AAAA-MM-DD.
   * @returns {Promise<{ actualizados: number, omitidos: Array<{ cliente_id: number, motivo: string }> }>}
   */
  const aplicarMasivo = async (datos) => {
    const { data } = await api.post('/cumplimientos/masivo', datos)
    if (!Number.isInteger(data?.actualizados) || !Array.isArray(data?.omitidos))
      throw crearErrorInesperado('el resultado de la edición masiva')
    return { actualizados: data.actualizados, omitidos: data.omitidos }
  }

  /**
   * GET /cumplimientos/exportar (124): descarga el tablero del mes como CSV, con los mismos filtros del listado y sin página.
   * @param {{ periodo: string, q?: string, contadorId?: number|null, semaforo?: string|null, orden?: string }} consulta
   * @returns {Promise<Blob>} el archivo CSV.
   */
  const descargarExportacion = async ({ periodo, q, contadorId, semaforo, orden }) => {
    const params = { periodo }
    if (typeof q === 'string' && q.trim() !== '') params.q = q.trim()
    if (contadorId !== undefined && contadorId !== null) params.contadorId = contadorId
    if (semaforo) params.semaforo = semaforo
    if (orden === 'fecha_limite') params.orden = orden
    try {
      const { data } = await api.get('/cumplimientos/exportar', { params, responseType: 'blob' })
      return data
    } catch (error) {
      // Con responseType blob, el cuerpo del error también llega como blob: se lee para mostrar el mensaje del servidor.
      if (typeof Blob !== 'undefined' && error?.datos instanceof Blob) {
        try {
          const cuerpo = JSON.parse(await error.datos.text())
          if (typeof cuerpo?.mensaje === 'string' && cuerpo.mensaje.trim() !== '') {
            throw { ...error, mensaje: cuerpo.mensaje, datos: cuerpo }
          }
        } catch (lectura) {
          if (lectura?.mensaje) throw lectura
        }
      }
      throw error
    }
  }

  /**
   * GET /cumplimientos/historial (124): últimos cambios de una celda, el más reciente primero.
   * @param {number} clienteId
   * @param {number} obligacionId
   * @param {string} periodo - AAAA-MM.
   * @returns {Promise<Object[]>}
   */
  const obtenerHistorial = async (clienteId, obligacionId, periodo) => {
    const { data } = await api.get('/cumplimientos/historial', {
      params: { cliente_id: clienteId, obligacion_id: obligacionId, periodo },
    })
    if (!Array.isArray(data?.historial)) throw crearErrorInesperado('el historial de cambios')
    return data.historial
  }

  return {
    descargarExportacion,
    obtenerHistorial,
    obtenerObligaciones,
    obtenerObligacionesDeCliente,
    guardarObligacionesDeCliente,
    obtenerTablero,
    obtenerContadores,
    guardarCelda,
    aplicarMasivo,
    obtenerObligacionesConDia,
    cambiarDiaLimite,
  }
}

const servicioPorDefecto = crearCumplimientosService()

export const obtenerObligaciones = servicioPorDefecto.obtenerObligaciones
export const obtenerObligacionesDeCliente = servicioPorDefecto.obtenerObligacionesDeCliente
export const guardarObligacionesDeCliente = servicioPorDefecto.guardarObligacionesDeCliente
export const obtenerTablero = servicioPorDefecto.obtenerTablero
export const obtenerContadores = servicioPorDefecto.obtenerContadores
export const guardarCelda = servicioPorDefecto.guardarCelda
export const aplicarMasivo = servicioPorDefecto.aplicarMasivo
export const obtenerObligacionesConDia = servicioPorDefecto.obtenerObligacionesConDia
export const cambiarDiaLimite = servicioPorDefecto.cambiarDiaLimite
export const descargarExportacion = servicioPorDefecto.descargarExportacion
export const obtenerHistorial = servicioPorDefecto.obtenerHistorial
