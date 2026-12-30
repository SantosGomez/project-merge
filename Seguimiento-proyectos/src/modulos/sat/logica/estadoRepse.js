// Vista «REPSE» (rebanada 189): el estado se calcula al leer, contra la fecha local de hoy. Sin Vue ni Quasar.
import { CLASES_SEMAFORO } from './urgenciaSat.js'

const ETIQUETAS_ESTADO = Object.freeze({
  vigente: 'Vigente',
  periodo_cerrado: 'Periodo cerrado',
  vencido: 'Vencido',
  sin_vigencia: 'Sin registro vigente',
  no_aparece: 'No aparece',
  sin_consultar: 'Sin consultar',
  sin_rfc: 'Sin RFC válido',
})

const MESES_PARA_RENOVAR = 3
const MESES_DE_VIGENCIA = 36

const dos = (n) => String(n).padStart(2, '0')
const iso = (anio, mes, dia) => `${anio}-${dos(mes + 1)}-${dos(dia)}`

const isoDe = (fecha) => iso(fecha.getFullYear(), fecha.getMonth(), fecha.getDate())

/** `AAAA-MM-DD` más los meses dados; si el mes destino es más corto, su último día. */
const masMeses = (fecha, meses) => {
  const [anio, mes, dia] = fecha.split('-').map(Number)
  const destino = new Date(anio, mes - 1 + meses, 1)
  const ultimoDia = new Date(destino.getFullYear(), destino.getMonth() + 1, 0).getDate()
  return iso(destino.getFullYear(), destino.getMonth(), Math.min(dia, ultimoDia))
}

/**
 * Vencimiento del registro: el del padrón o, si no lo trae, tres años después del registro (`estimada`, rebanada 198).
 * No se estima si esa fecha ya había pasado al consultar: el padrón lo daba por vigente, así que se renovó.
 */
export const vencimientoRepse = (fila) => {
  if (fila.resultado !== 'vigente') return null
  if (fila.fechaVencimiento) return { fecha: fila.fechaVencimiento, estimada: false }
  if (!fila.fechaRegistro || !fila.consultadoEn) return null
  const fecha = masMeses(fila.fechaRegistro, MESES_DE_VIGENCIA)
  return fecha < fila.consultadoEn.slice(0, 10) ? null : { fecha, estimada: true }
}

/**
 * Periodo de renovación: los tres meses completos anteriores al mes en que vence, según el calendario de la STPS (DOF,
 * 21-02-2024). Al terminar, el portal cierra la renovación aunque el registro aún no venza. `null` sin vencimiento.
 */
const periodoCalculado = (fila) => {
  const vence = vencimientoRepse(fila)?.fecha
  if (!vence) return null
  const [anio, mes] = vence.split('-').map(Number)
  return {
    inicio: isoDe(new Date(anio, mes - 1 - MESES_PARA_RENOVAR, 1)),
    fin: isoDe(new Date(anio, mes - 1, 0)),
  }
}

/** El periodo leído en el portal (202b); si no hay, el calculado. */
export const periodoRepse = (fila) =>
  fila.portal ? { inicio: fila.portal.inicio, fin: fila.portal.fin } : periodoCalculado(fila)

/** El periodo sale de un vencimiento estimado (rebanada 198). */
export const periodoEstimado = (fila) => !fila.portal && Boolean(vencimientoRepse(fila)?.estimada)

/** De dónde sale el periodo; si el portal y el cálculo no coinciden, dice los dos. */
export const origenPeriodo = (fila) => {
  const calculado = periodoCalculado(fila)
  if (!fila.portal) return calculado && 'Calculado con el vencimiento'
  const { inicio, fin, leidoEn } = fila.portal
  const texto = `Confirmado en el portal el ${fechaRepse(leidoEn)}`
  return !calculado || (calculado.inicio === inicio && calculado.fin === fin)
    ? texto
    : `${texto}. El calculado era del ${fechaRepse(calculado.inicio)} al ${fechaRepse(calculado.fin)}`
}

