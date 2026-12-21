const { parseFechaInicio, formatearFechaISO } = require('./dateUtils');
const { buildError } = require('./errorUtils');

/** Reglas de las solicitudes de permiso de Recursos Humanos (rebanada 140). Funciones puras. */

const MOTIVO_MAXIMO = 500;
/** Cuántos días hacia atrás se acepta el inicio de un permiso. */
const DIAS_ATRAS_PERMITIDOS = 30;

const FECHA_ISO = /^\d{4}-\d{2}-\d{2}$/;
const HORA = /^([01]\d|2[0-3]):([0-5]\d)$/;

const datoInvalido = (queOcurrio, queHacer) => buildError(queOcurrio, 'la solicitud de permiso', queHacer);

/** Fecha AAAA-MM-DD real (sin `new Date('AAAA-MM-DD')`), o null. */
const fechaIsoReal = (valor) => (typeof valor === 'string' && FECHA_ISO.test(valor) ? parseFechaInicio(valor) : null);

/**
 * Valida y normaliza el cuerpo de POST /rh/solicitudes.
 * @param {Object} cuerpo - Cuerpo recibido.
 * @param {Date} [hoy] - Hoy en hora local (inyectable para pruebas).
 * @returns {{ error: { mensaje: string } }|{ datos: { fecha_inicio: string, fecha_fin: string, hora_inicio: string|null, hora_fin: string|null, motivo: string } }}
 */
function validarSolicitudDePermiso(cuerpo, hoy = new Date()) {
  const c = cuerpo && typeof cuerpo === 'object' ? cuerpo : {};
  const motivo = typeof c.motivo === 'string' ? c.motivo.trim() : '';
  if (!motivo) return { error: datoInvalido('Falta el motivo', 'Escribe para qué es el permiso') };
  if (motivo.length > MOTIVO_MAXIMO) {
    return { error: datoInvalido('El motivo es muy largo', `Resúmelo en ${MOTIVO_MAXIMO} letras o menos`) };
  }

  const inicio = fechaIsoReal(c.fecha_inicio);
  const fin = fechaIsoReal(c.fecha_fin);
  if (!inicio || !fin) {
    return { error: datoInvalido('Las fechas no son válidas', 'Envía fecha_inicio y fecha_fin como AAAA-MM-DD') };
  }
  if (fin < inicio) {
    return { error: datoInvalido('La fecha final es anterior a la inicial', 'Elige una fecha final igual o posterior') };
  }
  const limite = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - DIAS_ATRAS_PERMITIDOS);
  if (inicio < limite) {
    return {
      error: datoInvalido(
        `No se pueden pedir permisos que empezaron hace más de ${DIAS_ATRAS_PERMITIDOS} días`,
        'Elige una fecha más reciente o habla con Recursos Humanos'
      ),
    };
  }

  const sinHoraInicio = c.hora_inicio === undefined || c.hora_inicio === null || c.hora_inicio === '';
  const sinHoraFin = c.hora_fin === undefined || c.hora_fin === null || c.hora_fin === '';
  const fechaInicio = formatearFechaISO(inicio);
  const fechaFin = formatearFechaISO(fin);
  if (sinHoraInicio && sinHoraFin) {
    return { datos: { fecha_inicio: fechaInicio, fecha_fin: fechaFin, hora_inicio: null, hora_fin: null, motivo } };
  }
  if (sinHoraInicio || sinHoraFin) {
    return { error: datoInvalido('Falta una de las horas', 'Escribe la hora de inicio y la de fin, o ninguna') };
  }
  if (typeof c.hora_inicio !== 'string' || typeof c.hora_fin !== 'string' || !HORA.test(c.hora_inicio) || !HORA.test(c.hora_fin)) {
    return { error: datoInvalido('Las horas no son válidas', 'Envía las horas como HH:MM, de 00:00 a 23:59') };
  }
  if (fechaFin !== fechaInicio) {
    return { error: datoInvalido('Un permiso por horas es de un solo día', 'Usa la misma fecha de inicio y de fin') };
  }
  if (c.hora_fin <= c.hora_inicio) {
    return { error: datoInvalido('La hora de fin no es posterior a la de inicio', 'Elige una hora de fin más tarde') };
  }
  return {
    datos: { fecha_inicio: fechaInicio, fecha_fin: fechaFin, hora_inicio: c.hora_inicio, hora_fin: c.hora_fin, motivo },
  };
}

/** AAAA-MM-DD → DD-MM-AAAA (solo reacomoda el texto). */
const fechaParaAviso = (iso) => iso.split('-').reverse().join('-');

/**
 * Texto del periodo de una solicitud para los avisos: «22-12-2026», «22-12-2026 al 24-12-2026»
 * o «22-12-2026 de 09:00 a 11:00».
 * @param {{ fecha_inicio: string, fecha_fin: string, hora_inicio: string|null, hora_fin: string|null }} s - fechas AAAA-MM-DD y horas HH:MM.
 * @returns {string}
 */
function textoDelPeriodo(s) {
  const inicio = fechaParaAviso(s.fecha_inicio);
  if (s.hora_inicio) return `${inicio} de ${s.hora_inicio} a ${s.hora_fin}`;
  if (s.fecha_fin !== s.fecha_inicio) return `${inicio} al ${fechaParaAviso(s.fecha_fin)}`;
  return inicio;
}

module.exports = { validarSolicitudDePermiso, textoDelPeriodo, MOTIVO_MAXIMO, DIAS_ATRAS_PERMITIDOS };
