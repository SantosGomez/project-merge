const { query } = require('../config/db');
const { SIN_ASIGNAR, generarCeldasDelMes, listarTablero } = require('./CumplimientoModel');
const { fechasDeCorte } = require('../utils/semaforoCumplimiento');
const { condicionDeCelda } = require('../config/obligaciones');

/**
 * Cumplimientos por persona para «Resumen del despacho» (rebanada 147). Cada cliente cuenta para las personas que lo
 * tienen en su cartera (`cliente_contador`): un cliente compartido suma en cada una. Quién puede consultarlo lo decide
 * el controlador.
 */

// Con este «usuario» las consultas del tablero alcanzan a todos los clientes activos.
const TODO_EL_DESPACHO = { id: 0, rol: 'administrador' };

/**
 * Contadores y auxiliares (con o sin clientes) con las cifras del mes de su propia cartera y lo que capturó cada quien.
 * @param {string} periodo - AAAA-MM ya validado.
 * @param {Date} [hoy] - Fecha local de hoy (se inyecta en pruebas).
 * @returns {Promise<Array<{ id: number, nombre: string, rol: string, clientes: number, vencidos: number, porVencer: number,
 *   sinFecha: number, pendientes: number, cumplidos: number, capturadas: number }>>} Primero los auxiliares; por nombre.
 *   `capturadas` son las obligaciones distintas del mes que esa persona guardó, de cualquier cliente.
 */
async function resumenPorPersona(periodo, hoy = new Date()) {
  await generarCeldasDelMes(periodo, hoy);
  const corte = fechasDeCorte(hoy);
  const abierta = "COALESCE(cu.estado, 'pendiente') NOT IN ('presentado', 'pagado', 'no_aplica')";
  const filas = await query(
    `SELECT u.id, u.nombre, u.rol,
       COUNT(DISTINCT c.id) AS clientes,
       COALESCE(SUM(o.id IS NOT NULL AND ${abierta} AND cu.fecha_limite < ?), 0) AS vencidos,
       COALESCE(SUM(o.id IS NOT NULL AND ${abierta} AND cu.fecha_limite >= ? AND cu.fecha_limite <= ?), 0) AS porVencer,
       COALESCE(SUM(o.id IS NOT NULL AND ${abierta} AND cu.fecha_limite IS NULL), 0) AS sinFecha,
       COALESCE(SUM(o.id IS NOT NULL AND ${abierta}), 0) AS pendientes,
       COALESCE(SUM(o.id IS NOT NULL AND cu.estado IN ('presentado', 'pagado')), 0) AS cumplidos,
       (SELECT COUNT(DISTINCT h.cliente_id, h.obligacion_id) FROM cumplimientos_historial h
         WHERE h.usuario_id = u.id AND h.periodo = ?) AS capturadas
     FROM usuarios u
     LEFT JOIN cliente_contador cc ON cc.usuario_id = u.id
     LEFT JOIN clientes c ON c.id = cc.cliente_id AND c.activo = 1
     LEFT JOIN cliente_obligaciones co ON co.cliente_id = c.id
     LEFT JOIN cumplimiento_obligaciones o ON o.id = co.obligacion_id AND o.activo = 1 AND ${condicionDeCelda(periodo)}
     LEFT JOIN cumplimientos cu ON cu.cliente_id = co.cliente_id AND cu.obligacion_id = o.id AND cu.periodo = ?
     WHERE u.rol IN ('auxiliar', 'contador')
     GROUP BY u.id, u.nombre, u.rol
     ORDER BY u.rol = 'auxiliar' DESC, u.nombre ASC, u.id ASC`,
    [corte.hoy, corte.hoy, corte.limitePronto, periodo, periodo]
  );
  return filas.map(({ id, nombre, rol, ...cifras }) => ({
    id,
    nombre,
    rol,
    ...Object.fromEntries(Object.entries(cifras).map(([clave, valor]) => [clave, Number(valor)])),
  }));
}

/**
 * Tablero del mes con los clientes de la cartera de una persona del despacho.
 * @param {number} personaId - Id del contador o auxiliar.
 * @param {string} periodo - AAAA-MM.
 * @param {{ q: string, pagina: number, limite: number, semaforo: string|null, orden: string }} opciones - Ya validadas.
 * @returns {Promise<{ total: number, clientes: Object[], totales: Object }|null>} null si no existe un contador o auxiliar con ese id.
 */
async function tableroDePersona(personaId, periodo, opciones) {
  const personas = await query("SELECT 1 FROM usuarios WHERE id = ? AND rol IN ('auxiliar', 'contador')", [personaId]);
  if (personas.length === 0) return null;
  return listarTablero(periodo, TODO_EL_DESPACHO, { ...opciones, contadorId: personaId, conTotales: true });
}

/**
 * Tablero del mes con los clientes activos que no lleva ningún contador ni auxiliar (rebanada 154).
 * @param {string} periodo - AAAA-MM.
 * @param {{ q: string, pagina: number, limite: number, semaforo: string|null, orden: string }} opciones - Ya validadas.
 */
const tableroSinAsignar = (periodo, opciones) =>
  listarTablero(periodo, TODO_EL_DESPACHO, { ...opciones, contadorId: SIN_ASIGNAR, conTotales: true });

/** Cifras del mes de esos clientes, con las mismas claves que `resumenPorPersona` salvo `capturadas`. */
async function resumenSinAsignar(periodo) {
  const { total, totales } = await tableroSinAsignar(periodo, { q: '', pagina: 1, limite: 1, semaforo: null, orden: 'nombre' });
  return { clientes: total, ...totales };
}

module.exports = { TODO_EL_DESPACHO, resumenPorPersona, resumenSinAsignar, tableroDePersona, tableroSinAsignar };
