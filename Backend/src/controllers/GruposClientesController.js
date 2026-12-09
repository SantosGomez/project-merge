const GrupoClienteModel = require('../models/GrupoClienteModel');
const { buildError } = require('../utils/errorUtils');
const { parseCounterId } = require('../utils/validationUtils');
const bitacora = require('../utils/bitacoraSeguridad');

/**
 * Controladores de /ajustes/grupos: grupos de clientes del catálogo (empresas con el mismo dueño o patrón).
 */

const LARGO_MAXIMO_NOMBRE = 150;

const ERROR_ID_INVALIDO = buildError(
  'El identificador no es válido',
  'grupo solicitado',
  'Actualiza la lista y elige un grupo de ella'
);
const ERROR_NO_ENCONTRADO = buildError(
  'No se encontró el grupo',
  'grupo solicitado',
  'Actualiza la lista y elige un grupo que exista'
);
const ERROR_NOMBRE = buildError(
  'El nombre del grupo no es válido',
  'nombre',
  `Escribe un nombre de 1 a ${LARGO_MAXIMO_NOMBRE} caracteres`
);
const ERROR_NOMBRE_REPETIDO = buildError(
  'Ya existe un grupo con ese nombre',
  'nombre',
  'Usa otro nombre o edita el grupo que ya existe con ese nombre'
);
const ERROR_ACTIVO = buildError('El valor no es válido', 'activo', 'Envía verdadero o falso');
const ERROR_SIN_CAMBIOS = buildError(
  'No se envió ningún dato para cambiar',
  'grupo solicitado',
  'Envía el nombre o si el grupo está activo'
);
const ERROR_LISTA_CLIENTES = buildError(
  'La lista de clientes no es válida',
  'clientes',
  'Envía una lista de ids de clientes, sin repetir (puede ir vacía)'
);
const ERROR_ACTIVO_SOLO_ADMIN = buildError(
  'No tienes permiso para activar o desactivar grupos',
  'activo',
  'Pide a un administrador que cambie el estado del grupo'
);

/** Nombre sin espacios sobrantes, o null si no es texto de 1 a 150 caracteres. */
function leerNombre(valor) {
  if (typeof valor !== 'string') return null;
  const nombre = valor.trim().replace(/\s+/g, ' ');
  return nombre.length >= 1 && nombre.length <= LARGO_MAXIMO_NOMBRE ? nombre : null;
}

/** GET /ajustes/grupos — Todos los grupos con sus clientes. */
async function listarGrupos(req, res) {
  return res.status(200).json({ grupos: await GrupoClienteModel.listar() });
}

/** POST /ajustes/grupos — Crea un grupo vacío. */
async function crearGrupo(req, res) {
  const nombre = leerNombre((req.body || {}).nombre);
  if (nombre === null) return res.status(400).json(ERROR_NOMBRE);
  try {
    const grupo = await GrupoClienteModel.crear(nombre);
    bitacora.registrar('grupo_clientes_creado', req, { grupoId: grupo.id });
    return res.status(201).json({ grupo });
  } catch (error) {
    if (error.codigo === 'NOMBRE_REPETIDO') return res.status(409).json(ERROR_NOMBRE_REPETIDO);
    throw error;
  }
}

/**
 * PATCH /ajustes/grupos/:id — Cambia el nombre o el estado (el estado solo administrador y
 * usuarios_de_sistema, como en los clientes).
 */
async function actualizarGrupo(req, res) {
  const id = parseCounterId(req.params.id);
  if (id === null) return res.status(400).json(ERROR_ID_INVALIDO);

  const cuerpo = req.body || {};
  if (cuerpo.activo !== undefined && !['administrador', 'usuarios_de_sistema'].includes(req.user.rol)) {
    return res.status(403).json(ERROR_ACTIVO_SOLO_ADMIN);
  }
  if (cuerpo.activo !== undefined && typeof cuerpo.activo !== 'boolean') return res.status(400).json(ERROR_ACTIVO);
  if (cuerpo.nombre === undefined && cuerpo.activo === undefined) return res.status(400).json(ERROR_SIN_CAMBIOS);

  const cambios = {};
  if (cuerpo.nombre !== undefined) {
    const nombre = leerNombre(cuerpo.nombre);
    if (nombre === null) return res.status(400).json(ERROR_NOMBRE);
    cambios.nombre = nombre;
  }
  if (cuerpo.activo !== undefined) cambios.activo = cuerpo.activo;

  if (!(await GrupoClienteModel.buscar(id))) return res.status(404).json(ERROR_NO_ENCONTRADO);
  try {
    const grupo = await GrupoClienteModel.actualizar(id, cambios);
    bitacora.registrar('grupo_clientes_editado', req, { grupoId: id, campos: Object.keys(cambios).join(',') });
    return res.status(200).json({ grupo });
  } catch (error) {
    if (error.codigo === 'NOMBRE_REPETIDO') return res.status(409).json(ERROR_NOMBRE_REPETIDO);
    throw error;
  }
}

/**
 * PUT /ajustes/grupos/:id/clientes — Reemplaza la lista completa de clientes del grupo. Un cliente
 * solo puede estar en un grupo: si ya está en otro, 409 con la lista de quiénes son y de qué grupo.
 */
async function reemplazarClientesDelGrupo(req, res) {
  const id = parseCounterId(req.params.id);
  if (id === null) return res.status(400).json(ERROR_ID_INVALIDO);

  const lista = (req.body || {}).clientes;
  if (!Array.isArray(lista)) return res.status(400).json(ERROR_LISTA_CLIENTES);
  const ids = lista.map(parseCounterId);
  if (ids.includes(null) || new Set(ids).size !== ids.length) return res.status(400).json(ERROR_LISTA_CLIENTES);

  if (!(await GrupoClienteModel.buscar(id))) return res.status(404).json(ERROR_NO_ENCONTRADO);

  const { inexistentes, enOtroGrupo } = await GrupoClienteModel.revisarClientes(ids, id);
  if (inexistentes.length > 0) {
    return res.status(400).json(
      buildError('Hay clientes que no existen', 'clientes', 'Actualiza la lista y elige solo clientes del catálogo')
    );
  }
  if (enOtroGrupo.length > 0) {
    const detalle = enOtroGrupo.map((c) => `${c.nombre} (grupo ${c.grupo})`).join(', ');
    return res.status(409).json({
      ...buildError(
        'Hay clientes que ya están en otro grupo',
        'clientes',
        `Quítalos primero de su grupo: ${detalle}`
      ),
      clientes: enOtroGrupo,
    });
  }

  const grupo = await GrupoClienteModel.reemplazarClientes(id, ids);
  bitacora.registrar('grupo_clientes_miembros', req, { grupoId: id, cantidad: ids.length });
  return res.status(200).json({ grupo });
}

module.exports = { listarGrupos, crearGrupo, actualizarGrupo, reemplazarClientesDelGrupo };
