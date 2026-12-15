const { semaforoDeCumplimiento } = require('./semaforoCumplimiento');

/**
 * Exportación de Cumplimientos a CSV (rebanada 124). Funciones puras: sin base de datos ni Express.
 * El archivo va en UTF-8 con BOM (para que Excel lea bien los acentos), separado por comas y con filas terminadas en CRLF.
 */

const BOM = '﻿';

// Etiquetas visibles; son las mismas de `etiquetaEstadoCumplimiento` y `semaforoDeCumplimiento` del frontend.
const ETIQUETAS_ESTADO = {
  pendiente: 'Pendiente',
  en_proceso: 'En proceso',
  presentado: 'Presentado',
  pagado: 'Pagado',
  no_aplica: 'No aplica',
};
const ETIQUETAS_SEMAFORO = {
  vencido: 'Vencido',
  'vence-pronto': 'Vence pronto',
  'en-tiempo': 'En tiempo',
  cumplido: 'Cumplido',
  neutro: 'No aplica',
  'sin-fecha': 'Sin fecha',
};

/**
 * Prepara un valor para una celda del CSV. Lo que empieza con `=`, `+`, `-`, `@`, tabulador o retorno de carro se
 * antecede con `'` para que Excel no lo ejecute como fórmula; lo que lleva coma, comillas o saltos de línea va entre
 * comillas dobles, y las comillas internas se duplican.
 * @param {*} valor - Texto, número, null o undefined (estos dos últimos quedan vacíos).
 * @returns {string}
 */
function escaparCelda(valor) {
  if (valor === null || valor === undefined) return '';
  let texto = String(valor);
  if (/^[=+\-@\t\r]/.test(texto)) texto = `'${texto}`;
  return /[",\r\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
}

/**
 * @param {Array<Array<*>>} filas - Filas de celdas (la primera es el encabezado).
 * @returns {string} El CSV completo con BOM.
 */
function armarCsv(filas) {
  return BOM + filas.map((fila) => `${fila.map(escaparCelda).join(',')}\r\n`).join('');
}

/** AAAA-MM-DD → DD-MM-AAAA (el formato de fechas que se ve en la aplicación). */
const aDiaMesAnio = (fecha) => (fecha ? fecha.split('-').reverse().join('-') : '');

/**
 * Filas del CSV del tablero: Cliente, RFC, Contador y, por cada obligación activa, dos columnas: «<Obligación>» con
 * «Estado (fecha límite DD-MM-AAAA)» y «<Obligación>: semáforo». Si la obligación no aplica al cliente, ambas quedan vacías.
 * @param {Array<{ id: number, nombre: string }>} obligaciones - Catálogo activo, en el orden de las columnas.
 * @param {Array<Object>} clientes - Clientes del tablero con `rfc`, `contadores` (nombres) y `obligaciones` (celdas).
 * @param {Date} [hoy] - Fecha local de hoy.
 * @returns {Array<Array<string>>}
 */
function filasDeExportacion(obligaciones, clientes, hoy = new Date()) {
  const encabezado = ['Cliente', 'RFC', 'Contador'];
  for (const obligacion of obligaciones) encabezado.push(obligacion.nombre, `${obligacion.nombre}: semáforo`);
  const filas = [encabezado];
  for (const cliente of clientes) {
    const fila = [cliente.nombre, cliente.rfc || '', cliente.contadores.join('; ')];
    for (const obligacion of obligaciones) {
      const celda = cliente.obligaciones.find((c) => c.obligacion_id === obligacion.id);
      if (!celda) {
        fila.push('', '');
        continue;
      }
      const estado = ETIQUETAS_ESTADO[celda.estado] || ETIQUETAS_ESTADO.pendiente;
      fila.push(celda.fecha_limite ? `${estado} (${aDiaMesAnio(celda.fecha_limite)})` : estado);
      fila.push(ETIQUETAS_SEMAFORO[semaforoDeCumplimiento(celda, hoy).clave]);
    }
    filas.push(fila);
  }
  return filas;
}

module.exports = { escaparCelda, armarCsv, filasDeExportacion };
