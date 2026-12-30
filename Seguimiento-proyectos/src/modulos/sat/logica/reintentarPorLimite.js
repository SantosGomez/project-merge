// Pausa y reintento cuando el servidor llega a su límite de escrituras por minuto (sin Vue ni red).
import { ESTADOS_ERROR } from '../../../services/api.js'

export const MAX_ESPERAS = 5
// El cupo se renueva cada minuto; un segundo de margen.
const ESPERA_MS = 61000

const dormirPorDefecto = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Ejecuta la petición y, si el servidor responde que se llegó al límite, espera y la repite.
 * Cualquier otro error, o el límite tras `MAX_ESPERAS` pausas, se entrega tal cual.
 * @param {Function} accion - Petición que se puede repetir sin duplicar nada.
 * @param {{ alEsperar?: Function, dormir?: Function }} [opciones] - `alEsperar` avisa antes de cada pausa.
 */
export const conEspera = async (
  accion,
  { alEsperar = () => {}, dormir = dormirPorDefecto } = {},
) => {
  for (let esperas = 0; ; esperas += 1) {
    try {
      return await accion()
    } catch (error) {
      if (error?.estado !== ESTADOS_ERROR.DEMASIADOS_INTENTOS || esperas >= MAX_ESPERAS) throw error
      alEsperar()
      await dormir(ESPERA_MS)
    }
  }
}
