const fs = require('node:fs');
const path = require('node:path');
const ImssModel = require('../models/ImssModel');
const { RFC, enviarPdf } = require('./satController');
const { rutasMotor, correrScript } = require('./satMotorController');
const { claveDelEnviador } = require('../config/sat');
const { buildError } = require('../utils/errorUtils');
const bitacora = require('../utils/bitacoraSeguridad');

/** Controladores de la opinión del IMSS (rebanada 204b). El permiso o la clave los exige la ruta. */

const SENTIDOS = ['positiva', 'negativa', 'sin_opinion', ''];

/** ¿Es una fecha real con el formato `AAAA-MM-DD HH:mm:ss`? */
function esFechaHora(valor) {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(valor)) return false;
  // Leída como UTC solo para comprobarla: así el 31 de febrero o la hora 25 no se convierten en otra fecha.
  const fecha = new Date(`${valor.replace(' ', 'T')}Z`);
  return !Number.isNaN(fecha.getTime()) && fecha.toISOString().slice(0, 19).replace('T', ' ') === valor;
}

/** PUT /sat/buzon/imss — Guarda la opinión de un cliente con su PDF en base64 (clave del programa). */
async function recibirOpinion(req, res) {
  const { fecha, sentido, vigencia = null, pdf: enBase64 } = req.body || {};
  const rfc = String(req.body?.rfc ?? '').trim().toUpperCase();
  const pdf = Buffer.from(typeof enBase64 === 'string' ? enBase64 : '', 'base64');
  const falla =
    (!RFC.test(rfc) && 'El RFC tiene un formato inválido') ||
    (!esFechaHora(fecha) && 'La fecha debe ser real y llevar el formato AAAA-MM-DD HH:mm:ss') ||
    (vigencia !== null && !esFechaHora(vigencia) && 'La vigencia debe ser real y llevar el formato AAAA-MM-DD HH:mm:ss') ||
    (!SENTIDOS.includes(sentido) && 'El sentido debe ser positiva, negativa, sin_opinion o ir vacío') ||
    (pdf.subarray(0, 4).toString('latin1') !== '%PDF' && 'El archivo no es un PDF');
  if (falla) return res.status(400).json(buildError('La opinión no es válida', 'la opinión del IMSS', falla));

  const guardada = await ImssModel.guardarOpinion({ rfc, fecha, sentido, vigencia, pdf });
  bitacora.registrar('imss_opinion_recibida', req, { id: guardada.id });
  return res.status(200).json(guardada);
}

/** GET /sat/imss — Clientes con alguna opinión del IMSS o marcados para la descarga diaria. */
async function listarClientes(req, res) {
  return res.status(200).json({ clientes: await ImssModel.clientesConOpinion(req.user) });
}

/** GET /sat/imss/:rfc — Opiniones de un cliente, una por día, y por qué falló el último intento, si falló. */
async function historial(req, res) {
  const rfc = String(req.params.rfc || '').toUpperCase();
  if (!RFC.test(rfc)) {
    return res.status(400).json(buildError('El RFC no es válido', 'el cliente', 'Revisa el RFC e inténtalo de nuevo'));
  }
  return res.status(200).json({
    opiniones: await ImssModel.historialDeCliente(rfc, req.user),
    falla: await ImssModel.ultimaFalla(rfc, req.user),
  });
}

/** GET /sat/imss/opiniones/:id/pdf — PDF de una opinión. */
async function descargarPdf(req, res) {
  const id = Number(req.params.id);
  const opinion = Number.isInteger(id) && id > 0 ? await ImssModel.pdfDeOpinion(id, req.user) : null;
  if (!opinion) return res.status(404).json(buildError('No hay PDF', 'esta opinión del IMSS', 'Selecciona otra fecha o documento'));
  return enviarPdf(res, opinion.contenido, `${opinion.rfc}_IMSS.pdf`);
}

// Descarga diaria (204c): a quién se le descarga y cómo le fue.
const NO_ENCONTRADO = buildError('No se encontró el cliente', 'tu cartera', 'Actualiza la pantalla y elige otro cliente');

/** GET /sat/imss/clientes/:clienteId — «¿Descargar opinión del IMSS?». */
async function obtenerMarca(req, res) {
  const marca = await ImssModel.marcaDe(Number(req.params.clienteId) || 0, req.user);
  return marca ? res.status(200).json(marca) : res.status(404).json(NO_ENCONTRADO);
}

/** PATCH /sat/imss/clientes/:clienteId — Cambia «¿Descargar opinión del IMSS?». */
async function cambiarMarca(req, res) {
  const requiere = req.body?.requiere;
  if (![true, false, null].includes(requiere)) {
    return res.status(400).json(buildError('Dato inválido', '«¿Descargar opinión del IMSS?»', 'Elige «Sí», «No» o «Por definir»'));
  }
  const clienteId = Number(req.params.clienteId) || 0;
  if (!(await ImssModel.marcaDe(clienteId, req.user))) return res.status(404).json(NO_ENCONTRADO);
  await ImssModel.guardarMarca(clienteId, requiere);
  bitacora.registrar('imss_descarga_marcada', req, { clienteId, requiere });
  return res.status(200).json({ requiere });
}

