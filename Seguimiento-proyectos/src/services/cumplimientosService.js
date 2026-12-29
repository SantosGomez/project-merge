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
   * GET /cumplimientos/calendario (178 y 179): cumplimientos sin terminar que vencen en el rango, agrupados por obligación y día.
   * @param {string} desde - AAAA-MM-DD.
   * @param {string} hasta - AAAA-MM-DD, incluido.
   * @returns {Promise<Array<{ fecha: string, periodo: string, obligacion: string, clientes: Array<{ id: number, nombre: string, rfc: string|null, obligaciones: string[] }> }>>}
   */
  const obtenerVencimientosDeCumplimientos = async (desde, hasta) => {
    const { data } = await api.get('/cumplimientos/calendario', { params: { desde, hasta } })
    if (!Array.isArray(data?.vencimientos))
      throw crearErrorInesperado('los vencimientos de cumplimientos')
    return data.vencimientos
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

  /**
   * GET /cumplimientos/equipo (147): cifras del mes de cada contador y auxiliar, para «Resumen del despacho».
   * @param {string} periodo - AAAA-MM.
   * @returns {Promise<{ personas: Array<Object>, sinAsignar: Object|null }>} personas con `clientes`, `vencidos`, `porVencer`,
   *   `pendientes`, `cumplidos` y `capturadas`; `sinAsignar` (154), lo mismo sin `capturadas`, de los clientes que no lleva nadie.
   */
  const obtenerResumenPorPersona = async (periodo) => {
    const { data } = await api.get('/cumplimientos/equipo', { params: { periodo } })
    if (!Array.isArray(data?.personas)) throw crearErrorInesperado('los cumplimientos del equipo')
    return { personas: data.personas, sinAsignar: data.sin_asignar ?? null }
  }

  /**
   * GET /cumplimientos/equipo/:usuarioId (147): clientes de una persona con sus obligaciones del mes, solo de consulta.
   * @param {number|string} usuarioId - id de la persona o `sin-asignar` (154).
   * @param {{ periodo: string, pagina: number, limite: number, semaforo?: string|null }} consulta
   * @returns {Promise<{ total: number, clientes: Object[], totales: Object }>}
   */
  const obtenerTableroDePersona = async (usuarioId, { periodo, pagina, limite, semaforo }) => {
    const params = { periodo, pagina, limite, ...(semaforo ? { semaforo } : {}) }
    const { data } = await api.get(`/cumplimientos/equipo/${usuarioId}`, { params })
    if (!Array.isArray(data?.clientes))
      throw crearErrorInesperado('los cumplimientos de la persona')
    return data
  }

  /**
   * GET /cumplimientos/clientes/:clienteId/notificacion (147): a qué correos y números puede ir y qué dice el aviso rápido.
   * @param {number} clienteId
   * @param {string} periodo - AAAA-MM.
   * @param {{ obligacionId: number, motivo: string }} [deUna] - avisar solo de esa obligación (147b).
   * @returns {Promise<{ correos: Object[], whatsapps: Object[], aviso: { tipo: string, asunto: string, mensaje: string, detalles: Object[] }|null }>}
   */
  const obtenerNotificacion = async (clienteId, periodo, deUna) => {
    const { data } = await api.get(`/cumplimientos/clientes/${clienteId}/notificacion`, {
      params: {
        periodo,
        ...(deUna && { obligacion_id: deUna.obligacionId, motivo: deUna.motivo }),
      },
    })
    if (data?.aviso === undefined) throw crearErrorInesperado('el aviso para el cliente')
    return { correos: data.correos ?? [], whatsapps: data.whatsapps ?? [], aviso: data.aviso }
  }

  /**
   * POST /cumplimientos/clientes/:clienteId/notificacion (147): envía el correo a cada destinatario (173); rechaza si ninguno salió.
   * @param {number} clienteId
   * @param {Object} datos - `{ periodo, tipo }` o `{ periodo, personalizada: true, asunto, mensaje, incluir_obligaciones, tipo }`;
   *   ambos aceptan `obligacion_id` y `motivo`, y llevan `correos` con los elegidos.
   * @returns {Promise<{ enviado: true, resultados: Array<{ correo: string, estado: string }> }>} `estado`: enviado, fallido o sin_confirmar.
   */
  const enviarNotificacion = async (clienteId, datos) => {
    const { data } = await api.post(`/cumplimientos/clientes/${clienteId}/notificacion`, datos, {
      // El servidor contesta en 20 s como máximo: se le espera más para no dejar un envío sin respuesta.
      timeout: 28000,
    })
    if (data?.enviado !== true) throw crearErrorInesperado('el envío del correo')
    return data
  }

  return {
    obtenerVencimientosDeCumplimientos,
    obtenerResumenPorPersona,
    obtenerTableroDePersona,
    obtenerNotificacion,
    enviarNotificacion,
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

export const obtenerVencimientosDeCumplimientos =
  servicioPorDefecto.obtenerVencimientosDeCumplimientos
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
export const obtenerResumenPorPersona = servicioPorDefecto.obtenerResumenPorPersona
export const obtenerTableroDePersona = servicioPorDefecto.obtenerTableroDePersona
export const obtenerNotificacion = servicioPorDefecto.obtenerNotificacion
export const enviarNotificacion = servicioPorDefecto.enviarNotificacion
