// Vencimientos de casos, auditorías y cumplimientos en el calendario de juntas (rebanadas 25, 26, 178 y 179): qué se marca,
// cómo se nombra, a dónde lleva y cómo se recuerda el interruptor «Mostrar vencimientos».
// Sin Vue y sin Quasar. La fecha de vencimiento es una DATE AAAA-MM-DD: se compara como texto y
// nunca se le pasa a `Date`, porque se leería como UTC y se desplazaría un día.

import { PRIORITY_LABELS } from './constants.js'
import { parsearFechaISO, textoDiaDelMes } from './juntas.js'

const ROLES_CON_VENCIMIENTOS = ['administrador', 'contador', 'auxiliar']

const PREFIJO_CLAVE_MOSTRAR = 'delgrow_juntas_vencimientos_'
const PREFIJO_CLAVE_JUNTAR = 'delgrow_juntas_juntar_declaracion_'
const PREFIJO_CLAVE_AVISO = 'delgrow_juntas_aviso_sin_juntas_oculto_'

/** Solo administrador, contador y auxiliar ven los vencimientos; la recepcionista no. */
export const puedeVerVencimientos = (rol) => ROLES_CON_VENCIMIENTOS.includes(rol)

/**
 * Casos que se marcan en el calendario: los que no están finalizados y tienen una fecha de
 * vencimiento real.
 * @param {Array<Object>|undefined} casos - casos traducidos (`GET /casos/mis-casos` o
 *   `GET /contadores/casos-importantes`).
 * @returns {Array<{ clave: string, casoId: number, cliente: string, prioridad: string, importante: boolean, vence: string }>}
 */
export const vencimientosDeCasos = (casos) =>
  (casos ?? []).flatMap((caso) => {
    const vence =
      typeof caso.fecha_vencimiento === 'string' ? caso.fecha_vencimiento.slice(0, 10) : ''
    if (caso.estado === 'finalizado' || !parsearFechaISO(vence)) return []
    return [
      {
        clave: `vence-${caso.id}`,
        tipo: 'caso',
        casoId: caso.id,
        cliente: caso.cliente,
        prioridad: caso.prioridad,
        importante: Boolean(caso.importante),
        vence,
      },
    ]
  })

const FORMA_FECHA_FORMULARIO = /^(\d{2})-(\d{2})-(\d{4})$/

/**
 * Auditorías que se marcan en el calendario: las que no están «Completado» y tienen una fecha de
 * vencimiento real. La fecha llega como DD-MM-AAAA (así la traduce `auditoriaService`) y se reacomoda
 * como texto a AAAA-MM-DD, sin pasar por `Date`.
 * @param {Array<Object>|undefined} auditorias - auditorías de `listarAuditorias()`.
 * @returns {Array<{ clave: string, tipo: string, auditoriaId: number, cliente: string, vence: string }>}
 */
export const vencimientosDeAuditorias = (auditorias) =>
  (auditorias ?? []).flatMap((auditoria) => {
    const partes = FORMA_FECHA_FORMULARIO.exec(auditoria.fechaVencimiento ?? '')
    const vence = partes ? `${partes[3]}-${partes[2]}-${partes[1]}` : ''
    if (auditoria.estado === 'Completado' || !parsearFechaISO(vence)) return []
    return [
      {
        clave: `vence-auditoria-${auditoria.id}`,
        tipo: 'auditoria',
        auditoriaId: auditoria.id,
        cliente: auditoria.cliente,
        vence,
      },
    ]
  })

// Un grupo por impuesto: solo cambia la declaración, porque en lo demás cada cliente debe esa misma obligación.
const separarPorObligacion = (grupo) => {
  const nombres = [...new Set(grupo.clientes.flatMap(({ obligaciones }) => obligaciones))]
  return nombres.map((obligacion) => ({
    ...grupo,
    obligacion,
    clientes: grupo.clientes
      .filter(({ obligaciones }) => obligaciones.includes(obligacion))
      .map((cliente) => ({ ...cliente, obligaciones: [obligacion] })),
  }))
}

