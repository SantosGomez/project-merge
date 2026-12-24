// Servicio de cartera propia de clientes (/clientes/mi-cartera, /clientes/catalogo, /clientes/vinculos).
// Sin Vue, sin Quasar y sin stores; la api se puede inyectar en pruebas.

import { api as apiPorDefecto, crearErrorInesperado } from './api.js'

const recortar = (valor) => String(valor ?? '').trim()
/** Un dato opcional vacío viaja como null. */
const opcional = (valor) => recortar(valor) || null

/** Datos del formulario ya limpios, como los guarda el backend (clave y RFC en mayúsculas). */
const limpiarDatosDeCliente = (datos) => ({
  clave: recortar(datos.clave).toUpperCase(),
  nombre: recortar(datos.nombre),
  rfc: opcional(datos.rfc)?.toUpperCase() ?? null,
  email: opcional(datos.email),
  telefono: opcional(datos.telefono),
  ...(datos.dictaminada === undefined ? {} : { dictaminada: Boolean(datos.dictaminada) }),
  ...(datos.transporte === undefined ? {} : { transporte: Boolean(datos.transporte) }),
})

/**
 * Crea el servicio de cartera propia con api inyectable.
 * @param {Object} [opciones] - inyección para pruebas.
 * @param {Object} [opciones.api] - instancia de axios (o api falsa).
 * @returns {Object} funciones del servicio de cartera.
 */
export const crearCarteraService = (opciones = {}) => {
  const api = opciones.api ?? apiPorDefecto

  /**
   * GET /clientes/mi-cartera: clientes vinculados a la cuenta actual. Con `detalle` trae también RFC, correo,
   * teléfono, `provisional` y `otros_contadores` (lo que edita el diálogo de la cartera, rebanada 100).
   * @param {{ detalle?: boolean }} [opciones]
   * @returns {Promise<Array<{ id: number, clave: string|null, nombre: string, activo: boolean }>>}
   */
  const listarMiCartera = async ({ detalle = false } = {}) => {
    const { data } = await (detalle
      ? api.get('/clientes/mi-cartera', { params: { detalle: 1 } })
      : api.get('/clientes/mi-cartera'))
    if (!Array.isArray(data?.clientes)) throw crearErrorInesperado('tu cartera de clientes')
    return data.clientes
  }

  /**
   * GET /clientes/catalogo: busca clientes activos del catálogo para vincularlos.
   * Con `todos` trae todos los activos de una vez (sin límite).
   * @param {{ q?: string, limite?: number, todos?: boolean }} [params]
   * @returns {Promise<Array<{ id: number, clave: string|null, nombre: string, rfc: string|null, vinculado: boolean }>>}
   */
  const buscarEnCatalogo = async ({ q = '', limite = 25, todos = false } = {}) => {
    const params = todos ? { q, todos: 1 } : { q, limite }
    const { data } = await api.get('/clientes/catalogo', { params })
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

  /**
   * POST /clientes/propio: da de alta un cliente completo en la cartera propia (solo contador con el permiso).
   * La clave no viaja: la asigna el servidor (rebanada 168).
   * @param {{ nombre: string, rfc?: string, email?: string, telefono?: string }} datos
   * @returns {Promise<Object>} el cliente creado, con su clave.
   */
  const crearClientePropio = async (datos) => {
    const cuerpo = limpiarDatosDeCliente(datos)
    delete cuerpo.clave
    const { data } = await api.post('/clientes/propio', cuerpo)
    if (!data?.cliente) throw crearErrorInesperado('el cliente creado')
    return data.cliente
  }

  /**
   * PATCH /clientes/propio/:id: cambia solo los campos recibidos (nombre, rfc, email, telefono, dictaminada, transporte).
   * @param {number} id - Id del cliente de la cartera.
   * @param {Object} cambios - Ya normalizados (un opcional vacío viaja como null).
   * @returns {Promise<Object>} el cliente actualizado.
   */
  const editarClientePropio = async (id, cambios) => {
    const { data } = await api.patch(`/clientes/propio/${id}`, cambios)
    if (!data?.cliente) throw crearErrorInesperado('el cliente actualizado')
    return data.cliente
  }

  return {
    listarMiCartera,
    buscarEnCatalogo,
    vincularClientes,
    quitarVinculo,
    crearClientePropio,
    editarClientePropio,
  }
}

const servicioPorDefecto = crearCarteraService()

export const listarMiCartera = servicioPorDefecto.listarMiCartera
export const buscarEnCatalogo = servicioPorDefecto.buscarEnCatalogo
export const vincularClientes = servicioPorDefecto.vincularClientes
export const quitarVinculo = servicioPorDefecto.quitarVinculo
export const crearClientePropio = servicioPorDefecto.crearClientePropio
export const editarClientePropio = servicioPorDefecto.editarClientePropio
