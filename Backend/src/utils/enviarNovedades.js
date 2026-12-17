/**
 * Correo de novedades de una versión. Usa el mismo catálogo que el popup de la app
 * (`Seguimiento-proyectos/src/utils/novedades.js`), así que anunciar una versión nueva no se escribe dos veces.
 *
 * Dos formas de elegir a quién se envía (nunca hay lista por omisión):
 * - `--para=a@x.com,b@x.com`: solo a esas direcciones, con todas las novedades de la versión.
 * - `--todos`: a todas las cuentas de la base de datos a la que apunte `Backend/.env`, un correo por persona y solo con
 *   las novedades de sus módulos y secciones (los mismos permisos que usa la app). Se omiten las cuentas `zz_test_`,
 *   los correos con formato inválido, los de `--excluir=a@x.com,b@x.com`, los roles de `--excluir-roles=usuarios_de_sistema`
 *   y a quien no le toque nada.
 * Sin `--enviar` no se manda nada: muestra a quién iría y, con `--vista-previa`, guarda el cuerpo en un HTML. Con
 * `--todos`, enviar exige `--confirmar=N` con el número de correos que dio la vista previa.
 *
 * Uso (desde `Backend/`):
 *   node src/utils/enviarNovedades.js 2.1.0 --para=a@ejemplo.com,b@ejemplo.com --vista-previa=vista.html
 *   node src/utils/enviarNovedades.js 2.1.0 --para=a@ejemplo.com,b@ejemplo.com --enviar
 *   node src/utils/enviarNovedades.js 2.1.0 --todos --excluir=a@ejemplo.com --vista-previa=vista.html
 *   node src/utils/enviarNovedades.js 2.1.0 --todos --excluir=a@ejemplo.com --excluir-roles=usuarios_de_sistema --enviar --confirmar=37
 *
 * Las capturas viven en `src/assets/novedades/<versión>/` y se incrustan en el correo (cid).
 * Para enviar se necesitan las variables `SMTP_*` en `Backend/.env`.
 */
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const nodemailer = require('nodemailer');
const { armarUrlEnlace, escaparHtml, leerConfiguracionSmtp } = require('./correo');
const { proyectosEspecialesHabilitados } = require('../config/modulos');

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
 * @param {{ version: string, novedades?: Array, sinImagenes?: boolean, enlace?: string,
 *   sesion?: { modulos: Array, permisos: Object } }} opciones
 *   `novedades` y `sinImagenes` existen para las pruebas; `enlace` agrega el botón «Abrir Delgrow Flow». Con `sesion`
 *   solo entran las novedades que le tocan a esa persona (igual que el popup de la app); sin ella, todas.
 * @returns {Promise<null|{ asunto: string, html: string, texto: string, adjuntos: Array<{ filename: string, path: string, cid: string }> }>}
 *   `null` si se pasó `sesion` y a esa persona no le toca nada de la versión.
 */
