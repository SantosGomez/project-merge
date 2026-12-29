// Semáforo y ayudas de captura del tablero de cumplimientos (rebanada 104b). Funciones puras, sin Vue.
// El semáforo no se guarda: se calcula con la fecha local de hoy. Nunca se usa `new Date('AAAA-MM-DD')`
// (se leería como UTC y desplazaría el día).

import { fechaADominioBackend, fechaParaFormulario } from './fechasCaso.js'

/** Estados guardados y su etiqueta visible. */
export const ESTADOS_CUMPLIMIENTO = Object.freeze([
  { value: 'pendiente', label: 'Pendiente' },
  { value: 'en_proceso', label: 'En proceso' },
  { value: 'presentado', label: 'Presentado' },
  { value: 'pagado', label: 'Pagado' },
  { value: 'no_aplica', label: 'No aplica' },
])

const ESTADOS_CUMPLIDOS = ['presentado', 'pagado']
const DIAS_PARA_VENCER_PRONTO = 3
const MAX_OBSERVACIONES = 1000

/**
 * @param {string} estado - valor guardado.
 * @returns {string} etiqueta visible; un estado desconocido cuenta como «Pendiente».
 */
export const etiquetaEstadoCumplimiento = (estado) =>
  ESTADOS_CUMPLIMIENTO.find((e) => e.value === estado)?.label ?? 'Pendiente'

/** @returns {boolean} true si el estado cuenta como cumplido (presentado o pagado). */
export const estaCumplido = (estado) => ESTADOS_CUMPLIDOS.includes(estado)

const relleno = (numero) => String(numero).padStart(2, '0')

/** Fecha local de hoy como AAAA-MM-DD. */
const hoyISO = (hoy) =>
  `${hoy.getFullYear()}-${relleno(hoy.getMonth() + 1)}-${relleno(hoy.getDate())}`

