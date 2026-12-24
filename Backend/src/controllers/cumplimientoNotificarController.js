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
const ERROR_DESTINATARIOS = buildError('La lista de correos no es válida', 'los destinatarios', 'Elige al menos un correo del cliente');
const ERROR_DESTINATARIO_CAMBIO = buildError(
  'Uno de los correos elegidos ya no es del cliente',
  'los destinatarios',
  'Revisa la lista actualizada y vuelve a enviar el aviso'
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

/** @returns {string|null} El correo principal del cliente, si es válido. */
const correoPrincipal = (datos) => datos.correos.find((c) => c.principal)?.valor ?? null;

/**
 * Correos a los que se envía. Sin `correos` en el cuerpo va solo al principal; con ellos, todos deben ser del cliente.
 * @returns {{ estado: number, error: Object }|{ destinatarios: string[] }}
 */
function leerDestinatarios(pedidos, datos) {
  if (pedidos === undefined) {
    const principal = correoPrincipal(datos);
    return principal ? { destinatarios: [principal] } : { estado: 400, error: ERROR_SIN_CORREO };
  }
  if (!Array.isArray(pedidos) || pedidos.length === 0 || pedidos.some((correo) => typeof correo !== 'string')) {
    return { estado: 400, error: ERROR_DESTINATARIOS };
  }
  const delCliente = new Set(datos.correos.map((c) => c.valor));
  if (pedidos.some((correo) => !delCliente.has(correo))) return { estado: 409, error: ERROR_DESTINATARIO_CAMBIO };
  return { destinatarios: [...new Set(pedidos)] };
}

/**
 * GET /cumplimientos/clientes/:clienteId/notificacion?periodo=AAAA-MM[&obligacion_id&motivo] — Vista previa: a qué correos
 * puede ir, los números de WhatsApp y qué dice el aviso rápido (`aviso` es null si no hay nada que avisar).
 */
async function verNotificacion(req, res) {
  const preparado = await prepararAviso(req, req.query);
  if (preparado.error) return res.status(preparado.estado).json(preparado.error);
  const { datos, aviso } = preparado;
  return res.status(200).json({ correo: correoPrincipal(datos), correos: datos.correos, whatsapps: datos.whatsapps, aviso });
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
 * y `motivo`, y `correos` con los destinatarios elegidos (rebanada 173). A cada uno le llega su propio correo: nadie ve a
 * los demás. Responde 200 si al menos uno salió; `resultados` dice qué pasó con cada correo, también en los errores.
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
  const { destinatarios, estado, error } = leerDestinatarios(cuerpo.correos, datos);
  if (error) return res.status(estado).json(error);

  const envios = await Promise.all(
    destinatarios.map(async (correo) => {
      const envio = enviarCorreoExterno({
        para: correo,
        nombre: datos.nombre,
        asunto: contenido.asunto,
        categoria: 'Cumplimientos',
        texto: contenido.mensaje,
        detalles: contenido.detalles,
      });
      const { enviados, motivo, sinConfirmar } = await esperarEnvio(envio);
      return { correo, estado: sinConfirmar ? 'sin_confirmar' : enviados === 1 ? 'enviado' : 'fallido', causa: motivo };
    })
  );
  const resultados = envios.map(({ correo, estado: resultado }) => ({ correo, estado: resultado }));
  const cuantos = (resultado) => resultados.filter((r) => r.estado === resultado).length;
  const registro = { clienteId, periodo: cuerpo.periodo, tipo: personalizada ? 'personalizada' : aviso.tipo, ...porObligacion };
  // En la bitácora van cantidades, nunca las direcciones.
  if (destinatarios.length > 1) {
    Object.assign(registro, { enviados: cuantos('enviado'), fallidos: cuantos('fallido'), sinConfirmar: cuantos('sin_confirmar') });
  }
  if (cuantos('enviado') === 0 && cuantos('sin_confirmar') > 0) {
    bitacora.registrar('cumplimiento_notificacion_sin_confirmar', req, registro);
    return res.status(504).json({ ...ERROR_SIN_CONFIRMAR, resultados });
  }
  if (cuantos('enviado') === 0) {
    bitacora.registrar('cumplimiento_notificacion_fallida', req, { ...registro, causa: envios[0].causa || 'desconocido' });
    return res.status(502).json({ ...ERROR_ENVIO, resultados });
  }
  bitacora.registrar('cumplimiento_notificado', req, registro);
  return res.status(200).json({ enviado: true, correo: resultados.find((r) => r.estado === 'enviado').correo, resultados });
}

module.exports = { verNotificacion, enviarNotificacion, limites };
