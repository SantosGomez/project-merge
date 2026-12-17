// Servicio de honorarios (rebanada 66c): consulta por mes y, desde la 66f, por año.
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

  /**
   * GET /honorarios?anio=AAAA: los 12 meses del año, cada uno con sus filas y totales, y la suma del año.
   * @param {number|string} anio
   * @returns {Promise<{ anio: string, meses: Object[], totales: Object }>}
   */
  const listarAnio = async (anio) => {
    const { data } = await api.get('/honorarios', { params: { anio } })
    if (
      !data ||
      !Array.isArray(data.meses) ||
      data.meses.length !== 12 ||
      typeof data.totales !== 'object' ||
      data.totales === null
    ) {
      throw crearErrorInesperado('los honorarios')
    }
    return data
  }

  /**
   * POST /honorarios: da de alta una fila (solo con acceso total).
   * @param {Object} datos - campos de la API.
   * @returns {Promise<Object>} la fila creada.
   */
  const crear = async (datos) => {
    const { data } = await api.post('/honorarios', datos)
    if (!data?.honorario) throw crearErrorInesperado('el alta de honorarios')
    return data.honorario
  }

  /**
   * PATCH /honorarios/:id: cambia solo los campos enviados (con lectura, solo `minutos_trabajo`).
   * @param {number} id
   * @param {Object} cambios
   * @returns {Promise<Object>} la fila actualizada.
   */
  const editar = async (id, cambios) => {
    const { data } = await api.patch(`/honorarios/${id}`, cambios)
    if (!data?.honorario) throw crearErrorInesperado('los cambios de honorarios')
    return data.honorario
  }

  /**
   * DELETE /honorarios/:id: borra la fila (solo con acceso total).
   * @param {number} id
   * @returns {Promise<string>} el mensaje del servidor.
   */
  const borrar = async (id) => {
    const { data } = await api.delete(`/honorarios/${id}`)
    if (!data?.mensaje) throw crearErrorInesperado('el borrado de honorarios')
    return data.mensaje
  }

  /**
   * POST /honorarios/:id/cobros: agrega un cobro (fecha y monto). La suma de los cobros no pasa del total.
   * @param {number} id - honorario.
   * @param {{ fecha: string, monto: string }} datos - fecha AAAA-MM-DD y monto con dos decimales.
   * @returns {Promise<Object>} el honorario actualizado, con sus cobros.
   */
  const agregarCobro = async (id, datos) => {
    const { data } = await api.post(`/honorarios/${id}/cobros`, datos)
    if (!data?.honorario) throw crearErrorInesperado('el cobro del honorario')
    return data.honorario
  }

  /**
   * PATCH /honorarios/:id/cobros/:cobroId: cambia la fecha o el monto de un cobro.
   * @returns {Promise<Object>} el honorario actualizado, con sus cobros.
   */
  const editarCobro = async (id, cobroId, cambios) => {
    const { data } = await api.patch(`/honorarios/${id}/cobros/${cobroId}`, cambios)
    if (!data?.honorario) throw crearErrorInesperado('los cambios del cobro')
    return data.honorario
  }

  /**
   * DELETE /honorarios/:id/cobros/:cobroId: quita un cobro.
   * @returns {Promise<Object>} el honorario actualizado, con sus cobros.
   */
  const quitarCobro = async (id, cobroId) => {
    const { data } = await api.delete(`/honorarios/${id}/cobros/${cobroId}`)
    if (!data?.honorario) throw crearErrorInesperado('el cobro quitado')
    return data.honorario
  }

  /** GET /honorarios/opciones/encargados: cuentas con rol contador o administrador. */
  const listarEncargados = async () => {
    const { data } = await api.get('/honorarios/opciones/encargados')
    if (!Array.isArray(data?.encargados)) throw crearErrorInesperado('la lista de encargados')
    return data.encargados
  }

  /**
   * GET /honorarios/opciones/clientes: clientes activos del catálogo. Tiene la misma forma que
   * `buscarClientesElegibles`, así que sirve al `SelectorCliente` (prop `servicio`).
   * @param {{ q?: string }} [params]
   */
  const buscarClientes = async ({ q = '' } = {}) => {
    const { data } = await api.get('/honorarios/opciones/clientes', { params: { q } })
    if (!Array.isArray(data?.clientes)) throw crearErrorInesperado('la lista de clientes')
    return data.clientes
  }

  /** GET /honorarios/opciones/casos: casos de un cliente. */
  const listarCasos = async (clienteId) => {
    const { data } = await api.get('/honorarios/opciones/casos', {
      params: { cliente_id: clienteId },
    })
    if (!Array.isArray(data?.casos)) throw crearErrorInesperado('la lista de casos')
    return data.casos
  }

  return {
    listar,
    listarAnio,
    crear,
    editar,
    borrar,
    agregarCobro,
    editarCobro,
    quitarCobro,
    listarEncargados,
    buscarClientes,
    listarCasos,
  }
}

const servicioPorDefecto = crearHonorarioService()

export const listar = servicioPorDefecto.listar
export const listarAnio = servicioPorDefecto.listarAnio
export const crear = servicioPorDefecto.crear
export const editar = servicioPorDefecto.editar
export const borrar = servicioPorDefecto.borrar
export const agregarCobro = servicioPorDefecto.agregarCobro
export const editarCobro = servicioPorDefecto.editarCobro
export const quitarCobro = servicioPorDefecto.quitarCobro
export const listarEncargados = servicioPorDefecto.listarEncargados
export const buscarClientes = servicioPorDefecto.buscarClientes
export const listarCasos = servicioPorDefecto.listarCasos
