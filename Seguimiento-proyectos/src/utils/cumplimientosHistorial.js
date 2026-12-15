// Textos del historial de cambios y de la exportación de Cumplimientos (rebanada 124). Funciones puras, sin Vue.

import { fechaParaFormulario } from './fechasCaso.js'
import { etiquetaEstadoCumplimiento } from './semaforoCumplimiento.js'

/** Nombre fijo del archivo que descarga «Exportar CSV» (el mismo que manda el servidor). */
export const nombreArchivoCsv = (periodo) => `cumplimientos-${periodo}.csv`

/**
 * @param {string|null} texto - `AAAA-MM-DD HH:mm:ss` en hora local (así lo entrega la API).
 * @returns {string} `DD-MM-AAAA HH:mm`, o texto vacío si no es una fecha con hora.
 */
export const fechaHoraLegible = (texto) => {
  const partes =
    typeof texto === 'string' ? /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/.exec(texto) : null
  return partes ? `${partes[3]}-${partes[2]}-${partes[1]} ${partes[4]}:${partes[5]}` : ''
}

const fechaOSinFecha = (fecha) => (fecha ? fechaParaFormulario(fecha) : 'sin fecha')

/**
 * Qué cambió en una entrada del historial, una frase por cada cosa. Una celda que no existía cuenta como «Pendiente».
 * Las observaciones solo se avisan como modificadas (el historial no guarda su texto).
 * @param {Object} entrada - Entrada de `GET /cumplimientos/historial`.
 * @returns {string[]}
 */
export const lineasDeCambio = (entrada) => {
  const lineas = []
  const anterior = entrada.estado_anterior ?? 'pendiente'
  if (anterior !== entrada.estado_nuevo) {
    lineas.push(
      `${etiquetaEstadoCumplimiento(anterior)} → ${etiquetaEstadoCumplimiento(entrada.estado_nuevo)}`,
    )
  }
  if (
    (entrada.fecha_cumplimiento_anterior ?? null) !== (entrada.fecha_cumplimiento_nueva ?? null)
  ) {
    lineas.push(
      `Fecha de cumplimiento: ${fechaOSinFecha(entrada.fecha_cumplimiento_anterior)} → ${fechaOSinFecha(entrada.fecha_cumplimiento_nueva)}`,
    )
  }
  if ((entrada.fecha_limite_anterior ?? null) !== (entrada.fecha_limite_nueva ?? null)) {
    lineas.push(
      `Fecha límite: ${fechaOSinFecha(entrada.fecha_limite_anterior)} → ${fechaOSinFecha(entrada.fecha_limite_nueva)}`,
    )
  }
  if (entrada.cambio_observaciones) lineas.push('Observaciones modificadas')
  return lineas
}
