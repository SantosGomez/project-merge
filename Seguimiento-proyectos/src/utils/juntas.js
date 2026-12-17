// Utilidades puras del calendario de juntas: rango visible, periodo, fechas del formulario,
// respuesta de los invitados y colocación de las juntas en la cuadrícula.
// Sin Vue, sin Quasar y sin efectos secundarios. Las fechas se parten como texto o se arman con
// componentes: nunca se le pasa a `Date` el texto de una fecha ISO, porque se lee como UTC y desplaza un día.

import { fechaADominioBackend, fechaParaFormulario } from './fechasCaso.js'

export const VISTAS = Object.freeze(['anio', 'mes', 'semana', 'dia'])

/** Horario laboral que muestran las vistas de semana y día (de 8:00 a 19:00). */
export const HORA_INICIO_VISTA = 8
export const HORA_FIN_VISTA = 19

/** Máximos de los textos (columnas de la tabla `juntas`) y de invitados. */
export const MAX_TITULO = 150
export const MAX_DESCRIPCION = 1000
export const MAX_INVITADOS = 50
export const MAX_CLIENTE = 150
export const MAX_LUGAR = 255

/** Ancho (px) por debajo del cual la vista inicial es «Día». */
const ANCHO_MOVIL = 600

const MINUTOS_POR_DIA = 1440
const MINUTO_INICIO_VISTA = HORA_INICIO_VISTA * 60
const MINUTO_FIN_VISTA = HORA_FIN_VISTA * 60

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
const DIAS_DE_SEMANA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']

const FORMA_ISO = /^(\d{4})-(\d{2})-(\d{2})$/
const FORMA_FECHA_HORA = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/
const FORMA_HORA = /^([01]\d|2[0-3]):([0-5]\d)$/

const dosDigitos = (numero) => String(numero).padStart(2, '0')

/**
 * Interpreta AAAA-MM-DD como día local.
 * @param {*} texto
 * @returns {Date|null} null si no es una fecha real.
 */
export const parsearFechaISO = (texto) => {
  const partes = typeof texto === 'string' ? FORMA_ISO.exec(texto) : null
  if (!partes) return null
  const [anio, mes, dia] = partes.slice(1).map(Number)
  const fecha = new Date(anio, mes - 1, dia)
  const existe =
    fecha.getFullYear() === anio && fecha.getMonth() === mes - 1 && fecha.getDate() === dia
  return existe ? fecha : null
}

/** Día local como AAAA-MM-DD. */
export const formatearFechaISO = (fecha) =>
  `${fecha.getFullYear()}-${dosDigitos(fecha.getMonth() + 1)}-${dosDigitos(fecha.getDate())}`

/** Hoy en hora local como AAAA-MM-DD. */
export const hoyISO = (ahora = new Date()) => formatearFechaISO(ahora)

/** Suma (o resta) días a una fecha AAAA-MM-DD. */
const sumarDias = (iso, dias) => {
  const fecha = parsearFechaISO(iso)
  return formatearFechaISO(new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate() + dias))
}

/** Lunes de la semana de esa fecha (la semana va de lunes a domingo). */
const lunesDeLaSemana = (iso) => {
  const atrasDesdeLunes = (parsearFechaISO(iso).getDay() + 6) % 7
  return sumarDias(iso, -atrasDesdeLunes)
}

const domingoDeLaSemana = (iso) => sumarDias(lunesDeLaSemana(iso), 6)

const ultimoDiaDelMes = (anio, mes) => new Date(anio, mes, 0).getDate()

/**
 * Primer y último día que muestra la vista, ambos incluidos.
 * Año: del 1 de enero al 31 de diciembre; mes y semana: de lunes a domingo; día: solo ese día.
 * @param {'anio'|'mes'|'semana'|'dia'} vista
 * @param {string} iso - fecha de referencia AAAA-MM-DD.
 * @returns {{ desde: string, hasta: string }}
 */
export const rangoVisible = (vista, iso) => {
  if (vista === 'dia') return { desde: iso, hasta: iso }
  if (vista === 'anio') {
    const anio = parsearFechaISO(iso).getFullYear()
    return { desde: `${anio}-01-01`, hasta: `${anio}-12-31` }
  }
  if (vista === 'semana') return { desde: lunesDeLaSemana(iso), hasta: domingoDeLaSemana(iso) }
  const fecha = parsearFechaISO(iso)
  const primero = `${fecha.getFullYear()}-${dosDigitos(fecha.getMonth() + 1)}-01`
  const ultimo = `${fecha.getFullYear()}-${dosDigitos(fecha.getMonth() + 1)}-${dosDigitos(
    ultimoDiaDelMes(fecha.getFullYear(), fecha.getMonth() + 1),
  )}`
  return { desde: lunesDeLaSemana(primero), hasta: domingoDeLaSemana(ultimo) }
}

/**
 * Fecha de referencia del periodo anterior (-1) o siguiente (1).
 * En el mes conserva el día o, si el mes nuevo es más corto, usa su último día.
 */
