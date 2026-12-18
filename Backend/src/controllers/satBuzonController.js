const crypto = require('node:crypto');
const SatBuzonModel = require('../models/SatBuzonModel');
const { buildError } = require('../utils/errorUtils');
const bitacora = require('../utils/bitacoraSeguridad');

/** Buzón cifrado de e.firma (rebanada 133a): llave pública de la PC del motor. */

const BITS_MINIMOS = 3072;

const llaveInvalida = (detalle) => buildError('La llave pública no es válida', 'el buzón de e.firma', detalle);

// Un único bloque PEM «PUBLIC KEY» (SPKI); espacios y saltos al inicio y al final se toleran, nada más.
const UN_SOLO_BLOQUE = /^-----BEGIN PUBLIC KEY-----[A-Za-z0-9+/=\s]+-----END PUBLIC KEY-----$/;

/** Huella SHA-256 (hex) del DER SPKI de una llave pública, para la bitácora (nunca el PEM). */
const huellaDe = (pem) =>
  crypto.createHash('sha256').update(crypto.createPublicKey(pem).export({ type: 'spki', format: 'der' })).digest('hex');

/** Huella de la llave guardada antes; null si no había o ya no se puede leer. */
function huellaAnterior(pem) {
  try {
    return pem ? huellaDe(pem) : null;
  } catch {
    return null;
  }
}

/**
 * Lee un PEM como llave pública RSA SPKI.
 * @returns {{ error: string }|{ pem: string }} El error, o la llave en su forma normalizada.
 */
function validarLlavePublica(texto) {
  if (typeof texto !== 'string' || !texto.trim()) return { error: 'Envía la llave pública en llave_publica' };
  const pem = texto.trim();
  // Una llave privada nunca debe llegar a guardarse (el GET la daría a quien tenga la sección).
  try {
    crypto.createPrivateKey(pem);
    return { error: 'Es una llave privada: envía solo la llave pública' };
  } catch {
    // No es privada: es lo esperado.
  }
  if (!UN_SOLO_BLOQUE.test(pem)) {
    return { error: 'Envía solo un bloque «BEGIN PUBLIC KEY … END PUBLIC KEY», sin texto alrededor' };
  }
  let llave;
  try {
    llave = crypto.createPublicKey(pem);
  } catch {
    return { error: 'El texto no es una llave pública en formato PEM' };
  }
  if (llave.asymmetricKeyType !== 'rsa') return { error: 'La llave debe ser RSA' };
  if (llave.asymmetricKeyDetails.modulusLength < BITS_MINIMOS) return { error: `La llave debe ser de ${BITS_MINIMOS} bits o más` };
  return { pem: llave.export({ type: 'spki', format: 'pem' }) };
}

/** PUT /sat/buzon/llave-publica — la PC del motor sube su llave pública (clave del programa, sin sesión). */
async function subirLlavePublica(req, res) {
  const validada = validarLlavePublica(req.body && req.body.llave_publica);
  if (validada.error) return res.status(400).json(llaveInvalida(validada.error));
  const anterior = await SatBuzonModel.obtenerLlavePublica();
  await SatBuzonModel.guardarLlavePublica(validada.pem);
  bitacora.registrar('sat_llave_buzon_actualizada', req, {
    huella_nueva: huellaDe(validada.pem),
    huella_anterior: huellaAnterior(anterior),
  });
  return res.json({ mensaje: 'Llave pública guardada' });
}

/** GET /sat/efirma/llave-publica — la llave con la que el navegador cifra (sesión + sección «efirma»). */
async function obtenerLlavePublica(req, res) {
  const llave = await SatBuzonModel.obtenerLlavePublica();
  if (!llave) {
    return res
      .status(503)
      .json(buildError('El equipo del motor aún no está conectado', 'el buzón de e.firma', 'Avisa a sistemas para que lo conecte'));
  }
  return res.json({ llave_publica: llave });
}

module.exports = { subirLlavePublica, obtenerLlavePublica };
