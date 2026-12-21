// Ausencias de RH en «Mi Calendario» (rebanada 144): agrupar por día, límite por día y textos.
// Funciones puras, sin Vue ni Quasar. Las fechas van como AAAA-MM-DD y se arman con partes locales
// (nunca `new Date('AAAA-MM-DD')`, que se lee como UTC y desplaza un día).
// El servidor decide el detalle: `tipo` llega como 'ausente' cuando la persona no puede ver el tipo.

import { etiquetaTipoAusencia, textoHorario } from '../modulos/rh/logica/calendario.js'

/** Ausencias que se pintan por día; el resto se cuenta aparte. */
export const MAXIMO_AUSENCIAS_POR_DIA = 3

/** Clase CSS de cada tipo; los colores salen de la paleta en `AusenciaFranja.vue`. El texto siempre va visible. */
export const CLASE_DE_AUSENCIA_EN_CALENDARIO = Object.freeze({
  vacaciones: 'ausencia-franja--vacaciones',
  permiso: 'ausencia-franja--permiso',
  incapacidad: 'ausencia-franja--incapacidad',
  ausente: 'ausencia-franja--ausente',
})

const dos = (n) => String(n).padStart(2, '0')
const isoDe = (fecha) =>
  `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())}`
const fechaLocal = (iso) => {
  const [a, m, d] = iso.split('-').map(Number)
  return new Date(a, m - 1, d)
}

/**
 * Reparte las ausencias por día del rango. Todo lo que no es incapacidad (vacaciones, permisos y «ausente») es de
 * días hábiles y no sale en sábado ni domingo; la incapacidad cuenta días naturales.
 * @param {Array<Object>} ausencias - Lista de `GET /juntas/ausencias`.
 * @param {string} desde - AAAA-MM-DD.
 * @param {string} hasta - AAAA-MM-DD.
 * @returns {Object<string, Array<Object>>} Por fecha, con las personas en orden alfabético.
 */
export const agruparAusenciasPorDia = (ausencias, desde, hasta) => {
  const grupo = {}
  for (const a of ausencias) {
    const inicio = a.fecha_inicio < desde ? desde : a.fecha_inicio
    const fin = a.fecha_fin > hasta ? hasta : a.fecha_fin
    for (
      let f = fechaLocal(inicio);
      isoDe(f) <= fin;
      f = new Date(f.getFullYear(), f.getMonth(), f.getDate() + 1)
    ) {
      const finDeSemana = f.getDay() === 0 || f.getDay() === 6
      if (finDeSemana && a.tipo !== 'incapacidad') continue
      ;(grupo[isoDe(f)] ??= []).push(a)
    }
  }
  for (const lista of Object.values(grupo)) {
    lista.sort((x, y) => x.persona.nombre.localeCompare(y.persona.nombre, 'es'))
  }
  return grupo
}

/** @returns {Array<Object>} Ausencias de un día (vacío si no hay). */
export const ausenciasDelDia = (grupo, dia) => grupo?.[dia] ?? []

/** @returns {{ visibles: Array, restantes: number }} Las primeras `MAXIMO_AUSENCIAS_POR_DIA` y cuántas quedan. */
export const limitarAusencias = (lista) => ({
  visibles: lista.slice(0, MAXIMO_AUSENCIAS_POR_DIA),
  restantes: Math.max(lista.length - MAXIMO_AUSENCIAS_POR_DIA, 0),
})

/** @returns {string} Por ejemplo «Ausente: Ana», «Vacaciones: Ana» o «Permiso 09:00 a 11:00: Ana». */
export const etiquetaDeAusencia = (ausencia) => {
  const tipo = ausencia.tipo === 'ausente' ? 'Ausente' : etiquetaTipoAusencia(ausencia.tipo)
  const horario = textoHorario(ausencia).replace(/^de /, '')
  return `${horario ? `${tipo} ${horario}` : tipo}: ${ausencia.persona.nombre}`
}

/** @returns {string} «2 personas ausentes», o vacío si nadie falta. */
export const textoDiaConAusencias = (cantidad) => {
  if (cantidad === 0) return ''
  return cantidad === 1 ? '1 persona ausente' : `${cantidad} personas ausentes`
}
