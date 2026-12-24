const { query } = require('../config/db');

/**
 * Contactos adicionales de un cliente (rebanada 172): correos y números de WhatsApp. El correo y el teléfono principales
 * siguen en `clientes`.
 */

/**
 * @param {number[]} clienteIds
 * @param {Function} [ejecutar] - Consulta dentro de una transacción ajena (opcional).
 * @returns {Promise<Map<number, Array<{ tipo: string, valor: string, nombre: string|null, recibe_avisos: boolean }>>>}
 */
async function contactosDe(clienteIds, ejecutar = query) {
  const porCliente = new Map(clienteIds.map((id) => [Number(id), []]));
  if (clienteIds.length === 0) return porCliente;
  const filas = await ejecutar(
    `SELECT cliente_id, tipo, valor, nombre, recibe_avisos FROM cliente_contactos
     WHERE cliente_id IN (${clienteIds.map(() => '?').join(', ')}) ORDER BY orden ASC, id ASC`,
    clienteIds
  );
  for (const { cliente_id: clienteId, recibe_avisos: recibe, ...contacto } of filas) {
    porCliente.get(Number(clienteId)).push({ ...contacto, recibe_avisos: Boolean(recibe) });
  }
  return porCliente;
}

/** Deja como contactos adicionales exactamente los de la lista (ya validada), en ese orden. */
async function reemplazarContactos(clienteId, contactos, ejecutar) {
  await ejecutar('DELETE FROM cliente_contactos WHERE cliente_id = ?', [clienteId]);
  for (const [orden, { tipo, valor, nombre, recibe_avisos: recibe }] of contactos.entries()) {
    await ejecutar('INSERT INTO cliente_contactos (cliente_id, tipo, valor, nombre, recibe_avisos, orden) VALUES (?, ?, ?, ?, ?, ?)', [
      clienteId,
      tipo,
      valor,
      nombre,
      recibe ? 1 : 0,
      orden,
    ]);
  }
}

module.exports = { contactosDe, reemplazarContactos };