export const moverPeriodo = (vista, iso, direccion) => {
  if (vista === 'dia') return sumarDias(iso, direccion)
  if (vista === 'semana') return sumarDias(iso, 7 * direccion)
  const fecha = parsearFechaISO(iso)
  if (vista === 'anio') {
    const anioDestino = fecha.getFullYear() + direccion
    const dia = Math.min(fecha.getDate(), ultimoDiaDelMes(anioDestino, fecha.getMonth() + 1))
    return formatearFechaISO(new Date(anioDestino, fecha.getMonth(), dia))
  }
  const mesDestino = new Date(fecha.getFullYear(), fecha.getMonth() + direccion, 1)
  const dia = Math.min(
    fecha.getDate(),
    ultimoDiaDelMes(mesDestino.getFullYear(), mesDestino.getMonth() + 1),
  )
  return formatearFechaISO(new Date(mesDestino.getFullYear(), mesDestino.getMonth(), dia))
}

/**
 * Título del periodo en español: «noviembre de 2026», «16 – 20 de noviembre de 2026»…
 * @param {boolean} [conFinDeSemana] - la semana llega hasta el domingo en lugar del viernes.
 */
export const textoPeriodo = (vista, iso, conFinDeSemana = false) => {
  const fecha = parsearFechaISO(iso)
  if (vista === 'anio') return String(fecha.getFullYear())
  if (vista === 'mes') return `${MESES[fecha.getMonth()]} de ${fecha.getFullYear()}`
  if (vista === 'dia') {
    return `${DIAS_DE_SEMANA[fecha.getDay()]} ${fecha.getDate()} de ${MESES[fecha.getMonth()]} de ${fecha.getFullYear()}`
  }
  // La semana va de lunes a viernes, o hasta el domingo si tiene algo en el fin de semana.
  const lunes = parsearFechaISO(lunesDeLaSemana(iso))
  const viernes = parsearFechaISO(sumarDias(lunesDeLaSemana(iso), conFinDeSemana ? 6 : 4))
  if (lunes.getMonth() === viernes.getMonth()) {
    return `${lunes.getDate()} – ${viernes.getDate()} de ${MESES[lunes.getMonth()]} de ${lunes.getFullYear()}`
  }
  if (lunes.getFullYear() === viernes.getFullYear()) {
    return `${lunes.getDate()} de ${MESES[lunes.getMonth()]} – ${viernes.getDate()} de ${MESES[viernes.getMonth()]} de ${viernes.getFullYear()}`
  }
  return `${lunes.getDate()} de ${MESES[lunes.getMonth()]} de ${lunes.getFullYear()} – ${viernes.getDate()} de ${MESES[viernes.getMonth()]} de ${viernes.getFullYear()}`
}

/** Vista inicial según el ancho de la pantalla: Día en celular, Semana en el resto. */
export const vistaInicial = (ancho) => (ancho < ANCHO_MOVIL ? 'dia' : 'semana')

/**
 * Vista y fecha de la URL (`?vista=semana&fecha=2026-11-18`); lo inválido o ausente se sustituye
 * por la vista según el ancho y por hoy.
 */
export const leerVistaDeUrl = (query, ancho, hoy) => ({
  vista: VISTAS.includes(query?.vista) ? query.vista : vistaInicial(ancho),
  fecha: parsearFechaISO(query?.fecha) ? query.fecha : hoy,
})

/**
 * Une la fecha del formulario (DD-MM-AAAA) y la hora (HH:mm) en el formato de la API.
 * @returns {string|null} `AAAA-MM-DD HH:mm`, o null si la fecha o la hora no son válidas.
 */
export const armarFechaHora = (fecha, hora) => {
  const dia = fechaADominioBackend(fecha)
  const horaTexto = typeof hora === 'string' ? hora.trim() : ''
  return dia && FORMA_HORA.test(horaTexto) ? `${dia} ${horaTexto}` : null
}

const ETIQUETAS_RESPUESTA = { pendiente: 'Pendiente', aceptada: 'Aceptó', rechazada: 'Rechazó' }

/** Respuesta de un invitado como texto; una desconocida se trata como pendiente. */
export const etiquetaRespuesta = (respuesta) => ETIQUETAS_RESPUESTA[respuesta] ?? 'Pendiente'

const ETIQUETAS_ESTADO = {
  confirmada: 'Confirmada',
  por_confirmar: 'Por confirmar',
  cancelada: 'Cancelada',
}

/** Estado de la junta como texto; uno desconocido se trata como confirmada. */
export const etiquetaEstadoJunta = (estado) =>
  ETIQUETAS_ESTADO[estado] ?? ETIQUETAS_ESTADO.confirmada

/**
 * Respuesta de la cuenta a la invitación de la junta.
 * @param {{ participantes: Array<{ id: number, respuesta: string }> }} junta
 * @param {number|string|null} usuarioId - cuenta de la sesión.
 * @returns {string|null} null si la cuenta organiza la junta o no está invitada.
 */
export const miRespuestaEnJunta = (junta, usuarioId) => {
  if (usuarioId === null || usuarioId === undefined) return null
  const yo = (junta.participantes ?? []).find((p) => String(p.id) === String(usuarioId))
  return yo ? yo.respuesta : null
}

// «Privada» si lo es; si no tiene invitados, «Solo tú» para quien la organiza y «Sin invitados» para los demás
// (por ejemplo, la recepcionista en la agenda del administrador).
const marcasDeVisibilidad = (junta) => [
  ...(junta.privada ? ['Privada'] : []),
  ...((junta.participantes ?? []).length === 0
    ? [junta.soy_organizador === true ? 'Solo tú' : 'Sin invitados']
    : []),
]

