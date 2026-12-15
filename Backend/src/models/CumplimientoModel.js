const { query, conTransaccion } = require('../config/db');
const { condicionDeElegibles } = require('./ClienteModel');
const { fechasDeCorte } = require('../utils/semaforoCumplimiento');
const { calcularFechaLimite } = require('../utils/fechaLimiteCumplimiento');
const { formatearFechaISO } = require('../utils/dateUtils');

/**
 * Cumplimientos fiscales (rebanada 104a): catálogo de obligaciones y obligaciones que aplican a cada cliente.
 * El alcance por cliente usa la regla única de `condicionDeElegibles` (administrador: todos; contador: su cartera;
 * auxiliar: su cartera o la de su contador).
 */

/**
 * @returns {Promise<Array<{ id: number, nombre: string }>>} Obligaciones activas del catálogo, por id.
 */
async function listarObligaciones() {
  const filas = await query('SELECT id, nombre FROM cumplimiento_obligaciones WHERE activo = 1 ORDER BY id ASC');
  return filas.map((fila) => ({ id: fila.id, nombre: fila.nombre }));
}

/**
 * Rebanada 121: obligaciones activas con su día límite (día del mes siguiente; null = captura manual), para Ajustes.
 * @returns {Promise<Array<{ id: number, nombre: string, dia_limite: number|null }>>}
 */
async function listarObligacionesConDia() {
  const filas = await query('SELECT id, nombre, dia_limite FROM cumplimiento_obligaciones WHERE activo = 1 ORDER BY id ASC');
  return filas.map((fila) => ({ id: fila.id, nombre: fila.nombre, dia_limite: fila.dia_limite }));
}

/**
 * Rebanada 121: cambia solo el día límite de una obligación activa.
 * @param {number} id - Id de la obligación.
 * @param {number|null} dia - Entero 1–31 o null.
 * @returns {Promise<{ id: number, nombre: string, dia_limite: number|null }|null>} La obligación ya actualizada, o null si no existe o está inactiva.
 */
async function actualizarDiaLimite(id, dia) {
  const resultado = await query('UPDATE cumplimiento_obligaciones SET dia_limite = ? WHERE id = ? AND activo = 1', [dia, id]);
  if (!resultado.affectedRows) return null;
  const [fila] = await query('SELECT id, nombre, dia_limite FROM cumplimiento_obligaciones WHERE id = ?', [id]);
  return { id: fila.id, nombre: fila.nombre, dia_limite: fila.dia_limite };
}

/**
 * @param {number} clienteId - Id del cliente.
 * @param {{ id: number|string, rol: string }} usuario - `req.user`.
 * @param {Function} [ejecutar] - `query` o la función de una transacción.
 * @returns {Promise<boolean>} true si el cliente existe, está activo y está en el alcance de la persona.
 */
async function clienteEnAlcance(clienteId, usuario, ejecutar = query) {
  const condicion = condicionDeElegibles(usuario);
  // Solo clientes activos: son los únicos que muestra el tablero.
  const filas = await ejecutar(`SELECT 1 FROM clientes WHERE id = ? AND activo = 1 AND ${condicion.sql}`, [clienteId, ...condicion.params]);
  return filas.length > 0;
}

/**
 * @param {number} clienteId - Id del cliente (ya verificado en el alcance).
 * @returns {Promise<number[]>} Ids de las obligaciones del cliente, ordenados.
 */
async function obligacionesDeCliente(clienteId) {
  const filas = await query('SELECT obligacion_id FROM cliente_obligaciones WHERE cliente_id = ? ORDER BY obligacion_id ASC', [clienteId]);
  return filas.map((fila) => fila.obligacion_id);
}

/**
 * Reemplaza el conjunto de obligaciones de un cliente (todo o nada).
 * @param {number} clienteId - Id del cliente.
 * @param {number[]} ids - Ids sin repetir.
 * @param {{ id: number|string, rol: string }} usuario - `req.user`.
 * @returns {Promise<{ fueraDeAlcance: true }|{ invalidas: true }|{ obligaciones: number[] }>}
 *   `fueraDeAlcance` si el cliente no existe o no es suyo; `invalidas` si alguna obligación no existe o está inactiva.
 */
