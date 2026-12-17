/**
 * Capa de API del Frontend: una función por endpoint del Backend.
 *
 * Todas las funciones delegan en `cliente.js` (get, post, del).
 * Ninguna escribe `fetch` a mano.
 */

import { get, post, put, del, subirArchivoCrudo, descargarArchivoCrudo } from './cliente.js'
import { URL_BASE_API } from '../../../services/api.js'

/** Rutas del módulo de documentos en el backend unido (unión con status-conta, fase 4). */
const BASE_DOC = `${URL_BASE_API}/doc`

/**
 * Obtiene los cinco catálogos en una sola llamada.
 * @returns {Promise<Object>} Respuesta del endpoint `/catalogos`
 */
export async function obtenerCatalogos() {
  return get(`${BASE_DOC}/catalogos`)
}

/**
 * Registra un documento con sus adjuntos y firmas.
 * @param {Object} datos - Incluye firmas (base64), adjuntos (metadata), etc.
 * @returns {Promise<Object>} Respuesta del endpoint `/documentos` (POST)
 */
export async function crearDocumento(datos) {
  return post(`${BASE_DOC}/documentos`, datos)
}

/**
 * Obtiene el directorio de clientes con búsqueda, periodo y semáforo.
 * @param {Object} [filtros] - { periodo, busqueda, incluirBaja }
 * @returns {Promise<Object>} Respuesta del endpoint `/clientes`
 */
export async function obtenerDirectorio(filtros = {}) {
  const params = new URLSearchParams()

  if (filtros.periodo) {
    params.append('periodo', filtros.periodo)
  }
  if (filtros.busqueda) {
    params.append('busqueda', filtros.busqueda)
  }
  if (filtros.incluirBaja) {
    params.append('incluirBaja', 'true')
  }

  const query = params.toString()
  const url = query ? `${BASE_DOC}/clientes?${query}` : `${BASE_DOC}/clientes`

  return get(url)
}

/**
 * Obtiene el expediente de un cliente: sus datos y sus últimas recepciones (GET /doc/clientes/:id).
 * @param {number} id - ID del cliente
 * @returns {Promise<Object>} Respuesta: { cliente, recepciones, totalRecepciones }
 */
export async function obtenerExpedienteCliente(id) {
  return get(`${BASE_DOC}/clientes/${id}`)
}

/**
 * Obtiene los documentos recibidos en un periodo, para la tabla del Dashboard.
 * @param {string} periodo - 'YYYY-MM'
 * @param {Object} [opciones={}] - { misDocumentos?: boolean }
 * @returns {Promise<Object>} Respuesta del endpoint `/documentos`: { periodo, documentos }
 */
export async function obtenerDocumentos(periodo, opciones = {}) {
  let url = `${BASE_DOC}/documentos?periodo=${encodeURIComponent(periodo)}`
  if (opciones.misDocumentos) {
    url += '&misDocumentos=1'
  }
  return get(url)
}

/**
 * Obtiene los documentos pendientes de entregar al contador (Direccionamiento).
 * @returns {Promise<Object>} Respuesta del endpoint: { documentos }
 */
export async function obtenerDireccionamiento() {
  return get(`${BASE_DOC}/documentos/direccionamiento`)
}

/**
 * Obtiene los documentos entregados al contador en un mes (pestaña «Entregados»).
 * @param {string} mes - Mes de entrega, 'YYYY-MM'
 * @returns {Promise<Object>} Respuesta del endpoint: { documentos }
 */
export async function obtenerEntregados(mes) {
  return get(`${BASE_DOC}/documentos/entregados?mes=${encodeURIComponent(mes)}`)
}

/**
 * Formaliza la entrega de un documento al contador: guarda las dos firmas y lo
 * pasa a En proceso.
 * @param {number} id - ID del documento
 * @param {Object} datos - { contadorId, firmaEntrega, firmaRecepcion, observaciones? }
 * @returns {Promise<Object>} Respuesta del endpoint: { id, estado, contadorId, contador }
 */
export async function entregarDocumento(id, datos) {
  return post(`${BASE_DOC}/documentos/${id}/entrega`, datos)
}

