const fs = require('node:fs/promises');

/**
 * Clave de carpeta automática (rebanada 168): cuatro dígitos con ceros (`0157`), la primera libre.
 */

// Hasta la 0150 son las carpetas que ya existían; un hueco ahí (la 0024) pudo ser de un cliente anterior.
const PRIMERA_CLAVE = 151;
const ULTIMA_CLAVE = 9999;
const ESPERA_CARPETA_MS = 3000;

/**
 * Primera clave libre. Compara por número, así que «154» también ocupa la «0154».
 * @param {string[]} ocupadas - Claves en uso; las que no son números se ignoran.
 * @returns {string} Clave de cuatro dígitos.
 * @throws {Error} Si ya no queda ninguna.
 */
function siguienteClave(ocupadas) {
  const numeros = new Set(ocupadas.filter((clave) => /^\d+$/.test(clave)).map(Number));
  let numero = PRIMERA_CLAVE;
  while (numeros.has(numero)) numero += 1;
  if (numero > ULTIMA_CLAVE) throw new Error('No quedan claves libres de cuatro dígitos para clientes');
  return String(numero).padStart(4, '0');
}

/**
 * Claves numéricas que ya tienen carpeta en `CARPETA_ADJUNTOS` («0157 RAZÓN SOCIAL»). Recepción usa la carpeta que
 * empieza con la clave: reutilizar la de otro cliente mezclaría sus documentos. Si la carpeta (compartida por red)
 * falla o tarda, se sigue solo con las claves de la base.
 * @returns {Promise<string[]>}
 */
async function clavesDeCarpetas() {
  let reloj;
  const limite = new Promise((resolver) => {
    reloj = setTimeout(resolver, ESPERA_CARPETA_MS, []);
  });
  const lectura = fs.readdir(process.env.CARPETA_ADJUNTOS || './storage', { withFileTypes: true }).catch(() => []);
  const entradas = await Promise.race([lectura, limite]);
  clearTimeout(reloj);
  return entradas
    .filter((entrada) => entrada.isDirectory())
    .map((entrada) => entrada.name.split(' ')[0])
    .filter((clave) => /^\d{1,4}$/.test(clave));
}

module.exports = { siguienteClave, clavesDeCarpetas };
