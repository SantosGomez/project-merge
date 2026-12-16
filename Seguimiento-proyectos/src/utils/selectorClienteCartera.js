// Lógica del selector de cliente con la cartera por rol (rebanada 126). Sin Vue, sin Quasar y sin red.

import { opcionesDeClientes } from '../modulos/documentos/composables/clientesVista.js'
import { claveDeCliente } from './carteraClientes.js'

/** Cuántos clientes se piden de una vez a GET /clientes/elegibles: el máximo de la API. */
export const LIMITE_CARTERA = 1000

/**
 * Convierte los clientes elegibles (`{ id, clave, nombre }`) en las opciones del diálogo de Recepción.
 * La opción actual del registro se agrega si ya no es elegible, para que se vea qué tiene guardado.
 * @param {Array<{ id: number, clave: string|null, nombre: string }>|null} elegibles
 * @param {{ id: number, nombre: string }|null} actual
 * @returns {Array<{ value: number, label: string, clave: string|null, razonSocial: string, rfc: null }>}
 */
export const opcionesDeCartera = (elegibles, actual) => {
  const lista = (elegibles ?? []).map((c) => ({
    id: c.id,
    clave: c.clave ?? null,
    razonSocial: c.nombre,
    rfc: null,
  }))
  if (actual && !lista.some((c) => c.id === actual.id)) {
    lista.push({
      id: actual.id,
      clave: actual.clave ?? null,
      razonSocial: actual.nombre,
      rfc: null,
    })
  }
  return opcionesDeClientes(lista)
}

/**
 * Nombre que se daría de alta como cliente provisional: el texto escrito, sin espacios a los extremos.
 * Null si está vacío o si ya hay un cliente con ese nombre (sin acentos, mayúsculas ni espacios de más).
 * @param {Array<{ razonSocial: string }>} opciones - opciones del diálogo.
 * @param {string|null} termino - texto de la búsqueda.
 * @returns {string|null}
 */
export const nombreParaAgregar = (opciones, termino) => {
  const texto = String(termino ?? '').trim()
  if (texto === '') return null
  const clave = claveDeCliente(texto)
  return opciones.some((o) => claveDeCliente(o.razonSocial) === clave) ? null : texto
}