/** Días enteros entre dos fechas AAAA-MM-DD (positivo si `destino` es posterior), sin zonas horarias. */
const diasEntre = (origen, destino) => {
  const [a1, m1, d1] = origen.split('-').map(Number)
  const [a2, m2, d2] = destino.split('-').map(Number)
  return Math.round((Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 86400000)
}

/**
 * Semáforo de una obligación en un mes.
 * @param {{ estado: string, fecha_limite: string|null }} celda - `fecha_limite` en AAAA-MM-DD.
 * @param {Date} [hoy] - fecha local de hoy.
 * @returns {{ clave: 'vencido'|'vence-pronto'|'en-tiempo'|'cumplido'|'neutro'|'sin-fecha', etiqueta: string, dias: number|null }}
 *   `dias` son los días que faltan (negativo si ya pasó); null si no hay fecha límite que cuente.
 */
export const semaforoDeCumplimiento = (celda, hoy = new Date()) => {
  if (estaCumplido(celda.estado)) return { clave: 'cumplido', etiqueta: 'Cumplido', dias: null }
  if (celda.estado === 'no_aplica') return { clave: 'neutro', etiqueta: 'No aplica', dias: null }
  if (!celda.fecha_limite) return { clave: 'sin-fecha', etiqueta: 'Sin fecha', dias: null }
  const dias = diasEntre(hoyISO(hoy), celda.fecha_limite)
  if (dias < 0) return { clave: 'vencido', etiqueta: 'Vencido', dias }
  if (dias <= DIAS_PARA_VENCER_PRONTO)
    return { clave: 'vence-pronto', etiqueta: 'Vence pronto', dias }
  return { clave: 'en-tiempo', etiqueta: 'En tiempo', dias }
}

/**
 * Tarjetas de cifras del administrador (104c), en orden. `filtra` marca las que al pulsarse filtran la lista;
 * `clave` es el valor de `semaforo` que entiende la API o, si no filtra, un nombre propio de la tarjeta.
 * @param {{ vencidos: number, porVencer: number, sinFecha: number, pendientes: number, cumplidos: number }|null|undefined} totales
 * @returns {Array<{ clave: string, titulo: string, valor: number, detalle: string, icono: string, filtra: boolean }>}
 */
export const tarjetasDeTotales = (totales) => {
  if (!totales) return []
  return [
    {
      clave: 'vencido',
      titulo: 'Vencidos',
      valor: totales.vencidos,
      detalle: 'Obligaciones con la fecha límite pasada y sin cumplir.',
      icono: 'error',
      filtra: true,
    },
    {
      clave: 'vence-pronto',
      titulo: 'Vencen pronto',
      valor: totales.porVencer,
      detalle: 'Su fecha límite es hoy o en los próximos 3 días.',
      icono: 'schedule',
      filtra: true,
    },
    {
      clave: 'sin-fecha',
      titulo: 'Sin fecha',
      valor: totales.sinFecha,
      detalle: 'Faltan por cumplir y aún no tienen fecha límite.',
      icono: 'event_busy',
      filtra: false,
    },
    {
      clave: 'pendiente',
      titulo: 'Pendientes',
      valor: totales.pendientes,
      detalle: 'Todo lo que falta por cumplir, incluidas las vencidas.',
      icono: 'pending_actions',
      filtra: false,
    },
    {
      clave: 'cumplido',
      titulo: 'Cumplidos',
      valor: totales.cumplidos,
      detalle: 'Obligaciones presentadas o pagadas.',
      icono: 'task_alt',
      filtra: false,
    },
  ]
}

/**
 * Aviso de obligaciones vencidas o por vencer (118; con mes anterior y despacho en la 119).
 * @param {{ vencidos: number, porVencer: number }|null|undefined} totales - los del mes actual (API).
 * @param {{ vencidos: number }|null|undefined} [anterior] - los del mes anterior; solo cuentan sus vencidas.
 * @param {{ despacho?: boolean }} [opciones] - `despacho` habla de todo el despacho («Hay») y no de quien lo lee («Tienes»).
 * @returns {{
 *   tono: 'vencido'|'vence-pronto',
 *   semaforo: 'vencido'|'vence-pronto',
 *   texto: string,
 *   enlaces: Array<{ etiqueta: string, semaforo: 'vencido'|'vence-pronto', desplazamiento: 0|-1 }>,
 * }|null} `enlaces` abren «Cumplimientos» filtrado (`desplazamiento` en meses respecto al actual); null si no hay nada.
 */
export const avisoDeCumplimientos = (totales, anterior = null, { despacho = false } = {}) => {
  const vencidos = totales?.vencidos ?? 0
  const porVencer = totales?.porVencer ?? 0
  const vencidosAntes = anterior?.vencidos ?? 0
  const quien = despacho ? 'Hay' : 'Tienes'
  const obligaciones = (cantidad) =>
    cantidad === 1 ? '1 obligación fiscal' : `${cantidad} obligaciones fiscales`
  const pronto =
    porVencer > 0
      ? ` Además, ${porVencer} ${porVencer === 1 ? 'vence' : 'vencen'} hoy o en los próximos ${DIAS_PARA_VENCER_PRONTO} días.`
      : ''
  if (vencidos > 0 || vencidosAntes > 0) {
    const conteo = vencidos > 0 ? vencidos : vencidosAntes
    const vencidas = conteo === 1 ? 'vencida' : 'vencidas'
    let base
    if (vencidos > 0 && vencidosAntes > 0) {
      base = `${quien} ${obligaciones(vencidos)} ${vencidas} este mes y ${vencidosAntes} del mes anterior.`
    } else if (vencidos > 0) {
      base = `${quien} ${obligaciones(vencidos)} ${vencidas} este mes.`
    } else {
      base = `${quien} ${obligaciones(vencidosAntes)} ${vencidas} del mes anterior.`
    }
    const enlaces = []
    if (vencidos > 0) {
      enlaces.push({
        etiqueta: vencidosAntes > 0 ? 'Ver este mes' : 'Ver cumplimientos',
        semaforo: 'vencido',
        desplazamiento: 0,
      })
    }
    if (vencidosAntes > 0) {
      enlaces.push({ etiqueta: 'Ver mes anterior', semaforo: 'vencido', desplazamiento: -1 })
    }
    return { tono: 'vencido', semaforo: 'vencido', texto: base + pronto, enlaces }
  }
  if (porVencer > 0) {
    return {
      tono: 'vence-pronto',
      semaforo: 'vence-pronto',
      texto: `${quien} ${obligaciones(porVencer)} que ${porVencer === 1 ? 'vence' : 'vencen'} hoy o en los próximos ${DIAS_PARA_VENCER_PRONTO} días.`,
      enlaces: [{ etiqueta: 'Ver cumplimientos', semaforo: 'vence-pronto', desplazamiento: 0 }],
    }
  }
  return null
}

/**
 * Mes anterior o siguiente.
 * @param {string} periodo - AAAA-MM.
 * @param {number} meses - desplazamiento (negativo para retroceder).
 * @returns {string} AAAA-MM.
 */
export const desplazarPeriodo = (periodo, meses) => {
  const [anio, mes] = periodo.split('-').map(Number)
  const indice = anio * 12 + (mes - 1) + meses
  const anioNuevo = Math.floor(indice / 12)
  // El backend solo acepta años de 4 dígitos: al llegar al límite el periodo no se mueve más.
  if (anioNuevo < 1000 || anioNuevo > 9999) return periodo
  return `${Math.floor(indice / 12)}-${relleno((indice % 12) + 1)}`
}

/**
 * Mes que se trabaja hoy (rebanada 146): el anterior, porque lo de noviembre se entrega en diciembre.
 * @param {Date} [hoy] - fecha local de hoy.
 * @returns {string} AAAA-MM.
 */
export const mesDeTrabajo = (hoy = new Date()) => desplazarPeriodo(hoyISO(hoy).slice(0, 7), -1)

/**
 * Agrupa el catálogo por sección (rebanada 146), en el orden en que llega de la API.
 * @param {Array<{ id: number, nombre: string, seccion: string }>} obligaciones
 * @returns {Array<{ nombre: string, obligaciones: Array<Object> }>}
 */
export const agruparPorSeccion = (obligaciones) => {
  const secciones = new Map()
  for (const obligacion of obligaciones) {
    const nombre = obligacion.seccion ?? 'Otros'
    if (!secciones.has(nombre)) secciones.set(nombre, [])
    secciones.get(nombre).push(obligacion)
  }
  return [...secciones].map(([nombre, lista]) => ({ nombre, obligaciones: lista }))
}

const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
]

