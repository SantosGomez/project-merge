/**
 * Configuración de Monitoreo SAT (rebanada 105).
 *
 * - `SAT_API_KEY`: clave del programa que envía los resultados (cabecera `X-Api-Key`). Mínimo 32 caracteres;
 *   sin ella (o más corta) la recepción responde 503 y no se acepta nada.
 * - `SAT_CARPETA`: dónde se guardan los PDFs. Sin definir, `Backend/storage/sat`. Se lee en cada uso para poder
 *   cambiarla en pruebas.
 */
const path = require('node:path');

const LONGITUD_MIN_CLAVE = 32;

/** @returns {string|null} Clave del enviador, o null si no está definida o es demasiado corta. */
function claveDelEnviador(env = process.env) {
  const clave = env.SAT_API_KEY;
  return typeof clave === 'string' && clave.length >= LONGITUD_MIN_CLAVE ? clave : null;
}

/** @returns {string} Carpeta raíz de los PDFs del SAT. */
function carpetaSat(env = process.env) {
  return env.SAT_CARPETA || path.join(__dirname, '..', '..', 'storage', 'sat');
}

module.exports = { claveDelEnviador, carpetaSat, LONGITUD_MIN_CLAVE };
