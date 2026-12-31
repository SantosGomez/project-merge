// Orden de descarga del SAT donde el servidor no tiene motor (rebanada 174). Sin Vue ni Quasar.

/** El botón sale con `monitoreo` edición, conocido el estado del motor y sin motor en el servidor. */
export const puedeOrdenarDescarga = ({ puedeEditar, motorConocido, motorDisponible }) =>
  Boolean(puedeEditar) && Boolean(motorConocido) && !motorDisponible

/** En espera o descargando: no se puede pedir otra y hay que seguir consultando. */
export const ordenActiva = (orden) => ['pendiente', 'en_curso'].includes(orden?.estado)

export const MENSAJE_CONFIRMAR_ORDEN =
  'Se descargará solo lo que falta de hoy de los clientes con e.firma registrada y activa. La PC del despacho recoge la orden en unos 5 minutos, de lunes a viernes de 7:00 a 19:00, y debe estar encendida y con la sesión iniciada.'

const dos = (n) => String(n).padStart(2, '0')

/** ISO a «DD-MM-AAAA a las HH:mm» en hora local. */
export const momento = (iso) => {
  const f = new Date(iso)
  return `${dos(f.getDate())}-${dos(f.getMonth() + 1)}-${f.getFullYear()} a las ${dos(f.getHours())}:${dos(f.getMinutes())}`
}

// Horario de la tarea que recoge la orden (herramientas/sat/programar_buzon.ps1): cada 5 minutos, de lunes a
// viernes, de 7:00 a 19:00 (la de las 19:00 es la última del día).
const HORA_INICIO = 7
const HORA_FIN = 19
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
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
const esLaborable = (fecha) => fecha.getDay() >= 1 && fecha.getDay() <= 5

/** Cuándo se recogerá una orden: «en unos 5 minutos», «hoy a las 7:00» o «el martes 29 de diciembre a las 7:00». */
export const cuandoSeRecoge = (ahora) => {
  const minuto = ahora.getHours() * 60 + ahora.getMinutes()
  if (esLaborable(ahora) && minuto <= HORA_FIN * 60)
    return minuto < HORA_INICIO * 60 ? `hoy a las ${HORA_INICIO}:00` : 'en unos 5 minutos'
  const dia = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() + 1)
  while (!esLaborable(dia)) dia.setDate(dia.getDate() + 1)
  return `el ${DIAS[dia.getDay()]} ${dia.getDate()} de ${MESES[dia.getMonth()]} a las ${HORA_INICIO}:00`
}

/** Frase que dice en qué va la última orden; vacía si nunca se ha pedido. */
export const textoOrden = (orden, ahora = new Date()) => {
  switch (orden?.estado) {
    case 'pendiente':
      return orden.origen === 'efirma'
        ? `En espera: se registró una e.firma y la PC del despacho recogerá la orden de descarga ${cuandoSeRecoge(ahora)}.`
        : `En espera: la PC del despacho recogerá la orden ${cuandoSeRecoge(ahora)}.`
    case 'en_curso':
      return 'Descargando del SAT en la PC del despacho…'
    case 'terminada':
      return `La descarga del SAT terminó el ${momento(orden.terminada_en)}.`
    case 'error':
      return `${orden.mensaje || 'No se pudo iniciar la descarga del SAT. Avisa a sistemas.'} (${momento(orden.terminada_en)})`
    case 'sin_respuesta':
      return 'La PC del despacho no respondió. Revisa que esté encendida y con la sesión iniciada, y vuelve a pedir la descarga.'
    default:
      return ''
  }
}
