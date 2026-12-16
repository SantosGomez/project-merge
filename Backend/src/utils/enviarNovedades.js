/**
 * Correo de novedades de una versión. Usa el mismo catálogo que el popup de la app
 * (`Seguimiento-proyectos/src/utils/novedades.js`), así que anunciar una versión nueva no se escribe dos veces.
 *
 * Solo se envía a los destinatarios que se indican con `--para`: no existe lista por omisión ni «todos los usuarios».
 * Sin `--enviar` no se manda nada: muestra a quién iría y, con `--vista-previa`, guarda el cuerpo en un HTML.
 *
 * Uso (desde `Backend/`):
 *   node src/utils/enviarNovedades.js 2.1.0 --para=a@ejemplo.com,b@ejemplo.com --vista-previa=vista.html
 *   node src/utils/enviarNovedades.js 2.1.0 --para=a@ejemplo.com,b@ejemplo.com --enviar
 *
 * Las capturas viven en `src/assets/novedades/<versión>/` y se incrustan en el correo (cid).
 * Para enviar se necesitan las variables `SMTP_*` en `Backend/.env`.
 */
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const nodemailer = require('nodemailer');
const { armarUrlEnlace, escaparHtml, leerConfiguracionSmtp } = require('./correo');

const RUTA_IMAGENES = path.join(__dirname, '..', 'assets', 'novedades');
const RUTA_ISOTIPO = path.join(__dirname, '..', 'assets', 'delgrow-isotipo.png');
const RUTA_NOVEDADES = path.join(__dirname, '..', '..', '..', 'Seguimiento-proyectos', 'src', 'utils', 'novedades.js');
const CID_ISOTIPO = 'delgrow-isotipo';
const FORMATO_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Carga el catálogo de novedades del frontend (módulo ESM).
 * @returns {Promise<{ NOVEDADES: Array, GRUPOS: Array<{ modulo: string, etiqueta: string }> }>}
 */
async function cargarNovedades() {
  if (!fs.existsSync(RUTA_NOVEDADES)) {
    throw new Error(`No se encontró el catálogo de novedades del frontend en ${RUTA_NOVEDADES}`);
  }
  return import(pathToFileURL(RUTA_NOVEDADES).href);
}

/**
 * Arma el HTML de una versión con el estilo de los avisos de Delgrow Flow (compatible con Gmail y Outlook).
 * @param {{ version: Object, grupos: Array, enlace?: string, cidsPorImagen: Map<string, string> }} datos
 * @returns {string}
 */
