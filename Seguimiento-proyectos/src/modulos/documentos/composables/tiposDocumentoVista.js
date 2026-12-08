// Cómo se buscan los tipos de documento en el selector de la recepción.
//
// Usa la misma normalización que los clientes (sin mayúsculas ni acentos).

import { normalizarParaBuscar } from '../logica/normalizar.js'

/**
 * Filtra los tipos (`{ id, nombre, descripcion }`) por nombre o descripción.
 * Sin término, devuelve todos.
 */
export const filtrarTiposDocumento = (tipos, termino) => {
  const buscado = normalizarParaBuscar(termino ?? '')
  if (!buscado) return tipos
  return tipos.filter((t) =>
    normalizarParaBuscar(`${t.nombre} ${t.descripcion ?? ''}`).includes(buscado),
  )
}
