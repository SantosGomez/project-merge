const fs = require('node:fs');
const path = require('node:path');
const nodemailer = require('nodemailer');
const UserModel = require('../models/UserModel');
const { registrarError } = require('./bitacoraSeguridad');

const REMITENTE_POR_DEFECTO = 'Seguimiento de Proyectos <no-responder@delgrow.local>';
const RUTA_ISOTIPO = path.join(__dirname, '..', 'assets', 'delgrow-isotipo.png');
const CID_ISOTIPO = 'delgrow-isotipo';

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
 * Devuelve la URL base del frontend configurada en `APP_URL`, sin barra final.
 * @returns {string} URL base o cadena vacía si no está configurada.
 */
function leerUrlApp() {
  return (process.env.APP_URL || '').trim().replace(/\/+$/, '');
}

/**
 * Construye una URL absoluta hacia la app a partir de una ruta interna.
 * @param {string} [ruta] - Ruta interna que inicia con `/`.
 * @returns {string} URL completa o cadena vacía si falta `APP_URL` o `ruta`.
 */
function armarUrlEnlace(ruta) {
  const base = leerUrlApp();
  if (!base || typeof ruta !== 'string' || !ruta.startsWith('/')) return '';
  return `${base}/#${ruta}`;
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
 * Filtra y normaliza los pares etiqueta/valor opcionales para el cuerpo del correo.
 * @param {Array<{ etiqueta: string, valor: string }>} [detalles]
 * @returns {Array<{ etiqueta: string, valor: string }>}
 */
function limpiarDetalles(detalles) {
  if (!Array.isArray(detalles)) return [];
  return detalles.filter(
    (d) => d && typeof d.etiqueta === 'string' && d.etiqueta.trim() && d.valor !== undefined && d.valor !== null && String(d.valor).trim() !== ''
  );
}

/**
 * Construye el cuerpo en texto plano del aviso.
 * @param {{ nombre: string, categoria?: string, texto: string, detalles?: Array<{ etiqueta: string, valor: string }>, enlace?: string, textoBoton?: string }} datos
 * @returns {string}
 */
function armarTextoPlano({ nombre, categoria, texto, detalles, enlace, textoBoton, pie }) {
  const partes = [];
  if (categoria) partes.push(`[${categoria}]`);
  partes.push(`Hola, ${nombre}:`, '', texto);

  const lista = limpiarDetalles(detalles);
  if (lista.length > 0) {
    partes.push('', ...lista.map((d) => `- ${d.etiqueta}: ${String(d.valor).trim()}`));
  }

  if (enlace) {
    partes.push('', `${textoBoton || 'Abrir en la app'}: ${enlace}`);
  }

  partes.push('', '--', pie || 'Seguimiento de Proyectos · Grupo DelGrow');
  return partes.join('\n');
}

/**
 * Construye la tarjeta HTML del aviso (compatible con clientes de correo como Gmail y Outlook).
 * @param {{ nombre: string, categoria?: string, texto: string, detalles?: Array<{ etiqueta: string, valor: string }>, enlace?: string, textoBoton?: string, conIsotipo?: boolean, pie?: string }} datos
 * @returns {string} HTML del correo.
 */
function armarHtmlAviso({ nombre, categoria, texto, detalles, enlace, textoBoton, conIsotipo = false, pie }) {
  const lista = limpiarDetalles(detalles);
  const filasDetalles = lista
    .map(
      (d) =>
        `<tr>` +
        `<td style="padding: 6px 12px 6px 0; font-size: 13px; color: #64748b; white-space: nowrap; vertical-align: top;">${escaparHtml(d.etiqueta)}</td>` +
        `<td style="padding: 6px 0; font-size: 13px; color: #0f172a; font-weight: 600;">${escaparHtml(String(d.valor).trim())}</td>` +
        `</tr>`
    )
    .join('');

  const bloqueDetalles =
    lista.length > 0
      ? `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin: 16px 0; padding: 12px 14px; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px;">${filasDetalles}</table>`
      : '';

  const bloqueBoton = enlace
    ? `<div style="margin: 22px 0 8px 0;">` +
      `<a href="${escaparHtml(enlace)}" target="_blank" rel="noopener noreferrer" style="display: inline-block; background-color: #0284c7; color: #ffffff; text-decoration: none; font-size: 14px; font-weight: 600; padding: 11px 20px; border-radius: 8px;">${escaparHtml(textoBoton || 'Abrir en la app')}</a>` +
      `</div>`
    : '';

  const etiquetaCategoria = categoria
    ? `<div style="display: inline-block; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: #0369a1; background-color: #e0f2fe; padding: 4px 10px; border-radius: 999px; margin-bottom: 12px;">${escaparHtml(categoria)}</div>`
    : '';

  const celdaLogo = conIsotipo
    ? `<td style="width: 36px; padding-right: 12px; vertical-align: middle;">` +
      `<img src="cid:${CID_ISOTIPO}" alt="DelGrow" width="32" height="32" style="display: block; width: 32px; height: 32px;" />` +
      `</td>`
    : '';

  return [
    '<div style="background-color: #f1f5f9; padding: 24px 12px; font-family: Arial, Helvetica, sans-serif;">',
    '  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width: 560px; margin: 0 auto; background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">',
    '    <tr>',
    '      <td style="background-color: #0f172a; padding: 16px 24px;">',
    '        <table role="presentation" cellpadding="0" cellspacing="0" width="100%"><tr>',
    `          ${celdaLogo}`,
    '          <td style="vertical-align: middle;">',
    '            <div style="font-size: 15px; font-weight: 700; color: #ffffff;">Seguimiento de Proyectos</div>',
    '            <div style="font-size: 12px; color: #94a3b8; margin-top: 2px;">Grupo DelGrow</div>',
    '          </td>',
    '        </tr></table>',
    '      </td>',
    '    </tr>',
    '    <tr>',
    '      <td style="padding: 24px; color: #1e293b; line-height: 1.55;">',
    `        ${etiquetaCategoria}`,
    `        <p style="margin: 0 0 10px 0; font-size: 15px;">Hola, <strong>${escaparHtml(nombre)}</strong>:</p>`,
    `        <p style="margin: 0 0 12px 0; font-size: 15px; color: #0f172a;">${escaparHtml(texto)}</p>`,
    `        ${bloqueDetalles}`,
    `        ${bloqueBoton}`,
    '      </td>',
    '    </tr>',
    '    <tr>',
    '      <td style="padding: 14px 24px; background-color: #f8fafc; border-top: 1px solid #e2e8f0; font-size: 12px; color: #64748b;">',
    `        ${escaparHtml(pie || 'Este correo se envió automáticamente desde Seguimiento de Proyectos.')}`,
    '      </td>',
    '    </tr>',
    '  </table>',
    '</div>',
  ].join('\n');
}

/**
 * Envía un aviso por correo a uno o varios usuarios sin lanzar errores hacia el controlador.
 * Si no hay `SMTP_HOST` configurado (o en `node --test` sin transportador de prueba), no envía nada.
 * @param {{ usuarioIds: number|number[], asunto: string, texto: string, categoria?: string, detalles?: Array<{ etiqueta: string, valor: string }>, ruta?: string, textoBoton?: string }} datos
 * @returns {Promise<{ enviados: number, motivo?: string }>}
 */
async function avisarPorCorreo({ usuarioIds, asunto, texto, categoria, detalles, ruta, textoBoton }) {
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
    const enlace = armarUrlEnlace(ruta);
    const conIsotipo = fs.existsSync(RUTA_ISOTIPO);
    const attachments = conIsotipo
      ? [{ filename: 'delgrow-isotipo.png', path: RUTA_ISOTIPO, cid: CID_ISOTIPO }]
      : undefined;

    const resultados = await Promise.allSettled(
      conCorreo.map((destinatario) =>
        transportador.sendMail({
          from,
          to: destinatario.correo,
          subject: asunto,
          text: armarTextoPlano({ nombre: destinatario.nombre, categoria, texto, detalles, enlace, textoBoton }),
          html: armarHtmlAviso({ nombre: destinatario.nombre, categoria, texto, detalles, enlace, textoBoton, conIsotipo }),
          ...(attachments ? { attachments } : {}),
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

const PIE_EXTERNO = 'Este correo se envió automáticamente; para cualquier duda comunícate con el despacho.';

/**
 * Envía un correo a un destinatario externo (por ejemplo, un cliente) sin enlace ni botón hacia la app.
 * Si no hay `SMTP_HOST` configurado (o en `node --test` sin transportador de prueba), no envía nada.
 * @param {{ para: string, nombre?: string, asunto: string, texto: string, categoria?: string, detalles?: Array<{ etiqueta: string, valor: string }>, adjuntos?: Array<{ filename: string, content: Buffer|Uint8Array|string, contentType?: string }> }} datos
 * @returns {Promise<{ enviados: number, motivo?: string }>}
 */
async function enviarCorreoExterno({ para, nombre, asunto, texto, categoria, detalles, adjuntos }) {
  try {
    if (process.env.NODE_TEST_CONTEXT && !transportadorPrueba) {
      return { enviados: 0, motivo: 'entorno_pruebas' };
    }

    const config = leerConfiguracionSmtp();
    if (!config && !transportadorPrueba) {
      return { enviados: 0, motivo: 'sin_smtp' };
    }

    const correo = typeof para === 'string' ? para.trim() : '';
    if (!correo || !correo.includes('@')) {
      return { enviados: 0, motivo: 'sin_destinatario' };
    }

    const destinatarioNombre = (typeof nombre === 'string' && nombre.trim()) || 'Cliente';
    const transportador = obtenerTransportador(config || {});
    const from = config?.from || REMITENTE_POR_DEFECTO;
    const conIsotipo = fs.existsSync(RUTA_ISOTIPO);
    const listaAdjuntos = [
      ...(conIsotipo ? [{ filename: 'delgrow-isotipo.png', path: RUTA_ISOTIPO, cid: CID_ISOTIPO }] : []),
      ...(Array.isArray(adjuntos) ? adjuntos : []),
    ];

    await transportador.sendMail({
      from,
      to: correo,
      subject: asunto,
      text: armarTextoPlano({
        nombre: destinatarioNombre,
        categoria,
        texto,
        detalles,
        pie: PIE_EXTERNO,
      }),
      html: armarHtmlAviso({
        nombre: destinatarioNombre,
        categoria,
        texto,
        detalles,
        conIsotipo,
        pie: PIE_EXTERNO,
      }),
      ...(listaAdjuntos.length > 0 ? { attachments: listaAdjuntos } : {}),
    });

    return { enviados: 1 };
  } catch (error) {
    registrarError('correo.envio_externo_fallido', error);
    return { enviados: 0, motivo: 'error' };
  }
}

module.exports = {
  armarUrlEnlace,
  avisarPorCorreo,
  configurarCorreoPrueba,
  enviarCorreoExterno,
  escaparHtml,
  leerConfiguracionSmtp,
  leerUrlApp,
};
