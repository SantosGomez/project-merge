const CumplimientoModel = require('../models/CumplimientoModel');
const { TODO_EL_DESPACHO } = require('../models/CumplimientoEquipoModel');
const { datosParaNotificar } = require('../models/CumplimientoNotificacionModel');
const { nivelDeDespacho, nivelDeSeccion } = require('../middlewares/permisos');
const { armarAviso, armarAvisoDeObligacion, MOTIVOS } = require('../utils/avisoCumplimientoCliente');
const { enviarCorreoExterno } = require('../utils/correo');
const { buildError } = require('../utils/errorUtils');
const { parseCounterId, esMesValido, validarTextoOpcional } = require('../utils/validationUtils');
const bitacora = require('../utils/bitacoraSeguridad');

/**
 * Notificar por correo a un cliente sus cumplimientos del mes (rebanada 147). Puede hacerlo quien edita Cumplimientos con
 * un cliente de su alcance, y el contador con «Resumen del despacho» en edición con cualquier cliente activo. Con
 * `obligacion_id` y `motivo` (147b) el aviso es de una sola obligación.
 */

const MAX_ASUNTO = 150;
const MAX_MENSAJE = 2000;
const CORREO_VALIDO = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;

const ERROR_CLIENTE = buildError('No se encontró el cliente', 'el cliente', 'Actualiza la lista y elige un cliente');
const ERROR_PERIODO = buildError('El mes no es válido', 'el periodo', 'Elige un mes con el formato AAAA-MM, por ejemplo 2026-05');
const ERROR_MOTIVO = buildError(
  'El motivo de la notificación no es válido',
  'la notificación',
  'Elige el motivo desde el cumplimiento y vuelve a intentarlo'
);
const ERROR_OBLIGACION = buildError(
  'No se encontró la obligación del cliente',
  'la obligación',
  'Actualiza la lista y vuelve a intentarlo'
);
const ERROR_SIN_CORREO = buildError(
  'El cliente no tiene un correo válido registrado',
  'el correo del cliente',
  'Agrégalo en los datos del cliente y vuelve a intentarlo'
);
const ERROR_NADA_QUE_AVISAR = buildError(
  'El cliente no tiene obligaciones que avisar en este mes',
  'la notificación rápida',
  'Escribe una notificación personalizada'
);
const ERROR_CAMBIO = buildError(
  'Las obligaciones del cliente cambiaron mientras revisabas el aviso',
  'la notificación',
  'Revisa el texto actualizado y vuelve a enviarla'
);
const ERROR_ENVIO = buildError(
  'No se pudo enviar el correo',
  'la notificación',
  'Intenta de nuevo en unos minutos; si sigue igual, avisa a sistemas'
);
const ERROR_SIN_CONFIRMAR = buildError(
  'El servidor de correo tardó demasiado y no sabemos si el correo salió',
  'la notificación',
  'Antes de enviarla otra vez, confirma con el cliente si la recibió'
);
// Menor que el límite del navegador (28 s) y el de nginx (30 s): así quien envía siempre recibe esta respuesta.
const limites = { envioMs: 20000 };

/** Resultado del envío, o `{ sinConfirmar: true }` si no termina a tiempo (el correo puede salir después). */
async function esperarEnvio(envio) {
  let temporizador;
  const limite = new Promise((resolve) => {
    temporizador = setTimeout(() => resolve({ sinConfirmar: true }), limites.envioMs);
  });
  try {
    return await Promise.race([envio, limite]);
  } finally {
    clearTimeout(temporizador);
  }
}
const errorDeCampo = (queOcurrio, campo, queHacer) => ({ ...buildError(queOcurrio, campo, queHacer), campo });

/** @returns {Promise<boolean>} true si quien hace la petición puede notificar a ese cliente. */
async function puedeNotificar(req, clienteId) {
  if ((await nivelDeSeccion(req, 'cumplimientos')) === 'edicion' && (await CumplimientoModel.clienteEnAlcance(clienteId, req.user))) return true;
  return (await nivelDeDespacho(req)) === 'edicion' && CumplimientoModel.clienteEnAlcance(clienteId, TODO_EL_DESPACHO);
}

/**
 * Valida cliente, mes, motivo y alcance, y arma el aviso.
 * @param {Object} entrada - Query (vista previa) o cuerpo (envío): `periodo` y, opcionales y juntos, `obligacion_id` y `motivo`.
 * @returns {Promise<{ estado: number, error: Object }|
 *   { clienteId: number, datos: Object, aviso: Object|null, porObligacion: { obligacionId: number, motivo: string }|null }>}
 */
