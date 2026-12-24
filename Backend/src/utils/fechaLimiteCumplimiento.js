const { formatearFechaISO } = require('./dateUtils');
const { sumarDiasPorRfc } = require('./vencimientoActividad');
const { mesDeEntrega, sumaDiasPorRfc } = require('../config/obligaciones');

/**
 * Fecha límite propuesta de una obligación (rebanada 120): el `dia_limite` del catálogo, del mes siguiente al
 * periodo; si ese mes no tiene el día se usa su último día, y si cae en sábado o domingo se recorre al lunes.
 * No hay calendario de feriados: el despacho corrige a mano la celda cuando haga falta.
 * Las fechas se arman con partes locales, nunca con `new Date('AAAA-MM-DD')` (se leería como UTC).
 * @param {string} periodo - AAAA-MM ya validado.
 * @param {number|null|undefined} dia - Día del mes (1 a 31); cualquier otro valor no da fecha.
 * @returns {string|null} AAAA-MM-DD, o null si no hay un día válido.
 */
function calcularFechaLimite(periodo, dia) {
  if (!Number.isInteger(dia) || dia < 1 || dia > 31) return null;
  const [anio, mes] = periodo.split('-').map(Number);
  // Mes siguiente: `mes` ya es 1-12, así que como índice de mes de JS (0-11) apunta al siguiente.
  const ultimoDia = new Date(anio, mes + 1, 0).getDate();
  const fecha = new Date(anio, mes, Math.min(dia, ultimoDia));
  const diaDeSemana = fecha.getDay();
  if (diaDeSemana === 6) fecha.setDate(fecha.getDate() + 2);
  if (diaDeSemana === 0) fecha.setDate(fecha.getDate() + 1);
  return formatearFechaISO(fecha);
}

/**
 * Rebanada 146: fecha límite de una obligación para un cliente. A ISR, IVA, retenciones y DIOT se les suman los días
 * hábiles del sexto dígito numérico del RFC, salvo a las empresas dictaminadas o sin un RFC válido.
 * Rebanada 171: un cliente anual entrega en su fecha exacta, sin días adicionales ni recorrerla por fin de semana, salvo
 * lo que ya tiene su propio mes (`mes_entrega`).
 * @param {string} periodo - AAAA-MM.
 * @param {{ nombre: string, dia_limite: number|null, mes_entrega: number|null }} obligacion
 * @param {{ rfc: string|null, dictaminada: boolean|number, anual_mes: number|null, anual_dia: number|null }} cliente
 * @returns {string|null} AAAA-MM-DD, o null si la obligación no tiene día.
 */
function fechaLimiteDeCliente(periodo, obligacion, cliente) {
  if (cliente.anual_mes && !obligacion.mes_entrega && cliente.anual_mes === mesDeEntrega(periodo)) {
    const [anio, mes] = periodo.split('-').map(Number);
    const ultimoDia = new Date(anio, mes + 1, 0).getDate();
    return formatearFechaISO(new Date(anio, mes, Math.min(cliente.anual_dia, ultimoDia)));
  }
  const base = calcularFechaLimite(periodo, obligacion.dia_limite);
  if (!base || cliente.dictaminada || !sumaDiasPorRfc(obligacion.nombre)) return base;
  return sumarDiasPorRfc(base, cliente.rfc);
}

/**
 * Mes que se trabaja hoy en Cumplimientos: el anterior, porque lo de noviembre se entrega en diciembre.
 * @param {Date} [hoy] - Fecha local.
 * @returns {string} AAAA-MM.
 */
function mesDeTrabajo(hoy = new Date()) {
  return formatearFechaISO(new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1)).slice(0, 7);
}

module.exports = { calcularFechaLimite, fechaLimiteDeCliente, mesDeTrabajo };
