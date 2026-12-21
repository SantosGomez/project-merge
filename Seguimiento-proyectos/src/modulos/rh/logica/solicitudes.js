// Solicitudes de permiso de Recursos Humanos (rebanada 140): etiquetas, resúmenes y validación del formulario.
// Funciones puras, sin Vue ni Quasar. El formulario usa DD-MM-AAAA y HH:MM; la API, AAAA-MM-DD y HH:MM.

import { fechaADominioBackend, fechaParaFormulario } from '../../../utils/fechasCaso.js'

/** Largo máximo del motivo (igual que la columna y el backend). */
export const MOTIVO_MAXIMO = 500
/** Cuántos días hacia atrás se acepta el inicio de un permiso (igual que el backend). */
export const DIAS_ATRAS_PERMITIDOS = 30

/** Texto visible de cada estado; el color nunca es el único indicador. */
export const ETIQUETAS_ESTADO = Object.freeze({
  pendiente: 'Pendiente',
  aprobada: 'Aprobada',
  rechazada: 'Rechazada',
  cancelada: 'Cancelada',
})

/** Clase CSS de cada estado (los colores salen de la paleta en `SolicitudRhItem.vue`). */
export const CLASE_DE_ESTADO = Object.freeze({
  pendiente: 'solicitud-estado--pendiente',
  aprobada: 'solicitud-estado--aprobada',
  rechazada: 'solicitud-estado--rechazada',
  cancelada: 'solicitud-estado--cancelada',
})

/** Tipos de permiso que se eligen en el formulario. */
export const OPCIONES_TIPO_PERMISO = Object.freeze([
  { value: 'dia', label: 'Día completo' },
  { value: 'horas', label: 'Por horas' },
])

const FORMATO_HORA = /^([01]\d|2[0-3]):[0-5]\d$/
const rellenar = (n) => String(n).padStart(2, '0')

/**
 * @param {string} estado - Estado guardado.
 * @returns {string} Etiqueta en español (si no se conoce, el mismo texto).
 */
export const etiquetaEstadoSolicitud = (estado) => ETIQUETAS_ESTADO[estado] ?? estado

/** ¿La pidió la propia cuenta? (`session.id` es texto: se compara por número). Nadie resuelve la suya. */
export const esSolicitudPropia = (solicitud, usuarioId) =>
  usuarioId != null && Number(solicitud.usuario_id) === Number(usuarioId)

/**
 * Fechas de una solicitud: «22-12-2026» o «22-12-2026 al 24-12-2026».
 * @param {{ fecha_inicio: string, fecha_fin: string }} solicitud - fechas AAAA-MM-DD de la API.
 * @returns {string}
 */
export const resumenDePeriodo = ({ fecha_inicio: inicio, fecha_fin: fin }) =>
  inicio === fin
    ? fechaParaFormulario(inicio)
    : `${fechaParaFormulario(inicio)} al ${fechaParaFormulario(fin)}`

/**
 * Horario de una solicitud: «de 09:00 a 11:30», o «Día completo» si no tiene horas.
 * @param {{ hora_inicio: string|null, hora_fin: string|null }} solicitud
 * @returns {string}
 */
export const resumenDeHoras = ({ hora_inicio: inicio, hora_fin: fin }) =>
  inicio ? `de ${inicio} a ${fin}` : 'Día completo'

/**
 * Quién resolvió y cuándo, solo en las aprobadas y rechazadas.
 * @param {Object} solicitud - Solicitud de la API.
 * @returns {string} Por ejemplo «Aprobada por Lucía el 21-12-2026»; vacío si no se resolvió.
 */
export const textoDeResolucion = (solicitud) => {
  if (solicitud.estado !== 'aprobada' && solicitud.estado !== 'rechazada') return ''
  const quien = solicitud.nombre_resuelto_por ? ` por ${solicitud.nombre_resuelto_por}` : ''
  const cuando = solicitud.resuelto_en ? ` el ${fechaParaFormulario(solicitud.resuelto_en)}` : ''
  return `${etiquetaEstadoSolicitud(solicitud.estado)}${quien}${cuando}`
}

/** @returns {Object} Formulario de permiso en blanco (día completo). */
export const formularioVacio = () => ({
  modo: 'dia',
  fecha_inicio: '',
  fecha_fin: '',
  hora_inicio: '',
  hora_fin: '',
  motivo: '',
})