async function prepararAviso(req, { periodo, obligacion_id: idRecibido, motivo }) {
  const clienteId = parseCounterId(req.params.clienteId);
  if (clienteId === null) return { estado: 400, error: ERROR_CLIENTE };
  if (typeof periodo !== 'string' || !esMesValido(periodo)) return { estado: 400, error: ERROR_PERIODO };
  let porObligacion = null;
  if (idRecibido !== undefined || motivo !== undefined) {
    const obligacionId = parseCounterId(idRecibido);
    if (obligacionId === null || !MOTIVOS.includes(motivo)) return { estado: 400, error: ERROR_MOTIVO };
    porObligacion = { obligacionId, motivo };
  }
  if (!(await puedeNotificar(req, clienteId))) return { estado: 404, error: ERROR_CLIENTE };
  const datos = await datosParaNotificar(clienteId, periodo);
  if (!porObligacion) return { clienteId, datos, porObligacion, aviso: armarAviso(periodo, datos.obligaciones) };
  const obligacion = datos.obligaciones.find((o) => o.id === porObligacion.obligacionId);
  if (!obligacion) return { estado: 404, error: ERROR_OBLIGACION };
  return { clienteId, datos, porObligacion, aviso: armarAvisoDeObligacion(periodo, obligacion, porObligacion.motivo) };
}

/**
 * GET /cumplimientos/clientes/:clienteId/notificacion?periodo=AAAA-MM[&obligacion_id&motivo] — Vista previa: a qué correo
 * va y qué dice el aviso rápido (`aviso` es null si no hay nada que avisar; `correo`, si falta o no es válido).
 */
async function verNotificacion(req, res) {
  const preparado = await prepararAviso(req, req.query);
  if (preparado.error) return res.status(preparado.estado).json(preparado.error);
  const { datos, aviso } = preparado;
  return res.status(200).json({ correo: datos.email && CORREO_VALIDO.test(datos.email) ? datos.email : null, aviso });
}

/** Lee la notificación personalizada del cuerpo. @returns {{ asunto: string, mensaje: string }|{ error: Object }} */
function leerPersonalizada({ asunto, mensaje }) {
  const elAsunto = validarTextoOpcional(asunto, 'asunto', MAX_ASUNTO);
  if (elAsunto.estado !== 'valido' || /[\r\n]/.test(elAsunto.valor)) {
    return { error: errorDeCampo('El asunto no es válido', 'asunto', `Escribe una línea de hasta ${MAX_ASUNTO} caracteres`) };
  }
  const elMensaje = validarTextoOpcional(mensaje, 'mensaje', MAX_MENSAJE);
  if (elMensaje.estado !== 'valido') {
    return { error: errorDeCampo('El mensaje no es válido', 'mensaje', `Escribe un texto de hasta ${MAX_MENSAJE} caracteres`) };
  }
  return { asunto: elAsunto.valor, mensaje: elMensaje.valor };
}

/**
 * POST /cumplimientos/clientes/:clienteId/notificacion — Envía el correo. Cuerpo: `{ periodo, tipo }` para el aviso rápido
 * (`tipo` es el que se mostró en la vista previa: si ya cambió responde 409), o `{ periodo, personalizada: true, asunto,
 * mensaje, incluir_obligaciones, tipo }` (`tipo` solo cuenta si incluye las obligaciones). Ambos aceptan `obligacion_id`
 * y `motivo`. Solo responde 200 si el servidor de correo aceptó el envío.
 */
async function enviarNotificacion(req, res) {
  const cuerpo = req.body || {};
  const preparado = await prepararAviso(req, cuerpo);
  if (preparado.error) return res.status(preparado.estado).json(preparado.error);
  const { clienteId, datos, aviso, porObligacion } = preparado;
  const personalizada = cuerpo.personalizada === true;

  let contenido = aviso;
  if (personalizada) {
    contenido = leerPersonalizada(cuerpo);
    if (contenido.error) return res.status(400).json(contenido.error);
    const incluir = cuerpo.incluir_obligaciones === true;
    // La obligación que se iba a listar pudo cumplirse: sin aviso tampoco se envía.
    if (incluir && (cuerpo.tipo !== aviso?.tipo || (porObligacion && !aviso))) return res.status(409).json(ERROR_CAMBIO);
    contenido.detalles = incluir && aviso ? aviso.detalles : [];
  } else {
    if (!aviso) return porObligacion ? res.status(409).json(ERROR_CAMBIO) : res.status(400).json(ERROR_NADA_QUE_AVISAR);
    if (cuerpo.tipo !== aviso.tipo) return res.status(409).json(ERROR_CAMBIO);
  }
  if (!datos.email || !CORREO_VALIDO.test(datos.email)) return res.status(400).json(ERROR_SIN_CORREO);

  const envio = enviarCorreoExterno({
    para: datos.email,
    nombre: datos.nombre,
    asunto: contenido.asunto,
    categoria: 'Cumplimientos',
    texto: contenido.mensaje,
    detalles: contenido.detalles,
  });
  const { enviados, motivo, sinConfirmar } = await esperarEnvio(envio);
  const registro = { clienteId, periodo: cuerpo.periodo, tipo: personalizada ? 'personalizada' : aviso.tipo, ...porObligacion };
  if (sinConfirmar) {
    bitacora.registrar('cumplimiento_notificacion_sin_confirmar', req, registro);
    return res.status(504).json(ERROR_SIN_CONFIRMAR);
  }
  if (enviados !== 1) {
    bitacora.registrar('cumplimiento_notificacion_fallida', req, { ...registro, causa: motivo || 'desconocido' });
    return res.status(502).json(ERROR_ENVIO);
  }
  bitacora.registrar('cumplimiento_notificado', req, registro);
  return res.status(200).json({ enviado: true, correo: datos.email });
}

module.exports = { verNotificacion, enviarNotificacion, limites };
