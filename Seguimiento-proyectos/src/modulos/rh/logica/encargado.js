// Visto bueno del encargado (rebanadas 157 y 163): a quién espera cada solicitud, datos de la persona, equipos y
// áreas. Funciones puras, sin Vue ni Quasar. Quién es el encargado de cada quien lo decide el servidor.

import { fechaParaFormulario } from '../../../utils/fechasCaso.js'
import { validarFechaIngreso } from './vacaciones.js'

/** Largo máximo del área (igual que la columna). */
export const AREA_MAXIMA = 80

/** Opción de «Cambiar encargado» que manda la solicitud directo a Recursos Humanos. */
export const DIRECTO_A_RH = Object.freeze({
  value: 'rh',
  label: 'Pasar directo a Recursos Humanos',
})

/**
 * @param {Object} solicitud - Solicitud de la API (con `paso`).
 * @returns {string} A quién espera, o vacío si ya terminó.
 */
export const textoDeEspera = (solicitud) => {
  const { paso, nombre_encargado: encargado } = solicitud
  if (paso === 'encargado') return `Espera a ${encargado ?? 'su encargado'}`
  if (paso !== 'rh') return ''
  return solicitud.requiere_administrador
    ? 'Espera a un administrador'
    : 'Espera a Recursos Humanos'
}

/**
 * @param {Object} solicitud - Solicitud de la API.
 * @returns {string} «Autorizada por Lucía el 22-12-2026»; vacío si no hubo visto bueno o el encargado la rechazó.
 */
export const textoDeVistoBueno = (solicitud) => {
  const { estado, nombre_encargado: encargado, encargado_resuelto_en: cuando } = solicitud
  const laRechazo = estado === 'rechazada' && solicitud.nombre_resuelto_por === encargado
  if (!cuando || !encargado || laRechazo) return ''
  return `Autorizada por ${encargado} el ${fechaParaFormulario(cuando)}`
}

/**
 * ¿Puede Recursos Humanos resolverla ya? Mientras espera al encargado, solo ese encargado; la de una encargada de
 * área, solo un administrador (rol general).
 */
export const puedeResolverEnRh = (solicitud, usuarioId, rol) =>
  (!solicitud.requiere_administrador || rol === 'administrador') &&
  (solicitud.paso !== 'encargado' || Number(solicitud.encargado_id) === Number(usuarioId))

/**
 * Aviso al enviar una solicitud nueva: dice a quién le llegó.
 * @param {Object} solicitud - La que devolvió la API.
 * @param {{ vacaciones?: boolean }} [opciones]
 * @returns {string}
 */
export const textoDeEnvio = (solicitud, { vacaciones = false } = {}) => {
  const queSeEnvio = vacaciones ? 'Tus vacaciones se enviaron' : 'Tu solicitud se envió'
  if (solicitud?.paso !== 'encargado') {
    const destino = solicitud?.requiere_administrador ? 'un administrador' : 'Recursos Humanos'
    return `${queSeEnvio} a ${destino}.`
  }
  const autorice = vacaciones ? 'las autorice' : 'la autorice'
  return `${queSeEnvio} a ${solicitud.nombre_encargado ?? 'tu encargado'} para que ${autorice}.`
}

/**
 * @param {Array<{ id: number, nombre: string }>} personas
 * @param {Array<number|null>} [excluidas] - Ids que no se pueden elegir.
 * @returns {Array<{ value: number, label: string }>} Opciones de un `q-select`.
 */
export const opcionesDePersonas = (personas, excluidas = []) =>
  personas
    .filter((p) => !excluidas.some((id) => id != null && Number(id) === Number(p.id)))
    .map((p) => ({ value: p.id, label: p.nombre }))

/**
 * ¿El encargado guardado ya no tiene acceso al módulo? Entonces no puede autorizar y las solicitudes nuevas van
 * directo a Recursos Humanos.
 * @param {number|null} encargadoId
 * @param {Array<{ id: number }>} personas - Todas las personas con acceso al módulo.
 */
export const encargadoSinAcceso = (encargadoId, personas) =>
  encargadoId != null && !personas.some((p) => Number(p.id) === Number(encargadoId))

const sinAcentos = (texto) =>
  String(texto)
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

/** Opciones cuyo nombre contiene lo escrito, sin importar acentos ni mayúsculas. */
export const filtrarPersonas = (opciones, texto) => {
  const buscado = sinAcentos(texto ?? '').trim()
  return opciones.filter((o) => sinAcentos(o.label).includes(buscado))
}

const areaLimpia = (area) => String(area ?? '').trim() || null

/**
 * @param {{ fecha: string, area: string|null, encargado_id: number|null }} form - fecha en DD-MM-AAAA.
 * @param {Date} [hoy] - Hoy en hora local (inyectable en pruebas).
 * @returns {{ valido: boolean, errores: Object<string, string>, fechaIngreso: string|null, area: string|null, encargado_id: number|null }}
 */
export const validarDatosDePersona = (form, hoy = new Date()) => {
  const errores = {}
  const ingreso = validarFechaIngreso(form.fecha, hoy)
  if (!ingreso.valido) errores.fecha = ingreso.error
  const area = areaLimpia(form.area)
  if (area && area.length > AREA_MAXIMA) {
    errores.area = `El área es muy larga: resúmela en ${AREA_MAXIMA} letras o menos.`
  }
  return {
    valido: Object.keys(errores).length === 0,
    errores,
    fechaIngreso: ingreso.fecha,
    area,
    encargado_id: form.encargado_id ?? null,
  }
}

