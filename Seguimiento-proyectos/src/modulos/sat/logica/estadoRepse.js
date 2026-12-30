// Vista «REPSE» (rebanada 189): el estado se calcula al leer, contra la fecha local de hoy. Sin Vue ni Quasar.
import { CLASES_SEMAFORO } from './urgenciaSat.js'

const ETIQUETAS_ESTADO = Object.freeze({
  vigente: 'Vigente',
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

const isoDe = (fecha) => iso(fecha.getFullYear(), fecha.getMonth(), fecha.getDate())

/** `AAAA-MM-DD` menos los meses dados; si el mes destino es más corto, su último día. */
const menosMeses = (fecha, meses) => {
  const [anio, mes, dia] = fecha.split('-').map(Number)
  const destino = new Date(anio, mes - 1 - meses, 1)
  const ultimoDia = new Date(destino.getFullYear(), destino.getMonth() + 1, 0).getDate()
  return iso(destino.getFullYear(), destino.getMonth(), Math.min(dia, ultimoDia))
}

export const estadoRepse = (fila, hoy = new Date()) => {
  if (!fila.consultable) return 'sin_rfc'
  if (fila.resultado !== 'vigente') return fila.resultado ?? 'sin_consultar'
  const vence = fila.fechaVencimiento
  if (!vence) return 'vigente' // el padrón tiene registros vigentes sin fecha
  if (vence < isoDe(hoy)) return 'vencido'
  return isoDe(hoy) >= menosMeses(vence, MESES_PARA_RENOVAR) ? 'por_vencer' : 'vigente'
}

/** Del primer día en que se puede renovar al del vencimiento; `null` si el registro no tiene vigencia con fecha. */
export const periodoRepse = (fila) =>
  fila.resultado === 'vigente' && fila.fechaVencimiento
    ? {
        inicio: menosMeses(fila.fechaVencimiento, MESES_PARA_RENOVAR),
        fin: fila.fechaVencimiento,
      }
    : null

/** Mes del periodo de renovación en que está el cliente: 1, 2 o 3. Solo tiene sentido en «por_vencer». */
const mesDeRenovacion = (fila, hoy) => {
  if (isoDe(hoy) >= menosMeses(fila.fechaVencimiento, 1)) return 3
  return isoDe(hoy) >= menosMeses(fila.fechaVencimiento, 2) ? 2 : 1
}

const RENOVACION = {
  1: { etiqueta: 'Renovar: mes 1 de 3', clase: CLASES_SEMAFORO.verde },
  2: { etiqueta: 'Renovar: mes 2 de 3', clase: CLASES_SEMAFORO.amarillo },
  3: { etiqueta: 'Renovar: último mes', clase: CLASES_SEMAFORO.rojo },
}

const CLASES_ESTADO = {
  vigente: CLASES_SEMAFORO.verde,
  vencido: CLASES_SEMAFORO.rojo,
  sin_vigencia: CLASES_SEMAFORO.rojo,
  no_aparece: 'bg-dg-aviso-fondo text-dg-aviso-texto',
  sin_consultar: 'bg-dg-neutro-fondo text-dg-texto',
  sin_rfc: 'bg-dg-neutro-fondo text-dg-texto',
}

/** Texto del estado; durante la renovación dice en qué mes va. */
export const etiquetaRepse = (fila, hoy = new Date()) => {
  const estado = estadoRepse(fila, hoy)
  return estado === 'por_vencer'
    ? RENOVACION[mesDeRenovacion(fila, hoy)].etiqueta
    : ETIQUETAS_ESTADO[estado]
}

/** Semáforo: verde, amarillo y rojo en los meses 1, 2 y 3 de la renovación. */
export const claseRepse = (fila, hoy = new Date()) => {
  const estado = estadoRepse(fila, hoy)
  return estado === 'por_vencer'
    ? RENOVACION[mesDeRenovacion(fila, hoy)].clase
    : CLASES_ESTADO[estado]
}

/** Durante la renovación, aviso si la e.firma (necesaria para entrar al portal) ya venció o no alcanza; si no, `null`. */
export const avisoEfirma = (fila, hoy = new Date()) => {
  if (fila.efirmaDias === null || fila.efirmaDias === undefined) return null
  if (estadoRepse(fila, hoy) !== 'por_vencer') return null
  if (fila.efirmaDias < 0) return 'Renuévala para entrar al portal'
  const vence = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + fila.efirmaDias)
  return isoDe(vence) < fila.fechaVencimiento ? 'Vence antes que el REPSE' : null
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
