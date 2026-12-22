const { fechaLimiteDeCliente, mesDeTrabajo } = require('../utils/fechaLimiteCumplimiento');

/**
 * Rebanada 146: corrige la fecha límite de las celdas de Cumplimientos cuando cambia el RFC o «dictaminada» de un
 * cliente. Solo toca las celdas del mes de trabajo en adelante que siguen pendientes, que nadie guardó y cuya fecha es
 * justo la que daban los datos anteriores: una fecha capturada a mano, o calculada con otro día límite, no se mueve.
 * @param {Function} ejecutar - `query` o la función de una transacción.
 * @param {number} clienteId
 * @param {{ rfc: string|null, dictaminada: boolean|number }} antes
 * @param {{ rfc: string|null, dictaminada: boolean|number }} despues
 */
async function recalcularFechasDeCliente(ejecutar, clienteId, antes, despues) {
  const celdas = await ejecutar(
    `SELECT cu.id, cu.periodo, o.nombre, o.dia_limite, DATE_FORMAT(cu.fecha_limite, '%Y-%m-%d') AS fecha_limite
     FROM cumplimientos cu JOIN cumplimiento_obligaciones o ON o.id = cu.obligacion_id AND o.dia_limite IS NOT NULL
     WHERE cu.cliente_id = ? AND cu.periodo >= ? AND cu.estado = 'pendiente' AND cu.actualizado_por IS NULL`,
    [clienteId, mesDeTrabajo()]
  );
  for (const celda of celdas) {
    const nueva = fechaLimiteDeCliente(celda.periodo, celda, despues);
    if (celda.fecha_limite !== fechaLimiteDeCliente(celda.periodo, celda, antes) || celda.fecha_limite === nueva) continue;
    await ejecutar(
      "UPDATE cumplimientos SET fecha_limite = ? WHERE id = ? AND estado = 'pendiente' AND actualizado_por IS NULL",
      [nueva, celda.id]
    );
  }
}

module.exports = { recalcularFechasDeCliente };
