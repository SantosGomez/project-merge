const RepseModel = require('../models/RepseModel');
const { consultarPadron, ErrorDePadron } = require('../utils/padronRepse');
const { buildError } = require('../utils/errorUtils');
const bitacora = require('../utils/bitacoraSeguridad');

/** Controladores de /sat/repse (rebanada 189). El permiso de la sección lo exige la ruta. */

const NO_ENCONTRADO = buildError('No se encontró el cliente', 'tu cartera', 'Actualiza la pantalla y elige otro cliente');

/** GET /sat/repse — Clientes de la cartera con su último resultado. */
async function listarRepse(req, res) {
  return res.status(200).json({ clientes: await RepseModel.listar(req.user) });
}

/**
 * Busca el RFC en el padrón y guarda el resultado; si el portal falla, responde el error y devuelve `null`. Al motor, un
 * registro no vigente cuyo RFC no se confirma le llega como resultado (sin guardarlo): no es una caída del portal.
 */
async function consultarYGuardar(req, res, clienteId, rfc, { paraMotor = false } = {}) {
  let resultado;
  try {
    resultado = await consultarPadron(rfc);
  } catch (error) {
    if (!(error instanceof ErrorDePadron)) throw error;
    bitacora.registrarError(error, req);
    if (error.sinConfirmar && paraMotor) return { resultado: 'sin_confirmar' };
    if (error.sinConfirmar) {
      res
        .status(error.estado)
        .json(
          buildError(
            'El padrón encontró un registro no vigente, pero no confirma el RFC',
            'la consulta (se conserva lo último guardado)',
            'Compruébalo en el portal del REPSE por nombre o RFC'
          )
        );
      return null;
    }
    const tarde = error.estado === 504;
    res
      .status(error.estado)
      .json(
        buildError(
          tarde ? 'El padrón del REPSE tardó demasiado' : 'El padrón del REPSE no respondió como se esperaba',
          'la consulta (se conserva lo último guardado)',
          'Inténtalo de nuevo en unos minutos'
        )
      );
    return null;
  }
  await RepseModel.guardarResultado(clienteId, rfc, resultado, req.user?.id ?? null);
  bitacora.registrar('repse_consultado', req, { clienteId, resultado: resultado.resultado });
  return resultado;
}

/** POST /sat/repse/:clienteId/consultar — Busca al cliente en el padrón y guarda el resultado. */
async function consultarRepse(req, res) {
  const clienteId = Number(req.params.clienteId);
  // La cartera se comprueba antes: un cliente ajeno no manda su RFC al portal.
  const cliente = await RepseModel.obtener(clienteId, req.user);
  if (!cliente) return res.status(404).json(NO_ENCONTRADO);
  if (!cliente.consultable) {
    return res
      .status(400)
      .json(buildError('No se puede consultar', 'el RFC del cliente', 'Captura un RFC válido y no genérico en sus datos'));
  }
  const rfc = RepseModel.normalizarRfc(cliente.rfc);
  if (!(await consultarYGuardar(req, res, clienteId, rfc))) return undefined;
  // Pudo salir de la cartera mientras se esperaba al portal.
  const actualizado = await RepseModel.obtener(clienteId, req.user);
  return actualizado ? res.status(200).json({ cliente: actualizado }) : res.status(404).json(NO_ENCONTRADO);
}

const REQUIERE_INVALIDO = buildError('Dato inválido', '«¿Requiere REPSE?»', 'Elige «Sí», «No» o «Por definir»');
const esRequiere = (valor) => valor === true || valor === false || valor === null;

/** PATCH /sat/repse/:clienteId — Cambia «¿Requiere REPSE?». */
async function actualizarRepse(req, res) {
  const requiere = req.body?.requiere;
  if (!esRequiere(requiere)) return res.status(400).json(REQUIERE_INVALIDO);
  const clienteId = Number(req.params.clienteId);
  if (!(await RepseModel.obtener(clienteId, req.user))) return res.status(404).json(NO_ENCONTRADO);
  await RepseModel.guardarRequiere([clienteId], requiere);
  return res.status(200).json({ cliente: await RepseModel.obtener(clienteId, req.user) });
}

/** Tope de clientes por petición: el despacho tiene unos 220. */
const MAXIMO_DE_CLIENTES = 1000;

