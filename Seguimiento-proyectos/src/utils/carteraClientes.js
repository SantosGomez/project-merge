// Clave de agrupación: sin acentos, en minúsculas y con un solo espacio entre palabras.
export const claveDeCliente = (texto) =>
  String(texto ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()

/**
 * Cartera de clientes de un usuario, derivada de sus propios casos (no hay catálogo aparte).
 * @param {Array<Object>} casos - casos del store (`cliente`, `estado`, `contador_id`).
 * @param {number|string} usuarioId - usuario dueño de los casos.
 * @returns {Array<{ clave: string, nombre: string, abiertos: number, finalizados: number, total: number, importante: boolean }>}
 */
export const carteraDeClientes = (casos, usuarioId) => {
  const grupos = new Map()

  for (const caso of casos ?? []) {
    if (Number(caso.contador_id) !== Number(usuarioId)) continue
    const clave = claveDeCliente(caso.cliente)
    const grupo = grupos.get(clave) ?? {
      clave,
      nombre: '',
      abiertos: 0,
      finalizados: 0,
      total: 0,
      importante: false,
      reciente: '',
    }
    grupo.total += 1
    if (caso.estado === 'finalizado') grupo.finalizados += 1
    else {
      grupo.abiertos += 1
      if (caso.importante) grupo.importante = true
    }
    const creado = String(caso.creado_en ?? '')
    if (grupo.nombre === '' || creado > grupo.reciente) {
      grupo.nombre = String(caso.cliente).trim()
      grupo.reciente = creado
    }
    grupos.set(clave, grupo)
  }

  return [...grupos.values()]
    .sort((a, b) => b.abiertos - a.abiertos || a.nombre.localeCompare(b.nombre, 'es'))
    .map(({ clave, nombre, abiertos, finalizados, total, importante }) => ({
      clave,
      nombre,
      abiertos,
      finalizados,
      total,
      importante,
    }))
}

/**
 * Combina la cartera real del catálogo (`GET /clientes/mi-cartera`) con las cifras aproximadas
 * de casos propios por coincidencia de nombre normalizado. Los casos cuyo texto no coincide con
 * ningún cliente de la cartera no se incluyen.
 * @param {Array<{ id: number, clave: string|null, nombre: string, activo: boolean }>} clientesCatalogo
 * @param {Array<Object>} casos
 * @param {number|string} usuarioId
 * @returns {Array<{ id: number, clave: string|null, nombre: string, activo: boolean, abiertos: number, finalizados: number, total: number, importante: boolean }>}
 */
export const combinarCarteraConCasos = (clientesCatalogo, casos, usuarioId) => {
  const cifrasPorNombre = new Map()
  for (const caso of casos ?? []) {
    if (Number(caso.contador_id) !== Number(usuarioId)) continue
    const claveNombre = claveDeCliente(caso.cliente)
    if (!claveNombre) continue
    const grupo = cifrasPorNombre.get(claveNombre) ?? {
      abiertos: 0,
      finalizados: 0,
      total: 0,
      importante: false,
    }
    grupo.total += 1
    if (caso.estado === 'finalizado') grupo.finalizados += 1
    else {
      grupo.abiertos += 1
      if (caso.importante) grupo.importante = true
    }
    cifrasPorNombre.set(claveNombre, grupo)
  }

  return (clientesCatalogo ?? [])
    .map((cliente) => {
      const cifras = cifrasPorNombre.get(claveDeCliente(cliente.nombre)) ?? {
        abiertos: 0,
        finalizados: 0,
        total: 0,
        importante: false,
      }
      return {
        id: cliente.id,
        clave: cliente.clave ?? null,
        nombre: cliente.nombre,
        activo: Boolean(cliente.activo),
        abiertos: cifras.abiertos,
        finalizados: cifras.finalizados,
        total: cifras.total,
        importante: cifras.importante,
      }
    })
    .sort(
      (a, b) =>
        Number(b.activo) - Number(a.activo) ||
        b.abiertos - a.abiertos ||
        a.nombre.localeCompare(b.nombre, 'es'),
    )
}

/**
 * Filtra clientes por nombre (sin acentos ni mayúsculas).
 * @param {Array<{ nombre: string }>} clientes
 * @param {string} texto
 * @returns {Array<Object>}
 */
export const filtrarClientes = (clientes, texto) => {
  const buscado = claveDeCliente(texto)
  return clientes.filter((cliente) => claveDeCliente(cliente.nombre).includes(buscado))
}

/**
 * Texto a enviar al catálogo: vacío (primeros clientes) o con al menos 2 caracteres. Devuelve null
 * con 1 solo carácter (no se consulta) y trata null como vacío (la «x» del buscador de Quasar).
 */
export const textoDeBusqueda = (valor) => {
  const texto = String(valor ?? '').trim()
  return texto.length === 1 ? null : texto
}
