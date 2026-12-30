// Piezas comunes de los filtros de una lista (rebanadas 193 y 194). Sin Vue y sin Quasar.

export const TODOS = 'todos'

/** Pares `{ id, nombre }` sin repetir y en orden alfabético, como opciones de un selector. */
export const opcionesUnicas = (pares) =>
  [...new Map(pares.map(({ id, nombre }) => [Number(id), nombre]))]
    .map(([value, label]) => ({ value, label }))
    .sort((uno, otro) => uno.label.localeCompare(otro.label, 'es', { sensitivity: 'base' }))

/** Cuántos filtros están puestos. */
export const cuantosFiltros = (filtros) =>
  Object.values(filtros).filter((valor) => valor !== TODOS).length

/**
 * Quita los filtros cuya opción ya no existe (p. ej. el contador se quedó sin clientes al recargar).
 * Si no falta ninguna devuelve el mismo objeto, para que recargar no cuente como cambio de filtros.
 */
export const sinOpcionesPerdidas = (filtros, campos) => {
  const perdidos = campos.filter(
    ({ clave, opciones }) => !opciones.some(({ value }) => value === filtros[clave]),
  )
  if (perdidos.length === 0) return filtros
  return { ...filtros, ...Object.fromEntries(perdidos.map(({ clave }) => [clave, TODOS])) }
}
