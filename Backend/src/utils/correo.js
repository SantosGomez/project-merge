const nodemailer = require('nodemailer');
const UserModel = require('../models/UserModel');
const { registrarError } = require('./bitacoraSeguridad');

const REMITENTE_POR_DEFECTO = 'Seguimiento de Proyectos <no-responder@delgrow.local>';

let transportadorCache = null;
let claveCache = '';
let transportadorPrueba = null;
let lectorUsuariosPrueba = null;

/**
 * Escapa caracteres HTML básicos para insertar texto de usuario en el cuerpo del correo.
 * @param {string} valor - Texto sin escapar.
 * @returns {string} Texto seguro para HTML.
 */
function escaparHtml(valor) {
  return String(valor ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Arma la configuración SMTP desde las variables de entorno.
 * @returns {{ host: string, port: number, secure: boolean, auth?: { user: string, pass: string }, from: string }|null}
 */
function leerConfiguracionSmtp() {
  const host = (process.env.SMTP_HOST || '').trim();
  if (!host) return null;

  const port = Number(process.env.SMTP_PORT || 1025);
  const secure = process.env.SMTP_SECURE === 'true' || process.env.SMTP_SECURE === '1';
  const user = (process.env.SMTP_USER || '').trim();
  const pass = process.env.SMTP_PASS || '';
  const from = (process.env.SMTP_FROM || '').trim() || REMITENTE_POR_DEFECTO;

  const config = { host, port: Number.isFinite(port) && port > 0 ? port : 1025, secure, from };
  if (user && pass) config.auth = { user, pass };
  return config;
}

/**
 * Obtiene o crea el transportador de nodemailer reutilizando la misma configuración.
 * @param {Object} config - Configuración devuelta por `leerConfiguracionSmtp`.
 * @returns {import('nodemailer').Transporter}
 */
function obtenerTransportador(config) {
  if (transportadorPrueba) return transportadorPrueba;
  const clave = JSON.stringify({
    host: config.host,
    port: config.port,
    secure: config.secure,
    user: config.auth?.user || '',
  });
  if (!transportadorCache || claveCache !== clave) {
    transportadorCache = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      ...(config.auth ? { auth: config.auth } : {}),
    });
    claveCache = clave;
  }
  return transportadorCache;
}

/**
 * Inyecta un transportador y opcionalmente un lector de usuarios para pruebas unitarias.
 * @param {Object|null} transportador - Objeto con `sendMail(opciones)`.
 * @param {Function|null} [lectorUsuarios] - Función `(ids) => Promise<Array<{id, nombre, correo}>>`.
 * @returns {Function} Función para restaurar el estado original.
 */
function configurarCorreoPrueba(transportador, lectorUsuarios = null) {
  const prevTrans = transportadorPrueba;
  const prevLector = lectorUsuariosPrueba;
  transportadorPrueba = transportador;
  lectorUsuariosPrueba = lectorUsuarios;
  return () => {
    transportadorPrueba = prevTrans;
    lectorUsuariosPrueba = prevLector;
  };
}

/**
 * Construye el cuerpo HTML simple del aviso.
 * @param {string} nombre - Nombre del destinatario.
 * @param {string} texto - Mensaje del aviso.
 * @returns {string} HTML del correo.
 */
function armarHtmlAviso(nombre, texto) {
  return [
    '<div style="font-family: Arial, sans-serif; color: #1e293b; line-height: 1.5;">',
    `<p>Hola, <strong>${escaparHtml(nombre)}</strong>:</p>`,
    `<p>${escaparHtml(texto)}</p>`,
    '<hr style="border: none; border-top: 1px solid #e2e8f0; margin: 16px 0;" />',
    '<p style="font-size: 12px; color: #64748b;">Seguimiento de Proyectos · Grupo DelGrow</p>',
    '</div>',
  ].join('');
}

/**
 * Envía un aviso por correo a uno o varios usuarios sin lanzar errores hacia el controlador.
 * Si no hay `SMTP_HOST` configurado (o en `node --test` sin transportador de prueba), no envía nada.
 * @param {{ usuarioIds: number|number[], asunto: string, texto: string }} datos
 * @returns {Promise<{ enviados: number, motivo?: string }>}
 */
async function avisarPorCorreo({ usuarioIds, asunto, texto }) {
  try {
    if (process.env.NODE_TEST_CONTEXT && !transportadorPrueba) {
      return { enviados: 0, motivo: 'entorno_pruebas' };
    }

    const config = leerConfiguracionSmtp();
    if (!config && !transportadorPrueba) {
      return { enviados: 0, motivo: 'sin_smtp' };
    }

    const listaIds = Array.isArray(usuarioIds) ? usuarioIds : [usuarioIds];
    const buscar = lectorUsuariosPrueba || UserModel.findCorreosByIds;
    const destinatarios = await buscar(listaIds);
    const conCorreo = destinatarios.filter((u) => typeof u.correo === 'string' && u.correo.includes('@'));
    if (conCorreo.length === 0) {
      return { enviados: 0, motivo: 'sin_destinatarios' };
    }

    const transportador = obtenerTransportador(config || {});
    const from = config?.from || REMITENTE_POR_DEFECTO;

    const resultados = await Promise.allSettled(
      conCorreo.map((destinatario) =>
        transportador.sendMail({
          from,
          to: destinatario.correo,
          subject: asunto,
          text: `Hola, ${destinatario.nombre}:\n\n${texto}\n\n--\nSeguimiento de Proyectos · Grupo DelGrow`,
          html: armarHtmlAviso(destinatario.nombre, texto),
        })
      )
    );

    let enviados = 0;
    for (const resultado of resultados) {
      if (resultado.status === 'fulfilled') {
        enviados += 1;
      } else {
        registrarError('correo.envio_fallido', resultado.reason);
      }
    }
    return { enviados };
  } catch (error) {
    registrarError('correo.error_general', error);
    return { enviados: 0, motivo: 'error' };
  }
}

module.exports = {
  avisarPorCorreo,
  configurarCorreoPrueba,
  escaparHtml,
  leerConfiguracionSmtp,
};