/**
 * Obligaciones que existen en un periodo (rebanada 148): una anual solo en el que se entrega en su mes, que es el
 * siguiente al periodo, y solo dentro de su vigencia (`desde` y `hasta`, rebanada 187). Misma regla que el backend.
 * @param {Array<{ mes_entrega?: number|null, desde?: string|null, hasta?: string|null }>} obligaciones
 * @param {string} periodo - AAAA-MM.
 */
export const obligacionesDelMes = (obligaciones, periodo) => {
  const mesDeEntrega = (Number(periodo.slice(5, 7)) % 12) + 1
  return obligaciones.filter(
    (o) =>
      (!o.mes_entrega || o.mes_entrega === mesDeEntrega) &&
      (!o.desde || periodo >= o.desde) &&
      (!o.hasta || periodo <= o.hasta),
  )
}

/** @returns {string} Aviso bajo una obligación anual; vacío si es de cada mes. */
export const textoDeEntregaAnual = (mesEntrega) =>
  mesEntrega ? `Una vez al año: se entrega en ${MESES[mesEntrega - 1]}` : ''

/** «diciembre de 2026» a partir de un AAAA-MM. */
const mesYAnio = (periodo) => `${MESES[Number(periodo.slice(5, 7)) - 1]} de ${periodo.slice(0, 4)}`

/**
 * Aviso bajo una obligación con vigencia (rebanada 187); vacío si existe siempre.
 * @param {{ desde?: string|null, hasta?: string|null }} obligacion
 */
export const textoDeVigencia = ({ desde, hasta }) => {
  if (desde) return `Desde ${mesYAnio(desde)}`
  return hasta ? `Hasta ${mesYAnio(hasta)}` : ''
}

/** Lo que va en lugar del id de una persona para los clientes que no lleva ningún contador ni auxiliar (154). */
export const SIN_ASIGNAR = 'sin-asignar'

