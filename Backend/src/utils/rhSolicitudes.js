const { parseFechaInicio, formatearFechaISO } = require('./dateUtils');
const { buildError } = require('./errorUtils');

/** Reglas de las solicitudes de permiso de Recursos Humanos (rebanada 140). Funciones puras. */

const MOTIVO_MAXIMO = 500;
/** Tipos de motivo del pase de salida (igual que el ENUM `rh_solicitudes.tipo_motivo`). */
const TIPOS_DE_MOTIVO = ['personal', 'salud', 'particular', 'comision'];
/** Cuántos días hacia atrás se acepta el inicio de un permiso. */
const DIAS_ATRAS_PERMITIDOS = 30;

const FECHA_ISO = /^\d{4}-\d{2}-\d{2}$/;
const HORA = /^([01]\d|2[0-3]):([0-5]\d)$/;

const datoInvalido = (queOcurrio, queHacer) => buildError(queOcurrio, 'la solicitud de permiso', queHacer);

/** Fecha AAAA-MM-DD real (sin `new Date('AAAA-MM-DD')`), o null. */
const fechaIsoReal = (valor) => (typeof valor === 'string' && FECHA_ISO.test(valor) ? parseFechaInicio(valor) : null);

const sinValor = (valor) => valor === undefined || valor === null || valor === '';
const esHora = (valor) => typeof valor === 'string' && HORA.test(valor);

/**
 * Reposición opcional de un permiso: los tres campos juntos o ninguno, solo por horas y sin encimarse con el permiso.
 * @param {Object} c - Cuerpo recibido.
 * @param {{ fecha_inicio: string, hora_inicio: string|null, hora_fin: string|null }} permiso - Ya validado.
 * @returns {{ error: { mensaje: string } }|{ datos: Object }}
 */
function validarReposicion(c, permiso) {
  const campos = [c.reposicion_fecha, c.reposicion_hora_inicio, c.reposicion_hora_fin];
  if (campos.every(sinValor)) {
    return { datos: { reposicion_fecha: null, reposicion_hora_inicio: null, reposicion_hora_fin: null } };
  }
  if (!permiso.hora_inicio) {
    return { error: datoInvalido('Solo se pueden reponer permisos por horas', 'Quita la reposición o pide el permiso por horas') };
  }
  if (campos.some(sinValor)) {
    return { error: datoInvalido('La reposición está incompleta', 'Escribe el día, la hora de inicio y la de fin, o ninguno') };
  }
  const [dia, inicio, fin] = campos;
  const fecha = fechaIsoReal(dia);
  if (!fecha) {
    return { error: datoInvalido('La fecha de reposición no es válida', 'Envía reposicion_fecha como AAAA-MM-DD') };
  }
  if (!esHora(inicio) || !esHora(fin)) {
    return { error: datoInvalido('Las horas de reposición no son válidas', 'Envía las horas como HH:MM, de 00:00 a 23:59') };
  }
  if (fin <= inicio) {
    return { error: datoInvalido('El fin de la reposición no es posterior a su inicio', 'Elige una hora de fin más tarde') };
  }
  if (dia === permiso.fecha_inicio && inicio < permiso.hora_fin && fin > permiso.hora_inicio) {
    return {
      error: datoInvalido('Las horas repuestas se enciman con las del permiso', 'Elige otro horario u otro día para reponer'),
    };
  }
  return { datos: { reposicion_fecha: dia, reposicion_hora_inicio: inicio, reposicion_hora_fin: fin } };
}

/**
 * Valida y normaliza el cuerpo de POST /rh/solicitudes.
 * @param {Object} cuerpo - Cuerpo recibido.
 * @param {Date} [hoy] - Hoy en hora local (inyectable para pruebas).
 * @returns {{ error: { mensaje: string } }|{ datos: { fecha_inicio: string, fecha_fin: string, hora_inicio: string|null, hora_fin: string|null, motivo: string, tipo_motivo: string, reposicion_fecha: string|null, reposicion_hora_inicio: string|null, reposicion_hora_fin: string|null } }}
 */
function validarSolicitudDePermiso(cuerpo, hoy = new Date()) {
  const c = cuerpo && typeof cuerpo === 'object' ? cuerpo : {};
  const tipoMotivo = c.tipo_motivo;
  if (!TIPOS_DE_MOTIVO.includes(tipoMotivo)) {
    return { error: datoInvalido('Falta el motivo', 'Elige Personal, Salud, Particular o Comisión') };
  }
  const motivo = typeof c.motivo === 'string' ? c.motivo.trim() : '';
  if (!motivo) return { error: datoInvalido('Falta la descripción', 'Escribe para qué es el permiso') };
  if (motivo.length > MOTIVO_MAXIMO) {
    return { error: datoInvalido('La descripción es muy larga', `Resúmela en ${MOTIVO_MAXIMO} letras o menos`) };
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

  const sinHoraInicio = sinValor(c.hora_inicio);
  const sinHoraFin = sinValor(c.hora_fin);
  const fechaInicio = formatearFechaISO(inicio);
  const fechaFin = formatearFechaISO(fin);
  const completar = (horaInicio, horaFin) => {
    const permiso = { fecha_inicio: fechaInicio, fecha_fin: fechaFin, hora_inicio: horaInicio, hora_fin: horaFin };
    const reposicion = validarReposicion(c, permiso);
    if (reposicion.error) return reposicion;
    return { datos: { ...permiso, motivo, tipo_motivo: tipoMotivo, ...reposicion.datos } };
  };
  if (sinHoraInicio && sinHoraFin) return completar(null, null);
  if (sinHoraInicio || sinHoraFin) {
    return { error: datoInvalido('Falta una de las horas', 'Escribe la hora de inicio y la de fin, o ninguna') };
  }
  if (!esHora(c.hora_inicio) || !esHora(c.hora_fin)) {
    return { error: datoInvalido('Las horas no son válidas', 'Envía las horas como HH:MM, de 00:00 a 23:59') };
  }
  if (fechaFin !== fechaInicio) {
    return { error: datoInvalido('Un permiso por horas es de un solo día', 'Usa la misma fecha de inicio y de fin') };
  }
  if (c.hora_fin <= c.hora_inicio) {
    return { error: datoInvalido('La hora de fin no es posterior a la de inicio', 'Elige una hora de fin más tarde') };
  }
  return completar(c.hora_inicio, c.hora_fin);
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
