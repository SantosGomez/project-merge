const ClienteModel = require('../models/ClienteModel');
const { buildError } = require('../utils/errorUtils');
const { parseCounterId } = require('../utils/validationUtils');
const bitacora = require('../utils/bitacoraSeguridad');
const { detalleDeCuenta } = require('../models/PermisoModel');
// Las reglas de los datos del cliente son las del alta de Documentos (ESM; Node lo carga con require()).
const { validarDatosNuevoCliente } = require('../modulos/documentos/rutas/clientes.mjs');

/**
 * Controladores de /clientes: lectura de cartera propia y vínculos sobre el catálogo único.
 */

const ERROR_ID_INVALIDO = buildError(
  'El identificador no es válido',
  'cliente solicitado',
  'Actualiza la lista y elige uno de tus clientes'
);

/**
 * GET /clientes — Clientes de la cuenta que inició sesión.
 * @param {Object} req - Petición Express.
 * @param {Object} res - Respuesta Express.
 */
async function listarMisClientes(req, res) {
  const clientes = await ClienteModel.listarDeUsuario(Number(req.user.id));
  return res.status(200).json({ clientes });
}

const MAX_CLIENTES_POR_VINCULO = 50;
const LIMITE_POR_OMISION = 25;
const LONGITUD_MAX_BUSQUEDA = 150;

const ERROR_LIMITE = buildError('El límite no es válido', 'límite', `Envía un número entero de 1 a ${MAX_CLIENTES_POR_VINCULO}`);
const LIMITE_ELEGIBLES_POR_OMISION = 50;
// El selector de cartera (rebanada 126) pide toda la lista de una vez; un administrador ya pasa de 200 clientes.
const MAX_ELEGIBLES = 1000;
const ERROR_LIMITE_ELEGIBLES = buildError('El límite no es válido', 'límite', `Envía un número entero de 1 a ${MAX_ELEGIBLES}`);
const ERROR_BUSQUEDA = buildError(
  'El texto buscado es demasiado largo',
  'búsqueda',
  `Escribe como máximo ${LONGITUD_MAX_BUSQUEDA} caracteres`
);
const ERROR_LISTA_CLIENTES = buildError(
  'La lista de clientes no es válida',
  'clienteIds',
  `Envía de 1 a ${MAX_CLIENTES_POR_VINCULO} ids de clientes, números enteros y sin repetir`
);
const ERROR_CLIENTES_NO_VALIDOS = buildError(
  'No se vinculó ningún cliente porque alguno no existe o está inactivo',
  'clienteIds',
  'Actualiza la búsqueda y elige solo clientes activos del catálogo'
);
const ERROR_NO_EN_CARTERA = buildError(
  'Ese cliente no está en tu cartera',
  'cliente solicitado',
  'Actualiza tu cartera y elige uno de tus clientes'
);

/**
 * Lee la lista de ids a vincular: de 1 a 50 enteros positivos, sin repetir.
 * @param {*} valor - `clienteIds` del cuerpo.
 * @returns {number[]|null} Los ids, o null si la lista no es válida.
 */
function leerClienteIds(valor) {
  if (!Array.isArray(valor) || valor.length === 0 || valor.length > MAX_CLIENTES_POR_VINCULO) return null;
  const ids = valor.map((id) => (typeof id === 'number' || typeof id === 'string' ? parseCounterId(id) : null));
  if (ids.includes(null) || new Set(ids).size !== ids.length) return null;
  return ids;
}

/**
 * GET /clientes/mi-cartera — Clientes vinculados a la cuenta (activos e inactivos), por nombre.
 * @param {Object} req - Petición Express.
 * @param {Object} res - Respuesta Express.
 */
async function miCartera(req, res) {
  // `?detalle=1` agrega los datos que edita «Modificar mi cartera»; sin él la respuesta no cambia.
  const detalle = req.query.detalle === '1';
  // El auxiliar con «Modificar mi cartera» también ve (para editarlos) los clientes del contador al que apoya.
  let incluirDeMiContador = false;
  if (detalle && req.user.rol === 'auxiliar') {
    const { modulos } = await detalleDeCuenta({ id: req.user.id, rol: req.user.rol });
    const seccion = modulos.find((m) => m.modulo === 'seguimiento')?.secciones.find((s) => s.seccion === 'cartera_clientes');
    incluirDeMiContador = seccion?.nivel === 'edicion';
  }
  const clientes = await ClienteModel.listarCartera(Number(req.user.id), { detalle, incluirDeMiContador });
  return res.status(200).json({ clientes });
}

