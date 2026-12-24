const { pool, query } = require('../config/db');

/** Orden de descarga del SAT (rebanada 174): una sola, en `sat_ajustes`, que la PC del motor recoge. */

const CLAVE = 'orden_descarga';
const SEGUNDOS_DE_ESPERA_DEL_CANDADO = 5;

const interpretar = (filas) => (filas.length ? JSON.parse(filas[0].valor) : null);
const SELECCIONAR = 'SELECT valor FROM sat_ajustes WHERE clave = ?';

/** @returns {Promise<Object|null>} La orden guardada, o null si nunca se ha pedido. */
async function leer() {
  return interpretar(await query(SELECCIONAR, [CLAVE]));
}

/**
 * Cambia la orden sin perder cambios simultáneos: la lectura y la escritura van bajo un candado (GET_LOCK), que
 * también sirve cuando todavía no existe la fila.
 * @param {(actual: Object|null) => Object|null} decidir - Devuelve la orden nueva, o null para no cambiarla.
 * @returns {Promise<Object|null>} La orden nueva, o null si no se cambió.
 */
async function cambiar(decidir) {
  const conexion = await pool.getConnection();
  let candado = false;
  try {
    const [[{ obtenido }]] = await conexion.query('SELECT GET_LOCK(?, ?) AS obtenido', [CLAVE, SEGUNDOS_DE_ESPERA_DEL_CANDADO]);
    if (Number(obtenido) !== 1) throw new Error('No se pudo obtener el candado de la orden de descarga');
    candado = true;
    const [filas] = await conexion.query(SELECCIONAR, [CLAVE]);
    const nueva = decidir(interpretar(filas));
    if (nueva) {
      await conexion.query('INSERT INTO sat_ajustes (clave, valor) VALUES (?, ?) ON DUPLICATE KEY UPDATE valor = VALUES(valor)', [
        CLAVE,
        JSON.stringify(nueva),
      ]);
    }
    return nueva;
  } finally {
    try {
      if (candado) await conexion.query('SELECT RELEASE_LOCK(?)', [CLAVE]);
    } finally {
      conexion.release();
    }
  }
}

module.exports = { leer, cambiar };