/**
 * Personas del despacho en dos grupos (rebanada 147): primero los auxiliares, que son a quienes más se da seguimiento.
 * En cada grupo, primero quien tiene más vencidos y luego más por vencer; los empates conservan su orden.
 * Un grupo sin vencidos pasa después del que sí tiene. Los clientes sin asignar, si hay, son un tercer grupo de una fila.
 * @param {Array<{ id: number, nombre: string, rol: string }>} personas - en el orden en que llegan de la API.
 * @param {{ clientes: number, vencidos: number }|null} [sinAsignar] - cifras de los clientes que no lleva nadie.
 * @returns {Array<{ nombre: string, personas: Array<Object> }>} sin los grupos vacíos.
 */
export const agruparPersonas = (personas, sinAsignar = null) => {
  const porUrgencia = [...personas].sort(
    (a, b) => b.vencidos - a.vencidos || b.porVencer - a.porVencer,
  )
  // La lista ya va por urgencia: basta ver si la primera persona de cada grupo tiene vencidos.
  const tieneVencidos = (grupo) => Number(grupo.personas[0].vencidos > 0)
  return [
    { nombre: 'Auxiliares', personas: porUrgencia.filter((p) => p.rol === 'auxiliar') },
    { nombre: 'Contadores', personas: porUrgencia.filter((p) => p.rol !== 'auxiliar') },
    {
      nombre: 'Sin asignar',
      personas:
        sinAsignar?.clientes > 0
          ? [{ ...sinAsignar, id: SIN_ASIGNAR, nombre: 'Clientes sin contador ni auxiliar' }]
          : [],
    },
  ]
    .filter((grupo) => grupo.personas.length > 0)
    .sort((a, b) => tieneVencidos(b) - tieneVencidos(a))
}

/**
 * Valores del formulario de captura a partir de una celda de la API (fechas como DD-MM-AAAA).
 * @param {{ estado: string, fecha_limite: string|null, fecha_cumplimiento: string|null, observaciones: string|null }} celda
 */
export const formularioDeCelda = (celda) => ({
  estado: celda.estado,
  fecha_limite: fechaParaFormulario(celda.fecha_limite),
  fecha_cumplimiento: fechaParaFormulario(celda.fecha_cumplimiento),
  observaciones: celda.observaciones ?? '',
})

/**
 * Cuerpo del PUT a partir del formulario: fechas en AAAA-MM-DD, vacío como null, y la fecha de cumplimiento
 * solo con un estado cumplido.
 */
export const datosDeCelda = (form) => ({
  estado: form.estado,
  fecha_limite: fechaADominioBackend(form.fecha_limite),
  fecha_cumplimiento: estaCumplido(form.estado)
    ? fechaADominioBackend(form.fecha_cumplimiento)
    : null,
  observaciones: String(form.observaciones ?? '').trim() || null,
})

/**
 * Errores del formulario por campo (vacío si todo está bien).
 * @param {Object} form - valores del formulario.
 * @param {Date} [hoy]
 * @returns {Object<string, string>}
 */
export const erroresDeCelda = (form, hoy = new Date()) => {
  const errores = {}
  const limite = String(form.fecha_limite ?? '').trim()
  if (limite && fechaADominioBackend(limite) === null) {
    errores.fecha_limite = 'Escribe una fecha real con el formato DD-MM-AAAA.'
  }
  const cumplimiento = String(form.fecha_cumplimiento ?? '').trim()
  if (cumplimiento && estaCumplido(form.estado)) {
    const iso = fechaADominioBackend(cumplimiento)
    if (iso === null) {
      errores.fecha_cumplimiento = 'Escribe una fecha real con el formato DD-MM-AAAA.'
    } else if (iso > hoyISO(hoy)) {
      errores.fecha_cumplimiento =
        'La fecha de cumplimiento no puede ser posterior a hoy. Escribe la fecha en que se cumplió, hoy o antes.'
    }
  }
  if (String(form.observaciones ?? '').trim().length > MAX_OBSERVACIONES) {
    errores.observaciones = `Las observaciones pueden tener hasta ${MAX_OBSERVACIONES} caracteres. Acórtalas.`
  }
  return errores
}
