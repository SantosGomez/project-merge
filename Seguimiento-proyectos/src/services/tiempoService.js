// Servicio del cronómetro y los bloques de tiempo de «Mis actividades».
// El tiempo es de un renglón (cliente y tipo) o de un proyecto especial (`proyecto_id`, sin cliente ni tipo).
// Sin Vue, sin Quasar y sin stores; la api se puede inyectar en pruebas.

import { api as apiPorDefecto, crearErrorInesperado } from './api.js'

/**
 * Crea el servicio de tiempo con api inyectable.
 * @param {Object} [opciones] - inyección para pruebas.
 * @param {Object} [opciones.api] - instancia de axios (o api falsa).
 * @returns {Object} funciones del servicio de tiempo.
 */
export const crearTiempoService = (opciones = {}) => {
  const api = opciones.api ?? apiPorDefecto

  // Un destino con proyecto se manda solo con el proyecto; uno de renglón, con cliente y tipo.
  const destino = ({ cliente_id, tipo_id, proyecto_id }) =>
    proyecto_id !== undefined && proyecto_id !== null ? { proyecto_id } : { cliente_id, tipo_id }

  const leerBloque = (data) => {
    if (!data?.bloque) throw crearErrorInesperado('el bloque de tiempo')
    return data.bloque
  }

  /**
   * GET /tiempo/activo: cronómetro en marcha (o null) y la hora actual del servidor.
   * @returns {Promise<{ activo: Object|null, ahora: string }>}
   */
  const obtenerActivo = async () => {
    const { data } = await api.get('/tiempo/activo')
    if (typeof data?.ahora !== 'string' || data.activo === undefined) {
      throw crearErrorInesperado('tu cronómetro')
    }
    return { activo: data.activo, ahora: data.ahora }
  }

  /**
   * POST /tiempo/iniciar: inicia el cronómetro de un renglón o de un proyecto y detiene el que estuviera en marcha.
   * @param {{ cliente_id?: number, tipo_id?: number, proyecto_id?: number, mes: string }} datos
   * @returns {Promise<{ activo: Object, detenido: Object|null, ahora: string }>}
   */
  const iniciar = async ({ mes, ...datos }) => {
    const { data } = await api.post('/tiempo/iniciar', { ...destino(datos), mes })
    if (!data?.activo || typeof data.ahora !== 'string') throw crearErrorInesperado('tu cronómetro')
    return { activo: data.activo, detenido: data.detenido ?? null, ahora: data.ahora }
  }

  /**
   * POST /tiempo/detener: detiene el cronómetro en marcha y devuelve el bloque guardado.
   * @returns {Promise<Object>}
   */
  const detener = async () => {
    const { data } = await api.post('/tiempo/detener', {})
    return leerBloque(data)
  }

  /**
   * GET /tiempo: bloques terminados propios de un renglón o de un proyecto.
   * @param {{ cliente_id?: number, tipo_id?: number, proyecto_id?: number, mes: string }} datos
   * @returns {Promise<Array<Object>>}
   */
  const listarBloques = async ({ mes, ...datos }) => {
    const { data } = await api.get('/tiempo', { params: { ...destino(datos), mes } })
    if (!Array.isArray(data?.bloques)) throw crearErrorInesperado('el tiempo registrado')
    return data.bloques
  }

  /**
   * GET /tiempo/proyectos: proyectos activos con el tiempo propio del mes.
   * @param {string} mes - AAAA-MM.
   * @returns {Promise<Array<{ id: number, nombre: string, cliente_nombre: string|null, minutos: number }>>}
   */
  const consultarProyectos = async (mes) => {
    const { data } = await api.get('/tiempo/proyectos', { params: { mes } })
    if (!Array.isArray(data?.proyectos)) throw crearErrorInesperado('tus proyectos especiales')
    // `habilitado: false` = «Proyectos especiales» está apagado; sin el aviso se da por encendido.
    return { proyectos: data.proyectos, habilitado: data.habilitado !== false }
  }

  const listarProyectos = async (mes) => (await consultarProyectos(mes)).proyectos

  /**
   * POST /tiempo/manual: agrega un bloque de tiempo escrito a mano.
   * @param {{ cliente_id?: number, tipo_id?: number, proyecto_id?: number, mes: string, minutos: number }} datos
   * @returns {Promise<Object>} el bloque creado.
   */
  const agregarManual = async ({ mes, minutos, ...datos }) => {
    const { data } = await api.post('/tiempo/manual', { ...destino(datos), mes, minutos })
    return leerBloque(data)
  }

  /**
   * DELETE /tiempo/:id: borra un bloque propio.
   * @param {number} id - Id del bloque.
   * @returns {Promise<void>}
   */
  const borrarBloque = async (id) => {
    await api.delete(`/tiempo/${id}`)
  }

  return {
    obtenerActivo,
    iniciar,
    detener,
    listarBloques,
    listarProyectos,
    consultarProyectos,
    agregarManual,
    borrarBloque,
  }
}

// Servicio por defecto con la instancia de axios real.
const servicioPorDefecto = crearTiempoService()

export const obtenerActivo = servicioPorDefecto.obtenerActivo
export const iniciar = servicioPorDefecto.iniciar
export const detener = servicioPorDefecto.detener
export const listarBloques = servicioPorDefecto.listarBloques
export const listarProyectos = servicioPorDefecto.listarProyectos
export const consultarProyectos = servicioPorDefecto.consultarProyectos
export const agregarManual = servicioPorDefecto.agregarManual
export const borrarBloque = servicioPorDefecto.borrarBloque
