// Incapacidades de Recursos Humanos (rebanada 142): etiquetas, días naturales y validación del formulario.
// Funciones puras, sin Vue ni Quasar. Espejo de `Backend/src/utils/rhIncapacidades.js` (una prueba compara
// `contarDiasNaturales`). El formulario usa DD-MM-AAAA; la API, AAAA-MM-DD. Los días son naturales (con fines de semana).

import { fechaADominioBackend, fechaParaFormulario } from '../../../utils/fechasCaso.js'

/** Aviso fijo de la pantalla: el tipo y las observaciones son datos de salud. */
export const AVISO_DATOS_DE_SALUD =
  'Las incapacidades son datos de salud: solo las ve el personal de RH.'

/** Días naturales máximos de una incapacidad, folio y observaciones (igual que el backend). */
export const DIAS_MAXIMOS = 365
export const FOLIO_MAXIMO = 30
export const OBSERVACIONES_MAXIMO = 500

/** Tipos que se eligen en el formulario (el valor es el que guarda la base). */
export const OPCIONES_TIPO_INCAPACIDAD = Object.freeze([
  { value: 'enfermedad_general', label: 'Enfermedad general' },
  { value: 'riesgo_trabajo', label: 'Riesgo de trabajo' },
  { value: 'maternidad', label: 'Maternidad' },
])

/** Clase CSS de cada tipo (los colores salen de la paleta en `IncapacidadesPage.vue`). */
export const CLASE_DE_TIPO = Object.freeze({
  enfermedad_general: 'incapacidad-tipo--general',
  riesgo_trabajo: 'incapacidad-tipo--riesgo',
  maternidad: 'incapacidad-tipo--maternidad',
})

const FOLIO_VALIDO = /^[A-Za-z0-9-]+$/
const MS_POR_DIA = 24 * 60 * 60 * 1000

/** @returns {string} Etiqueta en español del tipo (si no se conoce, el mismo texto). */
export const etiquetaTipoIncapacidad = (tipo) =>
  OPCIONES_TIPO_INCAPACIDAD.find((o) => o.value === tipo)?.label ?? tipo

/** «1 día» / «5 días». */
export const textoDias = (n) => `${n} ${n === 1 ? 'día' : 'días'}`

/** AAAA-MM-DD → Date local a medianoche (sin `new Date('AAAA-MM-DD')`, que se lee como UTC). */
const fechaLocal = (iso) => {
  const [a, m, d] = iso.split('-').map(Number)
  return new Date(a, m - 1, d)
}

/**
 * Días naturales entre dos fechas AAAA-MM-DD, ambas incluidas.
 * @returns {number}
 */
export const contarDiasNaturales = (inicio, fin) => {
  const a = fechaLocal(inicio)
  const b = fechaLocal(fin)
  const dif =
    Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) -
    Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())
  return Math.round(dif / MS_POR_DIA) + 1
}

/** Días del rango del formulario (fechas DD-MM-AAAA), o null si aún no son válidas. */
const diasDelFormulario = (form) => {
  const inicio = fechaADominioBackend(form.fecha_inicio)
  const fin = fechaADominioBackend(form.fecha_fin)
  if (!inicio || !fin || fin < inicio) return null
  return contarDiasNaturales(inicio, fin)
}

/**
 * Texto en vivo bajo las fechas: «Son 5 días.», «Es 1 día.» o vacío mientras faltan fechas válidas.
 * @param {{ fecha_inicio: string, fecha_fin: string }} form - fechas DD-MM-AAAA.
 */
export const resumenDeDiasEnVivo = (form) => {
  const dias = diasDelFormulario(form)
  if (dias === null) return ''
  return dias === 1 ? 'Es 1 día.' : `Son ${dias} días.`
}

/** Años del filtro: del siguiente al actual y tres atrás, de más reciente a más antiguo. */
export const aniosParaFiltro = (hoy = new Date()) =>
  Array.from({ length: 5 }, (_, i) => hoy.getFullYear() + 1 - i)

/** @returns {Object} Formulario en blanco. */
export const formularioIncapacidadVacio = () => ({
  usuario_id: null,
  tipo: '',
  fecha_inicio: '',
  fecha_fin: '',
  folio: '',
  observaciones: '',
})

/** Formulario con los datos de una incapacidad de la API (fechas a DD-MM-AAAA). */
export const formularioDeIncapacidad = (i) => ({
  usuario_id: i.usuario_id,
  tipo: i.tipo,
  fecha_inicio: fechaParaFormulario(i.fecha_inicio),
  fecha_fin: fechaParaFormulario(i.fecha_fin),
  folio: i.folio ?? '',
  observaciones: i.observaciones ?? '',
})