/**
 * GET /clientes/catalogo?q=&limite=&todos= — Busca clientes activos del catálogo para vincularlos.
 * Con `todos=1` trae todos los activos (sin límite; `limite` se ignora).
 * @param {Object} req - Petición Express.
 * @param {Object} res - Respuesta Express.
 */
async function buscarCatalogo(req, res) {
  const texto = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (texto.length > LONGITUD_MAX_BUSQUEDA) return res.status(400).json(ERROR_BUSQUEDA);

  if (req.query.todos === '1') {
    const todos = await ClienteModel.buscarParaCartera(Number(req.user.id), texto, null);
    return res.status(200).json({ clientes: todos });
  }

  let limite = LIMITE_POR_OMISION;
  if (req.query.limite !== undefined) {
    const pedido = typeof req.query.limite === 'string' ? parseCounterId(req.query.limite) : null;
    if (pedido === null) return res.status(400).json(ERROR_LIMITE);
    limite = Math.min(pedido, MAX_CLIENTES_POR_VINCULO);
  }

  const clientes = await ClienteModel.buscarParaCartera(Number(req.user.id), texto, limite);
  return res.status(200).json({ clientes });
}

/**
 * GET /clientes/elegibles?q=&limite= — Clientes activos que la persona puede elegir para un caso, auditoría o
 * junta (misma regla que `ClienteModel.validarClienteElegible`; la lista del selector de los formularios).
 * @param {Object} req - Petición Express.
 * @param {Object} res - Respuesta Express.
 */
async function listarElegibles(req, res) {
  const texto = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (texto.length > LONGITUD_MAX_BUSQUEDA) return res.status(400).json(ERROR_BUSQUEDA);

  let limite = LIMITE_ELEGIBLES_POR_OMISION;
  if (req.query.limite !== undefined) {
    const pedido = typeof req.query.limite === 'string' ? parseCounterId(req.query.limite) : null;
    if (pedido === null) return res.status(400).json(ERROR_LIMITE_ELEGIBLES);
    if (pedido > MAX_ELEGIBLES) return res.status(400).json(ERROR_LIMITE_ELEGIBLES);
    limite = pedido;
  }

  const clientes = await ClienteModel.listarElegibles(req.user, texto, limite);
  return res.status(200).json({ clientes });
}

const LONGITUD_MAX_NOMBRE = 150;

/**
 * POST /clientes/provisional — Da de alta un cliente escrito a mano mientras el catálogo se completa.
 * @param {Object} req - Petición Express con `{ nombre }`.
 * @param {Object} res - Respuesta Express.
 */
async function crearProvisional(req, res) {
  const crudo = (req.body || {}).nombre;
  const nombre = typeof crudo === 'string' ? crudo.trim().replace(/\s+/g, ' ') : '';
  if (nombre === '' || nombre.length > LONGITUD_MAX_NOMBRE) {
    return res
      .status(400)
      .json(buildError('El nombre del cliente no es válido', 'nombre', `Escríbelo con 1 a ${LONGITUD_MAX_NOMBRE} caracteres`));
  }

  try {
    const cliente = await ClienteModel.crearProvisional(nombre, req.user);
    bitacora.registrar('cliente_provisional_creado', req, { clienteId: cliente.id });
    return res.status(201).json({ cliente });
  } catch (error) {
    if (error.codigo === 'NOMBRE_REPETIDO' || error.codigo === 'CLAVE_REPETIDA') {
      return res
        .status(409)
        .json(
          buildError(
            'Ya existe un cliente con ese nombre',
            'nombre',
            'Búscalo en la lista; si no te aparece, vincúlalo en Mi perfil o pídele a administración que lo asigne'
          )
        );
    }
    throw error;
  }
}

// Nombre del dato (la parte «sobre X» del mensaje) según el campo que rechazó la validación del alta de Documentos.
const NOMBRE_DE_CAMPO = { nombre: 'nombre', clave: 'clave', rfc: 'rfc', email: 'correo', telefono: 'teléfono' };
const CAMPOS_EDITABLES_DE_CARTERA = ['nombre', 'rfc', 'email', 'telefono'];
const CAMPOS_SOLO_DE_ADMINISTRACION = ['clave', 'activo', 'contadores'];

