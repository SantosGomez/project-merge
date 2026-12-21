const { buildError } = require('./errorUtils');

/** Calendario de ausencias de Recursos Humanos (rebanada 143): validación del mes consultado. */

const ANIO_MINIMO = 2000;
const ANIO_MAXIMO = 2100;
const MES_VALIDO = /^(\d{4})-(\d{2})$/;

/**
 * Valida `AAAA-MM` y calcula el primer y el último día del mes (sin `new Date('AAAA-MM-DD')`, que se lee como UTC).
 * @param {unknown} mes - Valor de la consulta.
 * @returns {{ error: Object } | { desde: string, hasta: string }} `desde` y `hasta` en AAAA-MM-DD.
 */
function limitesDelMes(mes) {
  const partes = typeof mes === 'string' ? MES_VALIDO.exec(mes) : null;
  const anio = partes ? Number(partes[1]) : NaN;
  const numeroMes = partes ? Number(partes[2]) : NaN;
  if (!partes || numeroMes < 1 || numeroMes > 12 || anio < ANIO_MINIMO || anio > ANIO_MAXIMO) {
    return {
      error: buildError(
        'El mes no es válido',
        'el calendario de ausencias',
        `Escribe el mes como AAAA-MM, con un año entre ${ANIO_MINIMO} y ${ANIO_MAXIMO}`
      ),
    };
  }
  const ultimoDia = new Date(anio, numeroMes, 0).getDate();
  return { desde: `${partes[1]}-${partes[2]}-01`, hasta: `${partes[1]}-${partes[2]}-${String(ultimoDia).padStart(2, '0')}` };
}

module.exports = { limitesDelMes };
