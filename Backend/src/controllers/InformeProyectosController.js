const InformeProyectosModel = require('../models/InformeProyectosModel');
const bitacora = require('../utils/bitacoraSeguridad');
const { formatearFechaISO, parseFechaInicio } = require('../utils/dateUtils');
const { buildError } = require('../utils/errorUtils');
const { parseCounterId } = require('../utils/validationUtils');

/**
 * Controlador de GET /informes/proyectos (rebanada 130): horas por proyecto especial, por persona y por mes del
 * periodo, para gerencia. La agregación se hace aquí; el frontend solo pinta. Sin tarifas ni importes.
 * Las reglas del periodo (fechas reales, orden y máximo de 366 días) son las del informe de la 16.
 */

const DIAS_MAX_DEL_PERIODO = 366;
const MS_POR_DIA = 24 * 60 * 60 * 1000;

const ERROR_FECHA = buildError(
  'Las fechas del periodo no son válidas',
  'desde y hasta',
  'Envía dos fechas reales con la forma AAAA-MM-DD, por ejemplo 2026-11-01'
);
const ERROR_RANGO_INVERTIDO = buildError(
  'La fecha «Desde» es posterior a «Hasta»',
  'el periodo del informe',
  'Elige una fecha de inicio igual o anterior a la de fin'
);
const ERROR_RANGO_LARGO = buildError(
  `El periodo supera los ${DIAS_MAX_DEL_PERIODO} días`,
  'el periodo del informe',
  `Elige un periodo de ${DIAS_MAX_DEL_PERIODO} días o menos`
);
const ERROR_PROYECTO = buildError('El proyecto no es válido', 'proyecto_id', 'Elige un proyecto de la lista o quita el filtro');
const ERROR_PERSONA = buildError('La persona no es válida', 'usuario_id', 'Elige una persona de la lista o quita el filtro');

/**
 * Valida una fecha AAAA-MM-DD real.
 * @param {*} texto - Valor recibido.
 * @returns {string|null} La misma fecha, o null si no existe.
 */
function fechaReal(texto) {
  if (typeof texto !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(texto)) return null;
  const fecha = parseFechaInicio(texto);
  return fecha && formatearFechaISO(fecha) === texto ? texto : null;
}

/**
 * Días del periodo contando el primero y el último.
 * @param {string} desde - AAAA-MM-DD.
 * @param {string} hasta - AAAA-MM-DD.
 * @returns {number}
 */
function diasDelPeriodo(desde, hasta) {
  const aUtc = (texto) => Date.UTC(Number(texto.slice(0, 4)), Number(texto.slice(5, 7)) - 1, Number(texto.slice(8, 10)));
  return Math.round((aUtc(hasta) - aUtc(desde)) / MS_POR_DIA) + 1;
}

/**
 * Reparte 100 puntos entre las cantidades con el método del mayor residuo: enteros que suman 100 exacto.
 * Con un empate de residuos gana el que va primero en la lista.
 * @param {number[]} cantidades - Minutos de cada fila.
 * @returns {number[]} Porcentajes enteros (todo 0 si el total es 0).
 */
function repartirPorcentajes(cantidades) {
  const total = cantidades.reduce((suma, cantidad) => suma + cantidad, 0);
  if (total === 0) return cantidades.map(() => 0);
  const exactos = cantidades.map((cantidad) => (cantidad * 100) / total);
  const porcentajes = exactos.map(Math.floor);
  let faltan = 100 - porcentajes.reduce((suma, valor) => suma + valor, 0);
  const porResiduo = exactos
    .map((exacto, indice) => ({ indice, residuo: exacto - Math.floor(exacto) }))
    .sort((a, b) => b.residuo - a.residuo || a.indice - b.indice);
  for (const { indice } of porResiduo) {
    if (faltan === 0) break;
    porcentajes[indice] += 1;
    faltan -= 1;
  }
  return porcentajes;
}

/**
 * Suma los minutos de los bloques por clave y entrega las filas con su porcentaje.
 * @param {Array<Object>} bloques - Bloques del periodo.
 * @param {(bloque: Object) => string|number} claveDe - Clave de la fila de cada bloque.
 * @param {(bloque: Object) => Object} datosDe - Campos propios de la fila (se toman del primer bloque).
 * @param {(a: Object, b: Object) => number} desempate - Orden entre filas con los mismos minutos.
 * @returns {Array<Object>} Filas con `minutos` y `porcentaje`, de mayor a menor minutos.
 */
