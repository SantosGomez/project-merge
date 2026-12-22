const RhIncapacidadModel = require('../models/RhIncapacidadModel');
const { buildError } = require('../utils/errorUtils');
const bitacora = require('../utils/bitacoraSeguridad');
const { nowLocal } = require('../utils/dateUtils');
const { validarIncapacidad } = require('../utils/rhIncapacidades');

/**
 * Incapacidades de Recursos Humanos (rebanada 142). Registro sin aprobación; el tipo y las observaciones son datos de
 * salud: no van a avisos ni a la bitácora.
 */

const ENTERO_POSITIVO = /^\d{1,10}$/;
const ANIO = /^\d{4}$/;

/** Id de la ruta como entero positivo, o null. */
const idDeLaRuta = (req) => (ENTERO_POSITIVO.test(req.params.id) ? Number(req.params.id) : null);

const traslape = () =>
  buildError(
    'Esa persona ya tiene una incapacidad que se cruza con esas fechas',
    'la incapacidad',
    'Revisa su lista o elige otras fechas'
  );

const noEncontrada = () =>
  buildError('No se encontró la incapacidad', 'la lista de incapacidades', 'Actualiza la lista y vuelve a intentarlo');

/** GET /rh/incapacidades?usuario_id=&anio= — Lista (lectura de «Incapacidades»). */
async function listar(req, res) {
  const { usuario_id: usuarioId, anio } = req.query;
  const filtros = {};
  if (usuarioId !== undefined) {
    if (typeof usuarioId !== 'string' || !ENTERO_POSITIVO.test(usuarioId)) {
      return res.status(400).json(buildError('La persona del filtro no es válida', 'la lista de incapacidades', 'Elige una persona de la lista'));
    }
    filtros.usuarioId = Number(usuarioId);
  }
  if (anio !== undefined) {
    if (typeof anio !== 'string' || !ANIO.test(anio)) {
      return res.status(400).json(buildError('El año del filtro no es válido', 'la lista de incapacidades', 'Escribe un año de cuatro cifras'));
    }
    filtros.anio = Number(anio);
  }
  return res.json({ incapacidades: await RhIncapacidadModel.listar(filtros) });
}

/** GET /rh/incapacidades/personas — Personas que se pueden elegir (lectura de «Incapacidades»). */
async function listarPersonas(req, res) {
  return res.json({ personas: await RhIncapacidadModel.listarPersonas() });
}

/** POST /rh/incapacidades — RH registra una incapacidad (edición de «Incapacidades»). */
async function crear(req, res) {
  const cuerpo = req.body && typeof req.body === 'object' ? req.body : {};
  const usuarioId = Number.isInteger(cuerpo.usuario_id) && cuerpo.usuario_id > 0 ? cuerpo.usuario_id : null;
  if (usuarioId === null) {
    return res.status(400).json(buildError('Falta elegir a la persona', 'la incapacidad', 'Elige a quién se le registra'));
  }
  const { error, datos } = validarIncapacidad(cuerpo, nowLocal());
  if (error) return res.status(400).json(error);
  const resultado = await RhIncapacidadModel.crearSinTraslape(usuarioId, datos, req.user.id);
  if (resultado.motivo === 'sin_acceso') {
    return res
      .status(400)
      .json(buildError('Esa persona no tiene acceso a Solicitud de Permisos', 'la incapacidad', 'Elige a alguien de la lista de personas'));
  }
  if (resultado.motivo === 'traslape') return res.status(409).json(traslape());
  bitacora.registrar('rh_incapacidad_registrada', req, { incapacidad_id: resultado.id, usuario_id: usuarioId, dias: datos.dias });
  return res.status(201).json({ incapacidad: await RhIncapacidadModel.buscarPorId(resultado.id) });
}

/** PATCH /rh/incapacidades/:id — RH corrige tipo, fechas, folio y observaciones (edición de «Incapacidades»). */
async function editar(req, res) {
  const id = idDeLaRuta(req);
  const existente = id === null ? null : await RhIncapacidadModel.buscarPorId(id);
  if (!existente) return res.status(404).json(noEncontrada());
  const { error, datos } = validarIncapacidad(req.body, nowLocal());
  if (error) return res.status(400).json(error);
  const resultado = await RhIncapacidadModel.actualizarSinTraslape(id, datos);
  if (resultado === 'no_existe') return res.status(404).json(noEncontrada());
  if (resultado === 'traslape') return res.status(409).json(traslape());
  bitacora.registrar('rh_incapacidad_actualizada', req, { incapacidad_id: id, usuario_id: existente.usuario_id, dias: datos.dias });
  return res.json({ incapacidad: await RhIncapacidadModel.buscarPorId(id) });
}

module.exports = { listar, listarPersonas, crear, editar };