/**
 * Obtiene los trabajos «Completados» que esperan entregarse al cliente (Direccionamiento).
 * @param {string} [mes] - Mes en que se completaron, 'YYYY-MM'; sin él, todos los meses
 * @returns {Promise<Object>} Respuesta del endpoint: { documentos }
 */
export async function obtenerPorEntregarCliente(mes) {
  const consulta = mes ? `?mes=${encodeURIComponent(mes)}` : ''
  return get(`${BASE_DOC}/documentos/por-entregar-cliente${consulta}`)
}

/**
 * Registra la entrega del trabajo terminado al cliente, con quién recoge y las dos firmas.
 * @param {number} id - ID del documento
 * @param {Object} datos - { recibe, firmaCliente, firmaRecepcion }
 * @returns {Promise<Object>} Datos del acuse: { id, folio, cliente, clave, asunto, periodo,
 *   contador, fechaRecepcion, fechaEntrega, recibe, entregadoPor }
 */
export async function entregarAlCliente(id, datos) {
  return post(`${BASE_DOC}/documentos/${id}/entrega-cliente`, datos)
}

/**
 * Cambia el estado de un documento y deja la fila en su historial.
 * @param {number} id - ID del documento
 * @param {Object} datos - { estado, comentario? }
 * @returns {Promise<Object>} Respuesta del endpoint: { id, estadoAnterior, estado }
 */
export async function cambiarEstadoDocumento(id, datos) {
  return post(`${BASE_DOC}/documentos/${id}/estado`, datos)
}

/**
 * Obtiene el resumen del administrador: cifras, carga por contador y documentos que requieren atención.
 * @param {string} periodo - 'YYYY-MM'
 * @returns {Promise<Object>} Respuesta del endpoint `/resumen`: { periodo, cifras, cargaPorContador, requierenAtencion }
 */
export async function obtenerResumen(periodo) {
  return get(`${BASE_DOC}/resumen?periodo=${encodeURIComponent(periodo)}`)
}

/**
 * Obtiene los expedientes para el portal de seguimiento.
 * @param {string} [q] - Término de búsqueda (folio o RFC)
 * @returns {Promise<Object>} Respuesta del endpoint: { expedientes: [...], aviso?: string }
 */
export async function obtenerSeguimiento(q = '') {
  const params = new URLSearchParams()
  if (q) params.append('q', q)
  const query = params.toString()
  const url = query ? `${BASE_DOC}/seguimiento?${query}` : `${BASE_DOC}/seguimiento`
  return get(url)
}

/**
 * Dirección de descarga de un adjunto (GET /doc/documentos/:id/archivos/:archivoId).
 * Se usa como `href`: la petición va con la cookie de sesión, sin cuerpo ni filtros.
 * @param {number} documentoId - ID del documento
 * @param {number} archivoId - ID del archivo
 * @returns {string} URL absoluta del backend
 */
export function urlDescargaArchivo(documentoId, archivoId) {
  return `${BASE_DOC}/documentos/${documentoId}/archivos/${archivoId}`
}

/**
 * Pide un archivo del folio como Blob, para verlo dentro de la app (visor de acuses).
 * @param {number} documentoId - ID del documento
 * @param {number} archivoId - ID del archivo
 * @returns {Promise<Blob>}
 */
export async function descargarArchivo(documentoId, archivoId) {
  return descargarArchivoCrudo(urlDescargaArchivo(documentoId, archivoId))
}

/**
 * Sube un archivo adjunto en crudo a un documento ya registrado.
 * @param {number} documentoId - ID del documento
 * @param {File} file - Archivo a subir
 * @returns {Promise<Object>} Respuesta del endpoint: { id, nombreOriginal, rutaStorage, tamanoBytes }
 */
export async function subirArchivo(documentoId, file) {
  const params = new URLSearchParams()
  params.append('nombreOriginal', file.name)
  if (file.type) params.append('mimeType', file.type)
  const url = `${BASE_DOC}/documentos/${documentoId}/archivos?${params.toString()}`
  return subirArchivoCrudo(url, file, file.type || 'application/octet-stream')
}

/**
 * Sube el acuse en PDF a un documento ya registrado.
 * @param {number} documentoId - ID del documento
 * @param {Blob} blob - PDF del acuse
 * @param {string} folio - Folio del documento (para el nombre)
 * @returns {Promise<Object>}
 */