const normalizado = (form) => ({
  usuario_id: form.usuario_id ?? null,
  tipo: form.tipo ?? '',
  fecha_inicio: String(form.fecha_inicio ?? '').trim(),
  fecha_fin: String(form.fecha_fin ?? '').trim(),
  folio: String(form.folio ?? '').trim(),
  observaciones: String(form.observaciones ?? '').trim(),
})

/** ¿El formulario cambió respecto de cómo se abrió? (los espacios sobrantes no cuentan). */
export const hayDatosSinGuardarIncapacidad = (form, original) => {
  const a = normalizado(form)
  const b = normalizado(original)
  return Object.keys(a).some((campo) => a[campo] !== b[campo])
}

const rellenar = (n) => String(n).padStart(2, '0')
const aIso = (f) => `${f.getFullYear()}-${rellenar(f.getMonth() + 1)}-${rellenar(f.getDate())}`

/** Primer y último día que se pueden registrar: un año atrás y un año adelante de hoy (AAAA-MM-DD). */
export const limitesDeFechas = (hoy = new Date()) => ({
  minima: aIso(new Date(hoy.getFullYear() - 1, hoy.getMonth(), hoy.getDate())),
  maxima: aIso(new Date(hoy.getFullYear() + 1, hoy.getMonth(), hoy.getDate())),
})

/**
 * Valida el formulario con los mismos criterios del backend.
 * @param {Object} form - Formulario.
 * @param {{ esAlta: boolean }} opciones - En el alta se pide la persona; en la edición no se envía.
 * @param {Date} [hoy] - Hoy en hora local (inyectable en pruebas).
 * @returns {{ valido: boolean, errores: Object<string, string>, cuerpo: Object|null }}
 */
export const validarFormularioIncapacidad = (form, { esAlta }, hoy = new Date()) => {
  const errores = {}
  const { minima, maxima } = limitesDeFechas(hoy)
  if (esAlta && !form.usuario_id) errores.usuario_id = 'Elige a la persona de la incapacidad.'
  if (!OPCIONES_TIPO_INCAPACIDAD.some((o) => o.value === form.tipo)) {
    errores.tipo = 'Elige el tipo de incapacidad.'
  }
  const inicio = fechaADominioBackend(form.fecha_inicio)
  const fin = fechaADominioBackend(form.fecha_fin)
  if (!inicio) {
    errores.fecha_inicio = 'Escribe un día real con el formato DD-MM-AAAA, por ejemplo 22-12-2026.'
  } else if (inicio < minima) {
    errores.fecha_inicio =
      'El primer día no puede ser de hace más de un año. Elige una fecha más reciente.'
  }
  if (!fin) {
    errores.fecha_fin = 'Escribe el último día con el formato DD-MM-AAAA, por ejemplo 24-12-2026.'
  } else if (inicio && fin < inicio) {
    errores.fecha_fin = 'El último día debe ser igual o posterior al primero.'
  } else if (fin > maxima) {
    errores.fecha_fin =
      'El último día no puede ser de dentro de más de un año. Elige una fecha más cercana.'
  } else if (inicio && contarDiasNaturales(inicio, fin) > DIAS_MAXIMOS) {
    errores.fecha_fin = `La incapacidad no puede durar más de ${DIAS_MAXIMOS} días. Divídela en dos registros.`
  }
  const folio = String(form.folio ?? '').trim()
  if (folio && (folio.length > FOLIO_MAXIMO || !FOLIO_VALIDO.test(folio))) {
    errores.folio = `Usa solo letras, números y guiones, hasta ${FOLIO_MAXIMO} caracteres, o déjalo vacío.`
  }
  const observaciones = String(form.observaciones ?? '').trim()
  if (observaciones.length > OBSERVACIONES_MAXIMO) {
    errores.observaciones = `Las observaciones son muy largas: resúmelas en ${OBSERVACIONES_MAXIMO} letras o menos.`
  }
  const valido = Object.keys(errores).length === 0
  if (!valido) return { valido, errores, cuerpo: null }
  const cuerpo = {
    ...(esAlta ? { usuario_id: form.usuario_id } : {}),
    tipo: form.tipo,
    fecha_inicio: inicio,
    fecha_fin: fin,
    folio: folio || null,
    observaciones: observaciones || null,
  }
  return { valido, errores, cuerpo }
}
