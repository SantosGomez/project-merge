import { etiquetaOpinion } from './urgenciaSat.js'

const momento = (rev) => new Date(String(rev.fechaRevision ?? '').replace(' ', 'T'))

/**
 * Deja una revisión por día: la primera que obtuvo el documento. Las demás corridas del día no lo vuelven a
 * descargar y guardan el mismo archivo, así que repetirlas no aporta nada.
 * @param {Array<Object>} historial - Revisiones de un cliente; se conserva su orden.
 * @param {'tieneConstancia'|'tieneOpinion'} claveTiene - Documento que se consulta.
 */
export const primerIntentoDelDia = (historial, claveTiene) => {
  // Una fecha ilegible no se puede agrupar: se deja ver.
  const diaDe = (rev) => {
    const fecha = momento(rev)
    return Number.isNaN(fecha.getTime()) ? rev : fecha.toDateString()
  }
  const conDocumento = historial.filter((rev) => rev[claveTiene])
  const primeros = new Map()
  for (const rev of conDocumento) {
    const previa = primeros.get(diaDe(rev))
    if (!previa || momento(rev) < momento(previa)) primeros.set(diaDe(rev), rev)
  }
  return conDocumento.filter((rev) => primeros.get(diaDe(rev)) === rev)
}

const enMinusculas = (valor) => String(valor).trim().toLocaleLowerCase('es')

// Cada dato que se vigila: `leer` devuelve '' si esa corrida no lo trajo.
const DATOS = [
  {
    leer: (rev) => enMinusculas(etiquetaOpinion(rev.opinionResultado || '')),
    texto: (antes, ahora) => `Opinión 32-D: de ${antes} a ${ahora}`,
  },
  {
    leer: (rev) => (rev.estatus && rev.estatus !== '—' ? enMinusculas(rev.estatus) : ''),
    texto: (antes, ahora) => `Estatus: de ${antes} a ${ahora}`,
  },
  {
    leer: (rev) => (rev.regimenes ?? []).map(enMinusculas).sort().join('|'),
    texto: () => 'Cambió el régimen fiscal',
  },
  {
    leer: (rev) => rev.codigoPostal || '',
    texto: (antes, ahora) => `Código postal: de ${antes} a ${ahora}`,
  },
]

/**
 * Un registro por día con `cambios`: los textos de lo que cambió frente al último dato conocido de días anteriores.
 * @param {Array<Object>} historial - Revisiones de la más reciente a la más antigua.
 * @param {'tieneConstancia'|'tieneOpinion'} claveTiene
 */
export const historialConCambios = (historial, claveTiene) => {
  const conocidos = DATOS.map(() => '')
  return primerIntentoDelDia(historial, claveTiene)
    .reverse()
    .map((rev) => {
      const cambios = []
      DATOS.forEach(({ leer, texto }, i) => {
        const ahora = leer(rev)
        if (!ahora) return
        if (conocidos[i] && conocidos[i] !== ahora) cambios.push(texto(conocidos[i], ahora))
        conocidos[i] = ahora
      })
      return { ...rev, cambios }
    })
    .reverse()
}

const MESES =
  'Enero Febrero Marzo Abril Mayo Junio Julio Agosto Septiembre Octubre Noviembre Diciembre'.split(
    ' ',
  )

/** Agrupa las filas por mes, en el orden en que llegan: `[{ titulo, filas }]`. */
export const agruparPorMes = (filas) => {
  const grupos = new Map()
  for (const fila of filas) {
    const fecha = momento(fila)
    const titulo = Number.isNaN(fecha.getTime())
      ? 'Sin fecha'
      : `${MESES[fecha.getMonth()]} ${fecha.getFullYear()}`
    if (!grupos.has(titulo)) grupos.set(titulo, { titulo, filas: [] })
    grupos.get(titulo).filas.push(fila)
  }
  return [...grupos.values()]
}

/** Día y hora de una fila para la lista: `{ dia: 'jue 24', hora: '07:00' }`. */
export const diaYHora = (rev) => {
  const fecha = momento(rev)
  if (Number.isNaN(fecha.getTime())) return { dia: 'Sin fecha', hora: '' }
  const dos = (n) => String(n).padStart(2, '0')
  const semana = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'][fecha.getDay()]
  return {
    dia: `${semana} ${dos(fecha.getDate())}`,
    hora: `${dos(fecha.getHours())}:${dos(fecha.getMinutes())}`,
  }
}
