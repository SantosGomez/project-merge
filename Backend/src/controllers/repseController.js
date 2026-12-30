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
  let resultado;
  try {
    resultado = await consultarPadron(rfc);
  } catch (error) {
    if (!(error instanceof ErrorDePadron)) throw error;
    bitacora.registrarError(error, req);
    if (error.sinConfirmar) {
      return res
        .status(error.estado)
        .json(
          buildError(
            'El padrón encontró un registro no vigente, pero no confirma el RFC',
            'la consulta (se conserva lo último guardado)',
            'Compruébalo en el portal del REPSE por nombre o RFC'
          )
        );
    }
    const tarde = error.estado === 504;
    return res
      .status(error.estado)
      .json(
        buildError(
          tarde ? 'El padrón del REPSE tardó demasiado' : 'El padrón del REPSE no respondió como se esperaba',
          'la consulta (se conserva lo último guardado)',
          'Inténtalo de nuevo en unos minutos'
        )
      );
  }
  await RepseModel.guardarResultado(clienteId, rfc, resultado, req.user.id);
  bitacora.registrar('repse_consultado', req, { clienteId, resultado: resultado.resultado });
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

module.exports = { listarRepse, consultarRepse, actualizarRepse, actualizarVariosRepse };
