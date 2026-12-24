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

/** Los aniversarios anteriores a esta fecha usan la tabla de la ley de entonces (rebanada 165). */
const INICIO_DE_LA_LEY_ACTUAL = '2023-01-01';

/** Días del año de servicio `anios` con la ley anterior a 2023: 6, 8, 10, 12; 14 del 5 al 9 y 2 más cada 5 años. */
const diasAntesDe2023 = (anios) => (anios <= 4 ? 4 + 2 * anios : 14 + 2 * Math.floor((anios - 5) / 5));

/** Meses que dura un periodo después de su aniversario: 6 para concederlas (LFT art. 81) y 1 año de prescripción (art. 516). */
const MESES_DE_VIGENCIA = 18;

/** `fecha` más `meses`; si el día no existe en el mes de llegada, el último día de ese mes. */
function sumarMeses(fecha, meses) {
  const total = fecha.getMonth() + meses;
  const anio = fecha.getFullYear() + Math.floor(total / 12);
  const mes = total % 12;
  const ultimoDia = new Date(anio, mes + 1, 0).getDate();
  return new Date(anio, mes, Math.min(fecha.getDate(), ultimoDia));
}

/**
 * Periodos de servicio ya cumplidos a `hoy`: el periodo `n` empieza en el aniversario `n`, trae los días de ese año de
 * servicio y caduca a los 18 meses (la fecha de caducidad ya no cuenta como vigente).
 * @returns {Array<{ numero: number, dias: number, desde: string, caduca: string }>} Fechas AAAA-MM-DD.
 */
function periodosDeServicio(ingreso, hoy, politica = TABLA_LFT) {
  const periodos = [];
  for (let numero = 1; numero <= aniosCumplidos(ingreso, hoy); numero += 1) {
    const desde = aniversario(ingreso, numero);
    periodos.push({
      numero,
      // La política del despacho no cambia lo anterior a la ley actual.
      dias: formatearFechaISO(desde) < INICIO_DE_LA_LEY_ACTUAL ? diasAntesDe2023(numero) : diasDelAnio(numero, politica),
      desde: formatearFechaISO(desde),
      caduca: formatearFechaISO(sumarMeses(desde, MESES_DE_VIGENCIA)),
    });
  }
  return periodos;
}

/**
 * Reparte las solicitudes (aprobadas y pendientes) entre los periodos: en orden de fecha de inicio (luego id), cada una
 * descuenta del periodo más antiguo con saldo que siga vigente el día en que empieza. Lo que no cabe es `sin_cubrir`.
 * @param {Array<{ numero: number, dias: number, desde: string, caduca: string }>} periodos
 * @param {Array<{ id?: number, fecha_inicio: string, dias_habiles: number, estado: string }>} solicitudes
 * @param {Date} hoy - Hoy en hora local: define qué periodos siguen vigentes.
 * @returns {{ periodos: Array, sin_cubrir: number }} Cada periodo con `tomados`, `pendientes`, `disponibles` y `vigente`.
 */