const FALLAS_PORTAL = {
  rechazada: 'el portal rechazó la e.firma. Revisa que sea la vigente y vuelve a registrarla.',
  captcha: 'el portal pidió un captcha. Entra tú al portal para ver el periodo.',
  sin_periodo: 'se entró al portal, pero no mostró el periodo. Revísalo en el portal.',
  efirma: 'no hay una e.firma vigente. Regístrala en «Portales» o en Monitoreo SAT.',
  portal: 'el portal no respondió como se esperaba. Se conserva lo último guardado.',
}

/** Por qué falló la última lectura del portal, o `null`. */
export const textoErrorPortal = ({ portalError }) =>
  portalError
    ? `El ${fechaRepse(portalError.en)} ${FALLAS_PORTAL[portalError.motivo] ?? FALLAS_PORTAL.portal}`
    : null

export const estadoRepse = (fila, hoy = new Date()) => {
  if (!fila.consultable) return 'sin_rfc'
  if (fila.resultado !== 'vigente') return fila.resultado ?? 'sin_consultar'
  const periodo = periodoRepse(fila)
  const dia = isoDe(hoy)
  if (!periodo || dia < periodo.inicio) return 'vigente'
  if (dia <= periodo.fin) return 'por_vencer'
  const vence = vencimientoRepse(fila)?.fecha
  return !vence || dia <= vence ? 'periodo_cerrado' : 'vencido'
}

/** Mes del periodo de renovación en que está el cliente: 1, 2 o 3. Solo tiene sentido en «por_vencer». */
const mesDeRenovacion = (fila, hoy) => {
  // Se cuenta desde el final: el periodo del portal podría no durar tres meses.
  const [anio, mes] = periodoRepse(fila).fin.split('-').map(Number)
  const faltan = (anio - hoy.getFullYear()) * 12 + mes - hoy.getMonth() - 1
  return Math.max(1, 3 - faltan)
}

const RENOVACION = {
  1: { etiqueta: 'Renovar: mes 1 de 3', clase: CLASES_SEMAFORO.verde },
  2: { etiqueta: 'Renovar: mes 2 de 3', clase: CLASES_SEMAFORO.amarillo },
  3: { etiqueta: 'Renovar: último mes', clase: CLASES_SEMAFORO.rojo },
}

const CLASES_ESTADO = {
  vigente: CLASES_SEMAFORO.verde,
  periodo_cerrado: CLASES_SEMAFORO.rojo,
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
  return isoDe(vence) < periodoRepse(fila).fin ? 'Vence antes de que termine el periodo' : null
}

// Ya no se pueden renovar.
const FUERA_DE_PLAZO = ['periodo_cerrado', 'vencido']

/** Marcados «Sí» con problema, y los que ya no se pueden renovar sin marcar. Un «No» nunca alerta. */
export const requiereAtencion = (fila, hoy = new Date()) => {
  const estado = estadoRepse(fila, hoy)
  if (fila.requiere === true) {
    return [...FUERA_DE_PLAZO, 'sin_vigencia', 'no_aparece'].includes(estado)
  }
  return fila.requiere === null && FUERA_DE_PLAZO.includes(estado)
}

// Quien aparece vigente en el padrón no necesita que se marque.
const porDefinir = (fila, hoy) =>
  fila.requiere === null &&
  !['vigente', 'por_vencer', 'periodo_cerrado'].includes(estadoRepse(fila, hoy))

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

/** Texto del vencimiento: solo lo tienen los registros vigentes; dice si es estimado o si no hay fecha. */
export const vigenciaRepse = (fila) => {
  if (fila.resultado !== 'vigente') return '—'
  const vence = vencimientoRepse(fila)
  if (!vence) return 'Sin fecha'
  return vence.estimada ? `${fechaRepse(vence.fecha)} (estimada)` : fechaRepse(vence.fecha)
}
