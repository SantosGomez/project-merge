const SuscripcionPushModel = require('../models/SuscripcionPushModel');
const { buildError } = require('../utils/errorUtils');
const { esEndpointPermitido, leerConfiguracionVapid } = require('../utils/push');

const LARGO_MAXIMO_ENDPOINT = 500;
const LARGO_MAXIMO_CLAVE = 255;
const LARGO_MAXIMO_AGENTE = 255;

/** Texto no vacío y no más largo que `maximo`. */
const esTexto = (valor, maximo) => typeof valor === 'string' && valor.length > 0 && valor.length <= maximo;

/**
 * Clave pública VAPID, que el navegador usa al suscribirse.
 * @param {Object} req - Petición Express (req.user puesto por authenticateToken).
 * @param {Object} res - Respuesta Express.
 */
async function obtenerClave(req, res) {
  const vapid = leerConfiguracionVapid();
  if (!vapid) {
    return res
      .status(503)
      .json(
        buildError(
          'Los avisos en segundo plano no están disponibles',
          'este servidor',
          'Pide al despacho que configure las llaves VAPID; mientras tanto recibirás los avisos dentro de la app'
        )
      );
  }
  return res.status(200).json({ clave: vapid.publica });
}

/**
 * Guarda la suscripción push del equipo para la cuenta con sesión. Es idempotente por endpoint:
 * si ya existía (también de otra cuenta), queda a nombre de esta.
 * @param {Object} req - Petición Express; el cuerpo es la suscripción del navegador `{ endpoint, keys: { p256dh, auth } }`.
 * @param {Object} res - Respuesta Express.
 */
async function guardarSuscripcion(req, res) {
  const { endpoint, keys } = req.body || {};
  const p256dh = keys && keys.p256dh;
  const auth = keys && keys.auth;
  if (!esTexto(endpoint, LARGO_MAXIMO_ENDPOINT) || !esEndpointPermitido(endpoint)) {
    return res
      .status(400)
      .json(
        buildError(
          'La dirección de avisos de este equipo no es válida',
          'la suscripción',
          'Vuelve a activar los avisos desde un navegador compatible'
        )
      );
  }
  if (!esTexto(p256dh, LARGO_MAXIMO_CLAVE) || !esTexto(auth, LARGO_MAXIMO_CLAVE)) {
    return res
      .status(400)
      .json(
        buildError(
          'Faltan las claves de cifrado de este equipo',
          'la suscripción',
          'Vuelve a activar los avisos desde un navegador compatible'
        )
      );
  }

  const agente = req.headers['user-agent'];
  await SuscripcionPushModel.guardar({
    usuarioId: req.user.id,
    endpoint,
    p256dh,
    auth,
    userAgent: typeof agente === 'string' ? agente.slice(0, LARGO_MAXIMO_AGENTE) : null,
  });
  return res.status(201).json({ mensaje: 'Avisos activados en este equipo' });
}

/**
 * Quita la suscripción push de este equipo, solo si es de la cuenta con sesión.
 * @param {Object} req - Petición Express; el cuerpo trae `{ endpoint }`.
 * @param {Object} res - Respuesta Express.
 */
async function quitarSuscripcion(req, res) {
  const { endpoint } = req.body || {};
  if (!esTexto(endpoint, LARGO_MAXIMO_ENDPOINT)) {
    return res
      .status(400)
      .json(
        buildError(
          'Falta la dirección de avisos de este equipo',
          'la suscripción que se quiere quitar',
          'Vuelve a intentarlo desde este equipo'
        )
      );
  }
  await SuscripcionPushModel.eliminarDeUsuario(req.user.id, endpoint);
  return res.status(200).json({ mensaje: 'Avisos desactivados en este equipo' });
}

module.exports = { obtenerClave, guardarSuscripcion, quitarSuscripcion };
