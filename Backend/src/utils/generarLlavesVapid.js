// Genera un par de llaves VAPID para los avisos push.
// Uso (una sola vez por entorno): node src/utils/generarLlavesVapid.js
// Copia las tres líneas que imprime a Backend/.env (o a las variables del servidor).
// La llave privada es un secreto: no la compartas ni la subas al repositorio.

/**
 * Crea un par de llaves VAPID en base64 de URL.
 * @returns {{ publica: string, privada: string }}
 */
function generarLlavesVapid() {
  const webpush = require('web-push');
  const { publicKey, privateKey } = webpush.generateVAPIDKeys();
  return { publica: publicKey, privada: privateKey };
}

if (require.main === module) {
  const { publica, privada } = generarLlavesVapid();
  console.log(`VAPID_PUBLIC_KEY=${publica}`);
  console.log(`VAPID_PRIVATE_KEY=${privada}`);
  console.log('VAPID_CONTACTO=mailto:correo-del-despacho@ejemplo.com');
}

module.exports = { generarLlavesVapid };
