// Vacaciones de Recursos Humanos (rebanada 141): días hábiles, saldo en vivo y validación del formulario.
// Funciones puras, sin Vue ni Quasar. Espejo de `Backend/src/utils/rhVacaciones.js` (una prueba compara
// `contarDiasHabiles`). Los días se cuentan de lunes a viernes y no se descuentan días festivos.

import { fechaADominioBackend, fechaParaFormulario } from '../../../utils/fechasCaso.js'
import { DIAS_ATRAS_PERMITIDOS, MOTIVO_MAXIMO } from './solicitudes.js'

/** Texto que explica cómo se cuentan los días (se muestra en las pantallas). */
export const AVISO_DIAS_HABILES =
  'Las vacaciones se cuentan solo en días hábiles (de lunes a viernes). No se descuentan días festivos.'

const rellenar = (n) => String(n).padStart(2, '0')

/** AAAA-MM-DD → Date local a medianoche (sin `new Date('AAAA-MM-DD')`, que se lee como UTC). */
const fechaLocal = (iso) => {
  const [a, m, d] = iso.split('-').map(Number)
  return new Date(a, m - 1, d)
}

/**
 * Días de lunes a viernes entre dos fechas AAAA-MM-DD, ambas incluidas (0 si el rango va al revés).
 * @param {string} inicio
 * @param {string} fin
 * @returns {number}
 */
export const contarDiasHabiles = (inicio, fin) => {
  const hasta = fechaLocal(fin)
  let total = 0
  for (
    let dia = fechaLocal(inicio);
    dia <= hasta;
    dia = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate() + 1)
  ) {
    const diaDeSemana = dia.getDay()
    if (diaDeSemana !== 0 && diaDeSemana !== 6) total += 1
  }
  return total
}

/** «1 día hábil» / «5 días hábiles». */
export const textoDiasHabiles = (n) => `${n} ${n === 1 ? 'día hábil' : 'días hábiles'}`

/** @returns {Object} Formulario de vacaciones en blanco. */
export const formularioVacacionesVacio = () => ({ fecha_inicio: '', fecha_fin: '', motivo: '' })

/** ¿Ya escribió o eligió algo? (el motivo solo con espacios no cuenta). */
export const hayDatosSinGuardarVacaciones = (form) =>
  ['fecha_inicio', 'fecha_fin'].some((c) => String(form[c] ?? '').trim()) ||
  String(form.motivo ?? '').trim() !== ''

/**
 * Días hábiles del rango del formulario, o null si las fechas aún no son válidas.
 * @param {{ fecha_inicio: string, fecha_fin: string }} form - fechas DD-MM-AAAA.
 * @returns {number|null}
 */
export const diasHabilesDelFormulario = (form) => {
  const inicio = fechaADominioBackend(form.fecha_inicio)
  const fin = fechaADominioBackend(form.fecha_fin)
  if (!inicio || !fin || fin < inicio) return null
  return contarDiasHabiles(inicio, fin)
}

/**
 * Texto en vivo bajo las fechas: «Son 5 días hábiles. Te quedarían 7 disponibles.» o por qué no se puede.
 * @param {Object} form - Formulario de vacaciones.
 * @param {number} disponibles - Días disponibles del saldo.
 * @returns {{ texto: string, excede: boolean }} `texto` vacío mientras faltan fechas.
 */
export const resumenEnVivo = (form, disponibles) => {
  const dias = diasHabilesDelFormulario(form)
  if (dias === null) return { texto: '', excede: false }
  if (dias === 0) {
    return {
      texto:
        'Ese rango no tiene ningún día hábil. Elige fechas que incluyan algún día de lunes a viernes.',
      excede: true,
    }
  }
  if (dias > disponibles) {
    return {
      texto: `Son ${textoDiasHabiles(dias)} y solo tienes ${Math.max(disponibles, 0)} disponibles. Elige menos días.`,
      excede: true,
    }
  }
  return {
    texto: `Son ${textoDiasHabiles(dias)}. Te quedarían ${disponibles - dias} disponibles.`,
    excede: false,
  }
}

/** Primer día que se puede pedir: hoy menos 30 días (AAAA-MM-DD), igual que el backend. */
export const fechaMinimaDeVacaciones = (hoy = new Date()) => {
  const f = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - DIAS_ATRAS_PERMITIDOS)
  return `${f.getFullYear()}-${rellenar(f.getMonth() + 1)}-${rellenar(f.getDate())}`
}

/**
 * Valida el formulario de vacaciones con los mismos criterios del backend.
 * @param {Object} form - Formulario de vacaciones.
 * @param {number} disponibles - Días disponibles del saldo.
 * @param {Date} [hoy] - Hoy en hora local (inyectable en pruebas).
 * @returns {{ valido: boolean, errores: Object<string, string>, cuerpo: Object|null }}
 */
