const { query, conTransaccion } = require('../config/db');

/** Solicitudes de permiso de Recursos Humanos (rebanada 140). */

// Fechas y horas como las usa la API: DATE → AAAA-MM-DD, TIME → HH:MM, DATETIME en hora local.
const COLUMNAS = `
  s.id, s.usuario_id, s.tipo,
  DATE_FORMAT(s.fecha_inicio, '%Y-%m-%d') AS fecha_inicio,
  DATE_FORMAT(s.fecha_fin, '%Y-%m-%d') AS fecha_fin,
  TIME_FORMAT(s.hora_inicio, '%H:%i') AS hora_inicio,
  TIME_FORMAT(s.hora_fin, '%H:%i') AS hora_fin,
  s.motivo, s.estado, s.resuelto_por,
  DATE_FORMAT(s.resuelto_en, '%Y-%m-%d %H:%i:%s') AS resuelto_en,
  s.motivo_rechazo,
  DATE_FORMAT(s.creado_en, '%Y-%m-%d %H:%i:%s') AS creado_en`;

/**
 * @param {number} id - Solicitud.
 * @param {Function} [ejecutar] - `query` o el ejecutor de una transacción.
 * @returns {Promise<Object|null>} La solicitud con el nombre de quien la pidió y de quien la resolvió.
 */
async function buscarPorId(id, ejecutar = query) {
  const [fila] = await ejecutar(
    `SELECT ${COLUMNAS}, u.nombre AS nombre_solicitante, r.nombre AS nombre_resuelto_por
       FROM rh_solicitudes s
       JOIN usuarios u ON u.id = s.usuario_id
       LEFT JOIN usuarios r ON r.id = s.resuelto_por
      WHERE s.id = ?`,
    [id]
  );
  return fila ?? null;
}

/** Solicitudes de una persona, de la más reciente a la más antigua. */
async function listarDeUsuario(usuarioId) {
  return query(`SELECT ${COLUMNAS} FROM rh_solicitudes s WHERE s.usuario_id = ? ORDER BY s.id DESC`, [usuarioId]);
}

/**
 * Solicitudes de todos para Recursos Humanos.
 * @param {'pendiente'|'historial'} vista - `pendiente`: las más antiguas primero; `historial`: aprobadas, rechazadas y canceladas, las más recientes primero.
 */
async function listarParaAprobar(vista) {
  const pendientes = vista === 'pendiente';
  return query(
    `SELECT ${COLUMNAS}, u.nombre AS nombre_solicitante, r.nombre AS nombre_resuelto_por
       FROM rh_solicitudes s
       JOIN usuarios u ON u.id = s.usuario_id
       LEFT JOIN usuarios r ON r.id = s.resuelto_por
      WHERE s.estado ${pendientes ? "= 'pendiente'" : "<> 'pendiente'"}
      ORDER BY s.id ${pendientes ? 'ASC' : 'DESC'}`
  );
}

/**
 * Guarda una solicitud si no se traslapa con otra pendiente o aprobada de la misma persona.
 * Bloquea la fila de la cuenta durante la revisión para que dos peticiones iguales a la vez no pasen las dos.
 * Dos solicitudes se traslapan si comparten algún día y, cuando ambas son por horas, también las horas
 * (las horas contiguas, como 9-11 y 11-12, no se traslapan). Un permiso de día completo choca con cualquiera de ese día.
 * @returns {Promise<number|null>} id de la solicitud creada, o null si hay traslape.
 */
async function crearSinTraslape(usuarioId, datos) {
  return conTransaccion(async (ejecutar) => {
    await ejecutar('SELECT id FROM usuarios WHERE id = ? FOR UPDATE', [usuarioId]);
    const choques = await ejecutar(
      `SELECT id FROM rh_solicitudes
        WHERE usuario_id = ? AND estado IN ('pendiente', 'aprobada')
          AND fecha_inicio <= ? AND fecha_fin >= ?
          AND (hora_inicio IS NULL OR ? IS NULL OR (hora_inicio < ? AND hora_fin > ?))
        LIMIT 1`,
      [usuarioId, datos.fecha_fin, datos.fecha_inicio, datos.hora_inicio, datos.hora_fin, datos.hora_inicio]
    );
    if (choques.length > 0) return null;
    const resultado = await ejecutar(
      `INSERT INTO rh_solicitudes (usuario_id, fecha_inicio, fecha_fin, hora_inicio, hora_fin, motivo)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [usuarioId, datos.fecha_inicio, datos.fecha_fin, datos.hora_inicio, datos.hora_fin, datos.motivo]
    );
    return resultado.insertId;
  });
}

/**
 * Cancela una solicitud pendiente de su dueño (UPDATE condicional).
 * @returns {Promise<boolean>} true si la cambió; false si ya no estaba pendiente.
 */
async function cancelarPendiente(id, usuarioId) {
  const r = await query(
    "UPDATE rh_solicitudes SET estado = 'cancelada' WHERE id = ? AND usuario_id = ? AND estado = 'pendiente'",
    [id, usuarioId]
  );
  return r.affectedRows === 1;
}

/**
 * Resuelve una solicitud pendiente (UPDATE condicional: solo una de dos resoluciones simultáneas la cambia).
 * @param {number} id - Solicitud.
 * @param {number} resueltoPor - Quien resuelve.
 * @param {'aprobada'|'rechazada'} estado - Resultado.
 * @param {string|null} motivoRechazo - Solo al rechazar.
 * @param {string} resueltoEn - Fecha y hora local (AAAA-MM-DD HH:mm:ss).
 * @returns {Promise<boolean>} true si la cambió; false si ya no estaba pendiente.
 */
async function resolverPendiente(id, resueltoPor, estado, motivoRechazo, resueltoEn) {
  const r = await query(
    `UPDATE rh_solicitudes
        SET estado = ?, resuelto_por = ?, resuelto_en = ?, motivo_rechazo = ?
      WHERE id = ? AND estado = 'pendiente'`,
    [estado, resueltoPor, resueltoEn, motivoRechazo, id]
  );
  return r.affectedRows === 1;
}

module.exports = { buscarPorId, listarDeUsuario, listarParaAprobar, crearSinTraslape, cancelarPendiente, resolverPendiente };
