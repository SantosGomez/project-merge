const crypto = require('node:crypto');
const { claveDelEnviador } = require('../config/sat');
const { buildError } = require('../utils/errorUtils');
const bitacora = require('../utils/bitacoraSeguridad');

/** Compara dos textos sin filtrar su contenido por el tiempo de respuesta. */
function iguales(a, b) {
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

/**
 * Middleware: exige la clave del programa de descarga del SAT en `X-Api-Key`.
 * Sin clave configurada en el servidor responde 503; con clave ausente o errónea, 401 y lo registra en la bitácora.
 */
function requiereClaveSat(req, res, next) {
  const esperada = claveDelEnviador();
  if (!esperada) {
    return res
      .status(503)
      .json(buildError('La recepción del SAT no está habilitada', 'el servidor', 'Pide a sistemas que configure SAT_API_KEY'));
  }
  const recibida = req.get('x-api-key');
  if (typeof recibida !== 'string' || !iguales(recibida, esperada)) {
    bitacora.registrar('sat_clave_invalida', req, { metodo: req.method }, 'warn');
    return res
      .status(401)
      .json(buildError('No se pudo validar la clave', 'el envío de resultados del SAT', 'Revisa la clave configurada en el programa de descarga'));
  }
  return next();
}

module.exports = { requiereClaveSat };