/**
 * Cumplimientos sin terminar que se marcan en el calendario, ya agrupados por el servidor: uno por obligación, día y mes.
 * ISR, IVA y retenciones llegan juntos como «Declaración mensual»; con `juntar: false` sale cada uno por separado.
 * Es `vencido` si su día ya pasó, como en el tablero de «Cumplimientos»; el de hoy todavía no.
 * @param {Array<Object>|undefined} grupos - respuesta de `GET /cumplimientos/calendario`.
 * @param {{ juntar?: boolean, hoy?: string }} [opciones] - `hoy` en AAAA-MM-DD.
 * @returns {Array<{ clave: string, tipo: string, obligacion: string, clientes: Array<{ id: number, nombre: string, rfc: string|null, obligaciones: string[] }>, periodo: string, vence: string, vencido: boolean }>}
 */
export const vencimientosDeCumplimientos = (grupos, { juntar = true, hoy = '' } = {}) =>
  (grupos ?? [])
    .flatMap((grupo) => (juntar ? [grupo] : separarPorObligacion(grupo)))
    .map(({ fecha, periodo, obligacion, clientes }) => ({
      clave: `vence-cumplimiento-${obligacion}-${periodo}-${fecha}`,
      tipo: 'cumplimiento',
      obligacion,
      clientes,
      periodo,
      vence: fecha,
      vencido: fecha < hoy,
    }))

const esAuditoria = (vencimiento) => vencimiento.tipo === 'auditoria'
const esCumplimiento = (vencimiento) => vencimiento.tipo === 'cumplimiento'

/** Variante de color de la etiqueta: la prioridad del caso, «auditoria» o «cumplimiento». */
export const claseDeVencimiento = (vencimiento) =>
  esAuditoria(vencimiento) || esCumplimiento(vencimiento) ? vencimiento.tipo : vencimiento.prioridad

const ICONOS = { auditoria: 'fact_check', cumplimiento: 'receipt_long' }

/** Icono del vencimiento: `flag` para un caso, `fact_check` para una auditoría y `receipt_long` para un cumplimiento. */
export const iconoDeVencimiento = (vencimiento) => ICONOS[vencimiento.tipo] ?? 'flag'

// Un cumplimiento de varios clientes no tiene nombre de cliente: se ordena por su obligación.
const nombreParaOrdenar = (vencimiento) =>
  esCumplimiento(vencimiento) ? vencimiento.obligacion : vencimiento.cliente

/** Lo que vence ese día, por nombre del cliente (u obligación). */
export const vencimientosDelDia = (vencimientos, iso) =>
  vencimientos
    .filter((vencimiento) => vencimiento.vence === iso)
    .sort((a, b) =>
      nombreParaOrdenar(a).localeCompare(nombreParaOrdenar(b), 'es', { sensitivity: 'base' }),
    )

/**
 * Texto visible de la etiqueta: «Caso: {cliente}» en un caso, «Auditoría: {cliente}» en una auditoría y la
 * obligación en un cumplimiento (sus clientes van en `marcasDeVencimiento`).
 */
export const textoDeVencimiento = (vencimiento) => {
  if (esCumplimiento(vencimiento)) return vencimiento.obligacion
  return `${esAuditoria(vencimiento) ? 'Auditoría' : 'Caso'}: ${vencimiento.cliente}`
}

const etiquetaDePrioridad = (prioridad) => PRIORITY_LABELS[prioridad] ?? prioridad

// «12 clientes» o, si es uno solo, su nombre.
const clientesDeCumplimiento = ({ clientes }) =>
  clientes.length === 1 ? clientes[0].nombre : `${clientes.length} clientes`

