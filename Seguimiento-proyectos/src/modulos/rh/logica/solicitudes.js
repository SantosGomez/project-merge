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

/** Tipos de motivo del pase de salida (igual que el backend). */
export const OPCIONES_MOTIVO = Object.freeze([
  { value: 'personal', label: 'Personal' },
  { value: 'salud', label: 'Salud' },
  { value: 'particular', label: 'Particular' },
  { value: 'comision', label: 'Comisión' },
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
 * @param {string|null} [tipo] - Valor guardado.
 * @returns {string} Etiqueta del motivo, o vacío en las solicitudes que no lo tienen.
 */
export const etiquetaDeMotivo = (tipo) => OPCIONES_MOTIVO.find((o) => o.value === tipo)?.label ?? ''

const minutosDe = (hora) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3))

/**
 * @param {string} inicio - HH:MM.
 * @param {string} fin - HH:MM.
 * @returns {string} «2 h 30 min», o vacío si las horas no están completas o el fin no es posterior.
 */
export const textoDeDuracion = (inicio, fin) => {
  if (!FORMATO_HORA.test(inicio ?? '') || !FORMATO_HORA.test(fin ?? '')) return ''
  const total = minutosDe(fin) - minutosDe(inicio)
  if (total <= 0) return ''
  const horas = Math.floor(total / 60)
  const minutos = total % 60
  return [horas ? `${horas} h` : '', minutos ? `${minutos} min` : ''].filter(Boolean).join(' ')
}

/**
 * Reposición de horas: «23-12-2026 de 17:00 a 19:30 (2 h 30 min)».
 * @param {Object} solicitud - Solicitud de la API.
 * @returns {string} Vacío si no hay reposición.
 */
export const resumenDeReposicion = ({
  reposicion_fecha: fecha,
  reposicion_hora_inicio: inicio,
  reposicion_hora_fin: fin,
}) =>
  fecha
    ? `${fechaParaFormulario(fecha)} de ${inicio} a ${fin} (${textoDeDuracion(inicio, fin)})`
    : ''

/**
 * En qué va la reposición de un permiso aprobado (rebanada 164).
 * @param {Object} solicitud - Solicitud de la API.
 * @param {Date} [hoy] - Hoy en hora local (inyectable en pruebas).
 * @returns {{ cumplida: boolean, disponible: boolean, texto: string }|null} null si no hay nada que confirmar;
 *   `disponible` es falso antes del día en que se reponen las horas.
 */
export const confirmacionDeReposicion = (solicitud, hoy = new Date()) => {
  const { estado, reposicion_fecha: dia, reposicion_confirmada_en: cuando } = solicitud
  if (estado !== 'aprobada' || !dia) return null
  if (cuando) {
    const quien = solicitud.nombre_reposicion_confirmada_por
    const confirmo = quien ? `Lo confirmó ${quien}` : 'Se confirmó'
    return {
      cumplida: true,
      disponible: true,
      texto: `Horas repuestas. ${confirmo} el ${fechaParaFormulario(cuando)}.`,
    }
  }
  const hoyIso = `${hoy.getFullYear()}-${rellenar(hoy.getMonth() + 1)}-${rellenar(hoy.getDate())}`
  const disponible = dia <= hoyIso
  return {
    cumplida: false,
    disponible,
    texto: disponible
      ? 'Falta confirmar que se repusieron las horas.'
      : `Se podrá confirmar desde el ${fechaParaFormulario(dia)}.`,
  }
}

/**
 * Quién resolvió y cuándo, solo en las aprobadas y rechazadas.
 * @param {Object} solicitud - Solicitud de la API.
 * @returns {string} Por ejemplo «Aprobada por Lucía el 21-12-2026»; vacío si no se resolvió.
 */
export const textoDeResolucion = (solicitud) => {
  if (solicitud.estado !== 'aprobada' && solicitud.estado !== 'rechazada') return ''
  // Sin quién ni cuándo («Horas repuestas») solo repetiría la etiqueta del estado.
  if (!solicitud.nombre_resuelto_por && !solicitud.resuelto_en) return ''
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
  tipo_motivo: '',
  motivo: '',
  reponer: false,
  reposicion_fecha: '',
  reposicion_hora_inicio: '',
  reposicion_hora_fin: '',
})

