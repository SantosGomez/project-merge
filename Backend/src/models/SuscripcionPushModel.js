const { query } = require('../config/db');
const { formatLocalDate, nowLocal } = require('../utils/dateUtils');

/**
 * Guarda la suscripción push de un equipo. Si el endpoint ya existía (aunque fuera de otra
 * cuenta), se reasigna a esta cuenta y se actualizan sus claves.
 * @param {{ usuarioId: number, endpoint: string, p256dh: string, auth: string, userAgent: string|null }} datos
 */
async function guardar({ usuarioId, endpoint, p256dh, auth, userAgent }) {
  await query(
    `INSERT INTO suscripciones_push (usuario_id, endpoint, p256dh, auth, user_agent, creada_en)
     VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE usuario_id = VALUES(usuario_id), p256dh = VALUES(p256dh),
       auth = VALUES(auth), user_agent = VALUES(user_agent)`,
    [usuarioId, endpoint, p256dh, auth, userAgent, formatLocalDate(nowLocal())]
  );
}

/**
 * Equipos suscritos de una cuenta.
 * @param {number} usuarioId - cuenta destinataria.
 * @returns {Promise<Array<{ endpoint: string, p256dh: string, auth: string }>>}
 */
async function listarDeUsuario(usuarioId) {
  return query('SELECT endpoint, p256dh, auth FROM suscripciones_push WHERE usuario_id = ? ORDER BY id', [usuarioId]);
}

/**
 * Quita la suscripción de un equipo, solo si es de esa cuenta.
 * @param {number} usuarioId - cuenta que la quita.
 * @param {string} endpoint - endpoint del equipo.
 */
async function eliminarDeUsuario(usuarioId, endpoint) {
  await query('DELETE FROM suscripciones_push WHERE usuario_id = ? AND endpoint = ?', [usuarioId, endpoint]);
}

/**
 * Quita la suscripción de un equipo sin importar la cuenta (el servicio push dijo que ya no existe).
 * @param {string} endpoint - endpoint del equipo.
 */
async function eliminarPorEndpoint(endpoint) {
  await query('DELETE FROM suscripciones_push WHERE endpoint = ?', [endpoint]);
}

module.exports = { guardar, listarDeUsuario, eliminarDeUsuario, eliminarPorEndpoint };
