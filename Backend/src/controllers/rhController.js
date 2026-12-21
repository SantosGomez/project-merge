const RhModel = require('../models/RhModel');
const NotificacionModel = require('../models/NotificacionModel');
const { buildError } = require('../utils/errorUtils');
const bitacora = require('../utils/bitacoraSeguridad');
const { eventos } = require('../utils/eventos');
const { formatLocalDate, nowLocal } = require('../utils/dateUtils');
const { validarSolicitudDePermiso, textoDelPeriodo, MOTIVO_MAXIMO } = require('../utils/rhSolicitudes');

/** Solicitudes de permiso de Recursos Humanos (rebanada 140). */

const RUTA_DEL_AVISO = '/rh/mis-solicitudes';
const LARGO_MAXIMO_AVISO = 500;

const noEncontrada = () =>
  buildError('No se encontró la solicitud', 'tu lista de solicitudes', 'Revisa que siga en la lista y vuelve a intentarlo');

/** Id de la ruta como entero positivo, o null (se responde 404 sin distinguir de una solicitud ajena). */
const idDeLaRuta = (req) => (/^\d{1,10}$/.test(req.params.id) ? Number(req.params.id) : null);

/** GET /rh/solicitudes/mias — Las solicitudes de quien consulta (lectura de «Mis solicitudes»). */
async function listarMias(req, res) {
  const solicitudes = await RhModel.listarDeUsuario(req.user.id);
  return res.json({ solicitudes });
}

/** POST /rh/solicitudes — Crea una solicitud de permiso a nombre de quien la pide (edición de «Mis solicitudes»). */
async function crear(req, res) {
  const { error, datos } = validarSolicitudDePermiso(req.body);
  if (error) return res.status(400).json(error);
  const id = await RhModel.crearSinTraslape(req.user.id, datos);
  if (id === null) {
    return res
      .status(409)
      .json(
        buildError(
          'Ya tienes una solicitud pendiente o aprobada en esas fechas',
          'el permiso',
          'Revisa tu lista de solicitudes o elige otro día u otro horario'
        )
      );
  }
  bitacora.registrar('rh_solicitud_creada', req, { solicitud_id: id, por_horas: datos.hora_inicio !== null });
  return res.status(201).json({ solicitud: await RhModel.buscarPorId(id) });
}

/** PATCH /rh/solicitudes/:id/cancelar — El dueño cancela una solicitud que sigue pendiente (edición de «Mis solicitudes»). */
async function cancelar(req, res) {
  const id = idDeLaRuta(req);
  const solicitud = id === null ? null : await RhModel.buscarPorId(id);
  // Una solicitud ajena responde igual que una inexistente: no se revela que existe.
  if (!solicitud || Number(solicitud.usuario_id) !== Number(req.user.id)) {
    return res.status(404).json(noEncontrada());
  }
  const cambio = await RhModel.cancelarPendiente(id, req.user.id);
  if (!cambio) {
    return res
      .status(409)
      .json(buildError('La solicitud ya no está pendiente', 'la cancelación', 'Actualiza tu lista para ver su estado actual'));
  }
  bitacora.registrar('rh_solicitud_cancelada', req, { solicitud_id: id });
  return res.json({ solicitud: await RhModel.buscarPorId(id) });
}

/** GET /rh/solicitudes?estado=pendiente|historial — Solicitudes de todos (lectura de «Aprobaciones»). */
async function listarParaAprobar(req, res) {
  const { estado } = req.query;
  if (estado !== 'pendiente' && estado !== 'historial') {
    return res
      .status(400)
      .json(buildError('Falta indicar qué solicitudes ver', 'la lista de aprobaciones', 'Pide «pendiente» o «historial»'));
  }
  return res.json({ solicitudes: await RhModel.listarParaAprobar(estado) });
}

/** Avisa al solicitante del resultado; un fallo se registra y no deshace la resolución. */
async function avisarResolucion(req, solicitud) {
  try {
    const periodo = textoDelPeriodo(solicitud);
    const mensaje =
      solicitud.estado === 'aprobada'
        ? `Tu permiso del ${periodo} fue aprobado.`
        : `Tu permiso del ${periodo} fue rechazado. Motivo: ${solicitud.motivo_rechazo}`;
    await NotificacionModel.crear({
      usuarioId: solicitud.usuario_id,
      casoId: null,
      mensaje: mensaje.slice(0, LARGO_MAXIMO_AVISO),
      ruta: RUTA_DEL_AVISO,
    });
    eventos.enviarAUsuario(solicitud.usuario_id, 'aviso-nuevo', { casoId: null });
  } catch (error) {
    bitacora.registrarError(error, req);
  }
}

/** PATCH /rh/solicitudes/:id/resolver — RH aprueba o rechaza una solicitud pendiente (edición de «Aprobaciones»). */
async function resolver(req, res) {
  const cuerpo = req.body && typeof req.body === 'object' ? req.body : {};
  const { decision } = cuerpo;
  if (decision !== 'aprobar' && decision !== 'rechazar') {
    return res
      .status(400)
      .json(buildError('La decisión no es válida', 'la solicitud', 'Elige aprobar o rechazar'));
  }
  const motivoRechazo = typeof cuerpo.motivo_rechazo === 'string' ? cuerpo.motivo_rechazo.trim() : '';
  if (decision === 'rechazar') {
    if (!motivoRechazo) {
      return res
        .status(400)
        .json(buildError('Falta el motivo del rechazo', 'la solicitud', 'Explica por qué se rechaza para que la persona lo vea'));
    }
    if (motivoRechazo.length > MOTIVO_MAXIMO) {
      return res
        .status(400)
        .json(buildError('El motivo del rechazo es muy largo', 'la solicitud', `Resúmelo en ${MOTIVO_MAXIMO} letras o menos`));
    }
  }

  const id = idDeLaRuta(req);
  const existente = id === null ? null : await RhModel.buscarPorId(id);
  if (!existente) return res.status(404).json(noEncontrada());
  if (Number(existente.usuario_id) === Number(req.user.id)) {
    return res
      .status(403)
      .json(
        buildError(
          'No puedes resolver tu propia solicitud',
          'las aprobaciones',
          'Pide a otra persona de Recursos Humanos que la apruebe o la rechace'
        )
      );
  }

  const estado = decision === 'aprobar' ? 'aprobada' : 'rechazada';
  const cambio = await RhModel.resolverPendiente(
    id,
    req.user.id,
    estado,
    decision === 'rechazar' ? motivoRechazo : null,
    formatLocalDate(nowLocal())
  );
  if (!cambio) {
    return res
      .status(409)
      .json(buildError('La solicitud ya se resolvió o se canceló', 'la aprobación', 'Actualiza la lista para ver su estado actual'));
  }
  const solicitud = await RhModel.buscarPorId(id);
  bitacora.registrar('rh_solicitud_resuelta', req, { solicitud_id: id, resultado: estado });
  await avisarResolucion(req, solicitud);
  return res.json({ solicitud });
}

module.exports = { listarMias, crear, cancelar, listarParaAprobar, resolver };
