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

const FECHA_VALIDA = /^(\d{4})-(\d{2})-(\d{2})$/;
const DIAS_MAXIMOS_DEL_RANGO = 400;

/** @returns {{ anio: number, mes: number, dia: number } | null} Partes de una fecha AAAA-MM-DD real (años 2000 a 2100), o null. */
function partesDeFecha(texto) {
  const partes = typeof texto === 'string' ? FECHA_VALIDA.exec(texto) : null;
  if (!partes) return null;
  const [anio, mes, dia] = [Number(partes[1]), Number(partes[2]), Number(partes[3])];
  if (anio < ANIO_MINIMO || anio > ANIO_MAXIMO || mes < 1 || mes > 12 || dia < 1) return null;
  return dia <= new Date(anio, mes, 0).getDate() ? { anio, mes, dia } : null;
}

/**
 * Valida el rango `desde`/`hasta` (AAAA-MM-DD, inclusivo) de las ausencias en «Mi Calendario» (rebanada 144):
 * fechas reales, `desde` <= `hasta`, años 2000 a 2100 y como máximo 400 días. Sin `new Date('AAAA-MM-DD')`.
 * @returns {{ error: Object } | { desde: string, hasta: string }}
 */
function limitesDeRango(desde, hasta) {
  const inicio = partesDeFecha(desde);
  const fin = partesDeFecha(hasta);
  const dias = inicio && fin ? (Date.UTC(fin.anio, fin.mes - 1, fin.dia) - Date.UTC(inicio.anio, inicio.mes - 1, inicio.dia)) / 86400000 + 1 : NaN;
  if (!(dias >= 1 && dias <= DIAS_MAXIMOS_DEL_RANGO)) {
    return {
      error: buildError(
        'El rango de fechas no es válido',
        'las ausencias del calendario',
        `Usa desde y hasta como AAAA-MM-DD, con desde igual o anterior a hasta, entre ${ANIO_MINIMO} y ${ANIO_MAXIMO} y de máximo ${DIAS_MAXIMOS_DEL_RANGO} días`
      ),
    };
  }
  return { desde, hasta };
}

/**
 * Valida el filtro opcional `usuario_id` de las ausencias de «Mi Calendario»: ausente = «Mi agenda» (null);
 * si viene, un entero positivo en texto (no repetido).
 * @returns {{ error: Object } | { usuarioId: number|null }}
 */
function personaDelFiltro(valor) {
  if (valor === undefined) return { usuarioId: null };
  if (typeof valor === 'string' && /^\d{1,10}$/.test(valor) && Number(valor) > 0) return { usuarioId: Number(valor) };
  return {
    errorPersona: buildError(
      'La persona del calendario no es válida',
      'las ausencias del calendario',
      'Elige a la persona desde la lista e intenta de nuevo'
    ),
  };
}

module.exports = { limitesDelMes, limitesDeRango, personaDelFiltro };
