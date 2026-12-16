const { query } = require('../config/db');

/**
 * Proyectos especiales (rebanada 128). Catálogo con responsable y fechas; no se borran, se cierran con el estado
 * `terminado` para conservar después las horas que se registren contra cada proyecto.
 */

const ESTADOS = ['activo', 'en_pausa', 'terminado'];
const ROLES_DE_RESPONSABLE = ['contador', 'auxiliar', 'administrador'];
/** Campos que se pueden dar de alta o editar. */
const COLUMNAS_EDITABLES = ['nombre', 'descripcion', 'cliente_id', 'responsable_id', 'estado', 'fecha_inicio', 'fecha_fin'];

const SELECCION = `
  SELECT p.id,
         p.nombre,
         p.descripcion,
         p.cliente_id,
         c.clave AS cliente_clave,
         c.nombre AS cliente_nombre,
         p.responsable_id,
         u.nombre AS responsable_nombre,
         p.estado,
         DATE_FORMAT(p.fecha_inicio, '%Y-%m-%d') AS fecha_inicio,
         DATE_FORMAT(p.fecha_fin, '%Y-%m-%d') AS fecha_fin,
         p.creado_por,
         DATE_FORMAT(p.creado_en, '%Y-%m-%d %H:%i:%s') AS creado_en
  FROM proyectos p
  INNER JOIN usuarios u ON u.id = p.responsable_id
  LEFT JOIN clientes c ON c.id = p.cliente_id`;

const escaparComodines = (texto) => texto.replace(/[\\%_]/g, '\\$&');

/**
 * @param {{ estado?: string, texto?: string }} filtros - estado exacto y texto contenido en el nombre (ambos opcionales).
 * @returns {Promise<Object[]>} Proyectos, activos primero y luego por nombre.
 */
async function listar({ estado, texto } = {}) {
  const condiciones = [];
  const parametros = [];
  if (estado) {
    condiciones.push('p.estado = ?');
    parametros.push(estado);
  }
  if (texto) {
    condiciones.push('p.nombre LIKE ?');
    parametros.push(`%${escaparComodines(texto)}%`);
  }
  const donde = condiciones.length > 0 ? ` WHERE ${condiciones.join(' AND ')}` : '';
  return query(
    `${SELECCION}${donde} ORDER BY FIELD(p.estado, 'activo', 'en_pausa', 'terminado'), p.nombre ASC, p.id ASC`,
    parametros,
  );
}

/** @returns {Promise<Object|null>} El proyecto con cliente y responsable, o null si no existe. */
async function obtener(id) {
  const [fila] = await query(`${SELECCION} WHERE p.id = ?`, [id]);
  return fila ?? null;
}

/** @returns {Promise<boolean>} true si el cliente existe en el catálogo y está activo. */
async function clienteActivoExiste(clienteId) {
  const [fila] = await query('SELECT 1 AS si FROM clientes WHERE id = ? AND activo = 1', [clienteId]);
  return Boolean(fila);
}

/** @returns {Promise<boolean>} true si la cuenta existe y es contador, auxiliar o administrador. */
async function puedeSerResponsable(usuarioId) {
  const [fila] = await query(`SELECT rol FROM usuarios WHERE id = ?`, [usuarioId]);
  return Boolean(fila) && ROLES_DE_RESPONSABLE.includes(fila.rol);
}

/** @returns {Promise<Array<{id: number, nombre: string, rol: string}>>} Cuentas que pueden ser responsables. */
async function listarResponsables() {
  return query(
    `SELECT id, nombre, rol FROM usuarios WHERE rol IN ('contador', 'auxiliar', 'administrador') ORDER BY nombre ASC, id ASC`,
  );
}

const LIMITE_CLIENTES_OPCIONES = 5000;

/**
 * @param {string} texto - Filtro por clave o razón social (puede ir vacío).
 * @returns {Promise<Array<{id: number, clave: string|null, nombre: string, rfc: string|null}>>} Clientes activos del catálogo.
 */
async function listarClientesActivos(texto) {
  const patron = `%${escaparComodines(texto)}%`;
  return query(
    `SELECT id, clave, nombre, rfc FROM clientes WHERE activo = 1 AND (nombre LIKE ? OR clave LIKE ?)
     ORDER BY nombre ASC, id ASC LIMIT ${LIMITE_CLIENTES_OPCIONES}`,
    [patron, patron],
  );
}

/** @returns {Promise<boolean>} true si otro proyecto (distinto de `exceptoId`) ya usa ese nombre, sin importar mayúsculas. */
async function nombreEnUso(nombre, exceptoId = null) {
  const [fila] = await query('SELECT 1 AS si FROM proyectos WHERE nombre = ? AND id <> ?', [nombre, exceptoId ?? 0]);
  return Boolean(fila);
}

/**
 * @param {Object} valores - todos los campos editables, ya validados.
 * @param {number} creadoPor - id de quien da de alta.
 * @returns {Promise<number>} Id del proyecto.
 */
async function crear(valores, creadoPor) {
  const resultado = await query(
    `INSERT INTO proyectos (nombre, descripcion, cliente_id, responsable_id, estado, fecha_inicio, fecha_fin, creado_por)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      valores.nombre,
      valores.descripcion,
      valores.cliente_id,
      valores.responsable_id,
      valores.estado,
      valores.fecha_inicio,
      valores.fecha_fin,
      creadoPor,
    ],
  );
  return Number(resultado.insertId);
}

/**
 * @param {number} id
 * @param {Object} valores - solo los campos que cambian (de `COLUMNAS_EDITABLES`).
 * @returns {Promise<boolean>} false si el proyecto no existe.
 */
async function actualizar(id, valores) {
  const campos = Object.keys(valores);
  const resultado = await query(
    `UPDATE proyectos SET ${campos.map((campo) => `${campo} = ?`).join(', ')} WHERE id = ?`,
    [...campos.map((campo) => valores[campo]), id],
  );
  return Number(resultado.affectedRows) > 0;
}

module.exports = {
  ESTADOS,
  COLUMNAS_EDITABLES,
  listar,
  obtener,
  clienteActivoExiste,
  puedeSerResponsable,
  listarResponsables,
  listarClientesActivos,
  nombreEnUso,
  crear,
  actualizar,
};