function armarHtml({ version, grupos, enlace, cidsPorImagen, conIsotipo }) {
  const celdaLogo = conIsotipo
    ? `<td style="width: 36px; padding-right: 12px; vertical-align: middle;"><img src="cid:${CID_ISOTIPO}" alt="DelGrow" width="32" height="32" style="display: block; width: 32px; height: 32px;" /></td>`
    : '';

  const bloqueImagenes = (item) => {
    const imagenes = item.imagenes ?? [];
    const cids = imagenes.map((imagen) => cidsPorImagen.get(`${item.titulo}\u0000${imagen}`)).filter(Boolean);
    if (cids.length === 0) return '';
    const anchos = cids.length === 2 ? ['62%', '34%'] : cids.map(() => `${Math.floor(100 / cids.length)}%`);
    const celdas = cids
      .map(
        (cid, i) =>
          `<td width="${anchos[i]}" valign="top" style="width: ${anchos[i]}; padding-right: ${i < cids.length - 1 ? 8 : 0}px;">` +
          `<img src="cid:${cid}" alt="Captura de «${escaparHtml(item.titulo)}»" width="100%" style="display: block; width: 100%; height: auto; border: 1px solid #e2e8f0; border-radius: 8px;" />` +
          `</td>`
      )
      .join('');
    return `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin: 10px 0 4px 0;"><tr>${celdas}</tr></table>`;
  };

  const bloqueGrupo = (grupo) =>
    `<div style="margin: 22px 0 6px 0; font-size: 12px; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; color: #0369a1;">${escaparHtml(grupo.etiqueta)}</div>` +
    grupo.items
      .map(
        (item) =>
          `<div style="margin: 0 0 16px 0; padding: 12px 14px; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px;">` +
          `<div style="font-size: 15px; font-weight: 700; color: #0f172a;">${escaparHtml(item.titulo)}</div>` +
          `<div style="margin-top: 4px; font-size: 14px; color: #334155; line-height: 1.5;">${escaparHtml(item.descripcion)}</div>` +
          bloqueImagenes(item) +
          `</div>`
      )
      .join('');

  const boton = enlace
    ? `<div style="margin: 24px 0 4px 0;"><a href="${escaparHtml(enlace)}" target="_blank" rel="noopener noreferrer" style="display: inline-block; background-color: #0284c7; color: #ffffff; text-decoration: none; font-size: 14px; font-weight: 600; padding: 11px 20px; border-radius: 8px;">Abrir Delgrow Flow</a></div>`
    : '';

  return [
    '<div style="background-color: #f1f5f9; padding: 24px 12px; font-family: Arial, Helvetica, sans-serif;">',
    '  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">',
    '    <tr><td style="background-color: #0f172a; padding: 16px 24px;">',
    `      <table role="presentation" cellpadding="0" cellspacing="0" width="100%"><tr>${celdaLogo}<td style="vertical-align: middle;">`,
    '        <div style="font-size: 15px; font-weight: 700; color: #ffffff;">Delgrow Flow</div>',
    '        <div style="font-size: 12px; color: #94a3b8; margin-top: 2px;">Grupo DelGrow</div>',
    '      </td></tr></table>',
    '    </td></tr>',
    '    <tr><td style="padding: 24px; color: #1e293b; line-height: 1.55;">',
    `      <div style="display: inline-block; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: #0369a1; background-color: #e0f2fe; padding: 4px 10px; border-radius: 999px; margin-bottom: 12px;">Novedades · Versión ${escaparHtml(version.version)}</div>`,
    `      <h1 style="margin: 0 0 6px 0; font-size: 22px; line-height: 1.3; color: #0f172a;">${escaparHtml(version.titulo)}</h1>`,
    `      <p style="margin: 0 0 4px 0; font-size: 14px; color: #64748b;">${escaparHtml(fechaLegible(version.fecha))}</p>`,
    '      <p style="margin: 14px 0 0 0; font-size: 15px; color: #0f172a;">Hola: estas son las novedades de Delgrow Flow. Dentro de la app también las verás al entrar, solo las de los módulos que usas.</p>',
    grupos.map(bloqueGrupo).join(''),
    `      ${boton}`,
    '    </td></tr>',
    '    <tr><td style="padding: 14px 24px; background-color: #f8fafc; border-top: 1px solid #e2e8f0; font-size: 12px; color: #64748b;">',
    '      Este correo se envió desde Delgrow Flow. Puedes volver a leer las novedades en la app, en «Mi perfil».',
    '    </td></tr>',
    '  </table>',
    '</div>',
  ].join('\n');
}

const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

/** 'AAAA-MM-DD' → '16 de diciembre de 2026' sin pasar por Date (evita el desfase de un día por UTC). */
function fechaLegible(iso) {
  const [anio, mes, dia] = String(iso).split('-').map(Number);
  return MESES[mes - 1] ? `${dia} de ${MESES[mes - 1]} de ${anio}` : '';
}

/**
 * Arma asunto, HTML, texto plano y adjuntos (capturas incrustadas) del correo de una versión.
 * @param {{ version: string, novedades?: Array, sinImagenes?: boolean, enlace?: string }} opciones
 *   `novedades` y `sinImagenes` existen para las pruebas; `enlace` agrega el botón «Abrir Delgrow Flow».
 * @returns {Promise<{ asunto: string, html: string, texto: string, adjuntos: Array<{ filename: string, path: string, cid: string }> }>}
 */
