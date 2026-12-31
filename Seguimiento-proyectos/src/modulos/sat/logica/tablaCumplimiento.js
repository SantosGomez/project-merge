// Tabla «Seguridad social» (rebanada 205). Cada documento dice en qué situación está el cliente; las tarjetas y los filtros solo
// miran eso, así que un documento nuevo se agrega en `DOCUMENTOS` y con su columna. Sin Vue ni Quasar.
import { estadoRepse, requiereAtencion } from './estadoRepse.js'
import { claseOpinion, etiquetaOpinion } from './urgenciaSat.js'

const SIN_DATO = 'bg-dg-neutro-fondo text-dg-texto'

const situacionRepse = (fila, hoy) => {
  if (requiereAtencion(fila, hoy)) return 'atencion'
  return { por_vencer: 'por_vencer', vigente: 'al_dia' }[estadoRepse(fila, hoy)] ?? 'falta'
}

const situacionImss = ({ imss }) => {
  // «Sin opinión» no es buena ni mala: solo informa, pero el cliente no queda al día.
  const deLaOpinion = { positiva: 'al_dia', negativa: 'atencion', sin_opinion: 'informa' }
  return imss.opinion?.sentido ? deLaOpinion[imss.opinion.sentido] : 'falta'
}

const DOCUMENTOS = [
  {
    aplica: (fila) => fila.requiere === true,
    situaciones: (fila, hoy) => [situacionRepse(fila, hoy)],
  },
  {
    aplica: ({ imss }) => imss.requiere === true || imss.opinion !== null,
    // Una falla posterior a la última opinión también cuenta: la que se ve puede ya no ser la de hoy.
    situaciones: (fila) => [situacionImss(fila), fila.imss.falla ? 'falta' : null],
  },
]

const situaciones = (fila, hoy) =>
  DOCUMENTOS.filter((d) => d.aplica(fila))
    .flatMap((d) => d.situaciones(fila, hoy))
    .filter(Boolean)

/** Solo los clientes que tienen algo que mostrar en alguna columna. */
export const conDocumentos = (filas) =>
  filas.filter((fila) => DOCUMENTOS.some((d) => d.aplica(fila)))

const FILTROS = {
  al_dia: (todas) => todas.length > 0 && todas.every((s) => s === 'al_dia'),
  por_vencer: (todas) => todas.includes('por_vencer'),
  atencion: (todas) => todas.includes('atencion'),
  falta: (todas) => todas.includes('falta'),
}

const ETIQUETAS_TARJETA = {
  al_dia: 'Al día',
  por_vencer: 'Por vencer',
  atencion: 'Requieren atención',
  falta: 'Falta información',
}

export const tarjetasCumplimiento = (filas, hoy = new Date()) =>
  Object.entries(ETIQUETAS_TARJETA).map(([clave, etiqueta]) => ({
    clave,
    etiqueta,
    valor: filas.filter((fila) => FILTROS[clave](situaciones(fila, hoy))).length,
  }))

const normalizar = (texto) =>
  String(texto ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()

/** Clientes de la tarjeta elegida (o todos) que coinciden por nombre o RFC. */
export const filtrarCumplimiento = (filas, filtro, busqueda = '', hoy = new Date()) => {
  const texto = normalizar(busqueda)
  return filas.filter(
    (fila) =>
      (!filtro || FILTROS[filtro](situaciones(fila, hoy))) &&
      (!texto || normalizar(fila.nombre).includes(texto) || normalizar(fila.rfc).includes(texto)),
  )
}

/** Texto de la celda del REPSE cuando al cliente no se le revisa, o `null` si sí. */
export const sinRepse = ({ requiere }) =>
  requiere === true ? null : requiere === false ? 'No requiere' : 'Por definir'

/** Celda de la opinión del IMSS: `{ etiqueta, clase }`; sin `clase`, el dato no aplica y va como texto. */
export const celdaImss = ({ imss: { requiere, opinion } }) => {
  if (opinion?.sentido)
    return { etiqueta: etiquetaOpinion(opinion.sentido), clase: claseOpinion(opinion.sentido) }
  if (opinion) return { etiqueta: 'Revisa el PDF', clase: SIN_DATO }
  if (requiere === true) return { etiqueta: 'Sin descargar', clase: SIN_DATO }
  return { etiqueta: requiere === false ? 'No se descarga' : 'Por definir', clase: null }
}
