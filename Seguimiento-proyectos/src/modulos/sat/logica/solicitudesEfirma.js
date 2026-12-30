// Textos de la lista «Mis solicitudes de e.firma» (rebanada 133d). Sin Vue ni Quasar.

const ETIQUETAS = Object.freeze({
  pendiente: { texto: 'Pendiente de registrar', color: 'aviso', icono: 'schedule' },
  registrado: { texto: 'Registrada', color: 'exito', icono: 'check_circle' },
  vencida: { texto: 'Vencida, vuelve a subirla', color: 'error', icono: 'event_busy' },
})

/** Sigue pendiente, pero el equipo del motor ya falló una vez con ella: se conserva y se reintenta sola. */
const fallaDelEquipo = (solicitud) =>
  solicitud?.estado === 'pendiente' && Boolean(solicitud.mensaje)

/** Texto, color (`aviso`, `exito` o `error`) e icono del estado de una solicitud. */
export const etiquetaSolicitud = (solicitud) => {
  if (solicitud?.estado === 'error') {
    const detalle = String(solicitud.mensaje ?? '').trim()
    return {
      texto: `Error: ${detalle || 'no se pudo registrar. Vuelve a subirla.'}`,
      color: 'error',
      icono: 'error',
    }
  }
  if (fallaDelEquipo(solicitud)) {
    return {
      texto:
        'Falla de la computadora del despacho. Se intenta de nuevo cada hora; no vuelvas a subir la e.firma.',
      color: 'aviso',
      icono: 'sync_problem',
    }
  }
  return (
    ETIQUETAS[solicitud?.estado] ?? { texto: 'Estado desconocido', color: 'aviso', icono: 'help' }
  )
}

/** Solo una solicitud pendiente se puede cancelar. */
export const esPendiente = (solicitud) => solicitud?.estado === 'pendiente'

/** `AAAA-MM-DD HH:mm:ss` (hora local del servidor) a `DD-MM-AAAA HH:mm`, sin pasar por Date. */
export const fechaSolicitud = (valor) => {
  if (!valor) return ''
  const texto = String(valor)
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(texto)
  return m ? `${m[3]}-${m[2]}-${m[1]} ${m[4]}:${m[5]}` : texto
}

/** Aviso de éxito: dice el RFC y el cliente que el servidor leyó del certificado (y si se completó el RFC del cliente). */
export const textoAvisoRegistro = ({
  rfc,
  nombre_cliente: nombreCliente,
  rfc_completado: rfcCompletado,
}) => {
  const quien = nombreCliente ? `${rfc} · ${nombreCliente}` : rfc
  const aviso = `Se registrará la e.firma de ${quien} en unos minutos.`
  return rfcCompletado ? `${aviso} También guardamos el RFC en el cliente.` : aviso
}

const CODIGOS_DEL_CLIENTE_ELEGIDO = ['CLIENTE_CON_OTRO_RFC', 'RFC_DE_OTRO_CLIENTE']

/** El servidor no encontró un cliente con el RFC del certificado y pide que la persona elija uno (rebanada 135). */
export const esRfcSinCliente = (error) =>
  error?.codigoHttp === 422 && error?.datos?.codigo === 'RFC_SIN_CLIENTE'

/** Texto con el que el diálogo pide elegir el cliente al que pertenece el RFC. */
export const textoRfcSinCliente = ({ rfc, titular }) => {
  const quien = titular ? `${rfc} (${titular})` : rfc
  return `No encontramos un cliente con el RFC ${quien}. Elige a qué cliente de tu cartera pertenece; guardaremos ese RFC en el cliente.`
}

/** Un rechazo que se explica por el cliente elegido (fuera de la cartera o con RFC en conflicto), no por los archivos. */
export const esErrorDelClienteElegido = (error) =>
  error?.codigoHttp === 403 || CODIGOS_DEL_CLIENTE_ELEGIDO.includes(error?.datos?.codigo)

/** Aviso cuando el navegador no puede cifrar (p. ej. la llave pública del equipo del motor es inválida). */
export const MENSAJE_ERROR_CIFRADO =
  'No se pudo cifrar la e.firma en este navegador. No se envió nada. Recarga la página e inténtalo de nuevo; si sigue, avisa a sistemas.'

/**
 * El botón «Registrar e.firma» solo sale donde no hay motor en el servidor. Quien consulta el estado del
 * motor (`monitoreo` edición) lo ve hasta conocer ese estado; los demás no lo consultan y lo ven siempre.
 */
export const puedeRegistrarEfirma = ({
  permisoEfirma,
  consultaMotor,
  motorConsultado,
  motorDisponible,
}) => Boolean(permisoEfirma) && !motorDisponible && (!consultaMotor || Boolean(motorConsultado))

/** Texto corto para la pantalla. Solo cuenta la última solicitud de cada RFC: un error ya corregido no avisa. */
export const resumenSolicitudes = (solicitudes) => {
  const ultimas = new Map()
  for (const solicitud of solicitudes) {
    const previa = ultimas.get(solicitud.rfc)
    if (!previa || Number(solicitud.id) > Number(previa.id)) ultimas.set(solicitud.rfc, solicitud)
  }
  const conFalla = [...ultimas.values()].filter(fallaDelEquipo).length
  const estados = [...ultimas.values()].map((s) => s.estado)
  if (estados.length === 0) return { texto: 'Todavía no hay solicitudes.', conError: false }
  const enEspera = estados.filter((e) => e === 'pendiente').length - conFalla
  const fallidas = estados.filter((e) => e !== 'pendiente' && e !== 'registrado').length
  const partes = []
  if (fallidas) partes.push(`${fallidas} sin registrar: revisa el motivo`)
  if (conFalla)
    partes.push(`${conFalla} con falla de la computadora del despacho: avisa a sistemas`)
  if (enEspera) partes.push(`${enEspera} en espera`)
  return {
    texto: partes.join(' · ') || 'Todas las solicitudes están registradas.',
    conError: fallidas + conFalla > 0,
  }
}