/**
 * @param {Object} form - Formulario de permiso.
 * @returns {boolean} true si la persona ya escribió o eligió algo (el motivo solo con espacios no cuenta).
 */
export const hayDatosSinGuardar = (form) =>
  [
    'fecha_inicio',
    'fecha_fin',
    'hora_inicio',
    'hora_fin',
    'tipo_motivo',
    'motivo',
    'reposicion_fecha',
    'reposicion_hora_inicio',
    'reposicion_hora_fin',
  ].some((c) => String(form[c] ?? '').trim()) || form.reponer === true

/** ¿Se envía y se revisa la reposición? Solo en permisos por horas con el interruptor activado. */
const conReposicion = (form) => form.modo === 'horas' && form.reponer === true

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
 * @returns {Object} Fechas AAAA-MM-DD, horas, `tipo_motivo`, `motivo` y, solo si se repone, los campos `reposicion_*`.
 */
export const cuerpoDeSolicitud = (form) => {
  const inicio = fechaADominioBackend(form.fecha_inicio)
  const porHoras = form.modo === 'horas'
  return {
    fecha_inicio: inicio,
    fecha_fin: porHoras ? inicio : fechaADominioBackend(form.fecha_fin),
    hora_inicio: porHoras ? form.hora_inicio : null,
    hora_fin: porHoras ? form.hora_fin : null,
    tipo_motivo: form.tipo_motivo,
    motivo: String(form.motivo ?? '').trim(),
    ...(conReposicion(form) && {
      reposicion_fecha: fechaADominioBackend(form.reposicion_fecha),
      reposicion_hora_inicio: form.reposicion_hora_inicio,
      reposicion_hora_fin: form.reposicion_hora_fin,
    }),
  }
}

/** Revisa un par de horas HH:MM y anota el error en el campo que corresponda. */
const validarHoras = (form, errores, campoInicio, campoFin) => {
  const inicio = String(form[campoInicio] ?? '').trim()
  const fin = String(form[campoFin] ?? '').trim()
  if (!inicio) errores[campoInicio] = 'Elige la hora de inicio.'
  else if (!FORMATO_HORA.test(inicio)) {
    errores[campoInicio] = 'Escribe la hora en formato HH:MM de 24 horas, por ejemplo 09:00.'
  }
  if (!fin) errores[campoFin] = 'Elige la hora de fin.'
  else if (!FORMATO_HORA.test(fin)) {
    errores[campoFin] = 'Escribe la hora en formato HH:MM de 24 horas, por ejemplo 11:00.'
  } else if (!errores[campoInicio] && fin <= inicio) {
    errores[campoFin] = 'La hora de fin debe ser posterior a la de inicio.'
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
    validarHoras(form, errores, 'hora_inicio', 'hora_fin')
  }

  if (conReposicion(form)) {
    const dia = fechaADominioBackend(form.reposicion_fecha)
    if (!dia) {
      errores.reposicion_fecha =
        'Escribe un día real con el formato DD-MM-AAAA, por ejemplo 23-12-2026.'
    }
    validarHoras(form, errores, 'reposicion_hora_inicio', 'reposicion_hora_fin')
    const horasCompletas = [
      'hora_inicio',
      'hora_fin',
      'reposicion_hora_inicio',
      'reposicion_hora_fin',
    ].every((c) => !errores[c])
    if (
      dia &&
      dia === inicio &&
      horasCompletas &&
      form.reposicion_hora_inicio < form.hora_fin &&
      form.reposicion_hora_fin > form.hora_inicio
    ) {
      errores.reposicion_hora_inicio =
        'Las horas repuestas se enciman con las del permiso. Elige otro horario u otro día.'
    }
  }

  if (!etiquetaDeMotivo(form.tipo_motivo)) errores.tipo_motivo = 'Elige el motivo del permiso.'

  const motivo = String(form.motivo ?? '').trim()
  if (!motivo)
    errores.motivo = 'Describe el motivo del permiso para que Recursos Humanos lo entienda.'
  else if (motivo.length > MOTIVO_MAXIMO) {
    errores.motivo = `La descripción es muy larga: resúmela en ${MOTIVO_MAXIMO} letras o menos.`
  }

  const valido = Object.keys(errores).length === 0
  return { valido, errores, cuerpo: valido ? cuerpoDeSolicitud(form) : null }
}
