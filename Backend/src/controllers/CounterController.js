const UserModel = require('../models/UserModel');
const CaseModel = require('../models/CaseModel');
const AuxiliarModel = require('../models/AuxiliarModel');
const { buildError } = require('../utils/errorUtils');
const { nivelDeDespacho } = require('../middlewares/permisos');
const { parseCounterId } = require('../utils/validationUtils');
const { casoConFechasLocales, formatLocalDate, formatearFechaISO, nowLocal } = require('../utils/dateUtils');

// Devuelve el caso con sus fechas como texto en hora local YYYY-MM-DD HH:mm:ss (RF-48, RNF-2).
// Serializador compartido de dateUtils (mismo que usa CaseController).
const conFechasLocales = casoConFechasLocales;

// El dashboard del admin pide solo los casos importantes con ?importantes=true; sin el parámetro, todos.
const pideSoloImportantes = (req) => req.query.importantes === 'true';

/**
 * Alcance de «Resumen del equipo» (65e): el administrador, o el contador con «Resumen del despacho» (105), ven todo
 * el despacho (devuelve null); un contador o un auxiliar con la sección ven solo su equipo.
 * @param {Object} req - Petición Express.
 * @returns {Promise<{contadores: number[], miembros: number[]}|null>} Equipo, o null si ve todo.
 */
async function equipoDeLaPeticion(req) {
  if (req.user.rol === 'administrador') return null;
  if ((await nivelDeDespacho(req)) !== 'sin_acceso') return null;
  return AuxiliarModel.equipoDe(req.user);
}

/**
 * Modo despacho completo (105): el contador con «Resumen del despacho» que manda `?despacho=true` ve a todos los
 * contadores y auxiliares como filas, cada una con solo sus casos (todos, no solo los importantes). Para cualquier
 * otra cuenta la bandera no cambia nada.
 */
const enModoDespacho = async (req) => req.query.despacho === 'true' && (await nivelDeDespacho(req)) !== 'sin_acceso';

const ERROR_FUERA_DEL_EQUIPO = buildError(
  'Acceso denegado',
  'contador solicitado',
  'Solo puedes consultar a las personas de tu equipo'
);

/**
 * Lista todos los contadores registrados (solo administrador).
 * RF-12, RF-24.
 * @param {Object} req - Petición Express (req.user ya verificado por requireAdmin).
 * @param {Object} res - Respuesta Express.
 */
async function listCounters(req, res) {
  const equipo = await equipoDeLaPeticion(req);
  const todos = await UserModel.findCountersPublic();
  let contadores = equipo ? todos.filter((c) => equipo.contadores.includes(Number(c.id))) : todos;
  if (await enModoDespacho(req)) {
    contadores = [...todos, ...(await AuxiliarModel.listarTodosLosAuxiliares())];
  }
  if (contadores.length === 0) {
    return res.status(200).json({
      mensaje: 'No hay contadores registrados',
      contadores: [],
    });
  }
  return res.status(200).json({ contadores });
}

/**
 * Devuelve el conteo de casos por estado de un contador (solo administrador).
 * RF-13, RF-16, RF-24.
 * @param {Object} req - Petición Express con params.id del contador.
 * @param {Object} res - Respuesta Express.
 */
async function countCasesByStatus(req, res) {
  const { id } = req.params;

  // El identificador debe ser un entero positivo y pertenecer a un contador (RF-16, RF-35)
  const idNumerico = parseCounterId(id);
  const despacho = await enModoDespacho(req);
  const buscar = despacho ? UserModel.findContadorOAuxiliarById : UserModel.findCounterById;
  const contador = idNumerico ? await buscar(idNumerico) : null;
  if (!contador) {
    return res.status(404).json(
      buildError('No se encontró el contador', 'contador solicitado', 'Revisa que el contador exista y actualiza la lista')
    );
  }

  const equipo = await equipoDeLaPeticion(req);
  if (equipo && !equipo.contadores.includes(idNumerico)) return res.status(403).json(ERROR_FUERA_DEL_EQUIPO);

  // Obtener conteos con ceros incluidos (RF-13)
  const conteos = await CaseModel.countByStatus(idNumerico, {
    soloImportantes: pideSoloImportantes(req),
    soloPropios: despacho,
  });
  return res.status(200).json({
    contador_id: id,
    pendiente: conteos.pendiente,
    en_proceso: conteos.en_proceso,
    finalizado: conteos.finalizado,
  });
}

