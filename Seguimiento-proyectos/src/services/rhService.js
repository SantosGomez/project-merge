// Servicio de Recursos Humanos (rebanadas 140, 141 y 142): solicitudes de permiso y vacaciones, su aprobación, los ajustes de vacaciones, las incapacidades y el calendario de ausencias.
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
   * GET /rh/solicitudes/:id/pase: el pase de un permiso aprobado.
   * @param {number|string} id
   * @returns {Promise<Object>}
   */
  const obtenerPase = async (id) => {
    const { data } = await api.get(`/rh/solicitudes/${id}/pase`)
    if (!data?.pase?.id) throw crearErrorInesperado('el pase de salida')
    return data.pase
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

  /**
   * GET /rh/solicitudes/mi-equipo?estado=...: solicitudes de las que soy el encargado.
   * @param {'pendiente'|'historial'} estado
   * @returns {Promise<{ solicitudes: Array<Object>, es_encargado: boolean }>}
   */
  const listarMiEquipo = async (estado) => {
    const { data } = await api.get('/rh/solicitudes/mi-equipo', { params: { estado } })
    const solicitudes = comoLista(data, 'las solicitudes de tu equipo')
    return { solicitudes, es_encargado: data.es_encargado === true }
  }

  /**
   * PATCH /rh/solicitudes/:id/visto-bueno: autoriza o rechaza como encargado.
   * @param {number|string} id
   * @param {{ decision: 'aprobar'|'rechazar', motivo_rechazo?: string }} cuerpo
   * @returns {Promise<Object|null>} la solicitud, si la respuesta la trae.
   */
  const darVistoBueno = async (id, cuerpo) => {
    const { data } = await api.patch(`/rh/solicitudes/${id}/visto-bueno`, cuerpo)
    return data?.solicitud ?? null
  }

  /**
   * PATCH /rh/solicitudes/:id/encargado: cambia quién debe autorizar; null la pasa directo a Recursos Humanos.
   * @param {number|string} id
   * @param {number|null} encargadoId
   */
  const cambiarEncargado = async (id, encargadoId) => {
    const { data } = await api.patch(`/rh/solicitudes/${id}/encargado`, {
      encargado_id: encargadoId,
    })
    return data
  }

  /**
   * PATCH /rh/solicitudes/:id/reposicion: confirma (o quita) que la persona repuso las horas.
   * @param {number|string} id
   * @param {boolean} cumplida
   * @returns {Promise<Object>} la solicitud.
   */
  const confirmarReposicion = async (id, cumplida) => {
    const { data } = await api.patch(`/rh/solicitudes/${id}/reposicion`, { cumplida })
    return comoSolicitud(data)
  }

  /**
   * GET /rh/reposiciones?estado=...: permisos aprobados con horas por reponer, sin su motivo.
   * @param {'pendiente'|'historial'} estado - por confirmar o ya confirmadas.
   * @returns {Promise<Array<Object>>}
   */
  const listarReposiciones = async (estado) => {
    const { data } = await api.get('/rh/reposiciones', { params: { estado } })
    return comoLista(data, 'las horas por reponer')
  }

  /**
   * PATCH /rh/vacaciones/empleados/:id/datos: área y encargado de una persona.
   * @param {number|string} id
   * @param {{ area: string|null, encargado_id: number|null }} datos
   */
  const guardarDatosPersona = async (id, datos) => {
    const { data } = await api.patch(`/rh/vacaciones/empleados/${id}/datos`, datos)
    return data
  }

  /**
   * GET /rh/equipo: mi encargado y las personas a mi cargo.
   * @returns {Promise<{ encargado: Object|null, requiere_administrador: boolean, personas: Array<Object> }>}
   */
  const obtenerEquipo = async () => {
    const { data } = await api.get('/rh/equipo')
    if (!Array.isArray(data?.personas)) throw crearErrorInesperado('tu equipo')
    return data
  }

  /**
   * GET /rh/areas: áreas con su encargado y cuántas personas tiene cada una.
   * @returns {Promise<Array<Object>>}
   */
  const listarAreas = async () => {
    const { data } = await api.get('/rh/areas')
    if (!Array.isArray(data?.areas)) throw crearErrorInesperado('las áreas')
    return data.areas
  }

  /** POST /rh/areas. @param {{ nombre: string, encargado_id: number|null }} area */
  const crearArea = async (area) => {
    const { data } = await api.post('/rh/areas', area)
    return data
  }

  /** PATCH /rh/areas/:id. */
  const editarArea = async (id, area) => {
    const { data } = await api.patch(`/rh/areas/${id}`, area)
    return data
  }

  /** DELETE /rh/areas/:id. */
  const borrarArea = async (id) => {
    const { data } = await api.delete(`/rh/areas/${id}`)
    return data
  }

  /**
   * GET /rh/vacaciones/saldo: mi saldo de vacaciones.
   * @returns {Promise<Object>} ganados, tomados, pendientes, disponibles, fecha de ingreso y próximo aniversario.
   */
  const obtenerSaldo = async () => {
    const { data } = await api.get('/rh/vacaciones/saldo')
    if (!data?.saldo || typeof data.saldo !== 'object')
      throw crearErrorInesperado('tu saldo de vacaciones')
    return data.saldo
  }

  /**
   * GET /rh/vacaciones/empleados: personas del módulo con fecha de ingreso y saldo resumido.
   * @returns {Promise<Array<Object>>}
   */
  const listarEmpleados = async () => {
    const { data } = await api.get('/rh/vacaciones/empleados')
    if (!Array.isArray(data?.empleados)) throw crearErrorInesperado('las personas de vacaciones')
    return data.empleados
  }

  /**
   * PATCH /rh/vacaciones/empleados/:id/ingreso: captura o borra (null) la fecha de ingreso.
   * @param {number|string} id
   * @param {string|null} fechaIngreso - AAAA-MM-DD o null.
   */
  const fijarIngreso = async (id, fechaIngreso) => {
    const { data } = await api.patch(`/rh/vacaciones/empleados/${id}/ingreso`, {
      fecha_ingreso: fechaIngreso,
    })
    return data
  }

  /**
   * GET /rh/vacaciones/kardex (el mío) o /rh/vacaciones/empleados/:id/kardex (el de una persona).
   * @param {number|string} [id] - Sin id, el propio.
   * @returns {Promise<Object>}
   */
  const obtenerKardex = async (id) => {
    const url = id == null ? '/rh/vacaciones/kardex' : `/rh/vacaciones/empleados/${id}/kardex`
    const { data } = await api.get(url)
    if (!Array.isArray(data?.kardex?.renglones)) throw crearErrorInesperado('el kardex')
    return data.kardex
  }

  /**
   * POST /rh/vacaciones/empleados/:id/historial: registra vacaciones ya tomadas.
   * @param {number|string} id - Persona.
   * @param {{ fecha_inicio: string, fecha_fin: string, dias: number }} cuerpo
   */
  const registrarHistorial = async (id, cuerpo) => {
    const { data } = await api.post(`/rh/vacaciones/empleados/${id}/historial`, cuerpo)
    return data
  }

  /**
   * POST /rh/vacaciones/empleados/:id/kardex: importa un kardex ya leído; con `ensayo: true` solo dice qué pasaría.
   * @param {number|string} id - Persona.
   * @param {{ ensayo: boolean, reemplazar_ingreso: boolean, fecha_ingreso: string, registros: Array<Object> }} cuerpo
   * @returns {Promise<{ ingreso: Object, registros: Array<Object>, totales: Object }>}
   */
  const importarKardex = async (id, cuerpo) => {
    const { data } = await api.post(`/rh/vacaciones/empleados/${id}/kardex`, cuerpo)
    if (!Array.isArray(data?.registros) || !data.ingreso || !data.totales)
      throw crearErrorInesperado('el kardex importado')
    return data
  }

  /** PATCH /rh/vacaciones/historial/:id/anular. */
  const anularHistorial = async (id) => {
    const { data } = await api.patch(`/rh/vacaciones/historial/${id}/anular`, {})
    return data
  }

  /**
   * GET /rh/vacaciones/politica: días por antigüedad con el mínimo de ley.
   * @returns {Promise<Array<{ anios_desde: number, dias: number, minimo_ley: number }>>}
   */
  const listarPolitica = async () => {
    const { data } = await api.get('/rh/vacaciones/politica')
    if (!Array.isArray(data?.politica)) throw crearErrorInesperado('los días por antigüedad')
    return data.politica
  }

  /**
   * PATCH /rh/vacaciones/politica/:anios_desde: cambia los días de un tramo.
   * @param {number} aniosDesde
   * @param {number} dias
   */
  const fijarTramo = async (aniosDesde, dias) => {
    const { data } = await api.patch(`/rh/vacaciones/politica/${aniosDesde}`, { dias })
    return data
  }

  /**
   * GET /rh/incapacidades: incapacidades, de la de inicio más reciente a la más antigua.
   * @param {{ usuarioId?: number, anio?: number }} [filtros]
   * @returns {Promise<Array<Object>>}
   */
  const listarIncapacidades = async ({ usuarioId, anio } = {}) => {
    const params = {}
    if (usuarioId != null) params.usuario_id = usuarioId
    if (anio != null) params.anio = anio
    const { data } = await api.get('/rh/incapacidades', { params })
    if (!Array.isArray(data?.incapacidades)) throw crearErrorInesperado('las incapacidades')
    return data.incapacidades
  }

  /**
   * GET /rh/incapacidades/personas: personas a quienes se les puede registrar una incapacidad.
   * @returns {Promise<Array<{ id: number, nombre: string }>>}
   */
  const listarPersonasIncapacidades = async () => {
    const { data } = await api.get('/rh/incapacidades/personas')
    if (!Array.isArray(data?.personas)) throw crearErrorInesperado('las personas de incapacidades')
    return data.personas
  }

  const comoIncapacidad = (data) => {
    if (!data?.incapacidad || typeof data.incapacidad !== 'object') {
      throw crearErrorInesperado('la incapacidad')
    }
    return data.incapacidad
  }

  /**
   * POST /rh/incapacidades: registra una incapacidad.
   * @param {Object} cuerpo - persona, tipo, fechas AAAA-MM-DD, folio y observaciones.
   * @returns {Promise<Object>} la incapacidad creada.
   */
  const crearIncapacidad = async (cuerpo) => {
    const { data } = await api.post('/rh/incapacidades', cuerpo)
    return comoIncapacidad(data)
  }

  /**
   * PATCH /rh/incapacidades/:id: corrige tipo, fechas, folio y observaciones.
   * @param {number|string} id
   * @param {Object} cuerpo
   * @returns {Promise<Object>} la incapacidad corregida.
   */
  const editarIncapacidad = async (id, cuerpo) => {
    const { data } = await api.patch(`/rh/incapacidades/${id}`, cuerpo)
    return comoIncapacidad(data)
  }

  /**
   * GET /rh/calendario?mes=AAAA-MM: ausencias aprobadas que tocan ese mes (rebanada 143).
   * @param {string} mes - AAAA-MM.
   * @returns {Promise<Array<Object>>} persona, tipo, fechas y horario.
   */
  const listarAusencias = async (mes) => {
    const { data } = await api.get('/rh/calendario', { params: { mes } })
    if (!Array.isArray(data?.ausencias)) throw crearErrorInesperado('el calendario de ausencias')
    return data.ausencias
  }

  return {
    obtenerPase,
    listarAusencias,
    listarIncapacidades,
    listarPersonasIncapacidades,
    crearIncapacidad,
    editarIncapacidad,
    listarMias,
    crearSolicitud,
    cancelarSolicitud,
    listarParaAprobar,
    resolverSolicitud,
    listarMiEquipo,
    darVistoBueno,
    cambiarEncargado,
    confirmarReposicion,
    listarReposiciones,
    guardarDatosPersona,
    obtenerEquipo,
    listarAreas,
    crearArea,
    editarArea,
    borrarArea,
    obtenerSaldo,
    obtenerKardex,
    registrarHistorial,
    importarKardex,
    anularHistorial,
    listarEmpleados,
    fijarIngreso,
    listarPolitica,
    fijarTramo,
  }
}

