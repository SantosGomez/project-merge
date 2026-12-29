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

/** PATCH /sat/repse/:clienteId — Cambia «¿Requiere REPSE?». */
async function actualizarRepse(req, res) {
  const requiere = req.body?.requiere;
  if (requiere !== true && requiere !== false && requiere !== null) {
    return res.status(400).json(buildError('Dato inválido', '«¿Requiere REPSE?»', 'Elige «Sí», «No» o «Por definir»'));
  }
  const clienteId = Number(req.params.clienteId);
  if (!(await RepseModel.obtener(clienteId, req.user))) return res.status(404).json(NO_ENCONTRADO);
  await RepseModel.guardarRequiere(clienteId, requiere);
  return res.status(200).json({ cliente: await RepseModel.obtener(clienteId, req.user) });
}

module.exports = { listarRepse, consultarRepse, actualizarRepse };
