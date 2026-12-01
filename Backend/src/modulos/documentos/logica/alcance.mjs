// Alcance de datos de quien entra a una sección que su rol no tiene (rebanada 65c).
//
// Cuando una excepción de permisos le sube una sección a alguien, ve lo mismo que el rol habitual de esa
// sección pero limitado a sus propios registros:
// - un documento es suyo si lo registró, si es su contador asignado o si es contador del cliente;
// - un cliente es suyo si es uno de sus contadores o si tiene un documento que lo hizo suyo por registro o asignación.
//
// Sin dependencias: solo arma texto SQL y parámetros (el alias de la tabla lo pone quien llama).

/**
 * Condición SQL de los documentos propios.
 * @param {number} usuarioId - Cuenta de la sesión.
 * @param {string} [alias='d'] - Alias de `documentos` en la consulta.
 * @returns {{ sql: string, params: number[] }}
 */
export const documentoPropio = (usuarioId, alias = 'd') => ({
  sql: `(${alias}.usuario_recep_id = ? OR ${alias}.contador_id = ?
         OR EXISTS (SELECT 1 FROM cliente_contador ccp WHERE ccp.cliente_id = ${alias}.cliente_id AND ccp.usuario_id = ?))`,
  params: [usuarioId, usuarioId, usuarioId],
});

/**
 * Condición SQL de los clientes propios.
 * @param {number} usuarioId - Cuenta de la sesión.
 * @param {string} [alias='c'] - Alias de `clientes` en la consulta.
 * @returns {{ sql: string, params: number[] }}
 */
export const clientePropio = (usuarioId, alias = 'c') => ({
  sql: `(EXISTS (SELECT 1 FROM cliente_contador ccp WHERE ccp.cliente_id = ${alias}.id AND ccp.usuario_id = ?)
         OR EXISTS (SELECT 1 FROM documentos dp WHERE dp.cliente_id = ${alias}.id
                    AND (dp.usuario_recep_id = ? OR dp.contador_id = ?)))`,
  params: [usuarioId, usuarioId, usuarioId],
});

/**
 * ¿Este documento es de la persona?
 * @param {import('mysql2/promise').Pool} pool - Conexiones.
 * @param {number} documentoId - Documento.
 * @param {number} usuarioId - Cuenta de la sesión.
 * @returns {Promise<boolean>}
 */
export async function esDocumentoPropio(pool, documentoId, usuarioId) {
  const { sql, params } = documentoPropio(usuarioId);
  const [filas] = await pool.query(`SELECT 1 FROM documentos d WHERE d.id = ? AND ${sql} LIMIT 1`, [
    documentoId,
    ...params,
  ]);
  return filas.length > 0;
}

/**
 * ¿Este cliente es de la persona?
 * @param {import('mysql2/promise').Pool} pool - Conexiones.
 * @param {number} clienteId - Cliente.
 * @param {number} usuarioId - Cuenta de la sesión.
 * @returns {Promise<boolean>}
 */
export async function esClientePropio(pool, clienteId, usuarioId) {
  const { sql, params } = clientePropio(usuarioId);
  const [filas] = await pool.query(`SELECT 1 FROM clientes c WHERE c.id = ? AND ${sql} LIMIT 1`, [
    clienteId,
    ...params,
  ]);
  return filas.length > 0;
}
