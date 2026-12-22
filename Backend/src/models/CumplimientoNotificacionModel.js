const { query } = require('../config/db');
const { porSeccion, condicionDeMes } = require('../config/obligaciones');

/**
 * Lo que hace falta para notificar a un cliente sus obligaciones del mes (rebanada 147). Sin observaciones: son internas.
 * @param {number} clienteId - Id del cliente (ya verificado en el alcance).
 * @param {string} periodo - AAAA-MM.
 * @returns {Promise<{ nombre: string, email: string|null, obligaciones: Array<{ id: number, nombre: string, estado: string,
 *   fecha_limite: string|null, fecha_cumplimiento: string|null }> }>}
 */
async function datosParaNotificar(clienteId, periodo) {
  const [cliente] = await query('SELECT nombre, email FROM clientes WHERE id = ?', [clienteId]);
  const obligaciones = await query(
    `SELECT o.id, o.nombre, COALESCE(cu.estado, 'pendiente') AS estado,
            DATE_FORMAT(cu.fecha_limite, '%Y-%m-%d') AS fecha_limite,
            DATE_FORMAT(cu.fecha_cumplimiento, '%Y-%m-%d') AS fecha_cumplimiento
     FROM cliente_obligaciones co
     JOIN cumplimiento_obligaciones o ON o.id = co.obligacion_id AND o.activo = 1 AND ${condicionDeMes(periodo)}
     LEFT JOIN cumplimientos cu ON cu.cliente_id = co.cliente_id AND cu.obligacion_id = co.obligacion_id AND cu.periodo = ?
     WHERE co.cliente_id = ? ORDER BY o.id ASC`,
    [periodo, clienteId]
  );
  obligaciones.sort(porSeccion);
  return { nombre: cliente.nombre, email: (cliente.email || '').trim() || null, obligaciones };
}

module.exports = { datosParaNotificar };
