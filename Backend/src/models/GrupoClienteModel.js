const { query, conTransaccion } = require('../config/db');

/**
 * Grupos de clientes: empresas con el mismo dueño o patrón. Un cliente está en un solo grupo
 * (`clientes.grupo_id`) y sigue existiendo por separado en el catálogo.
 */

/** Convierte una fila de `grupos_clientes` y sus clientes en el grupo que entrega la API. */
function aGrupo(fila, clientes) {
  return { id: fila.id, nombre: fila.nombre, activo: Boolean(fila.activo), clientes };
}

/**
 * Todos los grupos con sus clientes: activos primero y cada tramo por nombre.
 * @returns {Promise<Array<{ id: number, nombre: string, activo: boolean, clientes: Array<{ id: number, nombre: string, clave: string|null }> }>>}
 */
async function listar() {
  const grupos = await query('SELECT id, nombre, activo FROM grupos_clientes ORDER BY activo DESC, nombre ASC, id ASC');
  const clientes = await query(
    'SELECT id, nombre, clave, grupo_id FROM clientes WHERE grupo_id IS NOT NULL ORDER BY nombre ASC, id ASC'
  );
  const porGrupo = new Map();
  for (const cliente of clientes) {
    if (!porGrupo.has(cliente.grupo_id)) porGrupo.set(cliente.grupo_id, []);
    porGrupo.get(cliente.grupo_id).push({ id: cliente.id, nombre: cliente.nombre, clave: cliente.clave });
  }
  return grupos.map((grupo) => aGrupo(grupo, porGrupo.get(grupo.id) || []));
}

/**
 * Un grupo con sus clientes.
 * @param {number} id - Id del grupo.
 * @param {Function} [ejecutar] - Consulta dentro de una transacción ajena (opcional).
 * @returns {Promise<Object|null>} null si no existe.
 */
async function buscar(id, ejecutar = query) {
  const filas = await ejecutar('SELECT id, nombre, activo FROM grupos_clientes WHERE id = ?', [id]);
  if (filas.length === 0) return null;
  const clientes = await ejecutar('SELECT id, nombre, clave FROM clientes WHERE grupo_id = ? ORDER BY nombre ASC, id ASC', [
    id,
  ]);
  return aGrupo(filas[0], clientes.map((c) => ({ id: c.id, nombre: c.nombre, clave: c.clave })));
}

/** Traduce el rechazo del nombre único en un error con código NOMBRE_REPETIDO. */
function traducirDuplicado(error) {
  if (error.code === 'ER_DUP_ENTRY') {
    const repetido = new Error('ya existe un grupo con ese nombre');
    repetido.codigo = 'NOMBRE_REPETIDO';
    throw repetido;
  }
  throw error;
}

/**
 * Crea un grupo vacío y activo.
 * @param {string} nombre - Nombre ya validado.
 * @returns {Promise<Object>} El grupo creado.
 * @throws {Error} NOMBRE_REPETIDO.
 */
async function crear(nombre) {
  try {
    const resultado = await query('INSERT INTO grupos_clientes (nombre) VALUES (?)', [nombre]);
    return await buscar(resultado.insertId);
  } catch (error) {
    return traducirDuplicado(error);
  }
}

/**
 * Cambia el nombre y/o el estado de un grupo (solo lo enviado).
 * @param {number} id - Id del grupo.
 * @param {{ nombre?: string, activo?: boolean }} cambios - Ya validados.
 * @returns {Promise<Object|null>} El grupo, o null si no existe.
 * @throws {Error} NOMBRE_REPETIDO.
 */
async function actualizar(id, cambios) {
  const campos = [];
  const valores = [];
  if (cambios.nombre !== undefined) {
    campos.push('nombre = ?');
    valores.push(cambios.nombre);
  }
  if (cambios.activo !== undefined) {
    campos.push('activo = ?');
    valores.push(cambios.activo ? 1 : 0);
  }
  try {
    if (campos.length > 0) await query(`UPDATE grupos_clientes SET ${campos.join(', ')} WHERE id = ?`, [...valores, id]);
  } catch (error) {
    return traducirDuplicado(error);
  }
  return buscar(id);
}

/**
 * Ids de los clientes que no existen o que ya están en OTRO grupo (un cliente solo puede estar en uno).
 * @param {number[]} clienteIds - Ids a revisar.
 * @param {number} grupoId - Grupo que se está editando.
 * @returns {Promise<{ inexistentes: number[], enOtroGrupo: Array<{ id: number, nombre: string, grupo: string }> }>}
 */
async function revisarClientes(clienteIds, grupoId) {
  if (clienteIds.length === 0) return { inexistentes: [], enOtroGrupo: [] };
  const marcas = clienteIds.map(() => '?').join(', ');
  const filas = await query(
    `SELECT c.id, c.nombre, c.grupo_id, g.nombre AS grupo FROM clientes c
     LEFT JOIN grupos_clientes g ON g.id = c.grupo_id WHERE c.id IN (${marcas})`,
    clienteIds
  );
  const existentes = new Set(filas.map((f) => f.id));
  return {
    inexistentes: clienteIds.filter((id) => !existentes.has(id)),
    enOtroGrupo: filas
      .filter((f) => f.grupo_id !== null && f.grupo_id !== grupoId)
      .map((f) => ({ id: f.id, nombre: f.nombre, grupo: f.grupo })),
  };
}

/**
 * Reemplaza la lista completa de clientes del grupo, en una transacción: quita a los que ya no van
 * y agrega a los nuevos. Los clientes no se borran ni se modifican de otra forma.
 * @param {number} grupoId - Id del grupo.
 * @param {number[]} clienteIds - Ids finales, sin repetir (puede ir vacía).
 * @returns {Promise<Object>} El grupo con sus clientes.
 */
async function reemplazarClientes(grupoId, clienteIds) {
  await conTransaccion(async (ejecutar) => {
    await ejecutar('UPDATE clientes SET grupo_id = NULL WHERE grupo_id = ?', [grupoId]);
    if (clienteIds.length > 0) {
      const marcas = clienteIds.map(() => '?').join(', ');
      await ejecutar(`UPDATE clientes SET grupo_id = ? WHERE id IN (${marcas})`, [grupoId, ...clienteIds]);
    }
  });
  return buscar(grupoId);
}

module.exports = { listar, buscar, crear, actualizar, revisarClientes, reemplazarClientes };
