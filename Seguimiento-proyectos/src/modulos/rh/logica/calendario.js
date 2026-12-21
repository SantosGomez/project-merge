// Calendario de ausencias de Recursos Humanos (rebanada 143): cuadrícula del mes, agrupación por día y textos.
// Funciones puras, sin Vue ni Quasar. Las fechas van como AAAA-MM-DD y se arman con partes locales
// (nunca `new Date('AAAA-MM-DD')`, que se lee como UTC y desplaza un día).

/** Personas que se muestran por día en la cuadrícula; el resto va en «+N más». */
export const MAXIMO_POR_DIA = 3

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
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
const ETIQUETAS_TIPO = { vacaciones: 'Vacaciones', permiso: 'Permiso', incapacidad: 'Incapacidad' }

/** Clase CSS de cada tipo (los colores salen de la paleta en la página). El color nunca es el único indicador: siempre va el texto. */
export const CLASE_DE_AUSENCIA = Object.freeze({
  vacaciones: 'ausencia--vacaciones',
  permiso: 'ausencia--permiso',
  incapacidad: 'ausencia--incapacidad',
})

const dos = (n) => String(n).padStart(2, '0')
const isoDe = (fecha) =>
  `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())}`
const fechaLocal = (iso) => {
  const [a, m, d] = iso.split('-').map(Number)
  return new Date(a, m - 1, d)
}
const partesDelMes = (mes) => mes.split('-').map(Number)

/** @returns {string} `AAAA-MM` de una fecha. */
export const mesDe = (fecha) => `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}`

/** @returns {string} El mes `n` meses antes (negativo) o después. */
export const mesDesplazado = (mes, n) => {
  const [anio, numero] = partesDelMes(mes)
  return mesDe(new Date(anio, numero - 1 + n, 1))
}

/** @returns {string} Por ejemplo «Mayo de 2031». */
export const etiquetaDelMes = (mes) => {
  const [anio, numero] = partesDelMes(mes)
  const nombre = MESES[numero - 1]
  return `${nombre.charAt(0).toUpperCase()}${nombre.slice(1)} de ${anio}`
}

/** @returns {string} Por ejemplo «martes 20 de mayo». */
export const etiquetaDelDia = (iso) => {
  const fecha = fechaLocal(iso)
  return `${DIAS[fecha.getDay()]} ${fecha.getDate()} de ${MESES[fecha.getMonth()]}`
}

/**
 * Semanas completas (lunes a domingo) que cubren el mes.
 * @returns {Array<Array<{ fecha: string, dia: number, delMes: boolean }>>}
 */
export const semanasDelMes = (mes) => {
  const [anio, numero] = partesDelMes(mes)
  const primero = new Date(anio, numero - 1, 1)
  const ultimo = new Date(anio, numero, 0)
  const diasAntes = (primero.getDay() + 6) % 7
  const inicio = new Date(anio, numero - 1, 1 - diasAntes)
  const totalSemanas = Math.ceil((diasAntes + ultimo.getDate()) / 7)
  const semanas = []
  for (let s = 0; s < totalSemanas; s += 1) {
    const semana = []
    for (let d = 0; d < 7; d += 1) {
      const fecha = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate() + s * 7 + d)
      semana.push({
        fecha: isoDe(fecha),
        dia: fecha.getDate(),
        delMes: fecha.getMonth() === numero - 1,
      })
    }
    semanas.push(semana)
  }
  return semanas
}

/**
 * Reparte las ausencias por día del mes. Las vacaciones y los permisos son de días hábiles (no salen en sábado ni
 * domingo); la incapacidad cuenta días naturales.
 * @param {Array<Object>} ausencias - Lista de `GET /rh/calendario`.
 * @param {string} mes - `AAAA-MM`.
 * @returns {Object<string, Array<Object>>} Por fecha, con las personas en orden alfabético.
 */
export const agruparPorDia = (ausencias, mes) => {
  const [anio, numero] = partesDelMes(mes)
  const primero = `${mes}-01`
  const ultimo = isoDe(new Date(anio, numero, 0))
  const grupo = {}
  for (const a of ausencias) {
    const desde = a.fecha_inicio < primero ? primero : a.fecha_inicio
    const hasta = a.fecha_fin > ultimo ? ultimo : a.fecha_fin
    for (
      let f = fechaLocal(desde);
      isoDe(f) <= hasta;
      f = new Date(f.getFullYear(), f.getMonth(), f.getDate() + 1)
    ) {
      const finDeSemana = f.getDay() === 0 || f.getDay() === 6
      if (finDeSemana && a.tipo !== 'incapacidad') continue
      const clave = isoDe(f)
      ;(grupo[clave] ??= []).push(a)
    }
  }
  for (const lista of Object.values(grupo)) {
    lista.sort((x, y) => x.persona.nombre.localeCompare(y.persona.nombre, 'es'))
  }
  return grupo
}

/** @returns {Array<{ fecha: string, ausencias: Array<Object> }>} Solo los días con ausencias, en orden. */
export const diasConAusencias = (grupo) =>
  Object.keys(grupo)
    .sort()
    .map((fecha) => ({ fecha, ausencias: grupo[fecha] }))

/** @returns {number} Personas distintas ausentes ese día. */
export const personasAusentesEn = (grupo, fecha) =>
  new Set((grupo[fecha] ?? []).map((a) => a.persona.id)).size

/** @returns {string} «Vacaciones», «Permiso» o «Incapacidad». */
export const etiquetaTipoAusencia = (tipo) => ETIQUETAS_TIPO[tipo] ?? tipo

/** @returns {string} «de 09:00 a 11:30» si el permiso es por horas; vacío en los demás casos. */
export const textoHorario = ({ hora_inicio: inicio, hora_fin: fin }) =>
  inicio ? `de ${inicio} a ${fin}` : ''

/** @returns {string} Nombre, tipo y horario separados por comas (texto del `aria-label` de cada bloque). */
export const textoAusencia = (ausencia) =>
  [ausencia.persona.nombre, etiquetaTipoAusencia(ausencia.tipo), textoHorario(ausencia)]
    .filter(Boolean)
    .join(', ')

/** @returns {string} Resumen de quién falta hoy. */
export const resumenDeHoy = (n) => {
  if (n === 0) return 'Hoy no falta nadie'
  return n === 1 ? 'Hoy falta 1 persona' : `Hoy faltan ${n} personas`
}

/** @returns {{ visibles: Array, restantes: number }} Las primeras `MAXIMO_POR_DIA` y cuántas quedan. */
export const visiblesYRestantes = (lista) => ({
  visibles: lista.slice(0, MAXIMO_POR_DIA),
  restantes: Math.max(lista.length - MAXIMO_POR_DIA, 0),
})
