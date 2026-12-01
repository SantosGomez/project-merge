const SuscripcionPushModel = require('../models/SuscripcionPushModel');
const { registrarError } = require('./bitacoraSeguridad');

/** Cuánto guarda el servicio push un aviso si el equipo está apagado o sin conexión (24 h). */
const TTL_SEGUNDOS = 24 * 60 * 60;
/** Códigos con los que el servicio push dice que la suscripción ya no sirve. */
const CODIGOS_SUSCRIPCION_VENCIDA = [404, 410];

/**
 * Servicios push de los navegadores. El servidor hace una petición a cada endpoint guardado,
 * así que solo se aceptan estos (evita que alguien use el envío para llegar a otras direcciones).
 */
const SUFIJOS_SERVICIOS_PUSH = ['googleapis.com', 'push.services.mozilla.com', 'push.apple.com', 'notify.windows.com'];

let webpushPrueba = null;
let webpushReal = null;

/**
 * Indica si un endpoint es https y pertenece a un servicio push conocido.
 * @param {*} endpoint - valor recibido del navegador.
 * @returns {boolean}
 */
function esEndpointPermitido(endpoint) {
  let url;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:') return false;
  return SUFIJOS_SERVICIOS_PUSH.some((sufijo) => url.hostname === sufijo || url.hostname.endsWith(`.${sufijo}`));
}

/**
 * Lee las llaves VAPID de las variables de entorno.
 * @returns {{ publica: string, privada: string, contacto: string }|null} null si falta alguna.
 */
function leerConfiguracionVapid() {
  const publica = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const privada = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const contacto = (process.env.VAPID_CONTACTO || '').trim();
  if (!publica || !privada || !contacto) return null;
  return { publica, privada, contacto };
}

/**
 * Inyecta un `web-push` falso para pruebas unitarias.
 * @param {{ sendNotification: Function }|null} webpush - objeto con `sendNotification(suscripcion, carga, opciones)`.
 * @returns {Function} Función para restaurar el estado original.
 */
function configurarPushPrueba(webpush) {
  const anterior = webpushPrueba;
  webpushPrueba = webpush;
  return () => {
    webpushPrueba = anterior;
  };
}

/**
 * Registra un fallo de envío sin el mensaje original: el de `web-push` puede traer el endpoint
 * del equipo, que es un dato privado. Solo queda el código que devolvió el servicio push.
 */
function registrarFalloPush(error) {
  const status = error && Number.isInteger(error.statusCode) ? error.statusCode : undefined;
  registrarError({ name: 'ErrorPush', message: 'El servicio push no aceptó el aviso', status });
}

/** `web-push` real, cargado solo cuando hace falta enviar. */
function obtenerWebPush() {
  if (webpushPrueba) return webpushPrueba;
  if (!webpushReal) webpushReal = require('web-push');
  return webpushReal;
}

/**
 * Envía un aviso a todos los equipos suscritos de una cuenta, sin lanzar nunca errores.
 * Sin llaves VAPID (o en `node --test` sin el falso inyectado) no envía nada. Si el servicio push
 * responde 404 o 410, borra esa suscripción; otros fallos se registran en la bitácora.
 * @param {number} usuarioId - cuenta destinataria: solo se usan sus suscripciones.
 * @param {{ titulo: string, cuerpo: string, url: string }} aviso - la `url` es una ruta interna de la app.
 * @returns {Promise<{ enviados: number, motivo?: string }>}
 */
async function enviarPush(usuarioId, { titulo, cuerpo, url }) {
  try {
    if (process.env.NODE_TEST_CONTEXT && !webpushPrueba) {
      return { enviados: 0, motivo: 'entorno_pruebas' };
    }
    const vapid = leerConfiguracionVapid();
    if (!vapid) return { enviados: 0, motivo: 'sin_vapid' };

    const suscripciones = await SuscripcionPushModel.listarDeUsuario(usuarioId);
    if (suscripciones.length === 0) return { enviados: 0, motivo: 'sin_suscripciones' };

    const webpush = obtenerWebPush();
    const carga = JSON.stringify({ titulo, cuerpo, url });
    const opciones = {
      vapidDetails: { subject: vapid.contacto, publicKey: vapid.publica, privateKey: vapid.privada },
      TTL: TTL_SEGUNDOS,
    };

    const resultados = await Promise.allSettled(
      suscripciones.map(async ({ endpoint, p256dh, auth }) => {
        try {
          await webpush.sendNotification({ endpoint, keys: { p256dh, auth } }, carga, opciones);
        } catch (error) {
          if (CODIGOS_SUSCRIPCION_VENCIDA.includes(error && error.statusCode)) {
            await SuscripcionPushModel.eliminarPorEndpoint(endpoint);
          }
          throw error;
        }
      })
    );

    let enviados = 0;
    for (const resultado of resultados) {
      if (resultado.status === 'fulfilled') {
        enviados += 1;
      } else if (!CODIGOS_SUSCRIPCION_VENCIDA.includes(resultado.reason && resultado.reason.statusCode)) {
        registrarFalloPush(resultado.reason);
      }
    }
    return { enviados };
  } catch (error) {
    registrarFalloPush(error);
    return { enviados: 0, motivo: 'error' };
  }
}

module.exports = { configurarPushPrueba, enviarPush, esEndpointPermitido, leerConfiguracionVapid };
