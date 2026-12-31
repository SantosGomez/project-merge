const crypto = require('node:crypto');
const SatOrdenModel = require('../models/SatOrdenModel');
const PortalesModel = require('../models/PortalesModel');
const { buildError } = require('../utils/errorUtils');
const bitacora = require('../utils/bitacoraSeguridad');

/**
 * Orden de descarga del SAT (rebanada 174): donde el servidor no tiene motor, un botón o el registro de una e.firma
 * dejan una orden que la PC del motor recoge. Estados: pendiente → en_curso → terminada, o error.
 */

const SOBRE_ORDEN = 'la orden de descarga';
const MINUTOS_SIN_RESPUESTA = 60;
const BYTES_MAX_MENSAJE = 500;

const ahora = () => new Date().toISOString();

/** Una `en_curso` de más de 60 minutos se informa como `sin_respuesta` (se calcula, no se guarda). */
function estadoDe(orden) {
  const caducada = orden.estado === 'en_curso' && Date.now() - Date.parse(orden.iniciada_en) > MINUTOS_SIN_RESPUESTA * 60000;
  return caducada ? 'sin_respuesta' : orden.estado;
}

/** Sin `id` ni `usuario_id`. */
const publica = (orden) => ({
  estado: estadoDe(orden),
  origen: orden.origen,
  pedida_en: orden.pedida_en,
  iniciada_en: orden.iniciada_en,
  terminada_en: orden.terminada_en,
  mensaje: orden.mensaje,
});

const nuevaOrden = (origen, usuarioId) => ({
  id: crypto.randomUUID(),
  estado: 'pendiente',
  origen,
  usuario_id: usuarioId,
  pedida_en: ahora(),
  iniciada_en: null,
  terminada_en: null,
  mensaje: '',
});

/** POST /sat/descarga/orden — alguien con «monitoreo» edición pide la descarga. */
async function crearOrden(req, res) {
  const creada = await SatOrdenModel.cambiar((actual) =>
    actual && ['pendiente', 'en_curso'].includes(estadoDe(actual)) ? null : nuevaOrden('manual', Number(req.user.id))
  );
  if (!creada) {
    return res.status(409).json(buildError('Ya hay una descarga en espera o en curso', SOBRE_ORDEN, 'Espera a que termine'));
  }
  bitacora.registrar('sat_descarga_ordenada', req, {});
  return res.status(201).json({ orden: publica(creada) });
}

/** GET /sat/descarga/orden — en qué va la última orden. */
async function obtenerOrden(req, res) {
  const orden = await SatOrdenModel.leer();
  return res.json({ orden: orden && publica(orden) });
}

/** GET /sat/buzon/orden — la PC del motor pregunta si hay una orden por lanzar (clave del programa). */
async function ordenParaMotor(req, res) {
  const orden = await SatOrdenModel.leer();
  return res.json({ orden: orden?.estado === 'pendiente' ? { id: orden.id } : null });
}

/** POST /sat/buzon/orden/resultado — la PC del motor avisa que la lanza, o que no pudo (clave del programa). */
async function resultadoOrden(req, res) {
  const { id, ok, mensaje } = req.body || {};
  if (typeof id !== 'string' || !id || typeof ok !== 'boolean' || typeof mensaje !== 'string' || mensaje.length > BYTES_MAX_MENSAJE) {
    return res
      .status(400)
      .json(buildError('El resultado no es válido', SOBRE_ORDEN, `Envía id, ok (verdadero o falso) y un mensaje de hasta ${BYTES_MAX_MENSAJE} caracteres`));
  }
  const cambiada = await SatOrdenModel.cambiar((actual) => {
    // La PC reporta antes de lanzar; si luego no pudo, la misma orden pasa de en curso a error.
    const admitidos = ok ? ['pendiente'] : ['pendiente', 'en_curso'];
    if (!actual || actual.id !== id || !admitidos.includes(actual.estado)) return null;
    return ok
      ? { ...actual, estado: 'en_curso', iniciada_en: ahora(), mensaje }
      : { ...actual, estado: 'error', terminada_en: ahora(), mensaje };
  });
  if (!cambiada) {
    return res.status(409).json(buildError('Esa orden ya no está pendiente', SOBRE_ORDEN, 'No hace falta reportarla de nuevo'));
  }
  bitacora.registrar('sat_descarga_recogida', req, { ok });
  return res.json({ mensaje: 'Resultado guardado' });
}

/**
 * Tras registrar una e.firma. Una `en_curso` se reemplaza: la corrida pudo leer los clientes antes del registro.
 * Con la descarga del cliente en «No» (rebanada 208) no pide nada. Nunca hace fallar a quien la llama.
 */
async function pedirPorEfirma({ usuario_id: usuarioId, rfc }, req) {
  try {
    if ((await PortalesModel.rfcsSinDescargaSat()).includes(rfc)) return;
    await SatOrdenModel.cambiar((actual) => (actual?.estado === 'pendiente' ? null : nuevaOrden('efirma', usuarioId)));
  } catch (error) {
    bitacora.registrarError(error, req);
  }
}

/** Al llegar los resultados de la PC del motor. Una `pendiente` no se toca. Nunca hace fallar el envío. */
async function terminarOrden(req) {
  try {
    await SatOrdenModel.cambiar((actual) =>
      actual?.estado === 'en_curso' ? { ...actual, estado: 'terminada', terminada_en: ahora() } : null
    );
  } catch (error) {
    bitacora.registrarError(error, req);
  }
}

module.exports = { crearOrden, obtenerOrden, ordenParaMotor, resultadoOrden, pedirPorEfirma, terminarOrden };