const ERROR_SOLO_CONTADOR_DA_DE_ALTA = buildError(
  'Solo un contador puede dar de alta clientes desde su cartera',
  'alta de clientes',
  'Pide a tu contador o a un administrador que lo dé de alta'
);
const ERROR_DICTAMINADA = buildError('El valor no es válido', 'dictaminada', 'Envía verdadero o falso');
const ERROR_TRANSPORTE = buildError('El valor no es válido', 'transporte', 'Envía verdadero o falso');
const ERROR_ROL_SIN_CARTERA = buildError(
  'Tu cuenta no puede modificar clientes de la cartera',
  'cartera de clientes',
  'Pide a un administrador que revise tus permisos'
);
const ERROR_CLAVE_OBLIGATORIA = buildError(
  'Falta la clave de carpeta del cliente',
  'clave',
  'Escribe una clave de 1 a 4 caracteres sin espacios'
);
const ERROR_SIN_CAMBIOS = buildError(
  'No se envió ningún dato para cambiar',
  'cliente solicitado',
  'Envía al menos el nombre, el RFC, el correo o el teléfono'
);
const ERROR_RFC_REPETIDO = buildError(
  'Ya existe un cliente con ese RFC',
  'rfc',
  'Revisa el RFC; si el cliente ya existe, búscalo y vincúlalo a tu cartera'
);
const ERROR_CLAVE_REPETIDA = buildError(
  'Ya existe un cliente con esa clave',
  'clave',
  'Usa otra clave de carpeta; si el cliente ya existe, búscalo y vincúlalo a tu cartera'
);
const ERROR_NOMBRE_REPETIDO = buildError(
  'Ya existe un cliente con ese nombre',
  'nombre',
  'Usa otro nombre; si el cliente ya existe, búscalo y vincúlalo a tu cartera'
);

/** Error 400 con la regla de datos que rechazó la validación del alta de Documentos. */
function errorDeDato(resultado) {
  return buildError(
    'No se guardó el cliente porque un dato no es válido',
    NOMBRE_DE_CAMPO[resultado.campo] || 'datos del cliente',
    resultado.error
  );
}

/** Responde el rechazo del modelo por RFC, clave o nombre repetidos; cualquier otro error se propaga. */
function responderRepetido(error, res) {
  if (error.codigo === 'RFC_REPETIDO') return res.status(400).json(ERROR_RFC_REPETIDO);
  if (error.codigo === 'CLAVE_REPETIDA') return res.status(400).json(ERROR_CLAVE_REPETIDA);
  if (error.codigo === 'NOMBRE_REPETIDO') return res.status(409).json(ERROR_NOMBRE_REPETIDO);
  throw error;
}

/**
 * POST /clientes/propio — Un contador con el permiso «Modificar mi cartera de clientes» da de alta un cliente
 * completo (con clave) que queda en su cartera (rebanada 100).
 * @param {Object} req - Petición Express con `{ clave, nombre, rfc?, email?, telefono? }`.
 * @param {Object} res - Respuesta Express.
 */
async function crearClientePropio(req, res) {
  if (req.user.rol !== 'contador') return res.status(403).json(ERROR_SOLO_CONTADOR_DA_DE_ALTA);

  const cuerpo = req.body || {};
  if (cuerpo.dictaminada !== undefined && typeof cuerpo.dictaminada !== 'boolean') return res.status(400).json(ERROR_DICTAMINADA);
  if (cuerpo.transporte !== undefined && typeof cuerpo.transporte !== 'boolean') return res.status(400).json(ERROR_TRANSPORTE);
  const validacion = validarDatosNuevoCliente({
    nombre: cuerpo.nombre,
    clave: cuerpo.clave,
    rfc: cuerpo.rfc,
    email: cuerpo.email,
    telefono: cuerpo.telefono,
  });
  if (validacion.error) return res.status(400).json(errorDeDato(validacion));
  const { razonSocial, clave, rfc, email, telefono } = validacion.datos;
  if (clave === null) return res.status(400).json(ERROR_CLAVE_OBLIGATORIA);

  try {
    const cliente = await ClienteModel.crearEnCartera(
      { clave, nombre: razonSocial, rfc, email, telefono, dictaminada: cuerpo.dictaminada, transporte: cuerpo.transporte },
      Number(req.user.id)
    );
    bitacora.registrar('cliente_creado_propio', req, { clienteId: cliente.id });
    return res.status(201).json({ cliente });
  } catch (error) {
    return responderRepetido(error, res);
  }
}

/**
 * PATCH /clientes/propio/:id — Cambia nombre, RFC, correo, teléfono, o si está dictaminada o es de transporte, de un cliente de la cartera alcanzable
 * (contador: la suya; auxiliar: la suya o la de su contador). Clave, estado y contadores son de administración.
 * @param {Object} req - Petición Express.
 * @param {Object} res - Respuesta Express.
 */