export const validarFormularioVacaciones = (form, disponibles, hoy = new Date()) => {
  const errores = {}
  const inicio = fechaADominioBackend(form.fecha_inicio)
  const fin = fechaADominioBackend(form.fecha_fin)
  if (!inicio) {
    errores.fecha_inicio = 'Escribe un día real con el formato DD-MM-AAAA, por ejemplo 22-12-2026.'
  } else if (inicio < fechaMinimaDeVacaciones(hoy)) {
    errores.fecha_inicio = `No puedes pedir vacaciones que empezaron hace más de ${DIAS_ATRAS_PERMITIDOS} días. Elige una fecha más reciente.`
  }
  if (!fin) {
    errores.fecha_fin = 'Escribe el último día con el formato DD-MM-AAAA, por ejemplo 24-12-2026.'
  } else if (inicio && fin < inicio) {
    errores.fecha_fin = 'El último día debe ser igual o posterior al primero.'
  }
  if (!errores.fecha_inicio && !errores.fecha_fin) {
    const dias = contarDiasHabiles(inicio, fin)
    if (dias === 0) {
      errores.fecha_fin =
        'Ese rango no tiene ningún día hábil. Elige fechas que incluyan algún día de lunes a viernes.'
    } else if (dias > disponibles) {
      errores.fecha_fin = `Son ${textoDiasHabiles(dias)} y solo tienes ${Math.max(disponibles, 0)} disponibles. Elige menos días.`
    }
  }
  const motivo = String(form.motivo ?? '').trim()
  if (motivo.length > MOTIVO_MAXIMO) {
    errores.motivo = `El motivo es muy largo: resúmelo en ${MOTIVO_MAXIMO} letras o menos.`
  }
  const valido = Object.keys(errores).length === 0
  return {
    valido,
    errores,
    cuerpo: valido ? { tipo: 'vacaciones', fecha_inicio: inicio, fecha_fin: fin, motivo } : null,
  }
}

/** Etiqueta del tipo de solicitud: «Vacaciones» o «Permiso». */
export const etiquetaTipoSolicitud = (tipo) => (tipo === 'vacaciones' ? 'Vacaciones' : 'Permiso')

/** Resumen de un saldo para la tarjeta: «Te corresponden 26 días…» sin cálculos en el componente. */
export const textoProximoAniversario = (saldo) => {
  const p = saldo?.proximo_aniversario
  if (!p) return ''
  return `Tu próximo aniversario es el ${fechaParaFormulario(p.fecha)}: traerá ${p.dias} días.`
}

/** Antigüedad en texto: «Sin años cumplidos» / «1 año cumplido» / «5 años cumplidos». */
export const textoAniosCumplidos = (n) => {
  if (!n) return 'Sin años cumplidos'
  return `${n} ${n === 1 ? 'año cumplido' : 'años cumplidos'}`
}

/** Primer año que se acepta como fecha de ingreso (igual que el backend). */
export const FECHA_INGRESO_MINIMA = '1950-01-01'

/**
 * Valida la fecha de ingreso escrita en el formulario (DD-MM-AAAA). Vacía significa «sin fecha» (la borra).
 * @param {string} texto - Fecha del formulario.
 * @param {Date} [hoy] - Hoy en hora local (inyectable en pruebas).
 * @returns {{ valido: boolean, error: string, fecha: string|null }} `fecha` en AAAA-MM-DD, o null si queda vacía.
 */
export const validarFechaIngreso = (texto, hoy = new Date()) => {
  if (!String(texto ?? '').trim()) return { valido: true, error: '', fecha: null }
  const fecha = fechaADominioBackend(texto)
  if (!fecha) {
    return {
      valido: false,
      error: 'Escribe un día real con el formato DD-MM-AAAA, por ejemplo 15-03-2021.',
      fecha: null,
    }
  }
  const hoyIso = `${hoy.getFullYear()}-${rellenar(hoy.getMonth() + 1)}-${rellenar(hoy.getDate())}`
  if (fecha > hoyIso) {
    return { valido: false, error: 'La fecha de ingreso no puede ser futura.', fecha: null }
  }
  if (fecha < FECHA_INGRESO_MINIMA) {
    return {
      valido: false,
      error: 'La fecha de ingreso no puede ser anterior a 1950.',
      fecha: null,
    }
  }
  return { valido: true, error: '', fecha }
}

/**
 * Antigüedad que cubre un tramo de la política: «1 año», «2 años», «6 a 10 años» o «31 años o más».
 * @param {Array<{ anios_desde: number }>} politica - Tramos de menor a mayor.
 * @param {number} indice - Posición del tramo.
 * @returns {string}
 */
export const etiquetaDeTramo = (politica, indice) => {
  const desde = politica[indice].anios_desde
  const siguiente = politica[indice + 1]?.anios_desde
  if (siguiente === undefined) return `${desde} años o más`
  const hasta = siguiente - 1
  if (hasta === desde) return `${desde} ${desde === 1 ? 'año' : 'años'}`
  return `${desde} a ${hasta} años`
}

/** Valida los días de un tramo: entero de `minimo` a 60. @returns {string} Error, o vacío si es válido. */
export const errorDeDiasDeTramo = (valor, minimo) => {
  const texto = String(valor ?? '').trim()
  if (!/^\d{1,3}$/.test(texto))
    return `Escribe un número entero de días, de ${minimo} a ${DIAS_MAXIMOS_POR_ANIO}.`
  const dias = Number(texto)
  if (dias < minimo)
    return `La ley da como mínimo ${minimo} días a este tramo. Escribe ${minimo} o más.`
  if (dias > DIAS_MAXIMOS_POR_ANIO) return `El máximo es ${DIAS_MAXIMOS_POR_ANIO} días.`
  return ''
}

/** Tope de días por tramo (igual que el backend). */
export const DIAS_MAXIMOS_POR_ANIO = 60
