// Textos de la lista «Mis solicitudes de e.firma» (rebanada 133d). Sin Vue ni Quasar.

const ETIQUETAS = Object.freeze({
  pendiente: { texto: 'Pendiente de registrar', color: 'aviso', icono: 'schedule' },
  registrado: { texto: 'Registrada', color: 'exito', icono: 'check_circle' },
  vencida: { texto: 'Vencida, vuelve a subirla', color: 'error', icono: 'event_busy' },
})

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

/** Aviso de éxito: dice el RFC y el cliente que el servidor leyó del certificado. */
export const textoAvisoRegistro = ({ rfc, nombre_cliente: nombreCliente }) => {
  const quien = nombreCliente ? `${rfc} · ${nombreCliente}` : rfc
  return `Se registrará la e.firma de ${quien} en unos minutos.`
}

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