async function actualizarClientePropio(req, res) {
  if (!['contador', 'auxiliar'].includes(req.user.rol)) return res.status(403).json(ERROR_ROL_SIN_CARTERA);

  const id = parseCounterId(req.params.id);
  if (id === null) return res.status(400).json(ERROR_ID_INVALIDO);

  const cuerpo = req.body || {};
  const noPermitido = CAMPOS_SOLO_DE_ADMINISTRACION.find((campo) => cuerpo[campo] !== undefined);
  if (noPermitido) {
    return res
      .status(400)
      .json(buildError('No puedes cambiar ese dato', noPermitido, 'Pide a un administrador que cambie la clave, el estado o los contadores'));
  }
  const enviados = CAMPOS_EDITABLES_DE_CARTERA.filter((campo) => cuerpo[campo] !== undefined);
  if (cuerpo.dictaminada !== undefined && typeof cuerpo.dictaminada !== 'boolean') return res.status(400).json(ERROR_DICTAMINADA);
  if (cuerpo.transporte !== undefined && typeof cuerpo.transporte !== 'boolean') return res.status(400).json(ERROR_TRANSPORTE);
  if (enviados.length === 0 && cuerpo.dictaminada === undefined && cuerpo.transporte === undefined) return res.status(400).json(ERROR_SIN_CAMBIOS);

  // La validación pide siempre un nombre: si no se envía, un valor de relleno deja pasar el resto de los datos.
  const validacion = validarDatosNuevoCliente({
    nombre: cuerpo.nombre !== undefined ? cuerpo.nombre : 'relleno',
    rfc: cuerpo.rfc,
    email: cuerpo.email,
    telefono: cuerpo.telefono,
  });
  if (validacion.error) return res.status(400).json(errorDeDato(validacion));

  const cambios = {};
  for (const campo of enviados) cambios[campo] = validacion.datos[campo === 'nombre' ? 'razonSocial' : campo];
  if (cuerpo.dictaminada !== undefined) cambios.dictaminada = cuerpo.dictaminada;
  if (cuerpo.transporte !== undefined) cambios.transporte = cuerpo.transporte;

  try {
    const cliente = await ClienteModel.actualizarDeCartera(id, cambios, req.user);
    if (!cliente) return res.status(404).json(ERROR_NO_EN_CARTERA);
    bitacora.registrar('cliente_editado_propio', req, { clienteId: id, campos: Object.keys(cambios).join(',') });
    return res.status(200).json({ cliente });
  } catch (error) {
    return responderRepetido(error, res);
  }
}

/**
 * POST /clientes/vinculos — Vincula a la cuenta como contador de clientes activos del catálogo.
 * @param {Object} req - Petición Express.
 * @param {Object} res - Respuesta Express.
 */
async function vincularClientes(req, res) {
  const clienteIds = leerClienteIds((req.body || {}).clienteIds);
  if (clienteIds === null) return res.status(400).json(ERROR_LISTA_CLIENTES);

  try {
    const resultado = await ClienteModel.vincularACartera(Number(req.user.id), clienteIds);
    bitacora.registrar('cliente_vinculado', req, { ...resultado, clienteIds: clienteIds.join(',') });
    return res.status(200).json(resultado);
  } catch (error) {
    if (error.codigo === 'CLIENTES_NO_VALIDOS') return res.status(400).json(ERROR_CLIENTES_NO_VALIDOS);
    throw error;
  }
}

/**
 * DELETE /clientes/vinculos/:clienteId — Quita solo el vínculo de la cuenta con el cliente.
 * @param {Object} req - Petición Express.
 * @param {Object} res - Respuesta Express.
 */
async function desvincularCliente(req, res) {
  const clienteId = parseCounterId(req.params.clienteId);
  if (clienteId === null) return res.status(400).json(ERROR_ID_INVALIDO);

  const quitado = await ClienteModel.desvincularDeCartera(Number(req.user.id), clienteId);
  if (!quitado) return res.status(404).json(ERROR_NO_EN_CARTERA);
  bitacora.registrar('cliente_desvinculado', req, { clienteId });
  return res.status(200).json({ desvinculado: true });
}

module.exports = {
  listarMisClientes,
  miCartera,
  buscarCatalogo,
  listarElegibles,
  crearProvisional,
  crearClientePropio,
  actualizarClientePropio,
  vincularClientes,
  desvincularCliente,
};