async function armarCorreoNovedades({ version, novedades, sinImagenes = false, enlace, sesion }) {
  const { NOVEDADES, GRUPOS, novedadesParaMostrar } = await cargarNovedades();
  const lista = novedades ?? NOVEDADES;
  const encontrada = lista.find((v) => v.version === version);
  if (!encontrada) {
    throw new Error(`La versión ${version} no está en el catálogo de novedades`);
  }

  let grupos;
  if (sesion === undefined) {
    grupos = GRUPOS.map((g) => ({ ...g, items: encontrada.items.filter((item) => item.modulo === g.modulo) })).filter(
      (g) => g.items.length > 0
    );
  } else {
    // Sin «última versión vista» el catálogo da solo el primer bloque, así que se le pasa únicamente esta versión.
    const visibles = novedadesParaMostrar(sesion, null, [encontrada]);
    if (visibles.length === 0) return null;
    grupos = visibles[0].grupos;
  }

  const adjuntos = [];
  const cidsPorImagen = new Map();
  if (!sinImagenes) {
    let n = 0;
    for (const item of grupos.flatMap((g) => g.items)) {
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

/**
 * Convierte el detalle de permisos de una cuenta (`detalleDeCuenta`) en lo mismo que guarda la sesión de la app:
 * los módulos a los que entra y el nivel de cada sección.
 * @param {Array<{ modulo: string, rol: string|null, tieneAcceso: boolean, secciones: Array<{ seccion: string, nivel: string }> }>} detalle
 * @returns {{ modulos: Array<{ modulo: string, rol: string|null }>, permisos: Object }}
 */
function sesionDeDetalle(detalle) {
  return {
    modulos: detalle.filter((m) => m.tieneAcceso).map(({ modulo, rol }) => ({ modulo, rol })),
    permisos: Object.fromEntries(
      detalle.map((m) => [m.modulo, Object.fromEntries(m.secciones.map((s) => [s.seccion, s.nivel]))])
    ),
  };
}

/**
 * Lee todas las cuentas de la base de datos a la que apunta `Backend/.env` (solo lectura) con su sesión calculada.
 * @param {{ incluirPruebas?: boolean }} [opciones] - Con `incluirPruebas` también entran las cuentas `zz_test_`.
 * @returns {Promise<{ destinatarios: Array<{ id: number, nombre: string, correo: string, rol: string, sesion: Object }>, pruebasOmitidas: number }>}
 */
async function cargarDestinatarios({ incluirPruebas = false } = {}) {
  // Se cargan aquí para que enviar con `--para` no abra la base de datos.
  const { query } = require('../config/db');
  const { detalleDeCuenta } = require('../models/PermisoModel');
  const cuentas = await query('SELECT id, nombre, correo, rol FROM usuarios ORDER BY id');
  const destinatarios = [];
  let pruebasOmitidas = 0;
  for (const cuenta of cuentas) {
    if (!incluirPruebas && (String(cuenta.nombre).startsWith('zz_test_') || String(cuenta.correo).startsWith('zz_test_'))) {
      pruebasOmitidas += 1;
      continue;
    }
    const { modulos } = await detalleDeCuenta({ id: cuenta.id, rol: cuenta.rol });
    destinatarios.push({ id: cuenta.id, nombre: cuenta.nombre, correo: cuenta.correo, rol: cuenta.rol, sesion: sesionDeDetalle(modulos) });
  }
  return { destinatarios, pruebasOmitidas };
}

/** Quita espacios y pasa a minúsculas una lista de correos separados por coma o arreglo. */
function listaDeCorreos(valor) {
  return (Array.isArray(valor) ? valor : typeof valor === 'string' ? valor.split(',') : [])
    .map((c) => String(c ?? '').trim().toLowerCase())
    .filter((c) => c !== '');
}

/**
 * Decide qué correo recibe cada cuenta sin enviar nada: aparta correos inválidos, repetidos y excluidos, y a quien no
 * le toca nada de la versión. Cada contenido distinto se arma una sola vez.
 * @param {{ version: string, destinatarios: Array, excluir?: string[]|string, excluirRoles?: string[]|string,
 *   enlace?: string, novedades?: Array, sinImagenes?: boolean }} opciones
 * @returns {Promise<{ envios: Array<{ destinatario: Object, firma: string }>, correos: Map<string, Object>,
 *   porRol: Object<string, number>, porContenido: Array<{ firma: string, titulos: string[], cantidad: number }>,
 *   sinNovedades: string[], invalidos: Array<{ correo: string, rol: string }>, excluidos: string[],
 *   rolesExcluidos: Object<string, number> }>}
 */
async function planDeEnvio({ version, destinatarios, excluir = [], excluirRoles = [], enlace, novedades, sinImagenes }) {
  const { NOVEDADES, novedadesParaMostrar } = await cargarNovedades();
  const lista = novedades ?? NOVEDADES;
  const encontrada = lista.find((v) => v.version === version);
  if (!encontrada) throw new Error(`La versión ${version} no está en el catálogo de novedades`);

  const noEnviar = new Set(listaDeCorreos(excluir));
  const rolesFuera = new Set(listaDeCorreos(excluirRoles));
  const rolesExcluidos = {};
  const vistos = new Set();
  const envios = [];
  const correos = new Map();
  const porRol = {};
  const porContenido = new Map();
  const sinNovedades = [];
  const invalidos = [];
  const excluidos = [];

  for (const destinatario of destinatarios) {
    const correo = String(destinatario.correo ?? '').trim().toLowerCase();
    if (rolesFuera.has(String(destinatario.rol).toLowerCase())) {
      rolesExcluidos[destinatario.rol] = (rolesExcluidos[destinatario.rol] ?? 0) + 1;
      continue;
    }
    if (!FORMATO_CORREO.test(correo)) {
      invalidos.push({ correo, rol: destinatario.rol });
      continue;
    }
    if (noEnviar.has(correo)) {
      if (!excluidos.includes(correo)) excluidos.push(correo);
      continue;
    }
    if (vistos.has(correo)) continue;
    vistos.add(correo);

    const visibles = novedadesParaMostrar(destinatario.sesion, null, [encontrada]);
    if (visibles.length === 0) {
      sinNovedades.push(correo);
      continue;
    }
    const titulos = visibles[0].grupos.flatMap((g) => g.items.map((i) => i.titulo));
    const firma = JSON.stringify(titulos);
    if (!correos.has(firma)) {
      correos.set(firma, await armarCorreoNovedades({ version, novedades: lista, sinImagenes, enlace, sesion: destinatario.sesion }));
      porContenido.set(firma, { firma, titulos, cantidad: 0 });
    }
    porContenido.get(firma).cantidad += 1;
    porRol[destinatario.rol] = (porRol[destinatario.rol] ?? 0) + 1;
    envios.push({ destinatario: { ...destinatario, correo }, firma });
  }
  return { envios, correos, porRol, porContenido: [...porContenido.values()], sinNovedades, invalidos, excluidos, rolesExcluidos };
}

/**
 * Envía un correo por persona, con las novedades que le tocan (ver `planDeEnvio`). Cada mensaje va a una sola
 * dirección. Un fallo con una persona no detiene a las demás; entre envíos se espera `pausaMs` para no saturar el SMTP.
 * @param {{ version: string, destinatarios: Array, transportador: { sendMail: Function }, remitente?: string,
 *   excluir?: string[]|string, excluirRoles?: string[]|string, enlace?: string, novedades?: Array, sinImagenes?: boolean,
 *   pausaMs?: number }} opciones
 * @returns {Promise<{ enviados: number, fallidos: Array<{ correo: string, motivo: string }>, plan: Object }>}
 */
async function enviarNovedadesPorPermisos({ version, destinatarios, transportador, remitente, excluir, excluirRoles, enlace, novedades, sinImagenes, pausaMs = 1000 }) {
  const plan = await planDeEnvio({
    version,
    destinatarios,
    excluir,
    excluirRoles,
    enlace: enlace ?? armarUrlEnlace('/modulos'),
    novedades,
    sinImagenes,
  });
  let enviados = 0;
  const fallidos = [];
  for (const [i, { destinatario, firma }] of plan.envios.entries()) {
    const correo = plan.correos.get(firma);
    try {
      await transportador.sendMail({
        from: remitente,
        to: destinatario.correo,
        subject: correo.asunto,
        text: correo.texto,
        html: correo.html,
        attachments: correo.adjuntos,
      });
      enviados += 1;
    } catch (error) {
      fallidos.push({ correo: destinatario.correo, motivo: error?.message || 'error desconocido' });
    }
    if (pausaMs > 0 && i < plan.envios.length - 1) await new Promise((resolver) => setTimeout(resolver, pausaMs));
  }
  return { enviados, fallidos, plan };
}

/** Lee `--clave=valor` y `--clave valor` de los argumentos de la línea de comandos. */
function leerArgumentos(argv) {
  const salida = { version: null, para: null, enviar: false, vistaPrevia: null, todos: false, excluir: null, excluirRoles: null, confirmar: null, pausa: null };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const [clave, valorEnLinea] = arg.split(/=(.*)/s);
    const siguiente = () => valorEnLinea ?? argv[++i];
    if (clave === '--para') salida.para = siguiente();
    else if (clave === '--vista-previa') salida.vistaPrevia = siguiente();
    else if (clave === '--enviar') salida.enviar = true;
    else if (clave === '--todos') salida.todos = true;
    else if (clave === '--excluir') salida.excluir = siguiente();
    else if (clave === '--excluir-roles') salida.excluirRoles = siguiente();
    else if (clave === '--confirmar') salida.confirmar = siguiente();
    else if (clave === '--pausa') salida.pausa = siguiente();
    else if (!arg.startsWith('--') && !salida.version) salida.version = arg;
  }
  return salida;
}

/** Crea el transportador SMTP con las variables de `Backend/.env`. */
function crearTransportador() {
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
  return { transportador, remitente: config.from };
}

/** `--todos`: un correo por cuenta, con lo que le toca a su rol y permisos. */
async function principalTodos({ version, enviar, vistaPrevia, excluir, excluirRoles, confirmar, pausa }) {
  // Un correo masivo no debe anunciar una función apagada por olvidar la variable en este equipo: sin definir, apagada.
  if (process.env.PROYECTOS_ESPECIALES_HABILITADOS === undefined) process.env.PROYECTOS_ESPECIALES_HABILITADOS = 'false';
  console.log(`«Proyectos especiales»: ${proyectosEspecialesHabilitados() ? 'ENCENDIDO (se anunciará)' : 'apagado (no se anuncia)'}`);
  const { destinatarios, pruebasOmitidas } = await cargarDestinatarios();
  const plan = await planDeEnvio({ version, destinatarios, excluir, excluirRoles, enlace: armarUrlEnlace('/modulos') });

  console.log(`Cuentas leídas: ${destinatarios.length} (más ${pruebasOmitidas} de prueba omitidas)`);
  console.log(`Correos que saldrían: ${plan.envios.length}`);
  console.log('Por rol:', Object.entries(plan.porRol).map(([rol, n]) => `${rol} ${n}`).join(', ') || 'ninguno');
  plan.porContenido.forEach((c, i) => {
    console.log(`Contenido ${i + 1} (${c.cantidad} correos): ${c.titulos.join(' | ')}`);
  });
  console.log(`Sin nada que anunciarles (no se les envía): ${plan.sinNovedades.length}`);
  console.log(`Con correo inválido (no se les envía): ${plan.invalidos.length}`);
  console.log(`Excluidos con --excluir: ${plan.excluidos.length}`);
  console.log(`Excluidos con --excluir-roles: ${Object.entries(plan.rolesExcluidos).map(([rol, n]) => `${rol} ${n}`).join(', ') || 'ninguno'}`);

  if (vistaPrevia) {
    const base = path.resolve(vistaPrevia).replace(/\.html?$/i, '');
    plan.porContenido.forEach((c, i) => {
      const correo = plan.correos.get(c.firma);
      const archivo = `${base}-${i + 1}.html`;
      fs.writeFileSync(archivo, htmlParaVistaPrevia(correo.html, correo.adjuntos));
      console.log(`Vista previa del contenido ${i + 1}: ${archivo}`);
    });
  }

  if (!enviar) {
    console.log('No se envió nada (falta --enviar).');
    return;
  }
  if (Number(confirmar) !== plan.envios.length) {
    throw new Error(`Para enviar a ${plan.envios.length} personas agrega --confirmar=${plan.envios.length}`);
  }
  const { transportador, remitente } = crearTransportador();
  const resultado = await enviarNovedadesPorPermisos({
    version,
    destinatarios,
    excluir,
    excluirRoles,
    transportador,
    remitente,
    pausaMs: pausa === null ? 1000 : Number(pausa),
  });
  console.log(`Enviados: ${resultado.enviados} de ${plan.envios.length}`);
  for (const f of resultado.fallidos) console.error(`No se pudo enviar a ${f.correo}: ${f.motivo}`);
  if (resultado.fallidos.length > 0) process.exitCode = 1;
}

async function principal() {
  const argumentos = leerArgumentos(process.argv.slice(2));
  const { version, para, enviar, vistaPrevia, todos } = argumentos;
  if (!version) throw new Error('Indica la versión: node src/utils/enviarNovedades.js 2.1.0 --para=correo@ejemplo.com');
  if (todos && para) throw new Error('Usa --para o --todos, no los dos a la vez');
  if (todos) {
    try {
      await principalTodos(argumentos);
    } finally {
      process.exit(process.exitCode ?? 0); // cierra la conexión a la base de datos
    }
    return;
  }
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

  const { transportador, remitente } = crearTransportador();
  const resultado = await enviarNovedades({ version, para: destinatarios, transportador, remitente });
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
  cargarDestinatarios,
  cargarNovedades,
  enviarNovedades,
  enviarNovedadesPorPermisos,
  htmlParaVistaPrevia,
  normalizarDestinatarios,
  planDeEnvio,
  sesionDeDetalle,
};
