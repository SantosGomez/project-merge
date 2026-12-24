// Kardex de vacaciones e historial anterior al sistema (rebanada 165). Funciones puras, sin Vue ni Quasar.

import { fechaADominioBackend, fechaParaFormulario } from '../../../utils/fechasCaso.js'
import { contarDiasHabiles, diasHabilesDelFormulario } from './vacaciones.js'

const contar = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`

/** Texto de cada columna de un renglón del kardex (`GET /rh/vacaciones/kardex`). */
export const filaDeRenglon = (renglon) => {
  const fila = {
    clave: `${renglon.tipo}-${renglon.id ?? renglon.fecha}`,
    concepto: 'Ingreso',
    detalle: '',
    inicio: fechaParaFormulario(renglon.fecha),
    fin: '',
    tomadas: '',
    conDerecho: '',
    saldo: String(renglon.saldo),
    vigencia: '',
    anulable: false,
    id: renglon.id ?? null,
  }
  if (renglon.tipo === 'aniversario') {
    fila.concepto = `Aniversario del año ${renglon.numero}`
    fila.conDerecho = String(renglon.con_derecho)
    fila.vigencia = fechaParaFormulario(renglon.vigencia)
  } else if (renglon.tipo === 'vencidos') {
    fila.concepto = `Días vencidos del año ${renglon.numero}`
    fila.detalle = `${contar(renglon.dias, 'día', 'días')} sin tomar a tiempo`
  } else if (renglon.tipo === 'vacaciones') {
    fila.concepto = 'Vacaciones'
    fila.detalle = renglon.registro_anterior ? 'Capturadas por RH' : ''
    fila.fin = fechaParaFormulario(renglon.fecha_fin)
    fila.tomadas = String(renglon.tomadas)
    fila.anulable = renglon.registro_anterior
  }
  return fila
}

/** «6 años, 0 meses y 17 días» (vacío sin fecha de ingreso). */
export const textoAntiguedad = (a) =>
  a
    ? `${contar(a.anios, 'año', 'años')}, ${contar(a.meses, 'mes', 'meses')} y ${contar(a.dias, 'día', 'días')}`
    : ''

/** Explica un saldo negativo; vacío si no lo es. `propio` decide entre tú y tercera persona. */
export const textoDeAdelantados = (saldo, propio) => {
  if (!(saldo < 0)) return ''
  const dias = contar(-saldo, 'día', 'días')
  const verbo = saldo === -1 ? 'es' : 'son'
  return `El saldo en negativo ${verbo} ${dias} que ${propio ? 'tomaste' : 'tomó'} por adelantado.`
}

/** @returns {Object} Formulario del historial en blanco. */
export const formularioHistorialVacio = () => ({ fecha_inicio: '', fecha_fin: '', dias: '' })

/** ¿Ya escribió o eligió algo? */
export const hayDatosSinGuardarHistorial = (form) =>
  Object.keys(formularioHistorialVacio()).some((c) => String(form[c] ?? '').trim() !== '')

/** Días hábiles que se proponen para las fechas del formulario; vacío si aún no hay un rango con alguno. */
export const diasPropuestos = (form) => {
  const habiles = diasHabilesDelFormulario(form)
  return habiles ? String(habiles) : ''
}

/**
 * Valida el registro de unas vacaciones ya tomadas (fechas DD-MM-AAAA). El servidor revisa además el traslape y los
 * periodos.
 * @param {{ fecha_inicio: string, fecha_fin: string, dias: string }} form
 * @param {{ fechaIngreso: string, hoy?: Date }} datos - Ingreso en AAAA-MM-DD.
 * @returns {{ valido: boolean, errores: Object, cuerpo: Object|null }}
 */
export const validarFormularioHistorial = (form, { fechaIngreso, hoy = new Date() }) => {
  const errores = {}
  const inicio = fechaADominioBackend(form.fecha_inicio)
  const fin = fechaADominioBackend(form.fecha_fin)
  const mes = String(hoy.getMonth() + 1).padStart(2, '0')
  const hoyIso = `${hoy.getFullYear()}-${mes}-${String(hoy.getDate()).padStart(2, '0')}`
  const sinFecha = 'Escribe un día real con el formato DD-MM-AAAA.'
  if (!inicio) errores.fecha_inicio = sinFecha
  else if (inicio < fechaIngreso) {
    errores.fecha_inicio = `No puede ser anterior al ingreso (${fechaParaFormulario(fechaIngreso)}).`
  }
  if (!fin) errores.fecha_fin = sinFecha
  else if (inicio && fin < inicio) {
    errores.fecha_fin = 'El último día debe ser igual o posterior al primero.'
  } else if (fin > hoyIso) {
    errores.fecha_fin = 'Registra solo vacaciones ya tomadas, de hoy o antes.'
  }
  const texto = String(form.dias ?? '').trim()
  if (!errores.fecha_inicio && !errores.fecha_fin) {
    const habiles = contarDiasHabiles(inicio, fin)
    if (habiles === 0) {
      errores.fecha_fin =
        'Ese rango no tiene ningún día hábil. Elige fechas que incluyan algún día de lunes a viernes.'
    } else if (!/^\d+$/.test(texto) || Number(texto) < 1 || Number(texto) > habiles) {
      errores.dias = `Escribe un número entero de 1 a ${habiles}, los días hábiles de esas fechas.`
    }
  }
  const valido = Object.keys(errores).length === 0
  return {
    valido,
    errores,
    cuerpo: valido ? { fecha_inicio: inicio, fecha_fin: fin, dias: Number(texto) } : null,
  }
}

/** Columnas del kardex, iguales en pantalla y en el PDF. `field` es la propiedad de `filaDeRenglon`. */
export const COLUMNAS_KARDEX = [
  { name: 'concepto', label: 'Concepto', field: 'concepto', align: 'left' },
  { name: 'inicio', label: 'Fecha inicial', field: 'inicio', align: 'left' },
  { name: 'fin', label: 'Fecha final', field: 'fin', align: 'left' },
  { name: 'tomadas', label: 'Tomadas', field: 'tomadas', align: 'right' },
  { name: 'conDerecho', label: 'Con derecho', field: 'conDerecho', align: 'right' },
  { name: 'saldo', label: 'Saldo', field: 'saldo', align: 'right' },
  { name: 'vigencia', label: 'Vigencia', field: 'vigencia', align: 'left' },
]

/** Totales que van bajo los renglones; «Pendientes» solo si hay. */
export const totalesDelKardex = (t) => [
  { etiqueta: 'Con derecho', valor: t.con_derecho },
  { etiqueta: 'Tomadas', valor: t.tomadas },
  { etiqueta: 'Días vencidos', valor: t.vencidos },
  { etiqueta: 'Saldo', valor: t.saldo },
  ...(t.pendientes > 0 ? [{ etiqueta: 'Pendientes', valor: t.pendientes }] : []),
  { etiqueta: 'Disponibles', valor: t.disponibles },
]

/** Cifras de referencia, que no se pueden pedir. */
export const informativosDelKardex = (i) => [
  { etiqueta: 'Proporción del año en curso', valor: i.proporcion },
  { etiqueta: 'Prima vacacional estimada (en días)', valor: i.prima_estimada },
]

export const NOTA_INFORMATIVOS =
  'Son solo de referencia: no se pueden pedir como vacaciones ni cambian los días disponibles.'

// Renglones que caben en una carta con el alto fijo de `KardexImprimir.vue`: la primera lleva además los datos.
const RENGLONES_PRIMERA_HOJA = 20
const RENGLONES_POR_HOJA = 26

/** Reparte las filas en hojas, para repetir el encabezado de la tabla en cada una. */
const enHojas = (filas) => {
  const hojas = [filas.slice(0, RENGLONES_PRIMERA_HOJA)]
  for (let i = RENGLONES_PRIMERA_HOJA; i < filas.length; i += RENGLONES_POR_HOJA) {
    hojas.push(filas.slice(i, i + RENGLONES_POR_HOJA))
  }
  return hojas
}

/**
 * Todo lo que se pinta en el PDF, a partir del kardex ya leído. Siempre en tercera persona: es un documento.
 * @param {Object} kardex - Como lo devuelve la API, con fecha de ingreso.
 * @param {Date} [hoy] - Fecha de emisión (hora local).
 */
export const datosDelKardexImpreso = (kardex, hoy = new Date()) => {
  const mes = String(hoy.getMonth() + 1).padStart(2, '0')
  const dia = String(hoy.getDate()).padStart(2, '0')
  return {
    nombre: kardex.persona.nombre,
    ingreso: fechaParaFormulario(kardex.fecha_ingreso),
    antiguedad: textoAntiguedad(kardex.antiguedad),
    al: fechaParaFormulario(kardex.al),
    emision: `${dia}-${mes}-${hoy.getFullYear()}`,
    hojas: enHojas(kardex.renglones.map(filaDeRenglon)),
    totales: totalesDelKardex(kardex.totales),
    adelantados: textoDeAdelantados(kardex.totales.saldo, false),
    informativos: informativosDelKardex(kardex.informativos),
  }
}

/** Nombre del PDF sin acentos, espacios ni signos. */
export const nombreDelArchivoDeKardex = (kardex) => {
  const persona = kardex.persona.nombre
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  return `kardex-de-vacaciones-${persona}-${kardex.al}.pdf`
}