async function reemplazarObligaciones(clienteId, ids, usuario) {
  return conTransaccion(async (ejecutar) => {
    if (!(await clienteEnAlcance(clienteId, usuario, ejecutar))) return { fueraDeAlcance: true };
    if (ids.length > 0) {
      const marcas = ids.map(() => '?').join(', ');
      const validas = await ejecutar(`SELECT id FROM cumplimiento_obligaciones WHERE activo = 1 AND id IN (${marcas})`, ids);
      if (validas.length !== ids.length) return { invalidas: true };
    }
    await ejecutar('DELETE FROM cliente_obligaciones WHERE cliente_id = ?', [clienteId]);
    for (const id of ids) {
      await ejecutar('INSERT INTO cliente_obligaciones (cliente_id, obligacion_id) VALUES (?, ?)', [clienteId, id]);
    }
    return { obligaciones: [...ids].sort((a, b) => a - b) };
  });
}

/** Escapa `%`, `_` y `\` para usar un texto de búsqueda dentro de un LIKE. */
function escaparLike(texto) {
  return texto.replace(/[\\%_]/g, (caracter) => `\\${caracter}`);
}

/** Convierte una fila de `cumplimientos` (o su ausencia) en la celda que ve el frontend. */
function aCelda(fila) {
  return {
    obligacion_id: fila.obligacion_id,
    nombre: fila.nombre,
    periodo: fila.periodo,
    estado: fila.estado || 'pendiente',
    fecha_limite: fila.fecha_limite || null,
    fecha_cumplimiento: fila.fecha_cumplimiento || null,
    observaciones: fila.observaciones || null,
  };
}

// Una celda está «abierta» si falta cumplirla: sin fila cuenta como pendiente; presentado, pagado y no aplica quedan fuera.
const CELDA_ABIERTA = "COALESCE(cu.estado, 'pendiente') NOT IN ('presentado', 'pagado', 'no_aplica')";

/**
 * Condición de un cliente con alguna celda del mes en el semáforo pedido (misma regla que `utils/semaforoCumplimiento.js`).
 * @param {'vencido'|'vence-pronto'} semaforo
 * @param {string} periodo - AAAA-MM.
 * @param {{ hoy: string, limitePronto: string }} corte - Fechas locales de corte.
 */
function condicionDeSemaforo(semaforo, periodo, corte) {
  const rango = semaforo === 'vencido' ? 'cu.fecha_limite < ?' : 'cu.fecha_limite >= ? AND cu.fecha_limite <= ?';
  const fechas = semaforo === 'vencido' ? [corte.hoy] : [corte.hoy, corte.limitePronto];
  return {
    sql: `EXISTS (
      SELECT 1 FROM cliente_obligaciones co
      JOIN cumplimiento_obligaciones o ON o.id = co.obligacion_id AND o.activo = 1
      JOIN cumplimientos cu ON cu.cliente_id = co.cliente_id AND cu.obligacion_id = co.obligacion_id AND cu.periodo = ?
      WHERE co.cliente_id = clientes.id AND ${CELDA_ABIERTA} AND ${rango})`,
    params: [periodo, ...fechas],
  };
}

/**
 * Totales del mes por obligación (celdas, no clientes) de los clientes activos del alcance, sin búsqueda ni página.
 * `pendientes` es todo lo que falta cumplir (incluye vencidas, por vencer y sin fecha); no aplica no cuenta en nada.
 * @param {string} periodo - AAAA-MM.
 * @param {{ condicion: { sql: string, params: Array }, contadorId: number|null, corte: { hoy: string, limitePronto: string } }} datos
 * @returns {Promise<{ vencidos: number, porVencer: number, sinFecha: number, pendientes: number, cumplidos: number }>}
 */
async function totalesDelTablero(periodo, { condicion, contadorId, corte }) {
  let donde = `clientes.activo = 1 AND ${condicion.sql}`;
  const params = [corte.hoy, corte.hoy, corte.limitePronto, periodo, ...condicion.params];
  if (contadorId !== null) {
    donde += ' AND EXISTS (SELECT 1 FROM cliente_contador cf WHERE cf.cliente_id = clientes.id AND cf.usuario_id = ?)';
    params.push(contadorId);
  }
  const [fila] = await query(
    `SELECT
       COALESCE(SUM(${CELDA_ABIERTA} AND cu.fecha_limite < ?), 0) AS vencidos,
       COALESCE(SUM(${CELDA_ABIERTA} AND cu.fecha_limite >= ? AND cu.fecha_limite <= ?), 0) AS porVencer,
       COALESCE(SUM(${CELDA_ABIERTA} AND cu.fecha_limite IS NULL), 0) AS sinFecha,
       COALESCE(SUM(${CELDA_ABIERTA}), 0) AS pendientes,
       COALESCE(SUM(cu.estado IN ('presentado', 'pagado')), 0) AS cumplidos
     FROM clientes
     JOIN cliente_obligaciones co ON co.cliente_id = clientes.id
     JOIN cumplimiento_obligaciones o ON o.id = co.obligacion_id AND o.activo = 1
     LEFT JOIN cumplimientos cu ON cu.cliente_id = co.cliente_id AND cu.obligacion_id = co.obligacion_id AND cu.periodo = ?
     WHERE ${donde}`,
    params
  );
  return {
    vencidos: Number(fila.vencidos),
    porVencer: Number(fila.porVencer),
    sinFecha: Number(fila.sinFecha),
    pendientes: Number(fila.pendientes),
    cumplidos: Number(fila.cumplidos),
  };
}

