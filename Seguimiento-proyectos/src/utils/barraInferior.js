/** Cuántas pantallas caben en la barra inferior del celular; la quinta casilla es «Más». */
export const MAX_OPCIONES_BARRA = 4

// Nombres que no caben en una casilla de la barra (unos 64 px): se usa uno más corto, sin perder el sentido.
const ETIQUETAS_CORTAS = { 'doc-direccionamiento': 'Direccionar' }

/** Texto de la casilla de una opción en la barra inferior. */
export const etiquetaDeBarra = (opcion) => ETIQUETAS_CORTAS[opcion.clave] ?? opcion.nombre

/**
 * Reparte las opciones del menú entre la barra inferior y «Más» (que abre el menú lateral).
 * @param {Array<{ activa?: boolean }>|undefined} opciones - opciones del módulo, en orden de importancia.
 * @param {number} [max] - cuántas se ven en la barra.
 * @returns {{ visibles: Array, resto: Array, masActivo: boolean }}
 *   `masActivo` es verdadero si la pantalla actual está entre las que no caben.
 */
export const dividirOpcionesDeBarra = (opciones, max = MAX_OPCIONES_BARRA) => {
  const lista = opciones ?? []
  const resto = lista.slice(max)
  return {
    visibles: lista.slice(0, max),
    resto,
    masActivo: resto.some((opcion) => opcion.activa),
  }
}
