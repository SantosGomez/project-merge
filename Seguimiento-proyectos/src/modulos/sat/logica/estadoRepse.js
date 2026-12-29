// Vista «REPSE» (rebanada 189): el estado se calcula al leer, contra la fecha local de hoy. Sin Vue ni Quasar.

export const ETIQUETAS_ESTADO = Object.freeze({
  vigente: 'Vigente',
  por_vencer: 'Por vencer',
  vencido: 'Vencido',
  sin_vigencia: 'Sin registro vigente',
  no_aparece: 'No aparece',
  sin_consultar: 'Sin consultar',
  sin_rfc: 'Sin RFC válido',
})

/** La renovación se hace en los tres meses previos al vencimiento. */
const MESES_PARA_RENOVAR = 3

const dos = (n) => String(n).padStart(2, '0')
const iso = (anio, mes, dia) => `${anio}-${dos(mes + 1)}-${dos(dia)}`

/** `AAAA-MM-DD` de hoy más los meses dados; si el mes destino es más corto, su último día. */
const masMeses = (hoy, meses) => {
  const destino = new Date(hoy.getFullYear(), hoy.getMonth() + meses, 1)
  const ultimoDia = new Date(destino.getFullYear(), destino.getMonth() + 1, 0).getDate()
  return iso(destino.getFullYear(), destino.getMonth(), Math.min(hoy.getDate(), ultimoDia))
}

export const estadoRepse = (fila, hoy = new Date()) => {
  if (!fila.consultable) return 'sin_rfc'
  if (fila.resultado !== 'vigente') return fila.resultado ?? 'sin_consultar'
  const vence = fila.fechaVencimiento
  if (!vence) return 'vigente' // el padrón tiene registros vigentes sin fecha
  if (vence < masMeses(hoy, 0)) return 'vencido'
  return vence <= masMeses(hoy, MESES_PARA_RENOVAR) ? 'por_vencer' : 'vigente'
}

/** Marcados «Sí» con problema, y vencidos sin marcar. Un «No» nunca alerta. */
export const requiereAtencion = (fila, hoy = new Date()) => {
  const estado = estadoRepse(fila, hoy)
  if (fila.requiere === true) return ['vencido', 'sin_vigencia', 'no_aparece'].includes(estado)
  return fila.requiere === null && estado === 'vencido'
}

// Quien aparece vigente en el padrón no necesita que se marque.
const porDefinir = (fila, hoy) =>
  fila.requiere === null && !['vigente', 'por_vencer'].includes(estadoRepse(fila, hoy))

const FILTROS = {
  vigente: (fila, hoy) => estadoRepse(fila, hoy) === 'vigente',
  por_vencer: (fila, hoy) => estadoRepse(fila, hoy) === 'por_vencer',
  atencion: requiereAtencion,
  por_definir: porDefinir,
}

const ETIQUETAS_TARJETA = {
  vigente: 'Vigentes',
  por_vencer: 'Por vencer',
  atencion: 'Requieren atención',
  por_definir: 'Por definir',
}

export const tarjetasRepse = (filas, hoy = new Date()) =>
  Object.entries(ETIQUETAS_TARJETA).map(([clave, etiqueta]) => ({
    clave,
    etiqueta,
    valor: filas.filter((fila) => FILTROS[clave](fila, hoy)).length,
  }))

const normalizar = (texto) =>
  String(texto ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()

/** Clientes de la tarjeta elegida (o todos) que coinciden por nombre o RFC. */
export const filtrarRepse = (filas, filtro, busqueda = '', hoy = new Date()) => {
  const texto = normalizar(busqueda)
  return filas.filter(
    (fila) =>
      (!filtro || FILTROS[filtro](fila, hoy)) &&
      (!texto || normalizar(fila.nombre).includes(texto) || normalizar(fila.rfc).includes(texto)),
  )
}

/** `DD-MM-AAAA` a partir del texto que manda el servidor (sin crear un Date). */
export const fechaRepse = (valor) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(valor ?? '')
  return m ? `${m[3]}-${m[2]}-${m[1]}` : '—'
}

/** Texto de la columna «Vigencia»: solo los registros vigentes la tienen, y algunos sin fecha. */
export const vigenciaRepse = (fila) => {
  if (fila.resultado !== 'vigente') return '—'
  return fila.fechaVencimiento ? fechaRepse(fila.fechaVencimiento) : 'Sin fecha'
}