function agrupar(bloques, claveDe, datosDe, desempate) {
  const filas = new Map();
  for (const bloque of bloques) {
    const clave = claveDe(bloque);
    const fila = filas.get(clave) || { ...datosDe(bloque), minutos: 0 };
    fila.minutos += bloque.minutos;
    filas.set(clave, fila);
  }
  const ordenadas = [...filas.values()].sort((a, b) => b.minutos - a.minutos || desempate(a, b));
  const porcentajes = repartirPorcentajes(ordenadas.map((fila) => fila.minutos));
  return ordenadas.map((fila, indice) => ({ ...fila, porcentaje: porcentajes[indice] }));
}

const porNombre = (campo) => (a, b) => a[campo].localeCompare(b[campo], 'es');

const filasPorPersona = (bloques) =>
  agrupar(
    bloques,
    (bloque) => bloque.usuario_id,
    (bloque) => ({ usuario_id: bloque.usuario_id, persona: bloque.persona }),
    porNombre('persona')
  );

/**
 * Horas por proyecto, cada una con su desglose por persona y el número de personas que le dedicaron tiempo.
 * @param {Array<Object>} bloques - Bloques del periodo.
 * @returns {Array<Object>}
 */
function filasPorProyecto(bloques) {
  const filas = agrupar(
    bloques,
    (bloque) => bloque.proyecto_id,
    (bloque) => ({ proyecto_id: bloque.proyecto_id, proyecto: bloque.proyecto, estado: bloque.estado }),
    porNombre('proyecto')
  );
  return filas.map((fila) => {
    const porPersona = filasPorPersona(bloques.filter((bloque) => bloque.proyecto_id === fila.proyecto_id));
    return { ...fila, personas: porPersona.length, por_persona: porPersona };
  });
}

/**
 * Horas por mes del periodo (por el día de inicio de cada bloque), en orden cronológico.
 * @param {Array<Object>} bloques - Bloques del periodo.
 * @returns {Array<{ mes: string, minutos: number, porcentaje: number }>}
 */
function filasPorMes(bloques) {
  const filas = agrupar(
    bloques,
    (bloque) => bloque.fecha.slice(0, 7),
    (bloque) => ({ mes: bloque.fecha.slice(0, 7) }),
    porNombre('mes')
  ).sort((a, b) => a.mes.localeCompare(b.mes));
  return filas;
}

/**
 * GET /informes/proyectos?desde=&hasta=&proyecto_id=&usuario_id= — Horas por proyecto especial del periodo.
 * @param {Object} req - Petición Express.
 * @param {Object} res - Respuesta Express.
 */
async function obtenerProyectos(req, res) {
  const desde = fechaReal(req.query.desde);
  const hasta = fechaReal(req.query.hasta);
  if (!desde || !hasta) return res.status(400).json(ERROR_FECHA);
  if (desde > hasta) return res.status(400).json(ERROR_RANGO_INVERTIDO);
  if (diasDelPeriodo(desde, hasta) > DIAS_MAX_DEL_PERIODO) return res.status(400).json(ERROR_RANGO_LARGO);

  const proyectoId = req.query.proyecto_id === undefined ? null : parseCounterId(req.query.proyecto_id);
  if (req.query.proyecto_id !== undefined && proyectoId === null) return res.status(400).json(ERROR_PROYECTO);
  const usuarioId = req.query.usuario_id === undefined ? null : parseCounterId(req.query.usuario_id);
  if (req.query.usuario_id !== undefined && usuarioId === null) return res.status(400).json(ERROR_PERSONA);

  const bloques = await InformeProyectosModel.listarBloques({ desde, hasta, proyectoId, usuarioId });
  const por_proyecto = filasPorProyecto(bloques);
  const por_persona = filasPorPersona(bloques);

  bitacora.registrar('informe_proyectos_consultado', req, { desde, hasta, bloques: bloques.length });

  return res.status(200).json({
    resumen: {
      minutos_total: bloques.reduce((suma, bloque) => suma + bloque.minutos, 0),
      proyectos_con_horas: por_proyecto.length,
      personas_con_horas: por_persona.length,
      dias_con_tiempo: new Set(bloques.map((bloque) => bloque.fecha)).size,
    },
    por_proyecto,
    por_persona,
    por_mes: filasPorMes(bloques),
    // El estado del proyecto ya viaja en `por_proyecto`; el detalle no lo repite.
    bloques: bloques.map(({ estado, ...bloque }) => bloque),
  });
}

module.exports = { obtenerProyectos };