// Nombre corto de los impuestos de la declaración, en el orden en que se muestran.
const IMPUESTOS_DE_LA_DECLARACION = {
  'Pago provisional de ISR': 'ISR',
  'IVA mensual': 'IVA',
  'Retenciones de ISR/IVA enteradas': 'Retenciones',
}

/**
 * Impuestos de la declaración para un cliente: los que falta presentar a alguno de la lista, siempre en el mismo orden,
 * y si le faltan a él. Así cada impuesto queda en la misma columna en todas las filas. Vacío si el título ya lo dice.
 * @returns {Array<{ nombre: string, falta: boolean }>}
 */
export const impuestosDeCliente = ({ obligacion, clientes }, { obligaciones }) => {
  const pendientes = new Set(clientes.flatMap((cliente) => cliente.obligaciones))
  const enOrden = new Set([...Object.keys(IMPUESTOS_DE_LA_DECLARACION), ...pendientes])
  return [...enOrden]
    .filter((nombre) => pendientes.has(nombre) && nombre !== obligacion)
    .map((nombre) => ({
      nombre: IMPUESTOS_DE_LA_DECLARACION[nombre] ?? nombre,
      falta: obligaciones.includes(nombre),
    }))
}

/** Textos bajo la etiqueta: prioridad e «Importante» de un caso; «Vencido» y los clientes de un cumplimiento. */
export const marcasDeVencimiento = (vencimiento) => {
  if (esAuditoria(vencimiento)) return []
  if (esCumplimiento(vencimiento)) {
    return [...(vencimiento.vencido ? ['Vencido'] : []), clientesDeCumplimiento(vencimiento)]
  }
  return [
    etiquetaDePrioridad(vencimiento.prioridad),
    ...(vencimiento.importante ? ['Importante'] : []),
  ]
}

/** Nombre accesible de la etiqueta: el día, el cliente, la prioridad y a dónde lleva al activarla. */
export const nombreAccesibleDeVencimiento = (vencimiento, rol) => {
  if (esCumplimiento(vencimiento)) {
    return `${vencimiento.vencido ? 'Venció' : 'Vence'} el ${textoDiaDelMes(vencimiento.vence)}: ${vencimiento.obligacion} de ${clientesDeCumplimiento(vencimiento)}. Abre la lista de clientes.`
  }
  if (esAuditoria(vencimiento)) {
    return `Vence el ${textoDiaDelMes(vencimiento.vence)}: auditoría de ${vencimiento.cliente}. Abre la ficha de la auditoría.`
  }
  const destino =
    rol === 'administrador' ? 'Abre ese día en tu resumen.' : 'Abre el caso en «Mis casos».'
  const importante = vencimiento.importante ? ', importante' : ''
  return `Vence el ${textoDiaDelMes(vencimiento.vence)}: ${vencimiento.cliente}, prioridad ${etiquetaDePrioridad(vencimiento.prioridad)}${importante}. ${destino}`
}

/**
 * Ruta a la que lleva el clic: «Mis casos» con `?casoId=` para contador y auxiliar; el resumen del
 * administrador con `?dia=AAAA-MM-DD`; «Cumplimientos» en su periodo para un cumplimiento (desde su lista de clientes). null si el rol no ve vencimientos.
 */
export const destinoDeVencimiento = (vencimiento, rol) => {
  if (esCumplimiento(vencimiento)) {
    return {
      name: 'cumplimientos',
      query: { periodo: vencimiento.periodo, orden: 'fecha_limite' },
    }
  }
  if (esAuditoria(vencimiento)) {
    return { name: 'auditoria-ficha', params: { id: String(vencimiento.auditoriaId) } }
  }
  if (rol === 'contador' || rol === 'auxiliar') {
    return { name: 'contador-casos', query: { casoId: String(vencimiento.casoId) } }
  }
  if (rol === 'administrador') {
    return { name: 'admin-dashboard', query: { dia: vencimiento.vence } }
  }
  return null
}

