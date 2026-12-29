/**
 * Secciones y orden de las obligaciones de «Cumplimientos» (rebanada 146). El catálogo vive en
 * `cumplimiento_obligaciones`; aquí solo se dice en qué sección va cada una, en qué orden y si suma los días
 * hábiles por RFC. Una obligación que no esté en la lista sale al final, en «Otros», sin días adicionales y sin pago.
 */
const SECCIONES = Object.freeze({ fiscal: 'Parte fiscal', seguro_social: 'Seguro social', transporte: 'Transporte', otros: 'Otros' });

/** Rebanada 179: ISR, IVA y retenciones se presentan en una sola declaración; «Mi Calendario» las marca juntas. */
const DECLARACION_MENSUAL = 'Declaración mensual';

const OBLIGACIONES = Object.freeze([
  { nombre: 'Pago provisional de ISR', seccion: 'fiscal', diasPorRfc: true, llevaPago: true, declaracion: DECLARACION_MENSUAL },
  { nombre: 'IVA mensual', seccion: 'fiscal', diasPorRfc: true, llevaPago: true, declaracion: DECLARACION_MENSUAL },
  { nombre: 'Retenciones de ISR/IVA enteradas', seccion: 'fiscal', diasPorRfc: true, llevaPago: true, declaracion: DECLARACION_MENSUAL },
  { nombre: 'DIOT', seccion: 'fiscal', diasPorRfc: true, llevaPago: false },
  { nombre: 'Balanza de comprobación (contabilidad electrónica)', seccion: 'fiscal', diasPorRfc: false, llevaPago: false },
  { nombre: 'Cuotas IMSS (SUA)', seccion: 'seguro_social', diasPorRfc: false, llevaPago: true },
  { nombre: 'Avisos de transporte', seccion: 'transporte', diasPorRfc: false, llevaPago: false },
  { nombre: 'Estímulos de transporte', seccion: 'transporte', diasPorRfc: false, llevaPago: false },
  { nombre: 'ISN (impuesto sobre nómina)', seccion: 'otros', diasPorRfc: false, llevaPago: true },
]);

/** Rebanada 148: las que se agregan o quitan con el interruptor «Empresa de transporte» del cliente. */
const OBLIGACIONES_DE_TRANSPORTE = Object.freeze(OBLIGACIONES.filter((o) => o.seccion === 'transporte').map((o) => o.nombre));

/** @param {string} periodo - AAAA-MM. @returns {number} Mes (1-12) en que se entrega el periodo: el siguiente. */
const mesDeEntrega = (periodo) => (Number(periodo.slice(5, 7)) % 12) + 1;

/**
 * Condición SQL sobre `cumplimiento_obligaciones o` (rebanada 148): una obligación anual solo existe en el periodo que
 * se entrega en su `mes_entrega` (el mes siguiente al periodo).
 * @param {string} periodo - AAAA-MM ya validado. El mes viaja como entero calculado aquí, no como texto recibido.
 * @returns {string}
 */
const condicionDeMes = (periodo) => `(o.mes_entrega IS NULL OR o.mes_entrega = ${mesDeEntrega(periodo)})`;

/**
 * Condición SQL sobre una obligación de un cliente (`cliente_obligaciones co` y `cumplimiento_obligaciones o`): si le toca
 * en ese periodo. Una obligación con mes propio va en ese mes; las demás, en el mes de entrega del cliente si es anual
 * (rebanada 171) o cada mes si es mensual.
 * @param {string} periodo - AAAA-MM ya validado.
 * @returns {string}
 */
const condicionDeCelda = (periodo) => {
  const mes = mesDeEntrega(periodo);
  return `COALESCE(o.mes_entrega, (SELECT ca.anual_mes FROM clientes ca WHERE ca.id = co.cliente_id), ${mes}) = ${mes}`;
};

const posicionDe = (nombre) => {
  const posicion = OBLIGACIONES.findIndex((obligacion) => obligacion.nombre === nombre);
  return posicion === -1 ? OBLIGACIONES.length : posicion;
};

/** @param {string} nombre @returns {string} Nombre visible de la sección de la obligación. */
const seccionDe = (nombre) => SECCIONES[OBLIGACIONES[posicionDe(nombre)]?.seccion ?? 'otros'];

/** @param {string} nombre @returns {boolean} true si a la obligación se le suman días hábiles según el RFC. */
const sumaDiasPorRfc = (nombre) => OBLIGACIONES[posicionDe(nombre)]?.diasPorRfc ?? false;

/** @param {string} nombre @returns {boolean} true si la obligación se paga (requiere línea de captura). */
const llevaPago = (nombre) => OBLIGACIONES[posicionDe(nombre)]?.llevaPago ?? false;

/** @param {string} nombre @returns {string} Declaración en la que se presenta la obligación, o su propio nombre si va sola. */
const declaracionDe = (nombre) => OBLIGACIONES[posicionDe(nombre)]?.declaracion ?? nombre;

/** Comparador de filas con `nombre`: el orden de las secciones; lo que empata conserva el orden en que llegó. */
const porSeccion = (a, b) => posicionDe(a.nombre) - posicionDe(b.nombre);

module.exports = { OBLIGACIONES_DE_TRANSPORTE, mesDeEntrega, condicionDeMes, condicionDeCelda, seccionDe, sumaDiasPorRfc, llevaPago, declaracionDe, porSeccion };