export async function subirAcuse(documentoId, blob, folio) {
  const nombre = `acuse-${folio || 'dca'}.pdf`
  const params = new URLSearchParams()
  params.append('nombreOriginal', nombre)
  params.append('mimeType', 'application/pdf')
  const url = `${BASE_DOC}/documentos/${documentoId}/archivos?${params.toString()}`
  return subirArchivoCrudo(url, blob, 'application/pdf')
}

/**
 * Sube el acuse de entrega al cliente en PDF a un documento ya entregado.
 * @param {number} documentoId - ID del documento
 * @param {Blob} blob - PDF del acuse de entrega
 * @param {string} folio - Folio del documento (para el nombre)
 * @returns {Promise<Object>}
 */
export async function subirAcuseEntrega(documentoId, blob, folio) {
  const nombre = `acuse-entrega-${folio || 'dca'}.pdf`
  const params = new URLSearchParams()
  params.append('nombreOriginal', nombre)
  params.append('mimeType', 'application/pdf')
  const url = `${BASE_DOC}/documentos/${documentoId}/archivos?${params.toString()}`
  return subirArchivoCrudo(url, blob, 'application/pdf')
}

/**
 * Sube el acuse interno de la entrega al contador en PDF a un documento ya entregado.
 * @param {number} documentoId - ID del documento
 * @param {Blob} blob - PDF del acuse interno
 * @param {string} folio - Folio del documento (para el nombre)
 * @returns {Promise<Object>}
 */
export async function subirAcuseInterno(documentoId, blob, folio) {
  const nombre = `acuse-interno-${folio || 'dca'}.pdf`
  const params = new URLSearchParams()
  params.append('nombreOriginal', nombre)
  params.append('mimeType', 'application/pdf')
  const url = `${BASE_DOC}/documentos/${documentoId}/archivos?${params.toString()}`
  return subirArchivoCrudo(url, blob, 'application/pdf')
}

/**
 * Obtiene los clientes que ya tienen al menos una recepción registrada.
 * Alimenta el autollenado del formulario de recepción.
 * @returns {Promise<Object>} Respuesta del endpoint: { clientes: [...] }
 */
export async function obtenerClientesFrecuentes() {
  return get(`${BASE_DOC}/clientes/frecuentes`)
}

/**
 * Borradores de la recepción de la cuenta (lo capturado, sin firmas ni archivos).
 * @returns {Promise<Object>} Respuesta del endpoint: { borradores: [...] }
 */
export async function obtenerBorradores() {
  return get(`${BASE_DOC}/borradores`)
}

/**
 * Guarda el borrador de un cliente o grupo; si ya había uno, lo reemplaza.
 * @param {{ clienteId?: number|null, grupoId?: number|null, datos: Object }} borrador
 * @returns {Promise<Object>} Respuesta del endpoint: { borrador }
 */
export async function guardarBorrador(borrador) {
  return put(`${BASE_DOC}/borradores`, borrador)
}

/**
 * Elimina un borrador propio.
 * @param {number} id - ID del borrador
 */
export async function eliminarBorrador(id) {
  return del(`${BASE_DOC}/borradores/${id}`)
}

/**
 * Obtiene los documentos requeridos de un cliente para un periodo.
 * @param {number} clienteId - ID del cliente
 * @param {string} [periodo] - 'YYYY-MM'
 * @returns {Promise<Object>} Respuesta del endpoint: { clienteId, periodo, resumen, requeridos }
 */
export async function obtenerRequeridosCliente(clienteId, periodo) {
  const query = periodo ? `?periodo=${encodeURIComponent(periodo)}` : ''
  return get(`${BASE_DOC}/clientes/${clienteId}/requeridos${query}`)
}

/**
 * Configura un documento requerido para un cliente.
 * @param {number} clienteId - ID del cliente
 * @param {{ tipoDocId: number, periodo: string, fechaLimite: string }} datos
 * @returns {Promise<Object>}
 */
export async function crearRequeridoCliente(clienteId, datos) {
  return post(`${BASE_DOC}/clientes/${clienteId}/requeridos`, datos)
}
