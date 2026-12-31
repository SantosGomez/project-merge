// Filtros de la tabla de «Monitoreo SAT» (sin Vue ni red). Todos se suman; `null` o `false` = sin filtrar.
import {
  DIAS_AVISO_EFIRMA,
  efirmaEnRiesgo,
  faltaConstancia,
  faltaOpinion,
  opinionMostrada,
  sinRevisionReciente,
  tieneAlerta,
} from './urgenciaSat.js'

export const FILTROS_SAT_INICIALES = Object.freeze({
  alerta: false,
  falta: null,
  opinion: null,
  efirma: null,
  estatus: null,
  regimen: null,
  sinRevision: false,
})

export const OPCIONES_FALTA = [
  { value: 'cualquiera', label: 'Constancia u opinión 32-D' },
  { value: 'constancia', label: 'Constancia' },
  { value: 'opinion', label: 'Opinión 32-D' },
]

export const OPCIONES_OPINION = [
  { value: 'positivo', label: 'Positivo' },
  { value: 'negativo', label: 'Negativo' },
  { value: 'sin_obligaciones', label: 'Sin obligaciones' },
  { value: 'no_inscrito', label: 'No inscrito' },
  { value: 'pendiente', label: 'Pendiente, sin resultado anterior' },
]

export const OPCIONES_EFIRMA = [
  { value: 'riesgo', label: 'Vencida o por vencer' },
  { value: 'vencida', label: 'Vencida' },
  { value: '30', label: `Vence en ${DIAS_AVISO_EFIRMA} días o menos` },
  { value: '60', label: 'Vence en 60 días o menos' },
  { value: '90', label: 'Vence en 90 días o menos' },
  { value: 'sin_dato', label: 'Sin dato' },
]

const sinDias = (dias) => dias === null || dias === undefined

const cumpleEfirma = (dias, valor) => {
  if (valor === 'sin_dato') return sinDias(dias)
  if (sinDias(dias)) return false
  if (valor === 'riesgo') return efirmaEnRiesgo(dias)
  if (valor === 'vencida') return dias < 0
  return dias >= 0 && dias <= Number(valor)
}

const cumpleFalta = (fila, valor) => {
  const constancia = faltaConstancia(fila)
  const opinion = faltaOpinion(fila)
  return { constancia, opinion, cualquiera: constancia || opinion }[valor]
}

/** Clientes que cumplen todos los filtros y la búsqueda por RFC o nombre, en el mismo orden en que llegan. */
export const filtrarClientesSat = (filas, filtros, busqueda = '', hoy = new Date()) => {
  const texto = (busqueda ?? '').trim().toLowerCase()
  return filas.filter(
    (f) =>
      (!filtros.alerta || tieneAlerta(f)) &&
      (!filtros.falta || cumpleFalta(f, filtros.falta)) &&
      (!filtros.opinion || opinionMostrada(f) === filtros.opinion) &&
      (!filtros.efirma || cumpleEfirma(f.efirmaDias, filtros.efirma)) &&
      (!filtros.estatus || f.estatus === filtros.estatus) &&
      (!filtros.regimen || (f.regimenes ?? []).includes(filtros.regimen)) &&
      (!filtros.sinRevision || sinRevisionReciente(f, hoy)) &&
      (!texto || f.rfc.toLowerCase().includes(texto) || f.nombre.toLowerCase().includes(texto)),
  )
}

/** Valores distintos de `estatus` o `regimenes` que hay en los datos, en orden alfabético. */
export const opcionesDe = (filas, campo) =>
  [...new Set(filas.flatMap((f) => f[campo] ?? []))]
    .filter((valor) => valor && valor !== '—')
    .sort((a, b) => a.localeCompare(b, 'es'))

/** El SAT manda el estatus en mayúsculas («REACTIVADO»): se muestra solo con la inicial. */
export const etiquetaEstatus = (valor) => {
  const texto = String(valor ?? '').trim()
  return texto ? texto.charAt(0) + texto.slice(1).toLowerCase() : '—'
}

const etiqueta = (opciones, valor) => opciones.find((o) => o.value === valor)?.label ?? valor
const enMinuscula = (texto) => texto.charAt(0).toLowerCase() + texto.slice(1)
const TEXTO_FALTA = {
  cualquiera: 'Falta la constancia o la opinión 32-D de hoy',
  constancia: 'Falta la constancia de hoy',
  opinion: 'Falta la opinión 32-D de hoy',
}
const TEXTOS = {
  alerta: () => 'Con alerta',
  falta: (valor) => TEXTO_FALTA[valor],
  opinion: (valor) => `Opinión 32-D: ${enMinuscula(etiqueta(OPCIONES_OPINION, valor))}`,
  efirma: (valor) => `e.firma: ${enMinuscula(etiqueta(OPCIONES_EFIRMA, valor))}`,
  estatus: (valor) => `Estatus: ${etiquetaEstatus(valor)}`,
  regimen: (valor) => valor,
  sinRevision: () => 'Sin revisión reciente',
}

/** Filtros puestos, con el texto de su etiqueta: `[{ clave, texto }]`. */
export const filtrosActivos = (filtros) =>
  Object.keys(FILTROS_SAT_INICIALES)
    .filter((clave) => filtros[clave])
    .map((clave) => ({ clave, texto: TEXTOS[clave](filtros[clave]) }))

/** ¿Los filtros puestos son exactamente los de una tarjeta y ninguno más? */
export const esMismoFiltro = (filtros, propio) =>
  Object.entries({ ...FILTROS_SAT_INICIALES, ...propio }).every(
    ([clave, valor]) => (filtros[clave] || null) === (valor || null),
  )
