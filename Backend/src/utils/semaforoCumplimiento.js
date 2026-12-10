const { formatearFechaISO } = require('./dateUtils');

/**
 * Semáforo de cumplimientos fiscales (rebanada 104c). Es la misma regla que
 * `Seguimiento-proyectos/src/utils/semaforoCumplimiento.js` (una prueba las mantiene iguales): el backend la usa para
 * los totales del administrador y para el filtro por semáforo. El semáforo no se guarda; se calcula con la fecha
 * local de hoy y nunca con `new Date('AAAA-MM-DD')` (se leería como UTC y correría el día).
 */

const DIAS_PARA_VENCER_PRONTO = 3;
const ESTADOS_CUMPLIDOS = ['presentado', 'pagado'];

/** Días enteros entre dos fechas AAAA-MM-DD (positivo si `destino` es posterior), sin zonas horarias. */
function diasEntre(origen, destino) {
  const [a1, m1, d1] = origen.split('-').map(Number);
  const [a2, m2, d2] = destino.split('-').map(Number);
  return Math.round((Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 86400000);
}

/**
 * @param {Date} [hoy] - Fecha local de hoy.
 * @returns {{ hoy: string, limitePronto: string }} Hoy y el último día de «vence pronto», como AAAA-MM-DD locales.
 */
function fechasDeCorte(hoy = new Date()) {
  const limite = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + DIAS_PARA_VENCER_PRONTO);
  return { hoy: formatearFechaISO(hoy), limitePronto: formatearFechaISO(limite) };
}

/**
 * @param {{ estado: string, fecha_limite: string|null }} celda - `fecha_limite` en AAAA-MM-DD.
 * @param {Date} [hoy] - Fecha local de hoy.
 * @returns {{ clave: 'vencido'|'vence-pronto'|'en-tiempo'|'cumplido'|'neutro'|'sin-fecha' }}
 */
function semaforoDeCumplimiento(celda, hoy = new Date()) {
  if (ESTADOS_CUMPLIDOS.includes(celda.estado)) return { clave: 'cumplido' };
  if (celda.estado === 'no_aplica') return { clave: 'neutro' };
  if (!celda.fecha_limite) return { clave: 'sin-fecha' };
  const dias = diasEntre(formatearFechaISO(hoy), celda.fecha_limite);
  if (dias < 0) return { clave: 'vencido' };
  if (dias <= DIAS_PARA_VENCER_PRONTO) return { clave: 'vence-pronto' };
  return { clave: 'en-tiempo' };
}

module.exports = { DIAS_PARA_VENCER_PRONTO, ESTADOS_CUMPLIDOS, fechasDeCorte, semaforoDeCumplimiento };