async function armarCorreoNovedades({ version, novedades, sinImagenes = false, enlace }) {
  const { NOVEDADES, GRUPOS } = await cargarNovedades();
  const lista = novedades ?? NOVEDADES;
  const encontrada = lista.find((v) => v.version === version);
  if (!encontrada) {
    throw new Error(`La versión ${version} no está en el catálogo de novedades`);
  }

  const grupos = GRUPOS.map((g) => ({ ...g, items: encontrada.items.filter((item) => item.modulo === g.modulo) })).filter(
    (g) => g.items.length > 0
  );

  const adjuntos = [];
  const cidsPorImagen = new Map();
  if (!sinImagenes) {
    let n = 0;
    for (const item of encontrada.items) {
      for (const imagen of item.imagenes ?? []) {
        const ruta = path.join(RUTA_IMAGENES, encontrada.version, imagen);
        if (!fs.existsSync(ruta)) {
          throw new Error(`Falta la captura ${encontrada.version}/${imagen}`);
        }
        n += 1;
        const cid = `novedad-${encontrada.version.replace(/\./g, '-')}-${n}`;
        cidsPorImagen.set(`${item.titulo}\u0000${imagen}`, cid);
        adjuntos.push({ filename: imagen, path: ruta, cid });
      }
    }
  }
  const conIsotipo = fs.existsSync(RUTA_ISOTIPO);
  if (conIsotipo) adjuntos.push({ filename: 'delgrow-isotipo.png', path: RUTA_ISOTIPO, cid: CID_ISOTIPO });

  const texto = [
    `Delgrow Flow · Novedades de la versión ${encontrada.version} (${fechaLegible(encontrada.fecha)})`,
    '',
    encontrada.titulo,
    ...grupos.flatMap((g) => ['', g.etiqueta.toUpperCase(), ...g.items.map((i) => `- ${i.titulo}: ${i.descripcion}`)]),
    ...(enlace ? ['', `Abrir Delgrow Flow: ${enlace}`] : []),
    '',
    '--',
    'Delgrow Flow · Grupo DelGrow',
  ].join('\n');

  return {
    asunto: `Delgrow Flow ${encontrada.version}: novedades del sistema`,
    html: armarHtml({ version: encontrada, grupos, enlace, cidsPorImagen, conIsotipo }),
    texto,
    adjuntos,
  };
}

/**
 * Cambia las imágenes `cid:` por datos incrustados para ver el correo en un navegador (vista previa).
 * @param {string} html
 * @param {Array<{ path: string, cid: string }>} adjuntos
 * @returns {string}
 */