/**
 * @param {Object} form - Formulario de permiso.
 * @returns {boolean} true si la persona ya escribió o eligió algo (el motivo solo con espacios no cuenta).
 */
export const hayDatosSinGuardar = (form) =>
  ['fecha_inicio', 'fecha_fin', 'hora_inicio', 'hora_fin'].some((c) =>
    String(form[c] ?? '').trim(),
  ) || String(form.motivo ?? '').trim() !== ''

/**
 * Primer día que se puede pedir: hoy menos 30 días (AAAA-MM-DD).
 * @param {Date} [hoy] - Hoy en hora local (inyectable en pruebas).
 * @returns {string}
 */
export const fechaMinimaDePermiso = (hoy = new Date()) => {
  const f = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - DIAS_ATRAS_PERMITIDOS)
  return `${f.getFullYear()}-${rellenar(f.getMonth() + 1)}-${rellenar(f.getDate())}`
}

/**
 * Cuerpo de POST /rh/solicitudes a partir del formulario ya validado.
 * @param {Object} form - Formulario de permiso.
 * @returns {{ fecha_inicio: string, fecha_fin: string, hora_inicio: string|null, hora_fin: string|null, motivo: string }}
 */
export const cuerpoDeSolicitud = (form) => {
  const inicio = fechaADominioBackend(form.fecha_inicio)
  const porHoras = form.modo === 'horas'
  return {
    fecha_inicio: inicio,
    fecha_fin: porHoras ? inicio : fechaADominioBackend(form.fecha_fin),
    hora_inicio: porHoras ? form.hora_inicio : null,
    hora_fin: porHoras ? form.hora_fin : null,
    motivo: String(form.motivo ?? '').trim(),
  }
}

/**
 * Valida el formulario de permiso con los mismos criterios del backend.
 * @param {Object} form - Formulario de permiso.
 * @param {Date} [hoy] - Hoy en hora local (inyectable en pruebas).
 * @returns {{ valido: boolean, errores: Object<string, string>, cuerpo: Object|null }}
 */
export const validarFormularioPermiso = (form, hoy = new Date()) => {
  const errores = {}
  const porHoras = form.modo === 'horas'

  const inicio = fechaADominioBackend(form.fecha_inicio)
  if (!inicio) {
    errores.fecha_inicio = 'Escribe un día real con el formato DD-MM-AAAA, por ejemplo 22-12-2026.'
  } else if (inicio < fechaMinimaDePermiso(hoy)) {
    errores.fecha_inicio = `No puedes pedir un permiso que empezó hace más de ${DIAS_ATRAS_PERMITIDOS} días. Elige una fecha más reciente.`
  }

  if (!porHoras) {
    const fin = fechaADominioBackend(form.fecha_fin)
    if (!fin) {
      errores.fecha_fin = 'Escribe el último día con el formato DD-MM-AAAA, por ejemplo 24-12-2026.'
    } else if (inicio && fin < inicio) {
      errores.fecha_fin = 'El último día debe ser igual o posterior al primero.'
    }
  } else {
    const horaInicio = String(form.hora_inicio ?? '').trim()
    const horaFin = String(form.hora_fin ?? '').trim()
    if (!horaInicio) errores.hora_inicio = 'Elige la hora de inicio.'
    else if (!FORMATO_HORA.test(horaInicio)) {
      errores.hora_inicio = 'Escribe la hora en formato HH:MM de 24 horas, por ejemplo 09:00.'
    }
    if (!horaFin) errores.hora_fin = 'Elige la hora de fin.'
    else if (!FORMATO_HORA.test(horaFin)) {
      errores.hora_fin = 'Escribe la hora en formato HH:MM de 24 horas, por ejemplo 11:00.'
    } else if (!errores.hora_inicio && horaFin <= horaInicio) {
      errores.hora_fin = 'La hora de fin debe ser posterior a la de inicio.'
    }
  }

  const motivo = String(form.motivo ?? '').trim()
  if (!motivo)
    errores.motivo = 'Escribe el motivo del permiso para que Recursos Humanos lo entienda.'
  else if (motivo.length > MOTIVO_MAXIMO) {
    errores.motivo = `El motivo es muy largo: resúmelo en ${MOTIVO_MAXIMO} letras o menos.`
  }

  const valido = Object.keys(errores).length === 0
  return { valido, errores, cuerpo: valido ? cuerpoDeSolicitud(form) : null }
}
