const { formatearFechaISO } = require('./dateUtils');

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

module.exports = { calcularFechaLimite };