function htmlParaVistaPrevia(html, adjuntos) {
  let salida = html;
  for (const { path: ruta, cid } of adjuntos) {
    const base64 = fs.readFileSync(ruta).toString('base64');
    salida = salida.split(`cid:${cid}`).join(`data:image/png;base64,${base64}`);
  }
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Vista previa del correo de novedades</title></head><body style="margin:0">${salida}</body></html>`;
}

/**
 * Valida y normaliza la lista de destinatarios: sin repetidos (sin distinguir mayúsculas) y todos con forma de correo.
 * @param {unknown} para
 * @returns {string[]}
 */
function normalizarDestinatarios(para) {
  const lista = (Array.isArray(para) ? para : typeof para === 'string' ? para.split(',') : [])
    .map((c) => String(c ?? '').trim().toLowerCase())
    .filter((c) => c !== '');
  if (lista.length === 0) {
    throw new Error('Indica al menos un destinatario con --para=correo1,correo2');
  }
  const malos = lista.filter((c) => !FORMATO_CORREO.test(c));
  if (malos.length > 0) {
    throw new Error(`Correo no válido: ${malos.join(', ')}`);
  }
  return [...new Set(lista)];
}

/**
 * Envía el correo de novedades solo a los destinatarios indicados (nunca hay lista por omisión).
 * Un fallo con un destinatario no detiene a los demás.
 * @param {{ version: string, para: string[]|string, transportador: { sendMail: Function }, remitente?: string,
 *   enlace?: string, novedades?: Array, sinImagenes?: boolean }} opciones
 * @returns {Promise<{ enviados: number, fallidos: Array<{ correo: string, motivo: string }> }>}
 */
async function enviarNovedades({ version, para, transportador, remitente, enlace, novedades, sinImagenes }) {
  const destinatarios = normalizarDestinatarios(para);
  const correo = await armarCorreoNovedades({ version, novedades, sinImagenes, enlace: enlace ?? armarUrlEnlace('/modulos') });

  let enviados = 0;
  const fallidos = [];
  for (const destinatario of destinatarios) {
    try {
      await transportador.sendMail({
        from: remitente,
        to: destinatario,
        subject: correo.asunto,
        text: correo.texto,
        html: correo.html,
        attachments: correo.adjuntos,
      });
      enviados += 1;
    } catch (error) {
      fallidos.push({ correo: destinatario, motivo: error?.message || 'error desconocido' });
    }
  }
  return { enviados, fallidos };
}

/** Lee `--clave=valor` y `--clave valor` de los argumentos de la línea de comandos. */
function leerArgumentos(argv) {
  const salida = { version: null, para: null, enviar: false, vistaPrevia: null };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const [clave, valorEnLinea] = arg.split(/=(.*)/s);
    const siguiente = () => valorEnLinea ?? argv[++i];
    if (clave === '--para') salida.para = siguiente();
    else if (clave === '--vista-previa') salida.vistaPrevia = siguiente();
    else if (clave === '--enviar') salida.enviar = true;
    else if (!arg.startsWith('--') && !salida.version) salida.version = arg;
  }
  return salida;
}

async function principal() {
  const { version, para, enviar, vistaPrevia } = leerArgumentos(process.argv.slice(2));
  if (!version) throw new Error('Indica la versión: node src/utils/enviarNovedades.js 2.1.0 --para=correo@ejemplo.com');
  const destinatarios = normalizarDestinatarios(para);

  const correo = await armarCorreoNovedades({ version, enlace: armarUrlEnlace('/modulos') });
  console.log(`Asunto: ${correo.asunto}`);
  console.log(`Destinatarios (${destinatarios.length}): ${destinatarios.join(', ')}`);
  console.log(`Capturas incrustadas: ${correo.adjuntos.filter((a) => a.cid !== CID_ISOTIPO).length}`);

  if (vistaPrevia) {
    fs.writeFileSync(path.resolve(vistaPrevia), htmlParaVistaPrevia(correo.html, correo.adjuntos));
    console.log(`Vista previa guardada en ${path.resolve(vistaPrevia)}`);
  }

  if (!enviar) {
    console.log('No se envió nada (falta --enviar).');
    return;
  }

  const config = leerConfiguracionSmtp();
  if (!config) {
    throw new Error('No hay SMTP configurado: define SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS y SMTP_FROM en Backend/.env');
  }
  const transportador = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    ...(config.auth ? { auth: config.auth } : {}),
  });
  const resultado = await enviarNovedades({ version, para: destinatarios, transportador, remitente: config.from });
  console.log(`Enviados: ${resultado.enviados} de ${destinatarios.length}`);
  for (const f of resultado.fallidos) console.error(`No se pudo enviar a ${f.correo}: ${f.motivo}`);
  if (resultado.fallidos.length > 0) process.exitCode = 1;
}

if (require.main === module) {
  principal().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = {
  RUTA_IMAGENES,
  armarCorreoNovedades,
  cargarNovedades,
  enviarNovedades,
  htmlParaVistaPrevia,
  normalizarDestinatarios,
};
