/**
 * Resumen de los documentos pendientes de entrega para las tres tarjetas de
 * Direccionamiento. Función pura: sin imports de Vue ni de Quasar, para que
 * `node --test` la cargue sin dependencias.
 */

/** Día local de una fecha como `AAAA-MM-DD`, para comparar días y no momentos. */
const diaLocal = (fecha) =>
  `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`

// `fechaLimite` llega en hora local sin Z (`AAAA-MM-DDTHH:mm:ss`): sus diez primeros caracteres ya son
// el día, sin conversión de zona horaria. La fecha límite de hoy todavía está en plazo; solo vence la
// de un día anterior.
const estaVencido = (d, hoyDia) => d.fechaLimite != null && d.fechaLimite.slice(0, 10) < hoyDia

/**
 * Atraso de un documento, para decir en la tabla cuáles están fuera de plazo.
 * @param {string | null} fechaLimite
 * @param {Date} hoy
 * @returns {string} «Venció hace N días», o cadena vacía si sigue en plazo o no tiene fecha.
 */
export const textoAtraso = (fechaLimite, hoy) => {
  if (!estaVencido({ fechaLimite }, diaLocal(hoy))) return ''
  const [anio, mes, dia] = fechaLimite.slice(0, 10).split('-').map(Number)
  const inicioDeHoy = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate())
  // Se redondea para que un cambio de horario no desfase el conteo.
  const dias = Math.round((inicioDeHoy - new Date(anio, mes - 1, dia)) / 86400000)
  return `Venció hace ${dias} ${dias === 1 ? 'día' : 'días'}`
}

/**
 * Pone primero los documentos fuera de plazo, del más atrasado al menos; los demás conservan su orden.
 * @param {Array<{fechaLimite: string | null}>} filas
 * @param {Date} hoy
 * @returns {Array} arreglo nuevo.
 */
export const vencidosPrimero = (filas, hoy) => {
  const hoyDia = diaLocal(hoy)
  return [
    ...filas
      .filter((f) => estaVencido(f, hoyDia))
      .sort((a, b) => a.fechaLimite.slice(0, 10).localeCompare(b.fechaLimite.slice(0, 10))),
    ...filas.filter((f) => !estaVencido(f, hoyDia)),
  ]
}

/**
 * @param {Array<{prioridad: string, fechaLimite: string | null}>} pendientes
 *   Documentos de GET /documentos/direccionamiento.
 * @param {Date} hoy Fecha de referencia, por parámetro para poder probarla.
 * @returns {{ porEntregar: number, urgentes: number, vencidos: number }}
 */
export const resumirPendientes = (pendientes, hoy) => {
  const hoyDia = diaLocal(hoy)

  return {
    porEntregar: pendientes.length,
    urgentes: pendientes.filter((d) => d.prioridad === 'URGENTE').length,
    vencidos: pendientes.filter((d) => estaVencido(d, hoyDia)).length,
  }
}
