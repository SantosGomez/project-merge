// Textos de la edición masiva de Cumplimientos (rebanada 123). Funciones puras, sin Vue.

import { etiquetaEstadoCumplimiento } from './semaforoCumplimiento.js'

const clientes = (cantidad) => (cantidad === 1 ? '1 cliente' : `${cantidad} clientes`)

const MOTIVOS = {
  sin_obligacion: 'sin esa obligación asignada',
  fuera_de_alcance: 'fuera de tu cartera',
}

/**
 * Texto del diálogo de confirmación antes de aplicar.
 * @param {{ obligacion: string, estado: string, fecha: string, cantidad: number }} datos - `fecha` en DD-MM-AAAA.
 * @returns {string}
 */
export const textoDeConfirmacionMasiva = ({ obligacion, estado, fecha, cantidad }) =>
  `Vas a marcar «${obligacion}» como ${etiquetaEstadoCumplimiento(estado)} en ${clientes(cantidad)}, con fecha de cumplimiento ${fecha}. Los clientes que no tengan esa obligación o que no sean de tu cartera se omitirán.`

/**
 * Texto del resultado: cuántos se actualizaron y, si hubo, cuántos se omitieron y por qué.
 * @param {{ actualizados: number, omitidos: Array<{ cliente_id: number, motivo: string }> }} resultado
 * @returns {string}
 */
export const textoDeResultadoMasivo = ({ actualizados, omitidos }) => {
  const hechos =
    actualizados === 0
      ? 'No se actualizó ningún cliente'
      : actualizados === 1
        ? 'Se actualizó 1 cliente'
        : `Se actualizaron ${actualizados} clientes`
  if (omitidos.length === 0) return `${hechos}.`
  const porMotivo = Object.keys(MOTIVOS)
    .map((motivo) => [motivo, omitidos.filter((o) => o.motivo === motivo).length])
    .filter(([, cantidad]) => cantidad > 0)
    .map(([motivo, cantidad]) => `${cantidad} ${MOTIVOS[motivo]}`)
  const omision = omitidos.length === 1 ? 'se omitió 1' : `se omitieron ${omitidos.length}`
  const detalle =
    porMotivo.length > 1
      ? `${porMotivo.slice(0, -1).join(', ')} y ${porMotivo.at(-1)}`
      : porMotivo[0]
  return `${hechos}; ${omision}: ${detalle}.`
}