/**
 * Textos que acompañan a la junta en el calendario: su estado si no es «Confirmada» y, si hay una respuesta
 * pendiente, a quién corresponde. Siempre con texto, nunca solo con color.
 * - En tu agenda: «Responder» si te invitaron y todavía no contestas.
 * - En la agenda de un administrador que atiendes: «Responder por {nombre}» si él tiene la respuesta pendiente.
 * - En cualquier otra agenda ajena: «Tu respuesta pendiente» si tu propia invitación está pendiente.
 * Al final, «Privada» si la junta es privada y, si no tiene invitados, «Solo tú» (la organizas tú) o «Sin invitados».
 * @param {Object} junta
 * @param {number|string|null} usuarioId - cuenta de la sesión.
 * @param {number|string|null} [agendaId] - persona cuya agenda se ve; null o ausente es la propia.
 * @returns {string[]}
 */
export const marcasDeJunta = (junta, usuarioId, agendaId = null) => {
  if (esJuntaOcupada(junta)) return []
  const marcas = []
  if (junta.estado === 'por_confirmar' || junta.estado === 'cancelada') {
    marcas.push(etiquetaEstadoJunta(junta.estado))
  }
  const miRespuestaPendiente = miRespuestaEnJunta(junta, usuarioId) === 'pendiente'
  if (agendaId === null || agendaId === undefined) {
    if (miRespuestaPendiente) marcas.push('Responder')
    return [...marcas, ...marcasDeVisibilidad(junta)]
  }
  const pendienteDeLaAgenda = (junta.responder_por ?? []).find(
    (persona) => String(persona.id) === String(agendaId) && persona.respuesta === 'pendiente',
  )
  if (pendienteDeLaAgenda) marcas.push(`Responder por ${pendienteDeLaAgenda.nombre}`)
  else if (miRespuestaPendiente) marcas.push('Tu respuesta pendiente')
  return [...marcas, ...marcasDeVisibilidad(junta)]
}

const DETALLE_DE_MARCA = {
  Responder: { icono: 'reply', tono: 'acento' },
  'Tu respuesta pendiente': { icono: 'reply', tono: 'acento' },
  'Por confirmar': { icono: 'schedule', tono: 'aviso' },
  Cancelada: { icono: 'event_busy', tono: 'error' },
  Privada: { icono: 'lock', tono: 'neutro' },
  'Solo tú': { icono: 'person', tono: 'neutro' },
  'Sin invitados': { icono: 'person_outline', tono: 'neutro' },
}

/**
 * Icono (de Material Icons) y tono de color de una marca de `marcasDeJunta`. El tono es `acento`, `aviso`, `error` o
 * `neutro`; una marca desconocida sale neutra y sin icono.
 * @param {string} texto
 * @returns {{ icono: string, tono: string }}
 */
export const detalleDeMarca = (texto) => {
  if (texto.startsWith('Responder por ')) return DETALLE_DE_MARCA.Responder
  return DETALLE_DE_MARCA[texto] ?? { icono: '', tono: 'neutro' }
}

const ALTO_COMPACTO_PX = 45
const ANCHO_COMPACTO_PX = 120

/**
 * Un bloque de junta es compacto (una sola línea «11:30 Título») con 45 px de alto o menos, o 120 px de ancho
 * o menos. Si no se conoce el ancho, solo cuenta el alto.
 * @param {number} alto - alto del bloque en píxeles.
 * @param {number} [ancho] - ancho del bloque en píxeles.
 * @returns {boolean}
 */
export const esBloqueCompacto = (alto, ancho) =>
  alto <= ALTO_COMPACTO_PX || (typeof ancho === 'number' && ancho <= ANCHO_COMPACTO_PX)

const MAXIMO_POR_DIA_EN_MES = 3

/**
 * Elementos que caben en un día del Mes (3 como máximo) y cuántos quedan fuera para «+N más».
 * @template T
 * @param {T[]} elementos - juntas y vencimientos del día, en el orden en que se muestran.
 * @returns {{ visibles: T[], ocultos: number }}
 */
export const limitarElementosDelDia = (elementos) => ({
  visibles: elementos.slice(0, MAXIMO_POR_DIA_EN_MES),
  ocultos: Math.max(elementos.length - MAXIMO_POR_DIA_EN_MES, 0),
})

/**
 * Bloque ajeno de la agenda de otra persona: la API lo marca con `ocupado` y no trae id, descripción
 * ni invitados, así que no tiene ficha que abrir.
 */
export const esJuntaOcupada = (junta) => junta?.ocupado === true

/**
 * Indica si la persona de una agenda es un administrador cuya agenda administra la recepcionista.
 * @param {{ id: number, rol: string }|null|undefined} persona - persona de cuya agenda se parte.
 * @param {Array<{ id: number }>|undefined} atendidos - administradores atendidos (de la sesión).
 * @returns {boolean}
 */
export const administraAAdministrador = (persona, atendidos) =>
  persona?.rol === 'administrador' &&
  (atendidos ?? []).some((administrador) => administrador.id === persona.id)

/** Categorías del selector «Ver agenda de»: una por rol y en este orden (el administrador va primero). */
const GRUPOS_DE_AGENDA = [
  { rol: 'administrador', titulo: 'Administradores' },
  { rol: 'contador', titulo: 'Contadores' },
  { rol: 'auxiliar', titulo: 'Auxiliares' },
  { rol: 'recepcionista', titulo: 'Recepción' },
]

