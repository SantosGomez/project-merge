const { query } = require('../config/db');

/** Buzón de e.firma (rebanada 133): ajustes de la PC del motor. */

const CLAVE_LLAVE = 'llave_publica_buzon';

/** Guarda la llave pública de la PC del motor (PEM SPKI), reemplazando la anterior. */
async function guardarLlavePublica(pem) {
  await query(
    `INSERT INTO sat_ajustes (clave, valor) VALUES (?, ?)
     ON DUPLICATE KEY UPDATE valor = VALUES(valor)`,
    [CLAVE_LLAVE, pem]
  );
}

/** @returns {Promise<string|null>} La llave pública guardada, o null si la PC aún no la ha subido. */
async function obtenerLlavePublica() {
  const filas = await query('SELECT valor FROM sat_ajustes WHERE clave = ?', [CLAVE_LLAVE]);
  return filas.length ? filas[0].valor : null;
}

module.exports = { guardarLlavePublica, obtenerLlavePublica };
