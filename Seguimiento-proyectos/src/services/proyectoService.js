// Servicio de proyectos especiales (rebanada 128).
// Sin Vue, sin Quasar y sin stores; la api se puede inyectar en pruebas.

import { api as apiPorDefecto, crearErrorInesperado } from './api.js'

/**
 * @param {Object} [opciones] - inyección para pruebas.
 * @param {Object} [opciones.api] - instancia de axios (o api falsa).
 * @returns {Object} funciones del servicio de proyectos.
 */
export const crearProyectoService = (opciones = {}) => {
  const api = opciones.api ?? apiPorDefecto

  /**
   * GET /proyectos: lista con cliente y responsable. Los filtros vacíos no se envían.
   * @param {{ estado?: string, q?: string }} [filtros]
   * @returns {Promise<Object[]>}
   */
  const listar = async ({ estado = '', q = '' } = {}) => {
    const params = {}
    if (estado) params.estado = estado
    if (q.trim()) params.q = q.trim()
    const { data } = await api.get('/proyectos', { params })
    if (!Array.isArray(data?.proyectos)) throw crearErrorInesperado('los proyectos')
    return data.proyectos
  }

  /**
   * POST /proyectos: da de alta un proyecto.
   * @param {Object} datos - campos de la API.
   * @returns {Promise<Object>} el proyecto creado.
   */
  const crear = async (datos) => {
    const { data } = await api.post('/proyectos', datos)
    if (!data?.proyecto) throw crearErrorInesperado('el alta del proyecto')
    return data.proyecto
  }

  /**
   * PATCH /proyectos/:id: cambia solo los campos enviados.
   * @param {number} id
   * @param {Object} cambios
   * @returns {Promise<Object>} el proyecto actualizado.
   */
  const editar = async (id, cambios) => {
    const { data } = await api.patch(`/proyectos/${id}`, cambios)
    if (!data?.proyecto) throw crearErrorInesperado('los cambios del proyecto')
    return data.proyecto
  }

  /** GET /proyectos/opciones/responsables: cuentas con rol contador, auxiliar o administrador. */
  const listarResponsables = async () => {
    const { data } = await api.get('/proyectos/opciones/responsables')
    if (!Array.isArray(data?.responsables)) throw crearErrorInesperado('la lista de responsables')
    return data.responsables
  }

  /** GET /proyectos/opciones/clientes: clientes activos del catálogo. */
  const buscarClientes = async ({ q = '' } = {}) => {
    const { data } = await api.get('/proyectos/opciones/clientes', { params: { q } })
    if (!Array.isArray(data?.clientes)) throw crearErrorInesperado('la lista de clientes')
    return data.clientes
  }

  return { listar, crear, editar, listarResponsables, buscarClientes }
}

const servicioPorDefecto = crearProyectoService()

export const listar = servicioPorDefecto.listar
export const crear = servicioPorDefecto.crear
export const editar = servicioPorDefecto.editar
export const listarResponsables = servicioPorDefecto.listarResponsables
export const buscarClientes = servicioPorDefecto.buscarClientes
