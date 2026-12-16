const { query, conTransaccion } = require('../config/db');
const { formatLocalDate, nowLocal } = require('../utils/dateUtils');

/**
 * Bloques de tiempo del cronómetro (rebanada 14). Un bloque con `fin` NULL es el cronómetro en marcha;
 * cada usuario tiene a lo más uno. Las horas se guardan en hora local del servidor.
 * Desde la rebanada 129 un bloque es de un renglón (cliente y tipo) o de un proyecto especial (`proyecto_id`,
 * con cliente y tipo en NULL); nunca de ambos (lo impide también una restricción CHECK de la tabla).
 */

const SELECT_BLOQUE = `SELECT r.id, r.cliente_id, r.tipo_id, r.proyecto_id, r.mes, r.inicio, r.fin, r.minutos, r.cobrable, r.manual,
                              c.nombre AS cliente, t.nombre AS tipo, p.nombre AS proyecto_nombre
                         FROM registros_tiempo r
                         LEFT JOIN clientes c ON c.id = r.cliente_id
                         LEFT JOIN tipos_actividad t ON t.id = r.tipo_id
                         LEFT JOIN proyectos p ON p.id = r.proyecto_id`;

/**
 * Convierte una fila en el bloque que entrega la API (con los nombres para el aviso fijo).
 * @param {Object} fila - Fila de `registros_tiempo` con `cliente`, `tipo` y `proyecto_nombre`.
 * @returns {Object}
 */
function aBloque(fila) {
  return {
    id: fila.id,
    cliente_id: fila.cliente_id,
    tipo_id: fila.tipo_id,
    proyecto_id: fila.proyecto_id,
    mes: fila.mes,
    inicio: formatLocalDate(fila.inicio),
    fin: fila.fin ? formatLocalDate(fila.fin) : null,
    minutos: fila.minutos,
    cobrable: Boolean(fila.cobrable),
    manual: Boolean(fila.manual),
    cliente: fila.cliente,
    tipo: fila.tipo,
    proyecto_nombre: fila.proyecto_nombre,
  };
}

/**
 * Minutos entre dos fechas, redondeados y con mínimo 1 (un bloque nunca vale cero).
 * @param {Date} inicio - Inicio del bloque.
 * @param {Date} fin - Fin del bloque.
 * @returns {number}
 */
function minutosEntre(inicio, fin) {
  return Math.max(1, Math.round((fin.getTime() - inicio.getTime()) / 60000));
}

/**
 * Bloquea la fila del usuario: serializa sus operaciones de cronómetro para que dos peticiones
 * simultáneas no dejen dos bloques en marcha.
 * @param {Function} ejecutar - Consulta ligada a la transacción.
 * @param {number} usuarioId - Dueño.
 */
async function bloquearUsuario(ejecutar, usuarioId) {
  await ejecutar('SELECT id FROM usuarios WHERE id = ? FOR UPDATE', [usuarioId]);
}

/**
 * Cierra el bloque en marcha del usuario (si lo hay) dentro de una transacción con el usuario bloqueado.
 * @param {Function} ejecutar - Consulta ligada a la transacción.
 * @param {number} usuarioId - Dueño.
 * @param {Date} ahora - Hora de cierre.
 * @returns {Promise<Object|null>} El bloque ya terminado, o null si no había cronómetro en marcha.
 */
async function cerrarActivo(ejecutar, usuarioId, ahora) {
  const filas = await ejecutar(`${SELECT_BLOQUE} WHERE r.usuario_id = ? AND r.fin IS NULL`, [usuarioId]);
  if (filas.length === 0) return null;
  const minutos = minutosEntre(filas[0].inicio, ahora);
  await ejecutar('UPDATE registros_tiempo SET fin = ?, minutos = ? WHERE id = ?', [
    formatLocalDate(ahora),
    minutos,
    filas[0].id,
  ]);
  return aBloque({ ...filas[0], fin: ahora, minutos });
}

/**
 * Bloque en marcha del usuario, o null.
 * @param {number} usuarioId - Dueño.
 * @returns {Promise<Object|null>}
 */
async function buscarActivo(usuarioId) {
  const filas = await query(`${SELECT_BLOQUE} WHERE r.usuario_id = ? AND r.fin IS NULL`, [usuarioId]);
  return filas.length > 0 ? aBloque(filas[0]) : null;
}

/**
 * Inicia un cronómetro y detiene el que estuviera en marcha, todo en una transacción.
 * @param {number} usuarioId - Dueño.
 * @param {{ cliente_id?: number, tipo_id?: number, proyecto_id?: number, mes: string, cobrable: boolean }} datos -
 *   Ya validados: o cliente y tipo, o solo el proyecto.
 * @returns {Promise<{ activo: Object, detenido: Object|null }>}
 */
async function iniciar(usuarioId, { cliente_id: clienteId, tipo_id: tipoId, proyecto_id: proyectoId, mes, cobrable }) {
  return conTransaccion(async (ejecutar) => {
    await bloquearUsuario(ejecutar, usuarioId);
    const ahora = nowLocal();
    const detenido = await cerrarActivo(ejecutar, usuarioId, ahora);
    const resultado = await ejecutar(
      `INSERT INTO registros_tiempo (usuario_id, cliente_id, tipo_id, proyecto_id, mes, inicio, cobrable, manual)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0)`,
      [usuarioId, clienteId ?? null, tipoId ?? null, proyectoId ?? null, mes, formatLocalDate(ahora), cobrable ? 1 : 0]
    );
    const filas = await ejecutar(`${SELECT_BLOQUE} WHERE r.id = ?`, [resultado.insertId]);
    return { activo: aBloque(filas[0]), detenido };
  });
}

