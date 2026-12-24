const { query } = require('../config/db');
const { contactosDe } = require('./ClienteContactoModel');
const { CORREO_VALIDO, normalizarWhatsapp } = require('../utils/datosCliente');
const { porSeccion, condicionDeCelda } = require('../config/obligaciones');

/**
 * A quién se le puede avisar (rebanada 173): el correo y el teléfono principales y los contactos adicionales, sin repetir y
 * solo los que se pueden usar. `marcado` dice si el aviso lo propone de entrada.
 * @param {{ email: string|null, telefono: string|null }} cliente
 * @param {Array<{ tipo: string, valor: string, nombre: string|null, recibe_avisos: boolean }>} contactos
 */
function destinatariosDe(cliente, contactos) {
  const principal = { nombre: null, principal: true, marcado: true };
  const deTipo = (tipo) => contactos.filter((c) => c.tipo === tipo).map((c) => ({ valor: c.valor, nombre: c.nombre, principal: false, marcado: c.recibe_avisos }));
  const sinRepetir = (lista) => lista.filter((a, i) => lista.findIndex((b) => b.valor.toLowerCase() === a.valor.toLowerCase()) === i);
  const email = (cliente.email || '').trim();
  const telefono = normalizarWhatsapp((cliente.telefono || '').trim());
  return {
    correos: sinRepetir([...(CORREO_VALIDO.test(email) ? [{ valor: email, ...principal }] : []), ...deTipo('correo')]),
    whatsapps: sinRepetir([...(telefono ? [{ valor: telefono, ...principal }] : []), ...deTipo('whatsapp')]),
  };
}

/**
 * Lo que hace falta para notificar a un cliente sus obligaciones del mes (rebanada 147). Sin observaciones: son internas.
 * @param {number} clienteId - Id del cliente (ya verificado en el alcance).
 * @param {string} periodo - AAAA-MM.
 * @returns {Promise<{ nombre: string, correos: Array<Object>, whatsapps: Array<Object>, obligaciones: Array<{ id: number, nombre: string, estado: string,
 *   fecha_limite: string|null, fecha_cumplimiento: string|null }> }>}
 */
async function datosParaNotificar(clienteId, periodo) {
  const [cliente] = await query('SELECT nombre, email, telefono FROM clientes WHERE id = ?', [clienteId]);
  const obligaciones = await query(
    `SELECT o.id, o.nombre, COALESCE(cu.estado, 'pendiente') AS estado,
            DATE_FORMAT(cu.fecha_limite, '%Y-%m-%d') AS fecha_limite,
            DATE_FORMAT(cu.fecha_cumplimiento, '%Y-%m-%d') AS fecha_cumplimiento
     FROM cliente_obligaciones co
     JOIN cumplimiento_obligaciones o ON o.id = co.obligacion_id AND o.activo = 1 AND ${condicionDeCelda(periodo)}
     LEFT JOIN cumplimientos cu ON cu.cliente_id = co.cliente_id AND cu.obligacion_id = co.obligacion_id AND cu.periodo = ?
     WHERE co.cliente_id = ? ORDER BY o.id ASC`,
    [periodo, clienteId]
  );
  obligaciones.sort(porSeccion);
  const contactos = (await contactosDe([clienteId])).get(Number(clienteId));
  return { nombre: cliente.nombre, ...destinatariosDe(cliente, contactos), obligaciones };
}

module.exports = { datosParaNotificar };
