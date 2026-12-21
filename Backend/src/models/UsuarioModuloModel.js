const { query } = require('../config/db');

/**
 * Módulos que ve cada cuenta (unión con Proyecto-documentos).
 * Salen de `usuario_modulos`, más una regla por rol: el administrador tiene siempre el módulo
 * de documentos como administrador, salvo que la tabla le dé ahí otro rol.
 */

const MODULOS_POR_ROL = {
  administrador: [
    { modulo: 'documentos', rol: 'administrador' },
    { modulo: 'sat', rol: 'administrador' },
    { modulo: 'rh', rol: 'rh' },
  ],
};

/**
 * @param {{id: number, rol: string}} cuenta - Cuenta con su rol general.
 * @param {Function} [ejecutar] - Ejecutor de consultas (por defecto `query`; dentro de una transacción, el suyo).
 * @returns {Promise<Array<{modulo: string, rol: string|null}>>} Módulos ordenados por nombre.
 */
async function modulosDeUsuario({ id, rol }, ejecutar = query) {
  const filas = await ejecutar('SELECT modulo, rol FROM usuario_modulos WHERE usuario_id = ?', [id]);
  const modulos = filas.map((f) => ({ modulo: f.modulo, rol: f.rol }));
  for (const extra of MODULOS_POR_ROL[rol] || []) {
    if (!modulos.some((m) => m.modulo === extra.modulo)) {
      modulos.push({ ...extra });
    }
  }
  return modulos.sort((a, b) => a.modulo.localeCompare(b.modulo));
}

/**
 * Da a la cuenta un rol dentro de un módulo, o le quita el módulo si `rol` es null.
 * @param {number} usuarioId - Cuenta.
 * @param {string} modulo - Módulo (`documentos` y `rh` llevan rol propio).
 * @param {string|null} rol - Rol en el módulo; null quita el acceso.
 * @param {Function} [ejecutar] - Ejecutor de consultas (por defecto `query`; dentro de una transacción, el suyo).
 * @returns {Promise<void>}
 */
async function fijarRolDeModulo(usuarioId, modulo, rol, ejecutar = query) {
  if (rol === null) {
    await ejecutar('DELETE FROM usuario_modulos WHERE usuario_id = ? AND modulo = ?', [usuarioId, modulo]);
    return;
  }
  await ejecutar(
    'INSERT INTO usuario_modulos (usuario_id, modulo, rol) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE rol = VALUES(rol)',
    [usuarioId, modulo, rol]
  );
}

module.exports = { modulosDeUsuario, fijarRolDeModulo, MODULOS_POR_ROL };