/**
 * @returns {Promise<Array<{ id: number, nombre: string }>>} Contadores con al menos un cliente activo, por nombre.
 */
async function listarContadoresConClientes() {
  const filas = await query(
    `SELECT DISTINCT u.id, u.nombre FROM usuarios u
     JOIN cliente_contador cc ON cc.usuario_id = u.id
     JOIN clientes c ON c.id = cc.cliente_id AND c.activo = 1
     ORDER BY u.nombre ASC, u.id ASC`
  );
  return filas.map((fila) => ({ id: fila.id, nombre: fila.nombre }));
}

/**
 * Rebanada 120: crea las celdas que faltan del mes en curso con la fecha límite propuesta, para que los totales y los
 * avisos cuenten lo vencido sin esperar a que alguien capture cada celda. Solo toca las obligaciones con `dia_limite`,
 * los clientes activos y las parejas cliente-obligación sin fila (`INSERT IGNORE` sobre la llave única: repetible y
 * sin pisar nada capturado). En otros meses no hace nada, para no llenar de pendientes los meses anteriores a Cumplimientos.
 * @param {string} periodo - AAAA-MM del tablero.
 * @param {Date} hoy - Fecha local de hoy.
 */
async function generarCeldasDelMes(periodo, hoy) {
  if (periodo !== formatearFechaISO(hoy).slice(0, 7)) return;
  const conDia = await query('SELECT id, dia_limite FROM cumplimiento_obligaciones WHERE activo = 1 AND dia_limite IS NOT NULL');
  for (const obligacion of conDia) {
    const fecha = calcularFechaLimite(periodo, obligacion.dia_limite);
    if (!fecha) continue;
    await query(
      `INSERT IGNORE INTO cumplimientos (cliente_id, obligacion_id, periodo, estado, fecha_limite)
       SELECT co.cliente_id, co.obligacion_id, ?, 'pendiente', ?
       FROM cliente_obligaciones co JOIN clientes c ON c.id = co.cliente_id AND c.activo = 1
       WHERE co.obligacion_id = ?`,
      [periodo, fecha, obligacion.id]
    );
  }
}

/**
 * Tablero del mes: clientes activos del alcance (con búsqueda, filtros y paginación) y, por cada uno, sus obligaciones
 * activas con la fila del periodo si existe (si no, `pendiente` sin fechas). Un cliente sin obligaciones sale con lista vacía.
 * @param {string} periodo - AAAA-MM ya validado.
 * @param {{ id: number|string, rol: string }} usuario - `req.user`.
 * @param {{ q: string, pagina: number, limite: number, contadorId?: number|null, semaforo?: string|null, conTotales?: boolean, orden?: 'nombre'|'fecha_limite' }} opciones
 *   Ya acotadas y validadas por el controlador (`contadorId` y `conTotales` solo con alcance total).
 * @param {Date} [hoy] - Fecha local de hoy (se inyecta en pruebas).
 * @returns {Promise<{ total: number, clientes: Array<Object>, totales?: Object }>}
 */
