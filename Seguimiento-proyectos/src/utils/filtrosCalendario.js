// Filtros de «Mi Calendario» (rebanada 185): qué tipos se ven, de qué cliente y cómo se recuerda.
// Sin Vue y sin Quasar.

/** Tipos que se pueden mostrar u ocultar, en el orden del menú. */
export const TIPOS_DE_CALENDARIO = [
  { valor: 'juntas', etiqueta: 'Juntas' },
  { valor: 'casos', etiqueta: 'Casos' },
  { valor: 'auditorias', etiqueta: 'Auditorías' },
  { valor: 'cumplimientos', etiqueta: 'Cumplimientos' },
  { valor: 'ausencias', etiqueta: 'Ausencias' },
]

const PREFIJO_CLAVE_OCULTOS = 'delgrow_calendario_tipos_ocultos_'
// Interruptor «Mostrar vencimientos», que había antes: quien lo apagó sigue sin verlos hasta que cambie sus filtros.
const PREFIJO_CLAVE_ANTERIOR = 'delgrow_juntas_vencimientos_'
const VENCIMIENTOS = ['casos', 'auditorias', 'cumplimientos']

const obtenerAlmacenLocal = () => {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

/**
 * Tipos que esa persona ocultó en este equipo. Sin preferencia, o si el almacenamiento falla, ninguno.
 * @param {number|string} usuarioId
 * @param {Object|null} [almacen] - almacén del equipo (inyectable en pruebas).
 * @returns {string[]}
 */
export const leerTiposOcultos = (usuarioId, almacen = obtenerAlmacenLocal()) => {
  try {
    const guardado = almacen?.getItem(`${PREFIJO_CLAVE_OCULTOS}${usuarioId}`) ?? null
    if (guardado === null) {
      const apagados = almacen?.getItem(`${PREFIJO_CLAVE_ANTERIOR}${usuarioId}`) === 'false'
      return apagados ? [...VENCIMIENTOS] : []
    }
    const ocultos = JSON.parse(guardado)
    if (!Array.isArray(ocultos)) return []
    return TIPOS_DE_CALENDARIO.map(({ valor }) => valor).filter((valor) => ocultos.includes(valor))
  } catch {
    return []
  }
}

/** Recuerda los tipos ocultos de esa persona. Si el almacenamiento está bloqueado no se interrumpe la interfaz. */
export const guardarTiposOcultos = (usuarioId, ocultos, almacen = obtenerAlmacenLocal()) => {
  try {
    almacen?.setItem(`${PREFIJO_CLAVE_OCULTOS}${usuarioId}`, JSON.stringify(ocultos))
  } catch {
    // La preferencia no es crítica: si no se puede guardar, vale mientras la pantalla siga abierta.
  }
}

const mismoNombre = (uno, otro) =>
  (uno ?? '').trim().localeCompare((otro ?? '').trim(), 'es', { sensitivity: 'accent' }) === 0

/**
 * Juntas, casos o auditorías de un cliente; sin cliente, todos. Se compara el id del catálogo y, solo en los
 * registros antiguos que no lo tienen, el nombre.
 * @param {Array<Object>} registros
 * @param {{ id: number, nombre: string }|null} cliente
 */
export const soloDelCliente = (registros, cliente) => {
  if (!cliente) return registros
  return registros.filter((registro) => {
    const id = registro.cliente_id ?? registro.clienteId ?? null
    return id === null ? mismoNombre(registro.cliente, cliente.nombre) : id === cliente.id
  })
}

/** Cumplimientos en los que el cliente tiene algo pendiente, con él como único cliente; sin cliente, todos. */
export const cumplimientosDelCliente = (grupos, cliente) => {
  if (!cliente) return grupos
  return grupos.flatMap((grupo) => {
    const clientes = grupo.clientes.filter(({ id }) => id === cliente.id)
    return clientes.length > 0 ? [{ ...grupo, clientes }] : []
  })
}

/**
 * Aviso sobre el calendario cuando lo que se ve puede engañar: sin juntas, o de un solo cliente.
 * @param {{ juntasOcultas: boolean, cliente: { nombre: string }|null, vacio?: boolean }} filtros - `vacio`: ese
 *   cliente no tiene nada en el periodo.
 * @returns {string} Vacío si no hace falta avisar.
 */
export const textoDeFiltros = ({ juntasOcultas, cliente, vacio = false }) =>
  [
    cliente ? `Solo ves lo de «${cliente.nombre}».` : '',
    cliente && vacio ? 'No tiene nada en este periodo.' : '',
    juntasOcultas ? 'Las juntas están ocultas: un día vacío puede no estar libre.' : '',
  ]
    .filter(Boolean)
    .join(' ')
