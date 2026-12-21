const { parseFechaInicio, formatearFechaISO } = require('./dateUtils');
const { buildError } = require('./errorUtils');
const { MOTIVO_MAXIMO, DIAS_ATRAS_PERMITIDOS } = require('./rhSolicitudes');

/**
 * Reglas de las vacaciones de Recursos Humanos (rebanada 141). Funciones puras.
 * Tabla de la Ley Federal del Trabajo, art. 76 (reforma de 2023). Los días se cuentan solo de lunes a viernes
 * y no se descuentan días festivos.
 */

/** Días por año de servicio según la ley: cada tramo vale desde `anios_desde` hasta el siguiente. Es el mínimo de ley. */
const TABLA_LFT = [
  { anios_desde: 1, dias: 12 },
  { anios_desde: 2, dias: 14 },
  { anios_desde: 3, dias: 16 },
  { anios_desde: 4, dias: 18 },
  { anios_desde: 5, dias: 20 },
  { anios_desde: 6, dias: 22 },
  { anios_desde: 11, dias: 24 },
  { anios_desde: 16, dias: 26 },
  { anios_desde: 21, dias: 28 },
  { anios_desde: 26, dias: 30 },
  { anios_desde: 31, dias: 32 },
];

const FECHA_ISO = /^\d{4}-\d{2}-\d{2}$/;
/** Tope de días por tramo que RH puede capturar. */
const DIAS_MAXIMOS_POR_ANIO = 60;

/** Fecha del aniversario número `n`. Quien ingresó un 29 de febrero cumple el 1 de marzo en los años no bisiestos. */
const aniversario = (ingreso, n) => new Date(ingreso.getFullYear() + n, ingreso.getMonth(), ingreso.getDate());

/** Años de servicio cumplidos a `hoy` (0 si ingresó hace menos de un año o en el futuro). */
function aniosCumplidos(ingreso, hoy) {
  let anios = Math.max(0, hoy.getFullYear() - ingreso.getFullYear());
  while (anios > 0 && aniversario(ingreso, anios) > hoy) anios -= 1;
  return anios;
}

/** Días que trae el año de servicio `anios` (1 = el primer año cumplido); 0 antes del primero. */
function diasDelAnio(anios, politica = TABLA_LFT) {
  if (anios < 1) return 0;
  const tramos = politica.filter((t) => t.anios_desde <= anios).sort((a, b) => b.anios_desde - a.anios_desde);
  return tramos.length > 0 ? tramos[0].dias : 0;
}

/** Mínimo de ley de un tramo (`anios_desde`), o null si no es un inicio de tramo. */
function minimoDeLey(aniosDesde) {
  const tramo = TABLA_LFT.find((t) => t.anios_desde === aniosDesde);
  return tramo ? tramo.dias : null;
}

/** Días ganados: la suma de los días de cada año de servicio cumplido. */
function diasGanados(ingreso, hoy, politica = TABLA_LFT) {
  let total = 0;
  for (let anio = 1; anio <= aniosCumplidos(ingreso, hoy); anio += 1) total += diasDelAnio(anio, politica);
  return total;
}

/** Días de lunes a viernes entre dos fechas, ambas incluidas. */
function contarDiasHabiles(inicio, fin) {
  let total = 0;
  for (let dia = new Date(inicio); dia <= fin; dia = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate() + 1)) {
    const diaDeSemana = dia.getDay();
    if (diaDeSemana !== 0 && diaDeSemana !== 6) total += 1;
  }
  return total;
}

/** Fecha (AAAA-MM-DD) del siguiente aniversario y los días de ese año de servicio. */
function proximoAniversario(ingreso, hoy, politica = TABLA_LFT) {
  const siguiente = aniosCumplidos(ingreso, hoy) + 1;
  return { fecha: formatearFechaISO(aniversario(ingreso, siguiente)), dias: diasDelAnio(siguiente, politica) };
}

/**
 * Saldo de vacaciones de una persona.
 * @param {{ fechaIngreso: Date|null, hoy: Date, tomados: number, pendientes: number, politica?: Array }} datos
 *   `tomados` son los días hábiles aprobados y `pendientes` los de solicitudes por resolver (reservan saldo).
 */
function resumenDeSaldo({ fechaIngreso, hoy, tomados, pendientes, politica = TABLA_LFT }) {
  if (!fechaIngreso) {
    return {
      fecha_ingreso: null,
      anios_cumplidos: 0,
      ganados: 0,
      tomados,
      pendientes,
      disponibles: 0 - tomados - pendientes,
      proximo_aniversario: null,
    };
  }
  const ganados = diasGanados(fechaIngreso, hoy, politica);
  return {
    fecha_ingreso: formatearFechaISO(fechaIngreso),
    anios_cumplidos: aniosCumplidos(fechaIngreso, hoy),
    ganados,
    tomados,
    pendientes,
    disponibles: ganados - tomados - pendientes,
    proximo_aniversario: proximoAniversario(fechaIngreso, hoy, politica),
  };
}

const datoInvalido = (queOcurrio, queHacer) => buildError(queOcurrio, 'la solicitud de vacaciones', queHacer);
const fechaIsoReal = (valor) => (typeof valor === 'string' && FECHA_ISO.test(valor) ? parseFechaInicio(valor) : null);
const vacio = (v) => v === undefined || v === null || v === '';

/**
 * Valida el cuerpo de POST /rh/solicitudes con `tipo: 'vacaciones'`: solo fechas (sin horas) y un motivo opcional.
 * @param {Object} cuerpo - Cuerpo recibido.
 * @param {Date} [hoy] - Hoy en hora local (inyectable para pruebas).
 * @returns {{ error: { mensaje: string } }|{ datos: { fecha_inicio: string, fecha_fin: string, motivo: string, dias_habiles: number } }}
 */
function validarSolicitudDeVacaciones(cuerpo, hoy = new Date()) {
  const c = cuerpo && typeof cuerpo === 'object' ? cuerpo : {};
  if (!vacio(c.hora_inicio) || !vacio(c.hora_fin)) {
    return { error: datoInvalido('Las vacaciones son por día completo', 'Quita las horas y elige solo las fechas') };
  }
  const motivo = typeof c.motivo === 'string' ? c.motivo.trim() : '';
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
        `No se pueden pedir vacaciones que empezaron hace más de ${DIAS_ATRAS_PERMITIDOS} días`,
        'Elige una fecha más reciente o habla con Recursos Humanos'
      ),
    };
  }
  const diasHabiles = contarDiasHabiles(inicio, fin);
  if (diasHabiles === 0) {
    return {
      error: datoInvalido('Ese rango no tiene ningún día hábil', 'Elige fechas que incluyan al menos un día de lunes a viernes'),
    };
  }
  return {
    datos: { fecha_inicio: formatearFechaISO(inicio), fecha_fin: formatearFechaISO(fin), motivo, dias_habiles: diasHabiles },
  };
}

module.exports = {
  TABLA_LFT,
  DIAS_MAXIMOS_POR_ANIO,
  aniosCumplidos,
  diasDelAnio,
  minimoDeLey,
  diasGanados,
  contarDiasHabiles,
  proximoAniversario,
  resumenDeSaldo,
  validarSolicitudDeVacaciones,
};
