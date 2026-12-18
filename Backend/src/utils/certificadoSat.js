const crypto = require('node:crypto');

/**
 * Lectura del certificado público (.cer) de una e.firma (rebanada 133b). Solo se saca el RFC y la vigencia;
 * la validación de la llave privada y su contraseña la hace el motor, no Node.
 */

// Node muestra el OID 2.5.4.45 por su nombre o, según la versión, como número.
const RFC_EN_SUBJECT = /^(?:x500UniqueIdentifier|2\.5\.4\.45)=(.+)$/gm;
const FORMA_DE_RFC = /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/;

/**
 * Lee un .cer (DER o PEM).
 * @param {Buffer} contenido - Bytes del certificado.
 * @returns {{ rfc: string, venceEn: string, vencido: boolean }} RFC en mayúsculas, vencimiento `AAAA-MM-DD` (fecha UTC del certificado) y si ya venció.
 * @throws {Error} Con `code: 'CERTIFICADO_INVALIDO'` si no es un certificado X.509 o no trae RFC.
 */
function leerCertificado(contenido) {
  let x509;
  try {
    x509 = new crypto.X509Certificate(contenido);
  } catch {
    throw errorDeCertificado('El archivo no es un certificado .cer válido');
  }
  const coincidencias = [...x509.subject.matchAll(RFC_EN_SUBJECT)];
  if (coincidencias.length === 0) throw errorDeCertificado('El certificado no trae el RFC del titular');
  if (coincidencias.length > 1) throw errorDeCertificado('El certificado trae más de un RFC del titular');
  // El SAT escribe «RFC / CURP» (persona física) o «RFC / RFC del representante»; el RFC es la primera parte.
  const rfc = coincidencias[0][1].split('/')[0].trim().toUpperCase();
  if (!FORMA_DE_RFC.test(rfc)) throw errorDeCertificado('El certificado no trae un RFC válido');
  const vence = new Date(x509.validTo);
  return { rfc, venceEn: vence.toISOString().slice(0, 10), vencido: vence.getTime() < Date.now() };
}

function errorDeCertificado(mensaje) {
  const error = new Error(mensaje);
  error.code = 'CERTIFICADO_INVALIDO';
  return error;
}

module.exports = { leerCertificado };