/**
 * localStorage del equipo, o null si el navegador lo bloquea o no existe (Node).
 * @returns {Object|null}
 */
const obtenerAlmacenLocal = () => {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

/**
 * Indica si el interruptor «Mostrar vencimientos de casos» está encendido para esa persona.
 * Sin preferencia guardada, o si el almacenamiento falla, queda encendido.
 * @param {number|string} usuarioId
 * @param {Object|null} [almacen] - almacén del equipo (inyectable en pruebas).
 * @returns {boolean}
 */
export const leerMostrarVencimientos = (usuarioId, almacen = obtenerAlmacenLocal()) => {
  try {
    return almacen?.getItem(`${PREFIJO_CLAVE_MOSTRAR}${usuarioId}`) !== 'false'
  } catch {
    return true
  }
}

/**
 * Guarda el interruptor de esa persona. Si el almacenamiento está bloqueado no se interrumpe la interfaz.
 * @param {number|string} usuarioId
 * @param {boolean} mostrar
 * @param {Object|null} [almacen] - almacén del equipo (inyectable en pruebas).
 */
export const guardarMostrarVencimientos = (usuarioId, mostrar, almacen = obtenerAlmacenLocal()) => {
  try {
    almacen?.setItem(`${PREFIJO_CLAVE_MOSTRAR}${usuarioId}`, String(mostrar))
  } catch {
    // La preferencia no es crítica: si no se puede guardar, el interruptor sigue encendido.
  }
}

/**
 * Indica si esa persona eligió ver ISR, IVA y retenciones juntos. Sin preferencia guardada, o si el almacenamiento
 * falla, queda apagado.
 * @param {number|string} usuarioId
 * @param {Object|null} [almacen] - almacén del equipo (inyectable en pruebas).
 * @returns {boolean}
 */
export const leerJuntarDeclaracion = (usuarioId, almacen = obtenerAlmacenLocal()) => {
  try {
    return almacen?.getItem(`${PREFIJO_CLAVE_JUNTAR}${usuarioId}`) === 'true'
  } catch {
    return false
  }
}

/**
 * Guarda esa preferencia. Si el almacenamiento está bloqueado no se interrumpe la interfaz.
 * @param {number|string} usuarioId
 * @param {boolean} juntar
 * @param {Object|null} [almacen] - almacén del equipo (inyectable en pruebas).
 */
export const guardarJuntarDeclaracion = (usuarioId, juntar, almacen = obtenerAlmacenLocal()) => {
  try {
    almacen?.setItem(`${PREFIJO_CLAVE_JUNTAR}${usuarioId}`, String(juntar))
  } catch {
    // La preferencia no es crítica: si no se puede guardar, vale mientras la pantalla siga abierta.
  }
}

/**
 * Indica si esa persona ya quitó el aviso «No tienes juntas en este periodo» en este equipo.
 * @param {number|string} usuarioId
 * @param {Object|null} [almacen] - almacén del equipo (inyectable en pruebas).
 * @returns {boolean}
 */
export const leerAvisoSinJuntasOculto = (usuarioId, almacen = obtenerAlmacenLocal()) => {
  try {
    return almacen?.getItem(`${PREFIJO_CLAVE_AVISO}${usuarioId}`) === 'true'
  } catch {
    return false
  }
}

/**
 * Recuerda que esa persona quitó el aviso. Si el almacenamiento está bloqueado no se interrumpe la interfaz.
 * @param {number|string} usuarioId
 * @param {Object|null} [almacen] - almacén del equipo (inyectable en pruebas).
 */
export const guardarAvisoSinJuntasOculto = (usuarioId, almacen = obtenerAlmacenLocal()) => {
  try {
    almacen?.setItem(`${PREFIJO_CLAVE_AVISO}${usuarioId}`, 'true')
  } catch {
    // La preferencia no es crítica: si no se puede guardar, vale mientras la pantalla siga abierta.
  }
}