async function listarTablero(periodo, usuario, { q, pagina, limite, contadorId = null, semaforo = null, conTotales = false, orden = 'nombre' }, hoy = new Date()) {
  await generarCeldasDelMes(periodo, hoy);
  const condicion = condicionDeElegibles(usuario);
  const corte = fechasDeCorte(hoy);
  let donde = `clientes.activo = 1 AND ${condicion.sql}`;
  const params = [...condicion.params];
  if (contadorId !== null) {
    donde += ' AND EXISTS (SELECT 1 FROM cliente_contador cf WHERE cf.cliente_id = clientes.id AND cf.usuario_id = ?)';
    params.push(contadorId);
  }
  if (q) {
    donde += " AND (clientes.nombre LIKE ? OR clientes.clave LIKE ?)";
    const patron = `%${escaparLike(q)}%`;
    params.push(patron, patron);
  }
  if (semaforo) {
    const condicionSemaforo = condicionDeSemaforo(semaforo, periodo, corte);
    donde += ` AND ${condicionSemaforo.sql}`;
    params.push(...condicionSemaforo.params);
  }
  const totales = conTotales ? await totalesDelTablero(periodo, { condicion, contadorId, corte }) : null;
  const incluirTotales = (resultado) => (totales ? { ...resultado, totales } : resultado);
  const [{ total }] = await query(`SELECT COUNT(*) AS total FROM clientes WHERE ${donde}`, params);
  // Rebanada 122: con `fecha_limite`, primero la fecha abierta más cercana del mes; sin ninguna, al final; empate por nombre.
  const fechaMasCercana = `(SELECT MIN(cu.fecha_limite) FROM cliente_obligaciones co
      JOIN cumplimiento_obligaciones o ON o.id = co.obligacion_id AND o.activo = 1
      JOIN cumplimientos cu ON cu.cliente_id = co.cliente_id AND cu.obligacion_id = co.obligacion_id AND cu.periodo = ?
      WHERE co.cliente_id = clientes.id AND cu.estado IN ('pendiente', 'en_proceso') AND cu.fecha_limite IS NOT NULL)`;
  const ordenSql =
    orden === 'fecha_limite'
      ? `${fechaMasCercana} IS NULL ASC, ${fechaMasCercana} ASC, nombre ASC, id ASC`
      : 'nombre ASC, id ASC';
  const paramsOrden = orden === 'fecha_limite' ? [periodo, periodo] : [];
  const clientes = await query(
    `SELECT id, clave, nombre FROM clientes WHERE ${donde} ORDER BY ${ordenSql} LIMIT ? OFFSET ?`,
    [...params, ...paramsOrden, limite, (pagina - 1) * limite]
  );
  if (clientes.length === 0) return incluirTotales({ total: Number(total), clientes: [] });

  const marcas = clientes.map(() => '?').join(', ');
  const celdas = await query(
    `SELECT co.cliente_id, o.id AS obligacion_id, o.nombre, cu.periodo, cu.estado, cu.observaciones,
            DATE_FORMAT(cu.fecha_limite, '%Y-%m-%d') AS fecha_limite,
            DATE_FORMAT(cu.fecha_cumplimiento, '%Y-%m-%d') AS fecha_cumplimiento
     FROM cliente_obligaciones co
     JOIN cumplimiento_obligaciones o ON o.id = co.obligacion_id AND o.activo = 1
     LEFT JOIN cumplimientos cu ON cu.cliente_id = co.cliente_id AND cu.obligacion_id = co.obligacion_id AND cu.periodo = ?
     WHERE co.cliente_id IN (${marcas})
     ORDER BY o.id ASC`,
    [periodo, ...clientes.map((c) => c.id)]
  );
  return incluirTotales({
    total: Number(total),
    clientes: clientes.map((cliente) => ({
      id: cliente.id,
      clave: cliente.clave,
      nombre: cliente.nombre,
      obligaciones: celdas
        .filter((celda) => celda.cliente_id === cliente.id)
        .map((celda) => aCelda({ ...celda, periodo })),
    })),
  });
}

/**
 * Guarda (inserta o actualiza) la celda de un cliente, obligación y mes. Una sola fila por combinación.
 * @param {number} clienteId - Id del cliente.
 * @param {number} obligacionId - Id de la obligación.
 * @param {string} periodo - AAAA-MM.
 * @param {{ estado: string, fecha_limite: string|null, fecha_cumplimiento: string|null, observaciones: string|null }} datos - Ya validados.
 * @param {{ id: number|string, rol: string }} usuario - `req.user`.
 * @returns {Promise<{ fueraDeAlcance: true }|{ noAsignada: true }|{ celda: Object }>}
 */