/** ¿Cambió algo en el diálogo de la persona? Los espacios sobrantes no cuentan. */
export const hayCambiosEnPersona = (actual, inicial) =>
  String(actual.fecha ?? '').trim() !== String(inicial.fecha ?? '').trim() ||
  areaLimpia(actual.area) !== areaLimpia(inicial.area) ||
  (actual.encargado_id ?? null) !== (inicial.encargado_id ?? null)

const ORIGENES = { manual: 'elegido por RH', contador: 'por su contador', area: 'por su área' }

/**
 * @param {{ nombre: string, origen: string }|null} encargado - Como lo devuelve la lista de personas.
 * @returns {string} «Encargado: Ana · por su área» o «Sin encargado».
 */
export const textoDeEncargado = (encargado) =>
  encargado ? `Encargado: ${encargado.nombre} · ${ORIGENES[encargado.origen]}` : 'Sin encargado'

/**
 * Quién resulta al elegir «Automático» en los datos de una persona. Lo calcula el servidor con el área guardada; si se
 * cambió en el diálogo, se sabrá al guardar.
 * @param {Object} persona - De `GET /rh/vacaciones/empleados`.
 * @param {string} areaElegida - Área del diálogo (vacía si ninguna).
 */
export const textoDeAutomatico = (persona, areaElegida) => {
  if (persona?.requiere_administrador) {
    return 'Automático: ninguno, porque es encargada de área; sus solicitudes las aprueba un administrador.'
  }
  const automatico = persona?.encargado_automatico
  // El contador al que apoya gana al área: cambiarla no lo mueve.
  if (automatico?.origen !== 'contador' && areaElegida !== (persona?.area ?? '')) {
    return 'Cambiaste el área: quién resulta se verá al guardar.'
  }
  if (!automatico)
    return 'Automático: sin encargado; sus solicitudes van directo a Recursos Humanos.'
  const aviso = automatico.con_acceso
    ? ''
    : ' No tiene acceso a este módulo: sus solicitudes van directo a Recursos Humanos.'
  return `Automático: ${automatico.nombre}, ${ORIGENES[automatico.origen]}.${aviso}`
}

/** Línea de «Mis solicitudes» sobre quién autoriza (respuesta de `GET /rh/equipo`). */
export const textoDeMiEncargado = ({ encargado, requiere_administrador: requiere }) => {
  if (encargado) return `Tu encargado: ${encargado.nombre}`
  return requiere
    ? 'Tus solicitudes las aprueba un administrador.'
    : 'Tus solicitudes van directo a Recursos Humanos.'
}

const porNombre = (a, b) => a.nombre.localeCompare(b.nombre, 'es')

/**
 * Las personas del módulo por encargado.
 * @param {Array<Object>} empleados - De `GET /rh/vacaciones/empleados`.
 * @returns {{ equipos: Array<{ id: number, nombre: string, conAcceso: boolean, personas: Array }>, sinEncargado: Array,
 *   encargadasDeArea: Array }} Las encargadas de área van aparte y, con encargado elegido a mano, también en su equipo.
 */
export const agruparEquipos = (empleados) => {
  const equipos = new Map()
  const sinEncargado = []
  const encargadasDeArea = []
  for (const { id, nombre, area_efectiva: area, encargado, ...resto } of empleados) {
    const persona = { id, nombre, area: area ?? null }
    if (resto.requiere_administrador) encargadasDeArea.push(persona)
    if (encargado) {
      if (!equipos.has(encargado.id)) {
        equipos.set(encargado.id, {
          id: encargado.id,
          nombre: encargado.nombre,
          conAcceso: encargado.con_acceso,
          personas: [],
        })
      }
      equipos.get(encargado.id).personas.push(persona)
    } else if (!resto.requiere_administrador) {
      sinEncargado.push(persona)
    }
  }
  return { equipos: [...equipos.values()].sort(porNombre), sinEncargado, encargadasDeArea }
}

/** Busca por persona o por encargado: con el encargado se ve su equipo completo. */
export const filtrarEquipos = (grupos, texto) => {
  const buscado = sinAcentos(texto ?? '').trim()
  if (!buscado) return grupos
  const coincide = ({ nombre }) => sinAcentos(nombre).includes(buscado)
  return {
    equipos: grupos.equipos
      .map((e) => (coincide(e) ? e : { ...e, personas: e.personas.filter(coincide) }))
      .filter((e) => e.personas.length > 0),
    sinEncargado: grupos.sinEncargado.filter(coincide),
    encargadasDeArea: grupos.encargadasDeArea.filter(coincide),
  }
}

/** @param {{ nombre: string, encargado_id: number|null }} form - Del diálogo de un área. */
export const validarArea = (form) => {
  const nombre = String(form.nombre ?? '').trim()
  let error = ''
  if (!nombre) error = 'Escribe el nombre del área.'
  else if ([...nombre].length > AREA_MAXIMA) {
    error = `El nombre es muy largo: resúmelo en ${AREA_MAXIMA} letras o menos.`
  }
  return { valido: !error, error, nombre, encargado_id: form.encargado_id ?? null }
}