/**
 * Detiene el cronómetro en marcha del usuario y guarda su bloque.
 * @param {number} usuarioId - Dueño.
 * @returns {Promise<Object|null>} El bloque terminado, o null si no había nada en marcha.
 */
async function detener(usuarioId) {
  return conTransaccion(async (ejecutar) => {
    await bloquearUsuario(ejecutar, usuarioId);
    return cerrarActivo(ejecutar, usuarioId, nowLocal());
  });
}

/**
 * Bloques terminados de un renglón en un mes, del que terminó primero al que terminó último.
 * @param {number} usuarioId - Dueño.
 * @param {{ cliente_id: number, tipo_id: number, mes: string }} renglon - Renglón ya validado.
 * @returns {Promise<Array<Object>>}
 */
async function listarDeRenglon(usuarioId, { cliente_id: clienteId, tipo_id: tipoId, mes }) {
  const filas = await query(
    `${SELECT_BLOQUE}
      WHERE r.usuario_id = ? AND r.cliente_id = ? AND r.tipo_id = ? AND r.mes = ? AND r.fin IS NOT NULL
      ORDER BY r.fin ASC, r.id ASC`,
    [usuarioId, clienteId, tipoId, mes]
  );
  return filas.map(aBloque);
}

/**
 * Bloques terminados propios de un proyecto en un mes, del que terminó primero al que terminó último.
 * @param {number} usuarioId - Dueño.
 * @param {{ proyecto_id: number, mes: string }} proyecto - Ya validado.
 * @returns {Promise<Array<Object>>}
 */
async function listarDeProyecto(usuarioId, { proyecto_id: proyectoId, mes }) {
  const filas = await query(
    `${SELECT_BLOQUE}
      WHERE r.usuario_id = ? AND r.proyecto_id = ? AND r.mes = ? AND r.fin IS NOT NULL
      ORDER BY r.fin ASC, r.id ASC`,
    [usuarioId, proyectoId, mes]
  );
  return filas.map(aBloque);
}

/**
 * Datos mínimos de un proyecto para validar que se le pueda registrar tiempo.
 * @param {number} id - Id del proyecto.
 * @returns {Promise<{ id: number, nombre: string, estado: string }|null>}
 */
async function buscarProyecto(id) {
  const filas = await query('SELECT id, nombre, estado FROM proyectos WHERE id = ?', [id]);
  return filas[0] ?? null;
}

/**
 * Proyectos activos con los minutos propios del mes (solo bloques terminados), por nombre.
 * Cualquier contador o auxiliar los ve: no depende de la sección «proyectos».
 * @param {number} usuarioId - Dueño de los minutos.
 * @param {string} mes - AAAA-MM.
 * @returns {Promise<Array<{ id: number, nombre: string, cliente_nombre: string|null, minutos: number }>>}
 */
async function listarProyectosActivos(usuarioId, mes) {
  const filas = await query(
    `SELECT p.id, p.nombre, c.nombre AS cliente_nombre, COALESCE(SUM(r.minutos), 0) AS minutos
       FROM proyectos p
       LEFT JOIN clientes c ON c.id = p.cliente_id
       LEFT JOIN registros_tiempo r
              ON r.proyecto_id = p.id AND r.usuario_id = ? AND r.mes = ? AND r.fin IS NOT NULL
      WHERE p.estado = 'activo'
      GROUP BY p.id, p.nombre, c.nombre
      ORDER BY p.nombre ASC, p.id ASC`,
    [usuarioId, mes]
  );
  return filas.map((fila) => ({
    id: fila.id,
    nombre: fila.nombre,
    cliente_nombre: fila.cliente_nombre,
    minutos: Number(fila.minutos),
  }));
}

/**
 * Agrega un bloque de tiempo escrito a mano: termina ahora y empieza `minutos` antes.
 * @param {number} usuarioId - Dueño.
 * @param {{ cliente_id?: number, tipo_id?: number, proyecto_id?: number, mes: string, minutos: number, cobrable: boolean }} datos -
 *   Ya validados: o cliente y tipo, o solo el proyecto.
 * @returns {Promise<Object>} El bloque creado.
 */
async function crearManual(usuarioId, { cliente_id: clienteId, tipo_id: tipoId, proyecto_id: proyectoId, mes, minutos, cobrable }) {
  const fin = nowLocal();
  const inicio = new Date(fin.getTime() - minutos * 60000);
  const resultado = await query(
    `INSERT INTO registros_tiempo (usuario_id, cliente_id, tipo_id, proyecto_id, mes, inicio, fin, minutos, cobrable, manual)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
    [
      usuarioId,
      clienteId ?? null,
      tipoId ?? null,
      proyectoId ?? null,
      mes,
      formatLocalDate(inicio),
      formatLocalDate(fin),
      minutos,
      cobrable ? 1 : 0,
    ]
  );
  const filas = await query(`${SELECT_BLOQUE} WHERE r.id = ?`, [resultado.insertId]);
  return aBloque(filas[0]);
}

/**
 * Borra un bloque que sea del usuario.
 * @param {number} id - Id del bloque.
 * @param {number} usuarioId - Dueño.
 * @returns {Promise<boolean>} true si existía y era suyo.
 */
async function borrar(id, usuarioId) {
  const resultado = await query('DELETE FROM registros_tiempo WHERE id = ? AND usuario_id = ?', [id, usuarioId]);
  return resultado.affectedRows > 0;
}

module.exports = {
  buscarActivo,
  iniciar,
  detener,
  listarDeRenglon,
  listarDeProyecto,
  buscarProyecto,
  listarProyectosActivos,
  crearManual,
  borrar,
};
