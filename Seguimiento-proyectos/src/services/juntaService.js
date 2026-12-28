// Servicio de juntas del calendario: llama a `/juntas` y valida la forma de las respuestas.
// Sin Vue, sin Quasar y sin stores; la api se puede inyectar en pruebas.
// Las fechas viajan como `AAAA-MM-DD HH:mm` (hora local) y los errores ya llegan normalizados.

import { api as apiPorDefecto, crearErrorInesperado } from './api.js'

const MODALIDADES = ['presencial', 'virtual']

/**
 * Crea el servicio de juntas con api inyectable.
 * @param {Object} [opciones] - inyección para pruebas.
 * @param {Object} [opciones.api] - instancia de axios (o api falsa).
 * @returns {Object} funciones del servicio de juntas.
 */
export const crearJuntaService = (opciones = {}) => {
  const api = opciones.api ?? apiPorDefecto

  const leerJunta = (data, sobreQue) => {
    if (!data?.junta || typeof data.junta !== 'object') throw crearErrorInesperado(sobreQue)
    return data.junta
  }

  // Cuerpo completo que piden el alta y el PATCH; texto recortado.
  const cuerpoDeJunta = (datos) => ({
    titulo: String(datos.titulo ?? '').trim(),
    descripcion: String(datos.descripcion ?? '').trim(),
    inicio: datos.inicio,
    fin: datos.fin,
    participantes: datos.participantes,
    privada: datos.privada === true,
    // Cliente del catálogo: con `clienteId` va `cliente_id` (null lo quita); sin él, solo el texto de una junta antigua.
    ...(datos.clienteId !== undefined
      ? { cliente_id: datos.clienteId }
      : { cliente: String(datos.cliente ?? '').trim() }),
    modalidad: MODALIDADES.includes(datos.modalidad) ? datos.modalidad : null,
    lugar: String(datos.lugar ?? '').trim(),
  })

  /**
   * GET /juntas?desde&hasta: juntas propias que se cruzan con el rango (días AAAA-MM-DD, incluidos).
   * @param {{ desde: string, hasta: string }} rango
   * @returns {Promise<Array<Object>>}
   */
  const listar = async ({ desde, hasta }) => {
    const { data } = await api.get('/juntas', { params: { desde, hasta } })
    if (!Array.isArray(data?.juntas)) throw crearErrorInesperado('tus juntas')
    return data.juntas
  }

  /**
   * GET /juntas/agenda/:usuarioId?desde&hasta: agenda de otra persona. Las juntas en las que participas
   * vienen completas; las demás, como bloques `ocupado` sin id, sin descripción y sin invitados.
   * @param {number|string} usuarioId
   * @param {{ desde: string, hasta: string }} rango
   * @returns {Promise<{ usuario: { id: number, nombre: string, rol: string }, juntas: Array<Object> }>}
   */
  const agendaDe = async (usuarioId, { desde, hasta }) => {
    const { data } = await api.get(`/juntas/agenda/${usuarioId}`, { params: { desde, hasta } })
    if (!data?.usuario || typeof data.usuario !== 'object' || !Array.isArray(data?.juntas)) {
      throw crearErrorInesperado('la agenda de la persona')
    }
    return { usuario: data.usuario, juntas: data.juntas }
  }

  /**
   * GET /juntas/ausencias?desde&hasta: ausencias aprobadas de RH para «Mi Calendario». El servidor decide el detalle:
   * propias con tipo y horario; ajenas con detalle solo si se puede ver el calendario de RH y, si no, como `ausente`.
   * @param {string} desde - AAAA-MM-DD.
   * @param {string} hasta - AAAA-MM-DD.
   * @param {string|number} [usuarioId] - Si viene, solo las ausencias de esa persona (su agenda); si no, las propias y las del equipo.
   * @returns {Promise<Array<{ persona: { id: number, nombre: string }, propia: boolean, tipo: string, fecha_inicio: string, fecha_fin: string, hora_inicio: string|null, hora_fin: string|null }>>}
   */
  const listarAusencias = async (desde, hasta, usuarioId) => {
    const params = usuarioId ? { desde, hasta, usuario_id: usuarioId } : { desde, hasta }
    const { data } = await api.get('/juntas/ausencias', { params })
    if (!Array.isArray(data?.ausencias)) throw crearErrorInesperado('las ausencias del calendario')
    return data.ausencias
  }

  /**
   * GET /juntas/:id: una junta propia.
   * @param {number} id
   * @returns {Promise<Object>}
   */
  const obtener = async (id) => {
    const { data } = await api.get(`/juntas/${id}`)
    return leerJunta(data, 'la junta')
  }

  /**
   * POST /juntas: crea una junta; los invitados quedan en «pendiente». Con `organizadorId` (solo la
   * recepcionista) la junta se agenda a nombre de ese administrador.
   * @param {{ titulo: string, descripcion?: string, inicio: string, fin: string, participantes: number[], privada?: boolean, clienteId?: number|null, cliente?: string, modalidad?: 'presencial'|'virtual'|null, lugar?: string, organizadorId?: number }} datos
   * @returns {Promise<Object>} la junta creada.
   */
  const crear = async (datos) => {
    const cuerpo = cuerpoDeJunta(datos)
    if (datos.organizadorId !== undefined && datos.organizadorId !== null) {
      cuerpo.organizador_id = datos.organizadorId
    }
    const { data } = await api.post('/juntas', cuerpo)
    return leerJunta(data, 'la junta guardada')
  }

  /**
   * PATCH /juntas/:id: reemplaza los datos de la junta (la API pide el cuerpo completo).
   * @param {number} id
   * @param {{ titulo: string, descripcion?: string, inicio: string, fin: string, participantes: number[], privada?: boolean, clienteId?: number|null, cliente?: string, modalidad?: 'presencial'|'virtual'|null, lugar?: string }} datos
   * @returns {Promise<Object>} la junta actualizada.
   */
  const actualizar = async (id, datos) => {
    const { data } = await api.patch(`/juntas/${id}`, cuerpoDeJunta(datos))
    return leerJunta(data, 'la junta guardada')
  }

  /**
   * PATCH /juntas/:id/respuesta: un invitado acepta o rechaza (y puede cambiarlo después). Con
   * `enNombreDe` (solo la recepcionista) responde por ese administrador invitado.
   * @param {number} id
   * @param {'aceptada'|'rechazada'} respuesta
   * @param {number} [enNombreDe] - id del administrador por el que se responde.
   * @returns {Promise<Object>} la junta actualizada, con su estado.
   */
  const responder = async (id, respuesta, enNombreDe) => {
    const cuerpo = { respuesta }
    if (enNombreDe !== undefined && enNombreDe !== null) cuerpo.en_nombre_de = enNombreDe
    const { data } = await api.patch(`/juntas/${id}/respuesta`, cuerpo)
    return leerJunta(data, 'tu respuesta')
  }

  /**
   * DELETE /juntas/:id: borra la junta y sus invitaciones.
   * @param {number} id
   * @returns {Promise<void>}
   */
  const borrar = async (id) => {
    const { data } = await api.delete(`/juntas/${id}`)
    if (data?.ok !== true) throw crearErrorInesperado('el borrado de la junta')
  }

  /**
   * GET /juntas/participantes-disponibles: cuentas que se pueden invitar, sin quien pide.
   * @returns {Promise<Array<{ id: number, nombre: string, rol: string }>>}
   */
  const participantesDisponibles = async () => {
    const { data } = await api.get('/juntas/participantes-disponibles')
    if (!Array.isArray(data?.usuarios))
      throw crearErrorInesperado('las personas que puedes invitar')
    return data.usuarios
  }

  return {
    listar,
    agendaDe,
    listarAusencias,
    obtener,
    crear,
    actualizar,
    responder,
    borrar,
    participantesDisponibles,
  }
}

// Servicio por defecto con la instancia de axios real.
const servicioPorDefecto = crearJuntaService()

export const listar = servicioPorDefecto.listar
export const agendaDe = servicioPorDefecto.agendaDe
export const listarAusencias = servicioPorDefecto.listarAusencias
export const obtener = servicioPorDefecto.obtener
export const crear = servicioPorDefecto.crear
export const actualizar = servicioPorDefecto.actualizar
export const responder = servicioPorDefecto.responder
export const borrar = servicioPorDefecto.borrar
export const participantesDisponibles = servicioPorDefecto.participantesDisponibles
