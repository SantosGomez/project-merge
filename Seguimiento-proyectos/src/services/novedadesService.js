// Última versión de «Novedades» que la persona ya vio (GET/PUT /auth/novedades-vistas).
// Si falla, rechaza con el error normalizado de api.js; quien llama decide si lo ignora.

import { api } from './api.js'

/**
 * @returns {Promise<{ version: string|null }>} Última versión vista, o null si ninguna.
 */
export const obtenerVersionVista = async () => {
  const { data } = await api.get('/auth/novedades-vistas')
  return data
}

/**
 * @param {string} version - Versión que acaba de ver ('2.1.0').
 * @returns {Promise<{ version: string }>}
 */
export const marcarVersionVista = async (version) => {
  const { data } = await api.put('/auth/novedades-vistas', { version })
  return data
}
