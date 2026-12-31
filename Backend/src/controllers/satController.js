const SatModel = require('../models/SatModel');
const { rfcsSinDescargaSat } = require('../models/PortalesModel');
const { buildError } = require('../utils/errorUtils');
const bitacora = require('../utils/bitacoraSeguridad');
const { terminarOrden } = require('./satOrdenController');

/**
 * Controladores de /sat (rebanada 105). La recepción (clave del programa) y la consulta (sesión) comparten
 * modelo; el permiso de la sección lo exige la ruta.
 */

const MAX_REVISIONES = 200;
const RFC = /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/;
const FECHA = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/;
const OPINIONES = ['positivo', 'negativo', ''];

// Resultados de la 32-D que no son positivo ni negativo (rebanada 195). El programa los manda en `sentido_32d`.
const OPINION_POR_SENTIDO = { 'INSCRITO SIN OBLIGACIONES': 'sin_obligaciones', 'NO INSCRITO': 'no_inscrito' };

const errorDeEnvio = (detalle) => buildError('La revisión no es válida', 'los resultados del SAT', detalle);

const texto = (valor, max) => (typeof valor === 'string' ? valor.trim().slice(0, max) : '');
const listaDeTextos = (valor) => (Array.isArray(valor) ? valor.filter((x) => typeof x === 'string').map((x) => x.slice(0, 400)).slice(0, 30) : []);

/** Fecha `AAAA-MM-DD` real o null. */
function fechaSolo(valor) {
  if (typeof valor !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getFullYear() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]) ? valor : null;
}

/**
 * Valida y normaliza una revisión del cuerpo.
 * @returns {{ error: string }|{ revision: Object }}
 */
function normalizarRevision(r, indice) {
  const donde = `la revisión ${indice + 1}`;
  if (!r || typeof r !== 'object') return { error: `${donde} debe ser un objeto` };
  const rfc = texto(r.rfc, 13).toUpperCase();
  if (!RFC.test(rfc)) return { error: `${donde} trae un RFC con formato inválido` };
  const f = typeof r.fecha_revision === 'string' ? FECHA.exec(r.fecha_revision) : null;
  if (!f || new Date(Number(f[1]), Number(f[2]) - 1, Number(f[3]), Number(f[4]), Number(f[5]), Number(f[6])).getDate() !== Number(f[3])) {
    return { error: `${donde} debe traer fecha_revision con el formato AAAA-MM-DD HH:mm:ss` };
  }
  const opinion = r.opinion === undefined || r.opinion === null ? '' : String(r.opinion).toLowerCase();
  if (!OPINIONES.includes(opinion)) return { error: `${donde} trae una opinión distinta de positivo o negativo` };
  const efirmaVence = r.efirma_vence === undefined || r.efirma_vence === null ? null : fechaSolo(r.efirma_vence);
  if (r.efirma_vence !== undefined && r.efirma_vence !== null && efirmaVence === null) {
    return { error: `${donde} trae efirma_vence con un formato que no es AAAA-MM-DD` };
  }
  const dias = r.efirma_dias === undefined || r.efirma_dias === null ? null : Number(r.efirma_dias);
  if (dias !== null && !Number.isInteger(dias)) return { error: `${donde} trae efirma_dias que no es un entero` };
  const cp = texto(r.codigo_postal, 5);
  return {
    revision: {
      rfc,
      nombre: texto(r.nombre, 255),
      fecha_revision: r.fecha_revision,
      metodo: texto(r.metodo, 10) || 'efirma',
      csf_ok: r.csf_ok === true,
      opinion_ok: r.opinion_ok === true,
      opinion: opinion || OPINION_POR_SENTIDO[texto(r.sentido_32d, 60).toUpperCase()] || '',
      folio_32d: texto(r.folio_32d, 60),
      estatus: texto(r.estatus, 40),
      regimenes: listaDeTextos(r.regimenes),
      codigo_postal: /^\d{5}$/.test(cp) ? cp : null,
      efirma_vence: efirmaVence,
      efirma_dias: dias,
      alertas: listaDeTextos(r.alertas),
      errores: listaDeTextos(r.errores),
    },
  };
}

/** POST /sat/revisiones — Recibe las revisiones de una corrida del programa (clave del programa). */
async function recibirRevisiones(req, res) {
  const lista = req.body && req.body.revisiones;
  if (!Array.isArray(lista) || lista.length === 0) {
    return res.status(400).json(errorDeEnvio('Envía la lista «revisiones» con al menos una revisión'));
  }
  if (lista.length > MAX_REVISIONES) {
    return res.status(400).json(errorDeEnvio(`Envía como máximo ${MAX_REVISIONES} revisiones por petición`));
  }
  const normalizadas = [];
  for (const [i, r] of lista.entries()) {
    const resultado = normalizarRevision(r, i);
    if (resultado.error) return res.status(400).json(errorDeEnvio(resultado.error));
    normalizadas.push(resultado.revision);
  }
  const guardadas = [];
  for (const revision of normalizadas) guardadas.push(await SatModel.guardarRevision(revision));
  bitacora.registrar('sat_revisiones_recibidas', req, { total: guardadas.length });
  // Solo el envío del programa (sin sesión) termina la orden de descarga; la importación desde el navegador, no.
  if (!req.user) await terminarOrden(req);
  return res.status(200).json({ revisiones: guardadas });
}