/**
 * Resumen de casos del equipo para los KPIs del dashboard (solo administrador): el total
 * del equipo y el desglose por contador, de una sola consulta. El total es la suma de las filas.
 * @param {Object} req - Petición Express.
 * @param {Object} res - Respuesta Express.
 */
async function teamSummary(req, res) {
  const equipoDelConsultante = await equipoDeLaPeticion(req);
  const todos = await CaseModel.resumenPorContador(
    formatearFechaISO(nowLocal()),
    { soloImportantes: pideSoloImportantes(req), despachoCompleto: await enModoDespacho(req) }
  );
  const porContador = equipoDelConsultante
    ? todos.filter((fila) => equipoDelConsultante.contadores.includes(Number(fila.contador_id)))
    : todos;
  const equipo = { pendiente: 0, en_proceso: 0, finalizado: 0, abiertos: 0, vencidos: 0, alta_abiertos: 0 };
  for (const fila of porContador) {
    for (const campo of Object.keys(equipo)) equipo[campo] += fila[campo];
  }
  return res.status(200).json({ equipo, por_contador: porContador });
}

/**
 * Devuelve los casos de un contador o de un auxiliar (solo administrador). En un contador
 * se suman los casos escalados de sus auxiliares (los que marcó como importantes).
 * RF-14, RF-16, RF-24.
 * @param {Object} req - Petición Express con params.id del contador o auxiliar.
 * @param {Object} res - Respuesta Express.
 */
async function getCasesByCounter(req, res) {
  const { id } = req.params;

  // El identificador debe ser un entero positivo y pertenecer a una cuenta que trabaja casos (RF-16, RF-35)
  const idNumerico = parseCounterId(id);
  const contador = idNumerico ? await UserModel.findContadorOAuxiliarById(idNumerico) : null;
  if (!contador) {
    return res.status(404).json(
      buildError('No se encontró el contador', 'contador solicitado', 'Revisa que el contador exista y actualiza la lista')
    );
  }

  const equipo = await equipoDeLaPeticion(req);
  if (equipo && !equipo.miembros.includes(idNumerico)) return res.status(403).json(ERROR_FUERA_DEL_EQUIPO);

  // Sus casos y los escalados de sus auxiliares; cada uno trae el nombre de su dueño
  const casos = await CaseModel.findParaAdministrador(idNumerico, {
    soloImportantes: pideSoloImportantes(req),
    soloPropios: await enModoDespacho(req),
  });
  if (casos.length === 0) {
    return res.status(200).json({
      mensaje: 'El contador no tiene casos registrados',
      casos: [],
    });
  }
  return res.status(200).json({ casos: casos.map(conFechasLocales) });
}

/**
 * Casos importantes de todos los contadores (y los escalados de sus auxiliares) para el
 * calendario del administrador. Las fechas DATE ya salen como AAAA-MM-DD desde el modelo.
 * @param {Object} req - Petición Express.
 * @param {Object} res - Respuesta Express.
 */
async function casosImportantesParaCalendario(req, res) {
  const equipo = await equipoDeLaPeticion(req);
  const todos = await CaseModel.findImportantesParaCalendario();
  const casos = equipo ? todos.filter((caso) => equipo.miembros.includes(Number(caso.contador_id))) : todos;
  return res.status(200).json({
    casos: casos.map((caso) => ({
      ...caso,
      creado_en: formatLocalDate(caso.creado_en),
      actualizado_en: formatLocalDate(caso.actualizado_en),
      en_proceso_en: caso.en_proceso_en ? formatLocalDate(caso.en_proceso_en) : null,
      importante: Boolean(caso.importante),
    })),
  });
}

/**
 * Devuelve los casos del equipo del contador autenticado: los suyos, los de sus auxiliares
 * y los de los contadores a los que apoya (casos en conjunto, con `solo_estado`).
 * RF-15, RF-24, RF-AX-07.
 * @param {Object} req - Petición Express (req.user con id del contador autenticado).
 * @param {Object} res - Respuesta Express.
 */
async function getMyCases(req, res) {
  const casos = await CaseModel.findByCounterYAuxiliares(req.user.id);
  if (casos.length === 0) {
    return res.status(200).json({
      mensaje: 'Aún no tienes casos registrados',
      casos: [],
    });
  }
  return res.status(200).json({ casos: casos.map(conFechasLocales) });
}

module.exports = { listCounters, teamSummary, countCasesByStatus, getCasesByCounter, getMyCases, casosImportantesParaCalendario };
