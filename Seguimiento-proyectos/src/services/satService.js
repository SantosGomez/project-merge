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
   * GET /sat/clientes/:rfc/revisiones: historial de revisiones con PDFs de un cliente.
   * @param {string} rfc
   * @returns {Promise<Array<Object>>}
   */
  const obtenerHistorialCliente = async (rfc) => {
    const { data } = await api.get(`/sat/clientes/${encodeURIComponent(rfc)}/revisiones`)
    if (!Array.isArray(data?.revisiones)) throw crearErrorInesperado('el historial del SAT')
    return data.revisiones
  }

  /**
   * GET /sat/revisiones/:id/pdf/:tipo: PDF de una revisión histórica.
   * @param {number|string} id
   * @param {'csf'|'32d'} tipo
   * @returns {Promise<Blob>}
   */
  const obtenerPdfDeRevision = async (id, tipo) => {
    const { data } = await api.get(`/sat/revisiones/${id}/pdf/${tipo}`, {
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

  /** GET /sat/motor/estado: disponibilidad y estado de la corrida del motor local. */
  const obtenerEstadoMotor = async () => {
    const { data } = await api.get('/sat/motor/estado')
    return data
  }

  /** GET /sat/motor/clientes: clientes registrados en el motor local (sin contraseñas). */
  const listarClientesMotor = async () => {
    const { data } = await api.get('/sat/motor/clientes')
    return {
      disponible: Boolean(data?.disponible),
      motivo: data?.motivo ?? null,
      clientes: Array.isArray(data?.clientes) ? data.clientes : [],
    }
  }

  /** POST /sat/motor/clientes: registra o actualiza un cliente con su e.firma. */
  const registrarClienteMotor = async (datos) => {
    const { data } = await api.post('/sat/motor/clientes', datos)
    return data.cliente
  }

  /** PATCH /sat/motor/clientes/:rfc: activa o desactiva un cliente del motor. */
  const actualizarClienteMotor = async (rfc, activo) => {
    const { data } = await api.patch(`/sat/motor/clientes/${encodeURIComponent(rfc)}`, { activo })
    return data.cliente
  }

  /** DELETE /sat/motor/clientes/:rfc: elimina un cliente y su e.firma resguardada. */
  const eliminarClienteMotor = async (rfc) => {
    const { data } = await api.delete(`/sat/motor/clientes/${encodeURIComponent(rfc)}`)
    return data
  }

  /** POST /sat/motor/ejecutar: inicia la descarga del SAT y el envío de resultados. */
  const ejecutarMotor = async (opcionesEjecucion = {}) => {
    const { data } = await api.post('/sat/motor/ejecutar', opcionesEjecucion)
    return data
  }

  /** POST /sat/motor/detener: detiene la descarga en curso iniciada desde la web. */
  const detenerMotor = async () => {
    const { data } = await api.post('/sat/motor/detener', {})
    return data
  }

  /** GET /sat/descarga/orden: la última orden de descarga, o null si nunca se ha pedido. */
  const obtenerOrdenDescarga = async () => {
    const { data } = await api.get('/sat/descarga/orden')
    if (data?.orden === undefined) throw crearErrorInesperado('la orden de descarga')
    return data.orden
  }

  /** POST /sat/descarga/orden: pide a la PC del motor que descargue lo que falta de hoy. */
  const ordenarDescarga = async () => {
    const { data } = await api.post('/sat/descarga/orden', {})
    if (!data?.orden) throw crearErrorInesperado('la orden de descarga')
    return data.orden
  }

  /** GET /sat/efirma/llave-publica: llave (PEM) con la que el navegador cifra la e.firma. */
  const obtenerLlavePublicaEfirma = async () => {
    const { data } = await api.get('/sat/efirma/llave-publica')
    if (typeof data?.llave_publica !== 'string') throw crearErrorInesperado('la llave del motor')
    return data.llave_publica
  }

  /** POST /sat/efirma/solicitudes: deja la e.firma (ya cifrada) para que la recoja el motor. */
  const crearSolicitudEfirma = async (datos) => {
    const { data } = await api.post('/sat/efirma/solicitudes', datos)
    return data
  }

  /** GET /sat/efirma/solicitudes: las solicitudes propias (el administrador ve todas). */
  const listarSolicitudesEfirma = async () => {
    const { data } = await api.get('/sat/efirma/solicitudes')
    if (!Array.isArray(data)) throw crearErrorInesperado('las solicitudes de e.firma')
    return data
  }

  /** DELETE /sat/efirma/solicitudes/:id: cancela una solicitud pendiente. */
  const cancelarSolicitudEfirma = async (id) => {
    const { data } = await api.delete(`/sat/efirma/solicitudes/${encodeURIComponent(id)}`)
    return data
  }

  /** GET /sat/repse: clientes de la cartera con su último resultado del padrón. */
  const obtenerRepse = async () => {
    const { data } = await api.get('/sat/repse')
    if (!Array.isArray(data?.clientes)) throw crearErrorInesperado('la lista del REPSE')
    return data.clientes
  }

  /** POST /sat/repse/:clienteId/consultar. El portal puede tardar 15 s y hay turno: se espera más. */
  const consultarRepse = async (clienteId) => {
    const { data } = await api.post(`/sat/repse/${clienteId}/consultar`, {}, { timeout: 60000 })
    if (!data?.cliente) throw crearErrorInesperado('la consulta del REPSE')
    return data.cliente
  }

  /** PATCH /sat/repse/:clienteId: «¿Requiere REPSE?» (true, false o null). */
  const fijarRequiereRepse = async (clienteId, requiere) => {
    const { data } = await api.patch(`/sat/repse/${clienteId}`, { requiere })
    if (!data?.cliente) throw crearErrorInesperado('el cambio de REPSE')
    return data.cliente
  }

  /** PATCH /sat/repse: la misma respuesta para varios clientes, a todos o a ninguno. */
  const fijarRequiereVariosRepse = async (clienteIds, requiere) => {
    const { data } = await api.patch('/sat/repse', { clienteIds, requiere })
    if (!Array.isArray(data?.clientes)) throw crearErrorInesperado('el cambio de REPSE')
    return data.clientes
  }

  /** GET /sat/repse/:clienteId: «¿Requiere REPSE?» y su e.firma en Monitoreo SAT (`null` si no está). */
  const obtenerRepseDeCliente = async (clienteId) => {
    const { data } = await api.get(`/sat/repse/${clienteId}`)
    if (data?.requiere === undefined) throw crearErrorInesperado('el REPSE del cliente')
    return data
  }

  /** GET /sat/accesos/:clienteId: accesos a portales, sin nada cifrado. */
  const listarAccesos = async (clienteId) => {
    const { data } = await api.get(`/sat/accesos/${clienteId}`)
    if (!Array.isArray(data?.accesos)) throw crearErrorInesperado('los accesos a portales')
    return data.accesos
  }

  /** POST /sat/accesos/:clienteId: crea o reemplaza un acceso (ya cifrado). */
  const capturarAcceso = async (clienteId, datos) => {
    const { data } = await api.post(`/sat/accesos/${clienteId}`, datos)
    return data
  }

  /** DELETE /sat/accesos/:clienteId/:id */
  const quitarAcceso = async (clienteId, id) => {
    await api.delete(`/sat/accesos/${clienteId}/${id}`)
  }

  return {
    obtenerRepseDeCliente,
    listarAccesos,
    capturarAcceso,
    quitarAcceso,
    fijarRequiereVariosRepse,
    obtenerRepse,
    consultarRepse,
    fijarRequiereRepse,
    obtenerResumen,
    obtenerPdf,
    obtenerHistorialCliente,
    obtenerPdfDeRevision,
    importarRevisiones,
    importarPdf,
    obtenerEstadoMotor,
    listarClientesMotor,
    registrarClienteMotor,
    actualizarClienteMotor,
    eliminarClienteMotor,
    ejecutarMotor,
    detenerMotor,
    obtenerOrdenDescarga,
    ordenarDescarga,
    obtenerLlavePublicaEfirma,
    crearSolicitudEfirma,
    listarSolicitudesEfirma,
    cancelarSolicitudEfirma,
  }
}

const servicioPorDefecto = crearSatService()

export const obtenerResumen = servicioPorDefecto.obtenerResumen
export const obtenerPdf = servicioPorDefecto.obtenerPdf
export const obtenerHistorialCliente = servicioPorDefecto.obtenerHistorialCliente
export const obtenerPdfDeRevision = servicioPorDefecto.obtenerPdfDeRevision
export const importarRevisiones = servicioPorDefecto.importarRevisiones
export const importarPdf = servicioPorDefecto.importarPdf
export const obtenerEstadoMotor = servicioPorDefecto.obtenerEstadoMotor
export const listarClientesMotor = servicioPorDefecto.listarClientesMotor
export const registrarClienteMotor = servicioPorDefecto.registrarClienteMotor
export const actualizarClienteMotor = servicioPorDefecto.actualizarClienteMotor
export const eliminarClienteMotor = servicioPorDefecto.eliminarClienteMotor
export const ejecutarMotor = servicioPorDefecto.ejecutarMotor
export const detenerMotor = servicioPorDefecto.detenerMotor
export const obtenerOrdenDescarga = servicioPorDefecto.obtenerOrdenDescarga
export const ordenarDescarga = servicioPorDefecto.ordenarDescarga
export const obtenerLlavePublicaEfirma = servicioPorDefecto.obtenerLlavePublicaEfirma
export const crearSolicitudEfirma = servicioPorDefecto.crearSolicitudEfirma
export const listarSolicitudesEfirma = servicioPorDefecto.listarSolicitudesEfirma
export const cancelarSolicitudEfirma = servicioPorDefecto.cancelarSolicitudEfirma
export const obtenerRepse = servicioPorDefecto.obtenerRepse
export const consultarRepse = servicioPorDefecto.consultarRepse
export const fijarRequiereVariosRepse = servicioPorDefecto.fijarRequiereVariosRepse
export const fijarRequiereRepse = servicioPorDefecto.fijarRequiereRepse
export const obtenerRepseDeCliente = servicioPorDefecto.obtenerRepseDeCliente
export const listarAccesos = servicioPorDefecto.listarAccesos
export const capturarAcceso = servicioPorDefecto.capturarAcceso
export const quitarAcceso = servicioPorDefecto.quitarAcceso
