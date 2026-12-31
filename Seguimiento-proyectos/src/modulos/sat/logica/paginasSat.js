// Páginas de la lista de clientes de «Monitoreo SAT» en celular: ahí cada cliente es una tarjeta alta.

export const CLIENTES_POR_PAGINA_CELULAR = 10

/** Clientes de una página, con el total de páginas y el texto del conteo. Una página que ya no existe cae en la última. */
export const paginaDe = (filas, pedida, porPagina = CLIENTES_POR_PAGINA_CELULAR) => {
  const total = Math.max(Math.ceil(filas.length / porPagina), 1)
  const pagina = Math.min(Math.max(pedida, 1), total)
  const desde = (pagina - 1) * porPagina
  const visibles = filas.slice(desde, desde + porPagina)
  const texto = visibles.length
    ? `Mostrando ${desde + 1}–${desde + visibles.length} de ${filas.length}`
    : ''
  return { pagina, total, filas: visibles, texto }
}
