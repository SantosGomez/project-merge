const { query } = require('../config/db');
const { condicionDeElegibles } = require('./ClienteModel');
const { fechaLimiteDeCliente, mesDeTrabajo } = require('../utils/fechaLimiteCumplimiento');
const { condicionDeCelda } = require('../config/obligaciones');

/**
 * Rebanada 178: fechas límite de los cumplimientos sin terminar, para «Mi Calendario». Solo lee: las celdas que faltan
 * del mes de trabajo en adelante se calculan con la misma regla del tablero y no se guardan.
 */

/** Suma meses a un AAAA-MM (o al mes de una fecha AAAA-MM-DD), sin pasar por `Date`. */
function desplazarMes(fecha, meses) {
  const total = Number(fecha.slice(0, 4)) * 12 + Number(fecha.slice(5, 7)) - 1 + meses;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
}

/**
 * Periodos que pueden vencer en el rango y cuyas fechas se calculan. Se entrega el mes siguiente al periodo; empieza un
 * mes antes porque un día límite a fin de mes en fin de semana se recorre al mes siguiente.
 */
function periodosPorCalcular(desde, hastaExclusivo, hoy) {
  const trabajo = mesDeTrabajo(hoy);
  const primero = desplazarMes(desde, -2);
  const ultimo = desplazarMes(hastaExclusivo, -1);
  const periodos = [];
  for (let periodo = primero < trabajo ? trabajo : primero; periodo <= ultimo; periodo = desplazarMes(periodo, 1)) periodos.push(periodo);
  return periodos;
}

/** Celdas guardadas sin terminar con fecha límite en el rango, de cualquier periodo. */
function celdasGuardadas(desde, hastaExclusivo, condicion) {
  // Mes de entrega de cada celda: el siguiente a su periodo (misma regla que `condicionDeCelda`, que solo sirve para un periodo fijo).
  const mesDeEntrega = '(MOD(CAST(SUBSTRING(cu.periodo, 6, 2) AS UNSIGNED), 12) + 1)';
  return query(
    `SELECT clientes.nombre AS cliente, cu.obligacion_id, o.nombre AS obligacion, cu.periodo,
            DATE_FORMAT(cu.fecha_limite, '%Y-%m-%d') AS fecha
     FROM cumplimientos cu
     JOIN clientes ON clientes.id = cu.cliente_id AND clientes.activo = 1
     JOIN cliente_obligaciones co ON co.cliente_id = cu.cliente_id AND co.obligacion_id = cu.obligacion_id
     JOIN cumplimiento_obligaciones o ON o.id = cu.obligacion_id AND o.activo = 1
     WHERE cu.estado IN ('pendiente', 'en_proceso') AND cu.fecha_limite >= ? AND cu.fecha_limite < ?
       AND COALESCE(o.mes_entrega, clientes.anual_mes, ${mesDeEntrega}) = ${mesDeEntrega}
       AND ${condicion.sql}`,
    [desde, hastaExclusivo, ...condicion.params]
  );
}

/**
 * Celdas sin terminar del periodo que no tienen fecha límite guardada, con la calculada: las que nadie ha tocado y las
 * que se guardaron sin fecha (el tablero abre los meses futuros sin fecha y editar ahí la deja vacía).
 */
async function celdasCalculadas(periodo, condicion) {
  const filas = await query(
    `SELECT clientes.nombre AS cliente, clientes.rfc, clientes.dictaminada, clientes.anual_mes, clientes.anual_dia,
            co.obligacion_id, o.nombre, o.dia_limite, o.mes_entrega
     FROM cliente_obligaciones co
     JOIN clientes ON clientes.id = co.cliente_id AND clientes.activo = 1
     JOIN cumplimiento_obligaciones o ON o.id = co.obligacion_id AND o.activo = 1 AND ${condicionDeCelda(periodo)}
     LEFT JOIN cumplimientos cu ON cu.cliente_id = co.cliente_id AND cu.obligacion_id = co.obligacion_id AND cu.periodo = ?
     WHERE (cu.id IS NULL OR (cu.fecha_limite IS NULL AND cu.estado IN ('pendiente', 'en_proceso'))) AND ${condicion.sql}`,
    [periodo, ...condicion.params]
  );
  return filas.map((fila) => ({
    cliente: fila.cliente,
    obligacion_id: fila.obligacion_id,
    obligacion: fila.nombre,
    periodo,
    fecha: fechaLimiteDeCliente(periodo, fila, fila),
  }));
}

/**
 * Cumplimientos sin terminar que vencen en el rango, agrupados por día, obligación y periodo, solo de los clientes del
 * alcance de la persona.
 * @param {{ id: number|string, rol: string }} usuario - `req.user`.
 * @param {string} desde - AAAA-MM-DD ya validado.
 * @param {string} hastaExclusivo - AAAA-MM-DD, el día siguiente al último del rango.
 * @param {Date} [hoy] - Fecha local de hoy.
 * @returns {Promise<Array<{ fecha: string, periodo: string, obligacion_id: number, obligacion: string, clientes: number, cliente: string|null }>>}
 *   Por fecha y nombre de la obligación; `cliente` solo si es uno.
 */
async function vencimientosEntre(usuario, desde, hastaExclusivo, hoy = new Date()) {
  const condicion = condicionDeElegibles(usuario);
  const listas = await Promise.all([
    celdasGuardadas(desde, hastaExclusivo, condicion),
    ...periodosPorCalcular(desde, hastaExclusivo, hoy).map((periodo) => celdasCalculadas(periodo, condicion)),
  ]);
  const grupos = new Map();
  for (const celda of listas.flat()) {
    if (celda.fecha === null || celda.fecha < desde || celda.fecha >= hastaExclusivo) continue;
    const clave = `${celda.fecha}|${celda.obligacion_id}|${celda.periodo}`;
    const grupo = grupos.get(clave);
    if (grupo) {
      grupo.clientes += 1;
      grupo.cliente = null;
    } else {
      grupos.set(clave, {
        fecha: celda.fecha,
        periodo: celda.periodo,
        obligacion_id: celda.obligacion_id,
        obligacion: celda.obligacion,
        clientes: 1,
        cliente: celda.cliente,
      });
    }
  }
  return [...grupos.values()].sort(
    (a, b) => a.fecha.localeCompare(b.fecha) || a.obligacion.localeCompare(b.obligacion, 'es') || a.periodo.localeCompare(b.periodo)
  );
}

module.exports = { vencimientosEntre };