/** PATCH /sat/repse — Cambia «¿Requiere REPSE?» de varios clientes: a todos o a ninguno. */
async function actualizarVariosRepse(req, res) {
  const { clienteIds, requiere } = req.body ?? {};
  if (!esRequiere(requiere)) return res.status(400).json(REQUIERE_INVALIDO);
  const esListaValida =
    Array.isArray(clienteIds) &&
    clienteIds.length > 0 &&
    clienteIds.length <= MAXIMO_DE_CLIENTES &&
    clienteIds.every((id) => Number.isInteger(id) && id > 0);
  if (!esListaValida) {
    return res.status(400).json(buildError('Lista inválida', 'los clientes elegidos', 'Elige al menos un cliente de la lista'));
  }
  const elegidos = new Set(clienteIds);
  const enCartera = async () => (await RepseModel.listar(req.user)).filter((c) => elegidos.has(c.clienteId));
  if ((await enCartera()).length !== elegidos.size) return res.status(404).json(NO_ENCONTRADO);
  await RepseModel.guardarRequiere([...elegidos], requiere);
  return res.status(200).json({ clientes: await enCartera() });
}

// Rutas de la PC del motor (202b): solo con la clave, sin sesión ni cartera.

/** GET /sat/buzon/repse — Clientes por leer en el portal. */
async function repseParaMotor(req, res) {
  return res.status(200).json(await RepseModel.listarParaMotor());
}

/** POST /sat/buzon/repse/:clienteId/padron — Consulta el padrón antes de entrar al portal. */
async function padronParaMotor(req, res) {
  const clienteId = Number(req.params.clienteId);
  const cliente = (await RepseModel.listarParaMotor()).find((c) => c.clienteId === clienteId);
  if (!cliente) return res.status(404).json(NO_ENCONTRADO);
  const r = await consultarYGuardar(req, res, clienteId, cliente.rfc, { paraMotor: true });
  if (!r) return undefined;
  return res.status(200).json({ resultado: r.resultado, folio: r.folio ?? null, fechaVencimiento: r.fechaVencimiento ?? null });
}

const ERRORES_DE_LECTURA = ['rechazada', 'captcha', 'sin_periodo', 'efirma', 'portal'];
const esTexto = (valor, maximo) => typeof valor === 'string' && valor.length > 0 && valor.length <= maximo;
const esFecha = (valor) => {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const fecha = new Date(`${valor}T00:00:00Z`);
  return !Number.isNaN(fecha.getTime()) && fecha.toISOString().startsWith(valor);
};

/** POST /sat/buzon/repse/:clienteId/resultado — Periodo y folio leídos en el portal, o el motivo de la falla. */
async function resultadoDeLectura(req, res) {
  const { rfc, folio, fechaVencimiento, inicio, fin, error } = req.body ?? {};
  const esFalla = error !== undefined;
  const valido =
    esTexto(rfc, 13) &&
    (esFalla
      ? ERRORES_DE_LECTURA.includes(error)
      : esTexto(folio, 20) &&
        (fechaVencimiento === null || esFecha(fechaVencimiento)) &&
        esFecha(inicio) &&
        esFecha(fin) &&
        inicio < fin);
  if (!valido) {
    return res.status(400).json(buildError('Resultado inválido', 'la lectura del portal del REPSE', 'Revisa el programa del motor'));
  }
  const clienteId = Number(req.params.clienteId) || 0;
  const guardado = esFalla
    ? await RepseModel.guardarFallaDeLectura(clienteId, { rfc, error })
    : await RepseModel.guardarLectura(clienteId, { rfc, folio, fechaVencimiento, inicio, fin });
  if (!guardado) {
    return res
      .status(409)
      .json(buildError('La lectura no coincide con el cliente', 'su RFC, folio o registro en el padrón', 'Vuelve a consultar el padrón'));
  }
  bitacora.registrar('repse_portal_leido', req, { clienteId, resultado: esFalla ? error : 'ok' });
  return res.status(200).json({ ok: true });
}

module.exports = {
  listarRepse,
  consultarRepse,
  actualizarRepse,
  actualizarVariosRepse,
  repseParaMotor,
  padronParaMotor,
  resultadoDeLectura,
};