const tipoDe = (req) => (Object.hasOwn(SatModel.TIPOS_PDF, req.params.tipo) ? req.params.tipo : null);
const ERROR_TIPO = buildError('El tipo de documento no es válido', 'el PDF', 'Usa «csf» para la constancia o «32d» para la opinión');

/** PUT /sat/revisiones/:id/pdf/:tipo — Guarda el PDF de una revisión (clave del programa). */
async function recibirPdf(req, res) {
  const tipo = tipoDe(req);
  if (!tipo) return res.status(400).json(ERROR_TIPO);
  const id = Number(req.params.id);
  const revision = Number.isInteger(id) && id > 0 ? await SatModel.revisionPorId(id) : null;
  if (!revision) {
    return res.status(404).json(buildError('No se encontró la revisión', 'el PDF', 'Envía primero la revisión y usa el id que devuelve'));
  }
  const cuerpo = req.body;
  if (!Buffer.isBuffer(cuerpo) || cuerpo.length < 5 || cuerpo.subarray(0, 4).toString('latin1') !== '%PDF') {
    return res.status(400).json(buildError('El archivo no es un PDF', 'el PDF', 'Envía el PDF en el cuerpo con Content-Type application/pdf'));
  }
  await SatModel.guardarPdf(revision, tipo, cuerpo);
  bitacora.registrar('sat_pdf_recibido', req, { tipo });
  return res.status(200).json({ ok: true });
}

/** GET /sat/resumen — Última revisión de cada cliente (sesión con acceso al módulo). */
async function resumen(req, res) {
  const [filas, rfcsSinDescarga] = await Promise.all([SatModel.ultimasRevisiones(req.user), rfcsSinDescargaSat()]);
  const sinDescarga = new Set(rfcsSinDescarga);
  const hoy = new Date();
  const revisiones = filas.map((fila) => ({
    ...SatModel.aRevision(fila, hoy),
    // «No» en «¿Descargar constancia y opinión 32-D?»: el motor no entra, así que hoy no le falta nada.
    sinDescarga: sinDescarga.has(String(fila.rfc).trim().toUpperCase()),
  }));
  const ultima = filas.reduce((max, f) => (!max || new Date(f.fecha_revision) > new Date(max) ? f.fecha_revision : max), null);
  return res.status(200).json({ revisiones, ultimaRevision: ultima });
}

function enviarPdf(res, contenido, nombreArchivo) {
  res.set('Content-Type', 'application/pdf');
  res.set('Content-Disposition', `inline; filename="${nombreArchivo}"`);
  res.set('Cache-Control', 'private, no-store');
  return res.status(200).send(contenido);
}

/** GET /sat/clientes/:rfc/pdf/:tipo — PDF vigente de un cliente (sesión con acceso al módulo). */
async function descargarPdf(req, res) {
  const tipo = tipoDe(req);
  if (!tipo) return res.status(400).json(ERROR_TIPO);
  const rfc = String(req.params.rfc || '').toUpperCase();
  const contenido = RFC.test(rfc) ? await SatModel.pdfVigente(rfc, tipo, req.user) : null;
  if (!contenido) {
    return res.status(404).json(buildError('No hay PDF', 'este cliente', 'Espera a la siguiente revisión o pide a sistemas que revise el programa de descarga'));
  }
  return enviarPdf(res, contenido, `${rfc}_${SatModel.TIPOS_PDF[tipo].marca}.pdf`);
}

/** GET /sat/clientes/:rfc/revisiones — Historial de revisiones con PDFs de un cliente. */
async function historialCliente(req, res) {
  const rfc = String(req.params.rfc || '').toUpperCase();
  if (!RFC.test(rfc)) {
    return res.status(400).json(buildError('El RFC no es válido', 'el cliente', 'Revisa el RFC e inténtalo de nuevo'));
  }
  const revisiones = await SatModel.historialDeCliente(rfc, req.user);
  return res.status(200).json({ revisiones });
}

/** GET /sat/revisiones/:id/pdf/:tipo — PDF de una revisión específica del historial. */
async function descargarPdfDeRevision(req, res) {
  const tipo = tipoDe(req);
  if (!tipo) return res.status(400).json(ERROR_TIPO);
  const id = Number(req.params.id);
  const resultado = Number.isInteger(id) && id > 0 ? await SatModel.pdfDeRevision(id, tipo, req.user) : null;
  if (!resultado) {
    return res.status(404).json(buildError('No hay PDF', 'esta revisión', 'Selecciona otra fecha o documento'));
  }
  return enviarPdf(res, resultado.contenido, `${resultado.rfc}_${SatModel.TIPOS_PDF[tipo].marca}.pdf`);
}

module.exports = {
  recibirRevisiones,
  recibirPdf,
  resumen,
  descargarPdf,
  historialCliente,
  descargarPdfDeRevision,
  normalizarRevision,
  RFC,
  enviarPdf,
};
