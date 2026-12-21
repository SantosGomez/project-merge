const { parseFechaInicio, formatearFechaISO } = require('./dateUtils');
const { buildError } = require('./errorUtils');

/** Reglas de las incapacidades de Recursos Humanos (rebanada 142). Funciones puras. */

const TIPOS_INCAPACIDAD = ['enfermedad_general', 'riesgo_trabajo', 'maternidad'];
/** Días naturales máximos de una sola incapacidad. */
const DIAS_MAXIMOS = 365;
const FOLIO_MAXIMO = 30;
const OBSERVACIONES_MAXIMO = 500;

const FECHA_ISO = /^\d{4}-\d{2}-\d{2}$/;
const FOLIO = /^[A-Za-z0-9-]+$/;
const MS_POR_DIA = 24 * 60 * 60 * 1000;

const datoInvalido = (queOcurrio, queHacer) => buildError(queOcurrio, 'la incapacidad', queHacer);

/** Fecha AAAA-MM-DD real (sin `new Date('AAAA-MM-DD')`), o null. */
const fechaIsoReal = (valor) => (typeof valor === 'string' && FECHA_ISO.test(valor) ? parseFechaInicio(valor) : null);

/**
 * Días naturales entre dos fechas AAAA-MM-DD, ambas incluidas (fines de semana también).
 * @param {string} inicio
 * @param {string} fin
 * @returns {number}
 */
function contarDiasNaturales(inicio, fin) {
  const a = parseFechaInicio(inicio);
  const b = parseFechaInicio(fin);
  // UTC solo para restar: evita que un cambio de horario desplace el conteo.
  const dif = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  return Math.round(dif / MS_POR_DIA) + 1;
}

/** Texto opcional recortado: vacío → null; que no sea texto → undefined (inválido). */
function textoOpcional(valor) {
  if (valor === undefined || valor === null) return null;
  if (typeof valor !== 'string') return undefined;
  return valor.trim() === '' ? null : valor.trim();
}

/**
 * Valida y normaliza el cuerpo de POST y PATCH /rh/incapacidades (la persona se valida aparte).
 * Los mensajes no repiten el tipo ni las observaciones: son datos de salud.
 * @param {Object} cuerpo - Cuerpo recibido.
 * @param {Date} [hoy] - Hoy en hora local (inyectable para pruebas).
 * @returns {{ error: { mensaje: string } }|{ datos: { tipo: string, fecha_inicio: string, fecha_fin: string, folio: string|null, observaciones: string|null, dias: number } }}
 */
function validarIncapacidad(cuerpo, hoy = new Date()) {
  const c = cuerpo && typeof cuerpo === 'object' ? cuerpo : {};
  if (!TIPOS_INCAPACIDAD.includes(c.tipo)) {
    return { error: datoInvalido('El tipo de incapacidad no es válido', 'Elige enfermedad general, riesgo de trabajo o maternidad') };
  }
  const inicio = fechaIsoReal(c.fecha_inicio);
  const fin = fechaIsoReal(c.fecha_fin);
  if (!inicio || !fin) {
    return { error: datoInvalido('Las fechas no son válidas', 'Envía fecha_inicio y fecha_fin como AAAA-MM-DD') };
  }
  if (fin < inicio) {
    return { error: datoInvalido('La fecha final es anterior a la inicial', 'Elige una fecha final igual o posterior') };
  }
  const limiteAtras = new Date(hoy.getFullYear() - 1, hoy.getMonth(), hoy.getDate());
  const limiteAdelante = new Date(hoy.getFullYear() + 1, hoy.getMonth(), hoy.getDate());
  if (inicio < limiteAtras || fin > limiteAdelante) {
    return {
      error: datoInvalido('Las fechas quedan a más de un año de hoy', 'Elige fechas dentro del año anterior y el año siguiente a hoy'),
    };
  }
  const fechaInicio = formatearFechaISO(inicio);
  const fechaFin = formatearFechaISO(fin);
  const dias = contarDiasNaturales(fechaInicio, fechaFin);
  if (dias > DIAS_MAXIMOS) {
    return { error: datoInvalido(`La incapacidad dura más de ${DIAS_MAXIMOS} días`, 'Divídela en dos registros o corrige las fechas') };
  }

  const folio = textoOpcional(c.folio);
  if (folio === undefined || (folio !== null && (folio.length > FOLIO_MAXIMO || !FOLIO.test(folio)))) {
    return {
      error: datoInvalido('El folio no es válido', `Usa solo letras, números y guiones, hasta ${FOLIO_MAXIMO} caracteres, o déjalo vacío`),
    };
  }
  const observaciones = textoOpcional(c.observaciones);
  if (observaciones === undefined || (observaciones !== null && observaciones.length > OBSERVACIONES_MAXIMO)) {
    return { error: datoInvalido('Las observaciones no son válidas', `Resúmelas en ${OBSERVACIONES_MAXIMO} letras o menos`) };
  }
  return { datos: { tipo: c.tipo, fecha_inicio: fechaInicio, fecha_fin: fechaFin, folio, observaciones, dias } };
}

module.exports = {
  validarIncapacidad,
  contarDiasNaturales,
  TIPOS_INCAPACIDAD,
  DIAS_MAXIMOS,
  FOLIO_MAXIMO,
  OBSERVACIONES_MAXIMO,
};
