// Descargas del REPSE y del IMSS pedidas desde «Seguridad social» (rebanada 206). Sin Vue ni Quasar.

import { cuandoSeRecoge, momento, ordenActiva } from './ordenDescarga.js'

/** Una fila por portal, en el orden de las columnas de la tabla. */
export const PORTALES = [
  {
    tipo: 'repse',
    etiqueta: 'Descargar REPSE',
    titulo: 'Descargar el REPSE',
    lee: 'leer su periodo de renovación en el portal del REPSE',
    listo: 'La descarga del REPSE',
  },
  {
    tipo: 'imss',
    etiqueta: 'Descargar opinión del IMSS',
    titulo: 'Descargar la opinión del IMSS',
    lee: 'descargar su opinión de cumplimiento de hoy en el Buzón IMSS',
    listo: 'La descarga de la opinión del IMSS',
  },
]

const cuantos = (n) => (n === 1 ? '1 cliente marcado' : `${n} clientes marcados`)

/** Lo que se confirma antes de entrar a un portal con las e.firmas. */
export const mensajeConfirmar = (portal, { clientes, motorAqui }) => {
  const quien = motorAqui
    ? 'Empieza en este equipo en cuanto aceptes.'
    : 'La PC del despacho la recoge en unos 5 minutos, de lunes a viernes de 7:00 a 19:00; debe estar encendida y con la sesión iniciada.'
  return `Se entrará con la e.firma de cada cliente (${cuantos(clientes)} con «Sí») para ${portal.lee}. Tarda alrededor de un minuto por cliente. ${quien}`
}

/** En qué va la última descarga de un portal. */
export const textoDescarga = (portal, { clientes, orden }, ahora = new Date()) => {
  switch (orden?.estado) {
    case 'pendiente':
      return `En espera: la PC del despacho la recogerá ${cuandoSeRecoge(ahora)}.`
    case 'en_curso':
      return 'Descargando… Puedes seguir trabajando; la tabla se actualiza al terminar.'
    case 'terminada':
      return `Terminó el ${momento(orden.terminada_en)}. ${orden.mensaje}`.trim()
    case 'error':
      return `No se completó (${momento(orden.terminada_en)}). ${orden.mensaje}`.trim()
    case 'sin_respuesta':
      return `${portal.listo} no avisó cómo terminó. Revisa que la PC del despacho esté encendida y vuelve a pedirla.`
    default:
      return clientes > 0
        ? `${cuantos(clientes)} con «Sí».`
        : 'Ningún cliente marcado con «Sí». Se marca al editar el cliente, en la pestaña «Portales».'
  }
}

export const puedePedirse = ({ clientes, orden }) => clientes > 0 && !ordenActiva(orden)

/** Los portales cuya descarga dejó de estar activa entre dos consultas: hay datos nuevos que leer. */
export const terminaron = (antes, despues) =>
  PORTALES.some(
    ({ tipo }) => ordenActiva(antes?.[tipo]?.orden) && !ordenActiva(despues?.[tipo]?.orden),
  )
