// Acuses de un folio (103): se separan de los adjuntos para mostrarlos en su propio bloque.

/** Nombre visible de cada tipo de acuse (el que marca el backend en `tipoAcuse`). */
export const ETIQUETA_ACUSE = {
  recepcion: 'Acuse de recepción',
  interno: 'Acuse interno de entrega al contador',
  entrega_cliente: 'Acuse de entrega al cliente',
}

// Orden del trámite: primero se recibe, luego se entrega al contador y al final al cliente.
const ORDEN_ACUSE = ['recepcion', 'interno', 'entrega_cliente']

/**
 * Parte los archivos de un folio en acuses (ordenados por trámite y con `etiqueta`) y adjuntos.
 * Un tipo que no se conoce se queda entre los adjuntos.
 * @param {Array<{tipoAcuse?: string|null}>} [archivos]
 * @returns {{ acuses: Array<object>, adjuntos: Array<object> }}
 */
export function separarAcuses(archivos = []) {
  const lista = Array.isArray(archivos) ? archivos : []
  const esAcuse = (a) => ORDEN_ACUSE.includes(a.tipoAcuse)
  const acuses = lista
    .filter(esAcuse)
    .map((a) => ({ ...a, etiqueta: ETIQUETA_ACUSE[a.tipoAcuse] }))
    .sort((a, b) => ORDEN_ACUSE.indexOf(a.tipoAcuse) - ORDEN_ACUSE.indexOf(b.tipoAcuse))
  return { acuses, adjuntos: lista.filter((a) => !esAcuse(a)) }
}