async function guardarCelda(clienteId, obligacionId, periodo, datos, usuario) {
  return conTransaccion(async (ejecutar) => {
    if (!(await clienteEnAlcance(clienteId, usuario, ejecutar))) return { fueraDeAlcance: true };
    const asignada = await ejecutar(
      `SELECT 1 FROM cliente_obligaciones co JOIN cumplimiento_obligaciones o ON o.id = co.obligacion_id AND o.activo = 1
       WHERE co.cliente_id = ? AND co.obligacion_id = ?`,
      [clienteId, obligacionId]
    );
    if (asignada.length === 0) return { noAsignada: true };
    await ejecutar(
      `INSERT INTO cumplimientos (cliente_id, obligacion_id, periodo, estado, fecha_limite, fecha_cumplimiento, observaciones, actualizado_por)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE estado = VALUES(estado), fecha_limite = VALUES(fecha_limite),
         fecha_cumplimiento = VALUES(fecha_cumplimiento), observaciones = VALUES(observaciones), actualizado_por = VALUES(actualizado_por)`,
      [clienteId, obligacionId, periodo, datos.estado, datos.fecha_limite, datos.fecha_cumplimiento, datos.observaciones, Number(usuario.id)]
    );
    const [fila] = await ejecutar(
      `SELECT obligacion_id, periodo, estado, observaciones,
              DATE_FORMAT(fecha_limite, '%Y-%m-%d') AS fecha_limite,
              DATE_FORMAT(fecha_cumplimiento, '%Y-%m-%d') AS fecha_cumplimiento
       FROM cumplimientos WHERE cliente_id = ? AND obligacion_id = ? AND periodo = ?`,
      [clienteId, obligacionId, periodo]
    );
    const { nombre, ...celda } = aCelda(fila);
    return { celda };
  });
}

/**
 * Rebanada 123: marca una obligación como presentada o pagada en varios clientes del mes (todo o nada por transacción).
 * Solo aplica a clientes activos del alcance con la obligación asignada; a los demás los omite con su motivo
 * (`fuera_de_alcance` incluye ids inexistentes e inactivos, para no revelar cuáles existen). Escribe solo estado,
 * fecha de cumplimiento y `actualizado_por`: no toca observaciones ni la fecha límite de una celda que ya existe; si la
 * celda no existe nace con la fecha límite propuesta del catálogo (o sin ella).
 * @param {{ periodo: string, obligacionId: number, estado: 'presentado'|'pagado', fechaCumplimiento: string, clienteIds: number[] }} datos
 * @param {{ id: number|string, rol: string }} usuario - `req.user`.
 * @returns {Promise<{ obligacionInvalida: true }|{ actualizados: number, omitidos: Array<{ cliente_id: number, motivo: string }> }>}
 */
async function guardarMasivo({ periodo, obligacionId, estado, fechaCumplimiento, clienteIds }, usuario) {
  return conTransaccion(async (ejecutar) => {
    const [obligacion] = await ejecutar('SELECT dia_limite FROM cumplimiento_obligaciones WHERE id = ? AND activo = 1', [obligacionId]);
    if (!obligacion) return { obligacionInvalida: true };
    const marcas = clienteIds.map(() => '?').join(', ');
    const condicion = condicionDeElegibles(usuario);
    const enAlcance = await ejecutar(`SELECT id FROM clientes WHERE activo = 1 AND id IN (${marcas}) AND ${condicion.sql}`, [
      ...clienteIds,
      ...condicion.params,
    ]);
    const idsEnAlcance = new Set(enAlcance.map((fila) => Number(fila.id)));
    const asignados = new Set(
      (await ejecutar(`SELECT cliente_id FROM cliente_obligaciones WHERE obligacion_id = ? AND cliente_id IN (${marcas})`, [obligacionId, ...clienteIds])).map(
        (fila) => Number(fila.cliente_id)
      )
    );
    const fechaLimite = calcularFechaLimite(periodo, obligacion.dia_limite);
    const omitidos = [];
    let actualizados = 0;
    for (const clienteId of clienteIds) {
      if (!idsEnAlcance.has(clienteId)) {
        omitidos.push({ cliente_id: clienteId, motivo: 'fuera_de_alcance' });
      } else if (!asignados.has(clienteId)) {
        omitidos.push({ cliente_id: clienteId, motivo: 'sin_obligacion' });
      } else {
        await ejecutar(
          `INSERT INTO cumplimientos (cliente_id, obligacion_id, periodo, estado, fecha_limite, fecha_cumplimiento, actualizado_por)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE estado = VALUES(estado), fecha_cumplimiento = VALUES(fecha_cumplimiento), actualizado_por = VALUES(actualizado_por)`,
          [clienteId, obligacionId, periodo, estado, fechaLimite, fechaCumplimiento, Number(usuario.id)]
        );
        actualizados += 1;
      }
    }
    return { actualizados, omitidos };
  });
}

module.exports = {
  listarContadoresConClientes,
  listarObligaciones,
  listarObligacionesConDia,
  actualizarDiaLimite,
  clienteEnAlcance,
  obligacionesDeCliente,
  reemplazarObligaciones,
  listarTablero,
  guardarCelda,
  guardarMasivo,
};
