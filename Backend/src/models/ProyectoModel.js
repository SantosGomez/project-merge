const { query, conTransaccion } = require('../config/db');
const { detalleDeCuenta } = require('./PermisoModel');
const { formatLocalDate, nowLocal } = require('../utils/dateUtils');

/**
 * Proyectos especiales (rebanada 128). Catálogo con responsable y fechas; no se borran, se cierran con el estado
 * `terminado` para conservar después las horas que se registren contra cada proyecto.
 */

/** Estados que gerencia puede dar de alta y cambiar con POST y PATCH. */
const ESTADOS_ASIGNABLES = ['activo', 'en_pausa', 'terminado'];
/** Todos los estados: `propuesto` y `rechazado` (rebanada 131) solo los fijan proponer y rechazar. */
const ESTADOS = [...ESTADOS_ASIGNABLES, 'propuesto', 'rechazado'];
/** Propuestas en revisión que una persona puede tener a la vez. */
const MAX_PROPUESTAS_EN_REVISION = 10;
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
         DATE_FORMAT(p.creado_en, '%Y-%m-%d %H:%i:%s') AS creado_en,
         p.propuesto_por,
         up.nombre AS propuesto_por_nombre,
         p.resuelto_por,
         DATE_FORMAT(p.resuelto_en, '%Y-%m-%d %H:%i:%s') AS resuelto_en,
         p.motivo_rechazo
  FROM proyectos p
  INNER JOIN usuarios u ON u.id = p.responsable_id
  LEFT JOIN usuarios up ON up.id = p.propuesto_por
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
    `${SELECCION}${donde} ORDER BY FIELD(p.estado, 'propuesto', 'activo', 'en_pausa', 'terminado', 'rechazado'), p.nombre ASC, p.id ASC`,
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

/**
 * Da de alta una propuesta de proyecto: queda `propuesto`, a nombre de quien propone (que también es el responsable),
 * y solo si esa persona tiene menos de `MAX_PROPUESTAS_EN_REVISION` en revisión. Cuenta e inserta en una transacción
 * que primero bloquea la fila de la persona, para que dos propuestas a la vez no rebasen el tope ni se interbloqueen.
 * @param {{ nombre: string, descripcion: string|null, cliente_id: number|null, fecha_inicio: string }} valores - ya validados.
 * @param {number} usuarioId - quien propone.
 * @returns {Promise<number|null>} Id del proyecto, o null si ya tiene el máximo en revisión.
 */
async function crearPropuesta(valores, usuarioId) {
  return conTransaccion(async (ejecutar) => {
    // Bloquea la fila de quien propone: sus propuestas simultáneas se turnan (sin interbloqueo) y el tope se respeta.
    await ejecutar('SELECT id FROM usuarios WHERE id = ? FOR UPDATE', [usuarioId]);
    const [{ total }] = await ejecutar(
      "SELECT COUNT(*) AS total FROM proyectos WHERE propuesto_por = ? AND estado = 'propuesto'",
      [usuarioId],
    );
    if (Number(total) >= MAX_PROPUESTAS_EN_REVISION) return null;
    const resultado = await ejecutar(
      `INSERT INTO proyectos (nombre, descripcion, cliente_id, responsable_id, estado, fecha_inicio, creado_por, propuesto_por)
       VALUES (?, ?, ?, ?, 'propuesto', ?, ?, ?)`,
      [valores.nombre, valores.descripcion, valores.cliente_id, usuarioId, valores.fecha_inicio, usuarioId, usuarioId],
    );
    return Number(resultado.insertId);
  });
}

/**
 * Propuestas de una persona (de cualquier estado: en revisión, ya activas, terminadas o rechazadas), de la más
 * reciente a la más antigua. Solo datos propios de la propuesta: nunca de otras personas ni de otros proyectos.
 * @param {number} usuarioId - quien propuso.
 * @returns {Promise<Object[]>}
 */
async function listarPropuestasDe(usuarioId) {
  return query(
    `SELECT p.id,
            p.nombre,
            p.descripcion,
            c.nombre AS cliente_nombre,
            p.estado,
            DATE_FORMAT(p.fecha_inicio, '%Y-%m-%d') AS fecha_inicio,
            DATE_FORMAT(p.creado_en, '%Y-%m-%d %H:%i:%s') AS creado_en,
            DATE_FORMAT(p.resuelto_en, '%Y-%m-%d %H:%i:%s') AS resuelto_en,
            p.motivo_rechazo
       FROM proyectos p
       LEFT JOIN clientes c ON c.id = p.cliente_id
      WHERE p.propuesto_por = ?
      ORDER BY p.creado_en DESC, p.id DESC`,
    [usuarioId]
  );
}

/**
 * Resuelve una propuesta con un UPDATE condicional (`estado = 'propuesto'`): si dos gerentes la resuelven a la vez,
 * solo uno la cambia y el otro recibe false.
 * @param {number} id - Proyecto.
 * @param {'activo'|'rechazado'} estado - Resultado: aprobar o rechazar.
 * @param {number} usuarioId - Quien resuelve.
 * @param {string|null} motivo - Motivo del rechazo (null al aprobar o sin motivo).
 * @returns {Promise<boolean>} true si esta llamada la resolvió; false si no existe o ya no estaba en revisión.
 */
async function resolverPropuesta(id, estado, usuarioId, motivo) {
  const resultado = await query(
    `UPDATE proyectos SET estado = ?, resuelto_por = ?, resuelto_en = ?, motivo_rechazo = ?
      WHERE id = ? AND estado = 'propuesto'`,
    [estado, usuarioId, formatLocalDate(nowLocal()), motivo, id]
  );
  return Number(resultado.affectedRows) > 0;
}

/**
 * Cuentas con nivel `edicion` en la sección `proyectos` (las que reciben el aviso de una propuesta): el administrador
 * por su rol y quien tenga la excepción. Se calcula con los permisos reales (`detalleDeCuenta`), no con el rol.
 * @returns {Promise<Array<{id: number, nombre: string}>>}
 */
async function listarGerentes() {
  const candidatas = await query(
    `SELECT id, nombre, rol FROM usuarios WHERE rol IN ('administrador', 'administrativo', 'contador') ORDER BY id ASC`
  );
  const gerentes = [];
  for (const cuenta of candidatas) {
    const { modulos } = await detalleDeCuenta({ id: cuenta.id, rol: cuenta.rol });
    const seguimiento = modulos.find((m) => m.modulo === 'seguimiento');
    const seccion = seguimiento && seguimiento.secciones.find((s) => s.seccion === 'proyectos');
    if (seccion && seccion.nivel === 'edicion') gerentes.push({ id: cuenta.id, nombre: cuenta.nombre });
  }
  return gerentes;
}

module.exports = {
  ESTADOS,
  ESTADOS_ASIGNABLES,
  MAX_PROPUESTAS_EN_REVISION,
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
  crearPropuesta,
  listarPropuestasDe,
  resolverPropuesta,
  listarGerentes,
};
