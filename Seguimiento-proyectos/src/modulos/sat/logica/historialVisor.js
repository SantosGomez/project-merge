import { etiquetaOpinion } from './urgenciaSat.js'

const momento = (rev) => new Date(String(rev.fechaRevision ?? '').replace(' ', 'T'))

/**
 * Deja una revisión por día: la primera que obtuvo el documento. Las demás corridas del día no lo vuelven a
 * descargar y guardan el mismo archivo, así que repetirlas no aporta nada.
 * @param {Array<Object>} historial - Revisiones de un cliente; se conserva su orden.
 * @param {'tieneConstancia'|'tieneOpinion'|'tieneImss'} claveTiene - Documento que se consulta.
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
    texto: (antes, ahora, claveTiene) =>
      `Opinión ${claveTiene === 'tieneImss' ? 'IMSS' : '32-D'}: de ${antes} a ${ahora}`,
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
 * @param {'tieneConstancia'|'tieneOpinion'|'tieneImss'} claveTiene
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
        if (conocidos[i] && conocidos[i] !== ahora)
          cambios.push(texto(conocidos[i], ahora, claveTiene))
        conocidos[i] = ahora
      })
      return { ...rev, cambios }
    })
    .reverse()
}

const porNombre = (a, b) => (a.nombre || a.rfc).localeCompare(b.nombre || b.rfc, 'es')

/**
 * Marca con `tieneImss` a los clientes con opinión del IMSS y agrega a los que aún no tienen revisiones del SAT.
 * @param {Array<Object>} delSat - Filas del resumen del SAT.
 * @param {Array<{ rfc: string, nombre: string }>} delImss
 */
export const unirClientes = (delSat, delImss) => {
  const conImss = new Set(delImss.filter((c) => c.conOpinion).map((c) => c.rfc))
  const conSat = new Set(delSat.map((c) => c.rfc))
  return [
    ...delSat.map((c) => ({ ...c, tieneImss: conImss.has(c.rfc) })),
    ...delImss.filter((c) => !conSat.has(c.rfc)).map((c) => ({ ...c, tieneImss: c.conOpinion })),
  ].sort(porNombre)
}

const FALLAS_IMSS = {
  rechazada:
    'el IMSS rechazó la e.firma. La descarga diaria no la vuelve a usar hasta que se registre otra.',
  captcha: 'el IMSS pidió un captcha o bloqueó la entrada automática.',
  sin_activar:
    'falta activar el Buzón IMSS o confirmar los medios de contacto, y eso lo hace el cliente. Se vuelve a probar los lunes.',
  efirma: 'no hay una e.firma vigente en el equipo del motor. Regístrala en Monitoreo SAT.',
  fuga: 'la página del IMSS se comportó de forma inesperada. La descarga diaria se detuvo por seguridad para todos: avisa a sistemas.',
  portal: 'el portal del IMSS no respondió como se esperaba.',
}

/** Por qué falló el último intento de la descarga diaria del IMSS. `en` llega como `AAAA-MM-DD HH:mm:ss`. */
export const textoFallaImss = ({ motivo, en }) => {
  const [anio, mes, dia] = en.slice(0, 10).split('-')
  return `Último intento, ${dia}-${mes}-${anio} ${en.slice(11, 16)}: ${FALLAS_IMSS[motivo] ?? 'no se pudo descargar la opinión.'}`
}

/** Marca con `conEfirma` a los clientes registrados en el motor y agrega a los que aún no tienen documentos. */
export const agregarDelMotor = (clientes, delMotor) => {
  const conEfirma = new Map(delMotor.filter((c) => c.metodo === 'efirma').map((c) => [c.rfc, c]))
  const yaEstan = new Set(clientes.map((c) => c.rfc))
  return [
    ...clientes.map((c) => ({ ...c, conEfirma: conEfirma.has(c.rfc) })),
    ...[...conEfirma.values()]
      .filter((c) => !yaEstan.has(c.rfc))
      .map(({ rfc, nombre }) => ({ rfc, nombre, conEfirma: true })),
  ].sort(porNombre)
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