/**
 * Agrupa a las personas por rol para el selector de agendas. Los grupos vacíos no salen y los roles que no
 * están en la lista van al final como «Otros». Dentro de cada grupo, por nombre.
 * @param {Array<{ id: number, nombre: string, rol: string }>|undefined} personas
 * @returns {Array<{ rol: string, titulo: string, personas: Array<{ id: number, nombre: string, rol: string }> }>}
 */
export const agruparPersonasPorRol = (personas) => {
  const conocidos = GRUPOS_DE_AGENDA.map((g) => g.rol)
  const porNombre = (a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es')
  const lista = personas ?? []
  const grupos = GRUPOS_DE_AGENDA.map((g) => ({
    ...g,
    personas: lista.filter((p) => p.rol === g.rol).sort(porNombre),
  }))
  grupos.push({
    rol: 'otros',
    titulo: 'Otros',
    personas: lista.filter((p) => !conocidos.includes(p.rol)).sort(porNombre),
  })
  return grupos.filter((g) => g.personas.length > 0)
}

/**
 * La recepcionista que ve la agenda de un administrador que atiende actúa como su secretaria: la junta nueva
 * se agenda a nombre de él. Con cualquier otra persona o rol, no hay organizador distinto de quien llama.
 * @param {string} rolSesion - rol de la cuenta que usa la pantalla.
 * @param {{ id: number, nombre: string, rol: string }|null} usuarioAgenda - persona de cuya agenda se parte.
 * @param {Array<{ id: number }>} [atendidos] - administradores atendidos (de la sesión).
 * @returns {{ id: number, nombre: string }|null}
 */
export const organizadorDeAlta = (rolSesion, usuarioAgenda, atendidos = []) =>
  rolSesion === 'recepcionista' && administraAAdministrador(usuarioAgenda, atendidos)
    ? { id: usuarioAgenda.id, nombre: usuarioAgenda.nombre }
    : null

/**
 * Persona a invitar de entrada al crear desde la agenda de otra: la de esa agenda, salvo que la junta
 * se agende a nombre de ella (entonces es la organizadora, no una invitada).
 * @param {string} rolSesion - rol de la cuenta que usa la pantalla.
 * @param {{ id: number, nombre: string, rol: string }|null} usuarioAgenda
 * @param {Array<{ id: number }>} [atendidos] - administradores atendidos (de la sesión).
 * @returns {{ id: number, nombre: string, rol: string }|null}
 */
export const invitadoInicialDeAlta = (rolSesion, usuarioAgenda, atendidos = []) =>
  organizadorDeAlta(rolSesion, usuarioAgenda, atendidos) ? null : (usuarioAgenda ?? null)

/**
 * Aviso de a quién atiende la recepcionista: «Administras la agenda de A», «de A y B» o «de A, B y C».
 * Sin ninguno, indica pedirle al despacho que la configure.
 * @param {Array<{ nombre: string }>} atendidos - administradores atendidos (de la sesión).
 * @returns {string}
 */
export const textoAdministradoresAtendidos = (atendidos) => {
  const nombres = (atendidos ?? []).map((administrador) => administrador.nombre)
  if (nombres.length === 0) {
    return 'No tienes asignada la agenda de ningún administrador. Pídele al despacho que la configure.'
  }
  const ultimo = nombres.pop()
  const lista = nombres.length === 0 ? ultimo : `${nombres.join(', ')} y ${ultimo}`
  return `Administras la agenda de ${lista}`
}

/**
 * Agenda que abre sola la pantalla de la recepcionista: la del administrador que atiende, si es exactamente
 * uno y la URL no pide ya una agenda ni una junta concreta.
 * @param {string} rolSesion - rol de la cuenta que usa la pantalla.
 * @param {Array<{ id: number }>} atendidos - administradores atendidos (de la sesión).
 * @param {Object|undefined} query - query de la ruta.
 * @returns {string|null} el id del administrador como texto, o null si no corresponde abrirla.
 */
export const agendaInicialDeRecepcion = (rolSesion, atendidos, query) => {
  if (rolSesion !== 'recepcionista' || (atendidos ?? []).length !== 1) return null
  if (query?.agenda !== undefined || query?.juntaId !== undefined) return null
  return String(atendidos[0].id)
}

/** Texto del bloque ajeno: «Ocupado» si es privada; si es pública, «Título · organiza Nombre». */
export const etiquetaDeJuntaOcupada = (junta) =>
  junta.privada ? 'Ocupado' : `${junta.titulo} · organiza ${junta.organizador?.nombre ?? ''}`.trim()

/** Clave estable para pintar una junta: su id o, en los bloques ajenos (sin id), su inicio y su posición. */
export const claveDeJunta = (junta, indice) => junta.id ?? `ocupado-${junta.inicio}-${indice}`

/**
 * Persona de `?agenda=` de la URL.
 * @param {Object|undefined} query - query de la ruta.
 * @param {number|string|null} miId - cuenta de la sesión: su propia agenda es «Mi agenda».
 * @returns {string|null} el id como texto, o null si falta, no es un entero positivo o es la propia cuenta.
 */
export const leerAgendaDeUrl = (query, miId) => {
  const valor = query?.agenda
  if (typeof valor !== 'string' || !/^[1-9]\d*$/.test(valor)) return null
  return valor === String(miId) ? null : valor
}

/** HH:mm de una fecha y hora de la API (`AAAA-MM-DD HH:mm:ss`). */
export const horaDeFechaHora = (texto) => {
  const partes = FORMA_FECHA_HORA.exec(String(texto ?? ''))
  return partes ? `${partes[4]}:${partes[5]}` : ''
}

/**
 * Horario de la junta con su hora real: «09:00 – 10:30», o con la fecha de cada extremo si termina
 * otro día («18-11-2026 17:00 – 19-11-2026 09:00»).
 */
export const horarioDeJunta = (junta) => {
  const mismoDia = String(junta.inicio).slice(0, 10) === String(junta.fin).slice(0, 10)
  if (mismoDia) return `${horaDeFechaHora(junta.inicio)} – ${horaDeFechaHora(junta.fin)}`
  const extremo = (texto) => `${fechaParaFormulario(texto)} ${horaDeFechaHora(texto)}`
  return `${extremo(junta.inicio)} – ${extremo(junta.fin)}`
}

// Campo del formulario por la parte «sobre X» de los mensajes del backend.
const CAMPOS_POR_NOMBRE = {
  título: 'titulo',
  descripción: 'descripcion',
  inicio: 'inicio',
  fin: 'fin',
  participantes: 'participantes',
  cliente: 'cliente',
  modalidad: 'modalidad',
  lugar: 'lugar',
}

/**
 * Campo del formulario al que se refiere un error del backend («… sobre X: …»), o null.
 * @param {string} mensaje
 * @returns {string|null}
 */
export const campoDeErrorJunta = (mensaje) => {
  const sobre = /\bsobre ([^:.]+):/.exec(String(mensaje ?? ''))
  return sobre ? (CAMPOS_POR_NOMBRE[sobre[1].trim().toLowerCase()] ?? null) : null
}

// Minutos transcurridos desde una medianoche fija hasta esa fecha y hora (solo para comparar).
const minutosAbsolutos = (texto) => {
  const partes = FORMA_FECHA_HORA.exec(String(texto ?? ''))
  if (!partes) return null
  const [anio, mes, dia, horas, minutos] = partes.slice(1).map(Number)
  return Date.UTC(anio, mes - 1, dia) / 60000 + horas * 60 + minutos
}

const minutosDelDia = (iso) => minutosAbsolutos(`${iso} 00:00`)

/**
 * Lo que ocupa una junta en un día de las vistas de semana y día (de 8:00 a 19:00), en minutos
 * desde la medianoche. Recorta lo que cae fuera del horario y dice de qué lado se recortó.
 * @param {{ inicio: string, fin: string }} junta
 * @param {string} iso - día AAAA-MM-DD.
 * @returns {{ desde: number, hasta: number, recortadaAntes: boolean, recortadaDespues: boolean }|null}
 */
export const segmentoDelDia = (junta, iso) => {
  const base = minutosDelDia(iso)
  const inicio = minutosAbsolutos(junta.inicio) - base
  const fin = minutosAbsolutos(junta.fin) - base
  const desde = Math.max(inicio, MINUTO_INICIO_VISTA)
  const hasta = Math.min(fin, MINUTO_FIN_VISTA)
  if (hasta <= desde) return null
  return {
    desde,
    hasta,
    recortadaAntes: inicio < MINUTO_INICIO_VISTA,
    recortadaDespues: fin > MINUTO_FIN_VISTA,
  }
}

/** Juntas que tocan ese día (a cualquier hora), por hora de inicio. Es lo que muestra el mes. */
export const juntasDelDia = (juntas, iso) => {
  const base = minutosDelDia(iso)
  return juntas
    .filter(
      (junta) =>
        minutosAbsolutos(junta.inicio) - base < MINUTOS_POR_DIA &&
        minutosAbsolutos(junta.fin) - base > 0,
    )
    .sort(
      (a, b) =>
        minutosAbsolutos(a.inicio) - minutosAbsolutos(b.inicio) ||
        minutosAbsolutos(a.fin) - minutosAbsolutos(b.fin) ||
        a.id - b.id,
    )
}

/**
 * Hora de la junta en ese día del mes: la de inicio el día en que empieza y «Hasta {hora fin}» en los días
 * de continuación (una junta que cruza la medianoche).
 */
export const horaEnElDia = (junta, iso) =>
  String(junta.inicio).slice(0, 10) === iso
    ? horaDeFechaHora(junta.inicio)
    : `Hasta ${horaDeFechaHora(junta.fin)}`

/**
 * Texto de la etiqueta de arriba del día para una junta que queda entera fuera de las 8:00 a 19:00:
 * «Antes de las 8:00 · 06:30 título» o «Después de las 19:00 · 22:00 título».
 * @returns {string|null} null si la junta no toca ese día o se ve, entera o recortada, en la cuadrícula.
 */
export const etiquetaFueraDeHorario = (junta, iso) => {
  if (juntasDelDia([junta], iso).length === 0 || segmentoDelDia(junta, iso)) return null
  const finEnElDia = minutosAbsolutos(junta.fin) - minutosDelDia(iso)
  const prefijo = finEnElDia <= MINUTO_INICIO_VISTA ? 'Antes de las 8:00' : 'Después de las 19:00'
  const titulo = esJuntaOcupada(junta) ? etiquetaDeJuntaOcupada(junta) : junta.titulo
  return `${prefijo} · ${horaEnElDia(junta, iso)} ${titulo}`
}

/**
 * Nota de un bloque que se recorta en la cuadrícula: «Empieza 07:00» y/o «Sigue hasta 20:00» con la hora real
 * (con su fecha si ese extremo cae en otro día). Vacía si el bloque cabe de 8:00 a 19:00.
 */
export const notaDeRecorte = (junta, iso) => {
  const segmento = segmentoDelDia(junta, iso)
  if (!segmento) return ''
  const extremo = (texto) =>
    texto.slice(0, 10) === iso
      ? horaDeFechaHora(texto)
      : `${fechaParaFormulario(texto)} ${horaDeFechaHora(texto)}`
  const notas = []
  if (segmento.recortadaAntes) notas.push(`Empieza ${extremo(junta.inicio)}`)
  if (segmento.recortadaDespues) notas.push(`Sigue hasta ${extremo(junta.fin)}`)
  return notas.join(' · ')
}

/**
 * Indica si la vista Semana agrega sábado y domingo: solo cuando tienen juntas o vencimientos.
 * @param {string} iso - fecha de referencia AAAA-MM-DD.
 * @param {Array<{ inicio: string, fin: string }>} juntas
 * @param {string[]} diasConVencimientos - fechas AAAA-MM-DD en que vence algo.
 */
export const semanaMuestraFinDeSemana = (iso, juntas, diasConVencimientos) => {
  const sabado = sumarDias(lunesDeLaSemana(iso), 5)
  const domingo = sumarDias(sabado, 1)
  return [sabado, domingo].some(
    (dia) => juntasDelDia(juntas, dia).length > 0 || diasConVencimientos.includes(dia),
  )
}

/**
 * Reparte en columnas los segmentos que se cruzan para que no se tapen entre sí.
 * @param {Array<{ desde: number, hasta: number }>} segmentos - segmentos de un día.
 * @returns {Array<Object>} los mismos segmentos con `columna` y `columnas` (las del grupo que se cruza).
 */
export const distribuirSolapadas = (segmentos) => {
  const ordenados = [...segmentos].sort((a, b) => a.desde - b.desde || b.hasta - a.hasta)
  const resultado = []
  let grupo = []
  let finDelGrupo = -1
  let finDeCadaColumna = []

  const cerrarGrupo = () => {
    for (const elemento of grupo) elemento.columnas = finDeCadaColumna.length
    resultado.push(...grupo)
    grupo = []
    finDeCadaColumna = []
  }

  for (const segmento of ordenados) {
    if (grupo.length > 0 && segmento.desde >= finDelGrupo) cerrarGrupo()
    let columna = finDeCadaColumna.findIndex((fin) => fin <= segmento.desde)
    if (columna === -1) columna = finDeCadaColumna.length
    finDeCadaColumna[columna] = segmento.hasta
    finDelGrupo = Math.max(finDelGrupo, segmento.hasta)
    grupo.push({ ...segmento, columna })
  }
  cerrarGrupo()
  return resultado
}

/**
 * Todos los errores del formulario de junta a la vez, por campo ({} si todo está bien).
 * @param {{ titulo: string, fecha: string, horaInicio: string, horaFin: string, descripcion: string, participantes: Array, cliente?: string, lugar?: string }} datos
 * @returns {Object<string, string>}
 */
export const validarFormularioJunta = (datos) => {
  const errores = {}
  const titulo = (datos.titulo ?? '').trim()
  if (titulo === '') errores.titulo = 'Escribe el título de la junta.'
  else if (titulo.length > MAX_TITULO) {
    errores.titulo = `El título supera los ${MAX_TITULO} caracteres permitidos.`
  }

  const fecha = (datos.fecha ?? '').trim()
  if (fecha === '') errores.fecha = 'Elige la fecha de la junta.'
  else if (!fechaADominioBackend(fecha)) errores.fecha = 'Escribe la fecha como DD-MM-AAAA.'

  const horas = {}
  for (const [campo, nombre] of [
    ['horaInicio', 'inicio'],
    ['horaFin', 'fin'],
  ]) {
    const hora = (datos[campo] ?? '').trim()
    if (hora === '') errores[campo] = `Elige la hora de ${nombre}.`
    else if (!FORMA_HORA.test(hora))
      errores[campo] = 'Escribe la hora como HH:mm, por ejemplo 09:30.'
    else horas[campo] = hora
  }
  if (horas.horaInicio && horas.horaFin && horas.horaFin <= horas.horaInicio) {
    errores.horaFin = 'La hora de fin debe ser posterior a la de inicio.'
  }

  if ((datos.descripcion ?? '').trim().length > MAX_DESCRIPCION) {
    errores.descripcion = `La descripción supera los ${MAX_DESCRIPCION} caracteres permitidos.`
  }

  if ((datos.cliente ?? '').trim().length > MAX_CLIENTE) {
    errores.cliente = `El cliente supera los ${MAX_CLIENTE} caracteres permitidos.`
  }
  if ((datos.lugar ?? '').trim().length > MAX_LUGAR) {
    errores.lugar = `El lugar supera los ${MAX_LUGAR} caracteres permitidos.`
  }

  const invitados = datos.participantes ?? []
  if (invitados.length > MAX_INVITADOS) {
    errores.participantes = `Puedes invitar a ${MAX_INVITADOS} personas como máximo.`
  }
  return errores
}

/** Texto visible de la modalidad guardada; vacío si no hay o no se reconoce. */
export const etiquetaModalidad = (modalidad) =>
  ({ presencial: 'Presencial', virtual: 'Virtual' })[modalidad] ?? ''

/**
 * Enlace del lugar de una junta virtual (solo http:// o https://); null si no lo es.
 * @param {{ modalidad: string|null, lugar: string|null }} junta
 * @returns {string|null}
 */
export const enlaceDeLugar = (junta) => {
  const lugar = typeof junta?.lugar === 'string' ? junta.lugar.trim() : ''
  return junta?.modalidad === 'virtual' && /^https?:\/\//i.test(lugar) ? lugar : null
}

// --- vista de año ---------------------------------------------------------------------------------

/** Día y mes en español: «18 de noviembre». */
export const textoDiaDelMes = (iso) => {
  const fecha = parsearFechaISO(iso)
  return `${fecha.getDate()} de ${MESES[fecha.getMonth()]}`
}

/**
 * Los 12 meses de un año para pintarlos compactos: cada mes trae sus semanas de lunes a domingo
 * y, en lugar de los días de otro mes, `null`.
 * @param {number} anio
 * @returns {Array<{ mes: number, nombre: string, semanas: Array<Array<string|null>> }>}
 */
export const mesesDelAnio = (anio) =>
  MESES.map((nombre, mes) => {
    const dias = ultimoDiaDelMes(anio, mes + 1)
    const celdas = Array((new Date(anio, mes, 1).getDay() + 6) % 7).fill(null)
    for (let dia = 1; dia <= dias; dia++) {
      celdas.push(formatearFechaISO(new Date(anio, mes, dia)))
    }
    while (celdas.length % 7 !== 0) celdas.push(null)
    const semanas = []
    for (let i = 0; i < celdas.length; i += 7) semanas.push(celdas.slice(i, i + 7))
    return { mes, nombre, semanas }
  })

/**
 * Cuántas juntas tocan cada día de un año (una junta de varios días cuenta en cada uno; una que
 * termina a medianoche no cuenta el día siguiente).
 * @param {Array<{ inicio: string, fin: string }>} juntas
 * @param {number} anio - los días de otros años se ignoran.
 * @returns {Object<string, number>} solo los días con juntas, por fecha AAAA-MM-DD.
 */
export const juntasPorDia = (juntas, anio) => {
  const cuentas = {}
  const primero = `${anio}-01-01`
  const ultimo = `${anio}-12-31`
  for (const junta of juntas) {
    let dia = junta.inicio.slice(0, 10) < primero ? primero : junta.inicio.slice(0, 10)
    while (dia <= ultimo && dia <= junta.fin.slice(0, 10)) {
      if (juntasDelDia([junta], dia).length > 0) cuentas[dia] = (cuentas[dia] ?? 0) + 1
      dia = sumarDias(dia, 1)
    }
  }
  return cuentas
}

/** Texto accesible de un día de la vista de año: «18 de noviembre: 2 juntas». */
export const textoDiaConJuntas = (iso, cantidad) =>
  `${textoDiaDelMes(iso)}: ${cantidad === 0 ? 'sin juntas' : `${cantidad} ${cantidad === 1 ? 'junta' : 'juntas'}`}`

/**
 * Indica si algún día de la junta cae dentro del rango visible.
 * @param {{ inicio: string, fin: string }} junta
 * @param {{ desde: string, hasta: string }} rango - fechas AAAA-MM-DD.
 */
export const juntaCaeEnRango = (junta, rango) =>
  String(junta.inicio).slice(0, 10) <= rango.hasta && String(junta.fin).slice(0, 10) >= rango.desde

/**
 * Lista con la junta que devolvió la API: reemplaza la que ya estaba (o la agrega) si cae en el rango
 * visible y la quita si ya no cae. No modifica la lista recibida.
 */
export const conJuntaGuardada = (juntas, guardada, rango) => {
  const restantes = juntas.filter((junta) => junta.id !== guardada.id)
  return juntaCaeEnRango(guardada, rango) ? [...restantes, guardada] : restantes
}

/** Lista sin la junta con ese id. No modifica la lista recibida. */
export const sinJunta = (juntas, id) => juntas.filter((junta) => junta.id !== id)

// --- cabecera, celular y teclado de la vista de año ---------------------------------------------------

/**
 * Línea de guía de la cabecera: depende de la vista y de si ves la agenda de otra persona.
 * @param {'anio'|'mes'|'semana'|'dia'} vista
 * @param {string|null} nombreAgenda - nombre de la persona cuya agenda se ve; null en la propia.
 * @returns {string}
 */
export const textoGuiaCalendario = (vista, nombreAgenda) => {
  if (nombreAgenda) return `Estás viendo la agenda de ${nombreAgenda}`
  return vista === 'semana' || vista === 'dia'
    ? 'Pulsa un hueco libre para crear una junta'
    : 'Pulsa un día para verlo'
}

/**
 * Acciones de la franja de la recepcionista. Si ya ves la agenda de un administrador que atiendes, la acción es
 * volver a la tuya (`id` null); si no, una por administrador («Ver su agenda» si es uno solo).
 * @param {Array<{ id: number, nombre: string }>|undefined} atendidos - administradores atendidos (de la sesión).
 * @param {string|null} agendaId - persona cuya agenda se ve; null en la propia.
 * @returns {Array<{ id: string|null, texto: string, ayuda: string }>}
 */
export const accionesDeAtendidos = (atendidos, agendaId) => {
  const lista = atendidos ?? []
  if (lista.some((administrador) => String(administrador.id) === String(agendaId))) {
    return [{ id: null, texto: 'Volver a mi agenda', ayuda: 'Vuelve a tu propia agenda.' }]
  }
  return lista.map((administrador) => ({
    id: String(administrador.id),
    texto: lista.length === 1 ? 'Ver su agenda' : `Ver agenda de ${administrador.nombre}`,
    ayuda: `Abre la agenda de ${administrador.nombre} para administrarla.`,
  }))
}

/**
 * Día al que llega el foco con las flechas de la vista de año: ←→ un día, ↑↓ una semana, Inicio y Fin el
 * primero y el último del mes. No sale del año: en los extremos se queda donde está.
 * @param {string} iso - día con el foco AAAA-MM-DD.
 * @param {string} tecla - `KeyboardEvent.key`.
 * @returns {string|null} null si la tecla no mueve el foco.
 */
export const moverDiaEnAnio = (iso, tecla) => {
  const fecha = parsearFechaISO(iso)
  let destino
  if (tecla === 'ArrowLeft') destino = sumarDias(iso, -1)
  else if (tecla === 'ArrowRight') destino = sumarDias(iso, 1)
  else if (tecla === 'ArrowUp') destino = sumarDias(iso, -7)
  else if (tecla === 'ArrowDown') destino = sumarDias(iso, 7)
  else if (tecla === 'Home') destino = `${iso.slice(0, 8)}01`
  else if (tecla === 'End') {
    destino = `${iso.slice(0, 8)}${dosDigitos(ultimoDiaDelMes(fecha.getFullYear(), fecha.getMonth() + 1))}`
  } else return null
  return destino.slice(0, 4) === iso.slice(0, 4) ? destino : iso
}

/** Día de la vista de año con `tabindex` 0: la fecha elegida, hoy o el 1 de enero, el primero que caiga en ese año. */
export const diaInicialDelAnio = (anio, fecha, hoy) => {
  const prefijo = `${anio}-`
  if (String(fecha).startsWith(prefijo)) return fecha
  if (String(hoy).startsWith(prefijo)) return hoy
  return `${prefijo}01-01`
}

/** Nivel de tinte de un día de la vista de año: 0 sin juntas, 1 con una, 2 con dos o tres y 3 con cuatro o más. */
export const intensidadDeJuntas = (cantidad) => {
  if (!cantidad || cantidad < 1) return 0
  if (cantidad === 1) return 1
  return cantidad < 4 ? 2 : 3
}

/**
 * Marca «junta» en cada uno de esos días que toca alguna junta (para la tira de la semana en celular).
 * @param {Array<{ inicio: string, fin: string }>} juntas
 * @param {string[]} dias - fechas AAAA-MM-DD.
 * @returns {Object<string, 'junta'>}
 */
export const marcasDeDiasConJuntas = (juntas, dias) =>
  Object.fromEntries(
    dias.filter((dia) => juntasDelDia(juntas, dia).length > 0).map((dia) => [dia, 'junta']),
  )

// --- agendar desde el directorio de usuarios ---------------------------------------------------------

const ROLES_CON_CALENDARIO = [
  'administrador',
  'contador',
  'auxiliar',
  'recepcionista',
  'administrativo',
  'usuarios_de_sistema',
]

/**
 * Indica si el directorio ofrece «Agendar junta» en la fila: solo al administrador y a la recepcionista, en las
 * cuentas que usan el calendario y nunca en la propia.
 * @param {string|null} rolSesion - rol de la cuenta que usa el directorio.
 * @param {{ id: number|string|null, rolClave: string|null }} fila - cuenta de la fila.
 * @param {number|string|null} idSesion - cuenta de la sesión.
 * @returns {boolean}
 */
export const puedeAgendarDesdeDirectorio = (rolSesion, fila, idSesion) =>
  (rolSesion === 'administrador' || rolSesion === 'recepcionista') &&
  ROLES_CON_CALENDARIO.includes(fila?.rolClave) &&
  String(fila.id) !== String(idSesion)

/**
 * Cómo se abre el formulario de junta desde la fila del directorio. Una sola opción es el alta directa; varias
 * (la recepcionista con varios administradores atendidos) son las del menú «A nombre de…», con `texto` para cada una.
 * @param {string} rolSesion - rol de la cuenta que usa el directorio.
 * @param {{ id: number, nombre: string, rolClave: string }} fila - cuenta de la fila.
 * @param {Array<{ id: number, nombre: string }>} [atendidos] - administradores atendidos (de la sesión).
 * @returns {Array<{ organizador: { id: number, nombre: string }|null, invitadoInicial: { id: number, nombre: string, rol: string }|null, texto: string }>}
 */
export const altaDesdeDirectorio = (rolSesion, fila, atendidos = []) => {
  const persona = { id: fila.id, nombre: fila.nombre, rol: fila.rolClave }
  if (rolSesion !== 'recepcionista' || atendidos.length === 0) {
    return [{ organizador: null, invitadoInicial: persona, texto: persona.nombre }]
  }
  if (administraAAdministrador(persona, atendidos)) {
    const organizador = organizadorDeAlta(rolSesion, persona, atendidos)
    return [{ organizador, invitadoInicial: null, texto: organizador.nombre }]
  }
  return atendidos.map((administrador) => ({
    organizador: { id: administrador.id, nombre: administrador.nombre },
    invitadoInicial: persona,
    texto: administrador.nombre,
  }))
}
