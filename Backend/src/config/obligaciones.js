/**
 * Secciones y orden de las obligaciones de «Cumplimientos» (rebanada 146). El catálogo vive en
 * `cumplimiento_obligaciones`; aquí solo se dice en qué sección va cada una, en qué orden y si suma los días
 * hábiles por RFC. Una obligación que no esté en la lista sale al final, en «Otros», sin días adicionales y sin pago.
 */
const SECCIONES = Object.freeze({ fiscal: 'Parte fiscal', seguro_social: 'Seguro social', otros: 'Otros' });

const OBLIGACIONES = Object.freeze([
  { nombre: 'Pago provisional de ISR', seccion: 'fiscal', diasPorRfc: true, llevaPago: true },
  { nombre: 'IVA mensual', seccion: 'fiscal', diasPorRfc: true, llevaPago: true },
  { nombre: 'Retenciones de ISR/IVA enteradas', seccion: 'fiscal', diasPorRfc: true, llevaPago: true },
  { nombre: 'DIOT', seccion: 'fiscal', diasPorRfc: true, llevaPago: false },
  { nombre: 'Balanza de comprobación (contabilidad electrónica)', seccion: 'fiscal', diasPorRfc: false, llevaPago: false },
  { nombre: 'Cuotas IMSS (SUA)', seccion: 'seguro_social', diasPorRfc: false, llevaPago: true },
  { nombre: 'ISN (impuesto sobre nómina)', seccion: 'otros', diasPorRfc: false, llevaPago: true },
]);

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

/** Comparador de filas con `nombre`: el orden de las secciones; lo que empata conserva el orden en que llegó. */
const porSeccion = (a, b) => posicionDe(a.nombre) - posicionDe(b.nombre);

module.exports = { seccionDe, sumaDiasPorRfc, llevaPago, porSeccion };
