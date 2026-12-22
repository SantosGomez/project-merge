/**
 * Texto del correo de Cumplimientos para el cliente (rebanada 147). Funciones puras. El correo sale del despacho hacia
 * una persona externa: nunca lleva observaciones, nombres de quienes trabajan en el despacho ni enlaces a la app.
 */

const { llevaPago } = require('../config/obligaciones');

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const ABIERTOS = ['pendiente', 'en_proceso'];
const ETIQUETA_CUMPLIDO = { presentado: 'Presentada', pagado: 'Pagada' };

/** «noviembre de 2026» a partir de AAAA-MM. */
function nombreDelMes(periodo) {
  const [anio, mes] = periodo.split('-');
  return `${MESES[Number(mes) - 1]} de ${anio}`;
}

/** «18 de diciembre de 2026» a partir de AAAA-MM-DD, sin pasar por Date (se leería como UTC). */
function fechaLarga(fecha) {
  return `${Number(fecha.slice(8, 10))} de ${nombreDelMes(fecha.slice(0, 7))}`;
}

/** Renglón de una obligación abierta: su fecha límite, o «Pendiente» si no la tiene. */
const detalleAbierta = (o) => ({ etiqueta: o.nombre, valor: o.fecha_limite ? `Fecha límite: ${fechaLarga(o.fecha_limite)}` : 'Pendiente' });

/** Asunto y mensaje de cada motivo de aviso de una sola obligación (rebanada 147b). */
const MOTIVOS = {
  informacion: (nombre, mes) => ({
    asunto: `Información pendiente: ${nombre} de ${mes}`,
    mensaje: `Nos falta información de tu parte para cumplir con la obligación «${nombre}» de ${mes}. Envíanosla lo antes posible para poder presentarla.`,
  }),
  aprobacion: (nombre, mes) => ({
    asunto: `Falta tu aprobación: ${nombre} de ${mes}`,
    mensaje: `Necesitamos tu aprobación para ${
      llevaPago(nombre)
        ? `generar la línea de captura de «${nombre}» de ${mes}, con la que podrás hacer el pago`
        : `presentar «${nombre}» de ${mes}`
    }. Confírmanosla lo antes posible.`,
  }),
};

/**
 * Aviso de una sola obligación, con su motivo.
 * @param {string} periodo - AAAA-MM.
 * @param {{ nombre: string, estado: string, fecha_limite: string|null }} obligacion
 * @param {'informacion'|'aprobacion'} motivo
 * @returns {Object|null} La misma forma que `armarAviso`; null si ya no está pendiente ni en proceso.
 */
function armarAvisoDeObligacion(periodo, obligacion, motivo) {
  if (!ABIERTOS.includes(obligacion.estado)) return null;
  return { tipo: motivo, ...MOTIVOS[motivo](obligacion.nombre, nombreDelMes(periodo)), detalles: [detalleAbierta(obligacion)] };
}

/**
 * Aviso según el estado del mes: si algo falta, recuerda lo pendiente con su fecha límite; si ya no falta nada, dice lo
 * que se presentó o pagó. Las obligaciones «No aplica» no se mencionan.
 * @param {string} periodo - AAAA-MM.
 * @param {Array<{ nombre: string, estado: string, fecha_limite: string|null, fecha_cumplimiento: string|null }>} obligaciones
 * @returns {{ tipo: 'pendientes'|'cumplidas', asunto: string, mensaje: string, detalles: Array<{ etiqueta: string, valor: string }> }|null}
 *   null si el cliente no tiene nada que avisar en el mes.
 */
function armarAviso(periodo, obligaciones) {
  const mes = nombreDelMes(periodo);
  const abiertas = obligaciones.filter((o) => ABIERTOS.includes(o.estado));
  if (abiertas.length > 0) {
    return {
      tipo: 'pendientes',
      asunto: `Obligaciones pendientes de ${mes}`,
      mensaje: `Te recordamos las obligaciones de ${mes} que siguen pendientes. Si te falta enviarnos información o hacer algún pago, hazlo lo antes posible.`,
      detalles: abiertas.map(detalleAbierta),
    };
  }
  const cumplidas = obligaciones.filter((o) => ETIQUETA_CUMPLIDO[o.estado]);
  if (cumplidas.length === 0) return null;
  return {
    tipo: 'cumplidas',
    asunto: `Obligaciones cumplidas de ${mes}`,
    mensaje: `Te informamos que tus obligaciones de ${mes} ya quedaron cumplidas.`,
    detalles: cumplidas.map((o) => ({
      etiqueta: o.nombre,
      valor: `${ETIQUETA_CUMPLIDO[o.estado]}${o.fecha_cumplimiento ? ` el ${fechaLarga(o.fecha_cumplimiento)}` : ''}`,
    })),
  };
}

module.exports = { armarAviso, armarAvisoDeObligacion, nombreDelMes, MOTIVOS: Object.keys(MOTIVOS) };