function repartirSolicitudes(periodos, solicitudes, hoy) {
  const hoyIso = formatearFechaISO(hoy);
  const cuentas = periodos.map((p) => ({ ...p, tomados: 0, pendientes: 0, disponibles: p.dias, vigente: hoyIso < p.caduca }));
  const ordenadas = [...solicitudes].sort(
    (a, b) => (a.fecha_inicio < b.fecha_inicio ? -1 : a.fecha_inicio > b.fecha_inicio ? 1 : (a.id ?? 0) - (b.id ?? 0))
  );
  const campo = (estado) => (estado === 'aprobada' ? 'tomados' : 'pendientes');
  let sinCubrir = 0;
  for (const solicitud of ordenadas) {
    let faltan = solicitud.dias_habiles;
    for (const periodo of cuentas) {
      if (faltan === 0) break;
      const libres = periodo.dias - periodo.tomados - periodo.pendientes;
      if (libres <= 0 || solicitud.fecha_inicio >= periodo.caduca) continue;
      const toma = Math.min(libres, faltan);
      periodo[campo(solicitud.estado)] += toma;
      faltan -= toma;
    }
    sinCubrir += faltan;
  }
  for (const periodo of cuentas) {
    periodo.disponibles = periodo.vigente ? periodo.dias - periodo.tomados - periodo.pendientes : 0;
  }
  return { periodos: cuentas, sin_cubrir: sinCubrir };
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
 * Saldo de vacaciones de una persona, por periodo anual de servicio.
 * @param {{ fechaIngreso: Date|null, hoy: Date, solicitudes: Array<{ id?: number, fecha_inicio: string, dias_habiles: number, estado: 'aprobada'|'pendiente' }>, politica?: Array }} datos
 *   Las solicitudes aprobadas son lo tomado y las pendientes reservan saldo.
 * @returns {Object} `ganados` es la suma de los periodos vigentes hoy, `caducados` lo que se perdió sin tomar y
 *   `disponibles` lo que queda en los vigentes menos `sin_cubrir` (lo que no cupo en ningún periodo).
 */
function resumenDeSaldo({ fechaIngreso, hoy, solicitudes, politica = TABLA_LFT }) {
  const suma = (estado) => solicitudes.filter((s) => s.estado === estado).reduce((total, s) => total + s.dias_habiles, 0);
  const tomados = suma('aprobada');
  const pendientes = suma('pendiente');
  if (!fechaIngreso) {
    return {
      fecha_ingreso: null,
      anios_cumplidos: 0,
      ganados: 0,
      caducados: 0,
      tomados,
      pendientes,
      sin_cubrir: tomados + pendientes,
      disponibles: 0 - tomados - pendientes,
      proximo_aniversario: null,
      periodos: [],
    };
  }
  const { periodos, sin_cubrir: sinCubrir } = repartirSolicitudes(periodosDeServicio(fechaIngreso, hoy, politica), solicitudes, hoy);
  const vigentes = periodos.filter((p) => p.vigente);
  return {
    fecha_ingreso: formatearFechaISO(fechaIngreso),
    anios_cumplidos: aniosCumplidos(fechaIngreso, hoy),
    ganados: vigentes.reduce((total, p) => total + p.dias, 0),
    caducados: periodos.filter((p) => !p.vigente).reduce((total, p) => total + p.dias - p.tomados - p.pendientes, 0),
    tomados,
    pendientes,
    sin_cubrir: sinCubrir,
    disponibles: vigentes.reduce((total, p) => total + p.disponibles, 0) - sinCubrir,
    proximo_aniversario: proximoAniversario(fechaIngreso, hoy, politica),
    periodos,
  };
}

const DIA_EN_MS = 24 * 60 * 60 * 1000;
/** Días de calendario de `desde` a `hasta` (redondeado: un cambio de horario no cuenta). */
const diasEntre = (desde, hasta) => Math.round((hasta - desde) / DIA_EN_MS);
const aDosDecimales = (numero) => Math.round(numero * 100) / 100;

/** Tiempo desde el ingreso en años, meses y días cumplidos. */
function antiguedad(ingreso, hoy) {
  const anios = aniosCumplidos(ingreso, hoy);
  const base = aniversario(ingreso, anios);
  let meses = 0;
  while (sumarMeses(base, meses + 1) <= hoy) meses += 1;
  return { anios, meses, dias: diasEntre(sumarMeses(base, meses), hoy) };
}

/** Días del año de servicio en curso que ya van corridos (contando hoy), sin poder pedirse. */
function proporcionDelAnio(ingreso, hoy, politica) {
  const anios = aniosCumplidos(ingreso, hoy);
  const desde = aniversario(ingreso, anios);
  const hasta = aniversario(ingreso, anios + 1);
  const dias = proximoAniversario(ingreso, hoy, politica).dias;
  return aDosDecimales((dias * (diasEntre(desde, hoy) + 1)) / diasEntre(desde, hasta));
}

/** Orden de los renglones de un mismo día. */
const ORDEN_DEL_DIA = { ingreso: 0, aniversario: 1, vencidos: 2, vacaciones: 3 };

/**
 * Kardex de vacaciones (rebanada 165): los mismos datos y el mismo reparto que `resumenDeSaldo`, renglón por renglón.
 * Siempre `totales.saldo - totales.pendientes === totales.disponibles`.
 * @param {Object} datos - Como `resumenDeSaldo`; cada solicitud trae además `fecha_fin` y `registro_anterior`.
 * @returns {{ renglones: Array, totales: Object, informativos: { proporcion: number|null, prima_estimada: number|null } }}
 */
function kardexDeVacaciones({ fechaIngreso, hoy, solicitudes, politica = TABLA_LFT }) {
  const resumen = resumenDeSaldo({ fechaIngreso, hoy, solicitudes, politica });
  const conDerecho = resumen.periodos.reduce((total, p) => total + p.dias, 0);
  const totales = {
    con_derecho: conDerecho,
    tomadas: resumen.tomados,
    vencidos: resumen.caducados,
    saldo: conDerecho - resumen.tomados - resumen.caducados,
    pendientes: resumen.pendientes,
    disponibles: resumen.disponibles,
  };
  if (!fechaIngreso) return { renglones: [], totales, informativos: { proporcion: null, prima_estimada: null } };

  const renglones = [{ tipo: 'ingreso', fecha: resumen.fecha_ingreso }];
  for (const p of resumen.periodos) {
    renglones.push({ tipo: 'aniversario', fecha: p.desde, numero: p.numero, con_derecho: p.dias, vigencia: p.caduca });
    const sinTomar = p.vigente ? 0 : p.dias - p.tomados - p.pendientes;
    if (sinTomar > 0) renglones.push({ tipo: 'vencidos', fecha: p.caduca, numero: p.numero, dias: sinTomar });
  }
  for (const s of solicitudes) {
    if (s.estado !== 'aprobada') continue;
    renglones.push({
      tipo: 'vacaciones',
      fecha: s.fecha_inicio,
      id: s.id,
      fecha_inicio: s.fecha_inicio,
      fecha_fin: s.fecha_fin,
      tomadas: s.dias_habiles,
      registro_anterior: Boolean(s.registro_anterior),
    });
  }
  renglones.sort((a, b) => a.fecha.localeCompare(b.fecha) || ORDEN_DEL_DIA[a.tipo] - ORDEN_DEL_DIA[b.tipo] || (a.id ?? 0) - (b.id ?? 0));
  let saldo = 0;
  for (const renglon of renglones) {
    if (renglon.tipo === 'aniversario') saldo += renglon.con_derecho;
    if (renglon.tipo === 'vencidos') saldo -= renglon.dias;
    if (renglon.tipo === 'vacaciones') saldo -= renglon.tomadas;
    renglon.saldo = saldo;
  }

  const proporcion = proporcionDelAnio(fechaIngreso, hoy, politica);
  const prima = aDosDecimales(Math.max(0, 0.25 * (totales.disponibles + proporcion)));
  return { renglones, totales, informativos: { proporcion, prima_estimada: prima } };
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

const registroInvalido = (queOcurrio, queHacer) => ({ error: buildError(queOcurrio, 'el historial de vacaciones', queHacer) });

/**
 * Valida el cuerpo de POST /rh/vacaciones/empleados/:id/historial: vacaciones ya tomadas (terminan a más tardar hoy).
 * `dias` son los días hábiles del rango o menos (un festivo). No aplica el límite de días atrás de las solicitudes.
 * @returns {{ error: { mensaje: string } }|{ datos: { fecha_inicio: string, fecha_fin: string, dias_habiles: number } }}
 */
function validarRegistroAnterior(cuerpo, hoy = new Date()) {
  const c = cuerpo && typeof cuerpo === 'object' ? cuerpo : {};
  const inicio = fechaIsoReal(c.fecha_inicio);
  const fin = fechaIsoReal(c.fecha_fin);
  if (!inicio || !fin) return registroInvalido('Las fechas no son válidas', 'Envía fecha_inicio y fecha_fin como AAAA-MM-DD');
  if (fin < inicio) return registroInvalido('La fecha final es anterior a la inicial', 'Elige una fecha final igual o posterior');
  if (formatearFechaISO(fin) > formatearFechaISO(hoy)) {
    return registroInvalido('La fecha final todavía no pasa', 'Registra solo vacaciones ya tomadas, de hoy o antes');
  }
  const habiles = contarDiasHabiles(inicio, fin);
  if (habiles === 0) {
    return registroInvalido('Ese rango no tiene ningún día hábil', 'Elige fechas que incluyan al menos un día de lunes a viernes');
  }
  if (!Number.isInteger(c.dias) || c.dias < 1 || c.dias > habiles) {
    return registroInvalido('Los días tomados no son válidos', `Escribe un número entero de 1 a ${habiles}, los días hábiles del rango`);
  }
  return { datos: { fecha_inicio: c.fecha_inicio, fecha_fin: c.fecha_fin, dias_habiles: c.dias } };
}

/** Tope de renglones de un kardex importado: más que de sobra para una vida laboral. */
const REGISTROS_MAXIMOS = 400;
const kardexInvalido = (queOcurrio, queHacer) => ({ error: buildError(queOcurrio, 'el kardex importado', queHacer) });

/**
 * Valida la forma de POST /rh/vacaciones/empleados/:id/kardex (rebanada 167). Cada registro se revisa después, uno por
 * uno, con `validarRegistroAnterior`: el que no sirve no detiene a los demás.
 * @returns {{ error: { mensaje: string } }|{ datos: { ensayo: boolean, reemplazarIngreso: boolean, fechaIngreso: string, registros: Object[] } }}
 */
function validarKardexImportado(cuerpo, hoy = new Date()) {
  const c = cuerpo && typeof cuerpo === 'object' ? cuerpo : {};
  if (typeof c.ensayo !== 'boolean' || typeof c.reemplazar_ingreso !== 'boolean') {
    return kardexInvalido('Falta indicar cómo importarlo', 'Envía ensayo y reemplazar_ingreso como true o false');
  }
  const ingreso = fechaIsoReal(c.fecha_ingreso);
  if (!ingreso || ingreso.getFullYear() < 1950 || c.fecha_ingreso > formatearFechaISO(hoy)) {
    return kardexInvalido('La fecha de ingreso no es válida', 'Revisa que el kardex traiga una fecha real, de 1950 a hoy');
  }
  if (!Array.isArray(c.registros) || c.registros.some((r) => !r || typeof r !== 'object')) {
    return kardexInvalido('Las vacaciones tomadas no se entienden', 'Vuelve a elegir el archivo del kardex');
  }
  if (c.registros.length > REGISTROS_MAXIMOS) {
    return kardexInvalido('Tiene demasiados renglones', `Importa un kardex de ${REGISTROS_MAXIMOS} vacaciones o menos`);
  }
  return {
    datos: { ensayo: c.ensayo, reemplazarIngreso: c.reemplazar_ingreso, fechaIngreso: c.fecha_ingreso, registros: c.registros },
  };
}

module.exports = {
  TABLA_LFT,
  antiguedad,
  kardexDeVacaciones,
  validarRegistroAnterior,
  validarKardexImportado,
  DIAS_MAXIMOS_POR_ANIO,
  aniosCumplidos,
  diasDelAnio,
  minimoDeLey,
  MESES_DE_VIGENCIA,
  sumarMeses,
  periodosDeServicio,
  repartirSolicitudes,
  contarDiasHabiles,
  proximoAniversario,
  resumenDeSaldo,
  validarSolicitudDeVacaciones,
};