const servicioPorDefecto = crearRhService()

export const obtenerPase = servicioPorDefecto.obtenerPase
export const listarMias = servicioPorDefecto.listarMias
export const crearSolicitud = servicioPorDefecto.crearSolicitud
export const cancelarSolicitud = servicioPorDefecto.cancelarSolicitud
export const listarParaAprobar = servicioPorDefecto.listarParaAprobar
export const resolverSolicitud = servicioPorDefecto.resolverSolicitud
export const listarMiEquipo = servicioPorDefecto.listarMiEquipo
export const darVistoBueno = servicioPorDefecto.darVistoBueno
export const cambiarEncargado = servicioPorDefecto.cambiarEncargado
export const confirmarReposicion = servicioPorDefecto.confirmarReposicion
export const listarReposiciones = servicioPorDefecto.listarReposiciones
export const guardarDatosPersona = servicioPorDefecto.guardarDatosPersona
export const obtenerSaldo = servicioPorDefecto.obtenerSaldo
export const obtenerKardex = servicioPorDefecto.obtenerKardex
export const registrarHistorial = servicioPorDefecto.registrarHistorial
export const importarKardex = servicioPorDefecto.importarKardex
export const anularHistorial = servicioPorDefecto.anularHistorial
export const obtenerEquipo = servicioPorDefecto.obtenerEquipo
export const listarAreas = servicioPorDefecto.listarAreas
export const crearArea = servicioPorDefecto.crearArea
export const editarArea = servicioPorDefecto.editarArea
export const borrarArea = servicioPorDefecto.borrarArea
export const listarEmpleados = servicioPorDefecto.listarEmpleados
export const fijarIngreso = servicioPorDefecto.fijarIngreso
export const listarPolitica = servicioPorDefecto.listarPolitica
export const fijarTramo = servicioPorDefecto.fijarTramo
export const listarAusencias = servicioPorDefecto.listarAusencias
export const listarIncapacidades = servicioPorDefecto.listarIncapacidades
export const listarPersonasIncapacidades = servicioPorDefecto.listarPersonasIncapacidades
export const crearIncapacidad = servicioPorDefecto.crearIncapacidad
export const editarIncapacidad = servicioPorDefecto.editarIncapacidad