const GENERICOS = ['XAXX010101000', 'XEXX010101000'];

/** Los marcados «Sí» con un RFC que se puede consultar. */
const marcadosParaMotor = async () =>
  (await ImssModel.listarParaMotor()).filter(({ rfc }) => RFC.test(rfc) && !GENERICOS.includes(rfc));

/** GET /sat/buzon/imss — Clientes marcados «Sí», para la PC del motor. */
async function clientesParaMotor(req, res) {
  return res.status(200).json(await marcadosParaMotor());
}

const FALLAS = ['rechazada', 'captcha', 'sin_activar', 'efirma', 'portal', 'fuga'];

/** POST /sat/buzon/imss/:clienteId/resultado — Por qué no se pudo descargar la opinión de un cliente. */
async function recibirFalla(req, res) {
  const { rfc, error } = req.body ?? {};
  if (typeof rfc !== 'string' || !RFC.test(rfc) || !FALLAS.includes(error)) {
    return res.status(400).json(buildError('Resultado inválido', 'la descarga de la opinión del IMSS', 'Revisa el programa del motor'));
  }
  const clienteId = Number(req.params.clienteId) || 0;
  if (!(await ImssModel.guardarFalla(clienteId, { rfc, error }))) {
    return res.status(409).json(buildError('El resultado no coincide con el cliente', 'su RFC o su marca', 'Vuelve a pedir la lista'));
  }
  bitacora.registrar('imss_opinion_fallida', req, { clienteId, error });
  return res.status(200).json({ ok: true });
}

// Petición al IMSS con el motor de esta PC: una a la vez, y solo se recuerda la última.
const peticion = { enCurso: false, rfc: null, guardada: null, mensaje: null };

/** Python y el lector de esta PC, o null si no hay motor (en Docker no lo hay). */
function lectorImss() {
  const { raiz, python } = rutasMotor();
  const lector = path.join(raiz, 'leer_imss.py');
  return python && fs.existsSync(lector) ? { raiz, python, lector } : null;
}

const estadoPublico = () => ({ disponible: Boolean(lectorImss()), ...peticion });

/** GET /sat/motor/imss — ¿Hay motor aquí? y cómo va o terminó la última petición. */
async function estadoDelMotor(req, res) {
  return res.status(200).json(estadoPublico());
}

/** POST /sat/motor/imss — Entra al Buzón IMSS con la e.firma del cliente y guarda su opinión de hoy. */
async function pedirOpinion(req, res) {
  const sobre = 'la opinión del IMSS';
  const motor = lectorImss();
  const clave = claveDelEnviador();
  if (!motor || !clave) {
    return res
      .status(503)
      .json(buildError('Motor no disponible', sobre, motor ? 'Pide a sistemas que configure SAT_API_KEY' : 'Pídela en la PC que tiene el motor'));
  }
  const rfc = String(req.body?.rfc ?? '').trim().toUpperCase();
  if (!RFC.test(rfc)) return res.status(400).json(buildError('El RFC no es válido', sobre, 'Revisa el RFC indicado'));
  if (peticion.enCurso) {
    return res.status(409).json(buildError('Ya se está pidiendo una opinión al IMSS', sobre, 'Espera a que termine e inténtalo de nuevo'));
  }
  Object.assign(peticion, { enCurso: true, rfc, guardada: null, mensaje: null });
  bitacora.registrar('imss_opinion_pedida', req, { rfc });

  const entorno = { DELGROWFLOW_URL: `http://127.0.0.1:${process.env.PORT || '3000'}`, SAT_API_KEY: clave };
  // Tarda minutos: se contesta ya y el visor pregunta cómo va. Una falla al arrancar no debe dejarla en curso.
  const corrida = correrScript(motor.python, [motor.lector, rfc, '--enviar', '--confirmado'], entorno, motor.raiz);
  corrida.catch(() => ({ code: -1, salida: '' })).then(({ code, salida }) => {
    // Solo el último motivo: el resto de la salida trae datos del cliente.
    const motivo = [...salida.matchAll(/^(?:DETENIDO|OJO): (.+)$/gm)].at(-1)?.[1].trim();
    const guardada = code === 0;
    const mensaje = guardada
      ? ['La opinión del IMSS se descargó y ya está en el visor.', motivo].filter(Boolean).join(' ')
      : (motivo ?? 'No se pudo descargar la opinión del IMSS. Avisa a sistemas.');
    Object.assign(peticion, { enCurso: false, guardada, mensaje });
  });
  return res.status(202).json(estadoPublico());
}

module.exports = {
  estadoDelMotor,
  pedirOpinion,
  recibirOpinion,
  listarClientes,
  historial,
  descargarPdf,
  obtenerMarca,
  cambiarMarca,
  marcadosParaMotor,
  clientesParaMotor,
  recibirFalla,
};
