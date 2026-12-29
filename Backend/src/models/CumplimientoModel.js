const { query, conTransaccion } = require('../config/db');
const { condicionDeElegibles } = require('./ClienteModel');
const { fechasDeCorte } = require('../utils/semaforoCumplimiento');
const { fechaLimiteDeCliente, mesDeTrabajo } = require('../utils/fechaLimiteCumplimiento');
const { entregaAnualDe } = require('../utils/datosCliente');
const { seccionDe, porSeccion, condicionDeMes, condicionDeCelda, siglasYVigenciaDe } = require('../config/obligaciones');

/**
 * Cumplimientos fiscales (rebanada 104a): catálogo de obligaciones y obligaciones que aplican a cada cliente.
 * El alcance por cliente usa la regla única de `condicionDeElegibles` (administrador: todos; contador: su cartera;
 * auxiliar: su cartera o la de su contador).
 */

/**
 * @param {string|null} [periodo] - AAAA-MM: deja solo las que existen en ese periodo (rebanada 148).
 * @returns {Promise<Array<{ id: number, nombre: string, seccion: string, mes_entrega: number|null, siglas: string|null,
 *   desde: string|null, hasta: string|null }>>} Obligaciones activas
 *   del catálogo, en el orden de sus secciones (rebanada 146).
 */
async function listarObligaciones(periodo = null) {
  const delMes = periodo ? ` AND ${condicionDeMes(periodo)}` : '';
  const filas = await query(`SELECT o.id, o.nombre, o.mes_entrega FROM cumplimiento_obligaciones o WHERE o.activo = 1${delMes} ORDER BY o.id ASC`);
  return filas
    .sort(porSeccion)
    .map((fila) => ({
      id: fila.id,
      nombre: fila.nombre,
      seccion: seccionDe(fila.nombre),
      mes_entrega: fila.mes_entrega,
      ...siglasYVigenciaDe(fila.nombre),
    }));
}

/**
 * Rebanada 121: obligaciones activas con su día límite (día del mes siguiente; null = captura manual), para Ajustes.
 * @returns {Promise<Array<{ id: number, nombre: string, dia_limite: number|null, mes_entrega: number|null,
 *   desde: string|null, hasta: string|null }>>}
 */
async function listarObligacionesConDia() {
  const filas = await query('SELECT id, nombre, dia_limite, mes_entrega FROM cumplimiento_obligaciones WHERE activo = 1 ORDER BY id ASC');
  return filas.map((fila) => {
    const { desde, hasta } = siglasYVigenciaDe(fila.nombre);
    return { id: fila.id, nombre: fila.nombre, dia_limite: fila.dia_limite, mes_entrega: fila.mes_entrega, desde, hasta };
  });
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
 * @returns {Promise<number[]>} Ids de las obligaciones activas del cliente, ordenados (una retirada no se ofrece ni se puede guardar).
 */
async function obligacionesDeCliente(clienteId) {
  const filas = await query(
    `SELECT co.obligacion_id FROM cliente_obligaciones co
     JOIN cumplimiento_obligaciones o ON o.id = co.obligacion_id AND o.activo = 1
     WHERE co.cliente_id = ? ORDER BY co.obligacion_id ASC`,
    [clienteId]
  );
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
      JOIN cumplimiento_obligaciones o ON o.id = co.obligacion_id AND o.activo = 1 AND ${condicionDeCelda(periodo)}
      JOIN cumplimientos cu ON cu.cliente_id = co.cliente_id AND cu.obligacion_id = co.obligacion_id AND cu.periodo = ?
      WHERE co.cliente_id = clientes.id AND ${CELDA_ABIERTA} AND ${rango})`,
    params: [periodo, ...fechas],
  };
}

/** Valor de `contadorId` para los clientes que no lleva ningún contador ni auxiliar (rebanada 154). */
const SIN_ASIGNAR = 'sin-asignar';

/**
 * Condición de un cliente en la cartera de una persona o, con `SIN_ASIGNAR`, en la de ningún contador ni auxiliar.
 * @param {number|string} contadorId - Id de la persona o `SIN_ASIGNAR`.
 */
function condicionDeCartera(contadorId) {
  if (contadorId === SIN_ASIGNAR) {
    return {
      sql: `NOT EXISTS (SELECT 1 FROM cliente_contador cf JOIN usuarios uf ON uf.id = cf.usuario_id
        WHERE cf.cliente_id = clientes.id AND uf.rol IN ('auxiliar', 'contador'))`,
      params: [],
    };
  }
  return {
    sql: 'EXISTS (SELECT 1 FROM cliente_contador cf WHERE cf.cliente_id = clientes.id AND cf.usuario_id = ?)',
    params: [contadorId],
  };
}

/**
 * Totales del mes por obligación (celdas, no clientes) de los clientes activos del alcance, sin búsqueda ni página.
 * `pendientes` es todo lo que falta cumplir (incluye vencidas, por vencer y sin fecha); no aplica no cuenta en nada.
 * @param {string} periodo - AAAA-MM.
 * @param {{ condicion: { sql: string, params: Array }, contadorId: number|string|null, corte: { hoy: string, limitePronto: string } }} datos
 * @returns {Promise<{ vencidos: number, porVencer: number, sinFecha: number, pendientes: number, cumplidos: number }>}
 */
async function totalesDelTablero(periodo, { condicion, contadorId, corte }) {
  let donde = `clientes.activo = 1 AND ${condicion.sql}`;
  const params = [corte.hoy, corte.hoy, corte.limitePronto, periodo, ...condicion.params];
  if (contadorId !== null) {
    const cartera = condicionDeCartera(contadorId);
    donde += ` AND ${cartera.sql}`;
    params.push(...cartera.params);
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
     JOIN cumplimiento_obligaciones o ON o.id = co.obligacion_id AND o.activo = 1 AND ${condicionDeCelda(periodo)}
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

const CELDAS_POR_INSERCION = 500;

/**
 * Rebanadas 120 y 146: crea las celdas que faltan del mes de trabajo (el anterior al de hoy) con la fecha límite
 * propuesta para cada cliente, para que los totales y los avisos cuenten lo vencido sin esperar a que alguien capture
 * cada celda. Solo toca las que tienen fecha (`dia_limite` o cliente anual) y los clientes activos (`INSERT IGNORE` sobre la llave única:
 * repetible y sin tocar lo que ya existe). Si después cambia el RFC, «dictaminada» o la entrega anual, la fecha se corrige al guardar el
 * cliente (`CumplimientoFechaModel`).
 * En otros meses no hace nada, para no llenar de pendientes los meses anteriores a Cumplimientos.
 * @param {string} periodo - AAAA-MM del tablero.
 * @param {Date} hoy - Fecha local de hoy.
 */
async function generarCeldasDelMes(periodo, hoy) {
  if (periodo !== mesDeTrabajo(hoy)) return;
  const filas = await query(
    `SELECT co.cliente_id, co.obligacion_id, o.nombre, o.dia_limite, o.mes_entrega, c.rfc, c.dictaminada, c.anual_mes, c.anual_dia
     FROM cliente_obligaciones co
     JOIN clientes c ON c.id = co.cliente_id AND c.activo = 1
     JOIN cumplimiento_obligaciones o ON o.id = co.obligacion_id AND o.activo = 1 AND ${condicionDeCelda(periodo)}
     LEFT JOIN cumplimientos cu ON cu.cliente_id = co.cliente_id AND cu.obligacion_id = co.obligacion_id AND cu.periodo = ?
     WHERE cu.id IS NULL`,
    [periodo]
  );
  const nuevas = filas
    .map((fila) => [fila.cliente_id, fila.obligacion_id, periodo, fechaLimiteDeCliente(periodo, fila, fila)])
    .filter(([, , , fecha]) => fecha !== null);
  for (let i = 0; i < nuevas.length; i += CELDAS_POR_INSERCION) {
    const lote = nuevas.slice(i, i + CELDAS_POR_INSERCION);
    await query(
      `INSERT IGNORE INTO cumplimientos (cliente_id, obligacion_id, periodo, estado, fecha_limite)
       VALUES ${lote.map(() => "(?, ?, ?, 'pendiente', ?)").join(', ')}`,
      lote.flat()
    );
  }
}

/**
 * Tablero del mes: clientes activos del alcance (con búsqueda, filtros y paginación) y, por cada uno, sus obligaciones
 * activas con la fila del periodo si existe (si no, `pendiente` sin fechas). Un cliente sin obligaciones sale con lista vacía.
 * @param {string} periodo - AAAA-MM ya validado.
 * @param {{ id: number|string, rol: string }} usuario - `req.user`.
 * @param {{ q: string, pagina: number, limite: number, contadorId?: number|string|null, semaforo?: string|null, conTotales?: boolean, orden?: 'nombre'|'fecha_limite' }} opciones
 *   Ya acotadas y validadas por el controlador (`contadorId`, que puede ser `SIN_ASIGNAR`, y `conTotales` solo con alcance total).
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
    const cartera = condicionDeCartera(contadorId);
    donde += ` AND ${cartera.sql}`;
    params.push(...cartera.params);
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
      JOIN cumplimiento_obligaciones o ON o.id = co.obligacion_id AND o.activo = 1 AND ${condicionDeCelda(periodo)}
      JOIN cumplimientos cu ON cu.cliente_id = co.cliente_id AND cu.obligacion_id = co.obligacion_id AND cu.periodo = ?
      WHERE co.cliente_id = clientes.id AND cu.estado IN ('pendiente', 'en_proceso') AND cu.fecha_limite IS NOT NULL)`;
  const ordenSql =
    orden === 'fecha_limite'
      ? `${fechaMasCercana} IS NULL ASC, ${fechaMasCercana} ASC, nombre ASC, id ASC`
      : 'nombre ASC, id ASC';
  const paramsOrden = orden === 'fecha_limite' ? [periodo, periodo] : [];
  const clientes = await query(
    `SELECT id, clave, nombre, dictaminada, anual_mes, anual_dia FROM clientes WHERE ${donde} ORDER BY ${ordenSql} LIMIT ? OFFSET ?`,
    [...params, ...paramsOrden, limite, (pagina - 1) * limite]
  );
  if (clientes.length === 0) return incluirTotales({ total: Number(total), clientes: [] });

  const marcas = clientes.map(() => '?').join(', ');
  const celdas = await query(
    `SELECT co.cliente_id, o.id AS obligacion_id, o.nombre, cu.periodo, cu.estado, cu.observaciones,
            DATE_FORMAT(cu.fecha_limite, '%Y-%m-%d') AS fecha_limite,
            DATE_FORMAT(cu.fecha_cumplimiento, '%Y-%m-%d') AS fecha_cumplimiento
     FROM cliente_obligaciones co
     JOIN cumplimiento_obligaciones o ON o.id = co.obligacion_id AND o.activo = 1 AND ${condicionDeCelda(periodo)}
     LEFT JOIN cumplimientos cu ON cu.cliente_id = co.cliente_id AND cu.obligacion_id = co.obligacion_id AND cu.periodo = ?
     WHERE co.cliente_id IN (${marcas})
     ORDER BY o.id ASC`,
    [periodo, ...clientes.map((c) => c.id)]
  );
  celdas.sort(porSeccion);
  return incluirTotales({
    total: Number(total),
    clientes: clientes.map((cliente) => ({
      id: cliente.id,
      clave: cliente.clave,
      nombre: cliente.nombre,
      dictaminada: Boolean(cliente.dictaminada),
      entrega_anual: entregaAnualDe(cliente),
      obligaciones: celdas
        .filter((celda) => celda.cliente_id === cliente.id)
        .map((celda) => aCelda({ ...celda, periodo })),
    })),
  });
}

/**
 * Rebanada 124: lee la celda guardada y la bloquea hasta el final de la transacción, para compararla con lo que se va a escribir.
 * @param {Function} ejecutar - Función de la transacción.
 * @returns {Promise<{ estado: string, fecha_limite: string|null, fecha_cumplimiento: string|null, observaciones: string|null }|null>}
 *   null si la celda todavía no existe.
 */
async function leerCeldaGuardada(ejecutar, clienteId, obligacionId, periodo) {
  const [fila] = await ejecutar(
    `SELECT estado, observaciones, DATE_FORMAT(fecha_limite, '%Y-%m-%d') AS fecha_limite,
            DATE_FORMAT(fecha_cumplimiento, '%Y-%m-%d') AS fecha_cumplimiento
     FROM cumplimientos WHERE cliente_id = ? AND obligacion_id = ? AND periodo = ? FOR UPDATE`,
    [clienteId, obligacionId, periodo]
  );
  return fila ? { ...fila, observaciones: fila.observaciones || null } : null;
}

// Una celda que no existe se ve como «Pendiente» sin datos: guardarla así no es un cambio.
const CELDA_VACIA = { estado: 'pendiente', fecha_limite: null, fecha_cumplimiento: null, observaciones: null };

/**
 * Rebanada 124: escribe en `cumplimientos_historial` una fila con lo que cambió, solo si algo cambió de verdad. Usa la
 * función de la transacción de quien guarda, así el historial y la celda se confirman o se revierten juntos.
 * @param {Function} ejecutar - Función de la transacción.
 * @param {{ clienteId: number, obligacionId: number, periodo: string, usuarioId: number, origen: 'celda'|'masivo',
 *   antes: Object|null, despues: Object }} datos - `antes` es la celda guardada (null si no existía) y `despues`, lo que queda.
 * @returns {Promise<boolean>} true si se escribió una fila.
 */
async function registrarCambioDeCelda(ejecutar, { clienteId, obligacionId, periodo, usuarioId, origen, antes, despues }) {
  const base = antes || CELDA_VACIA;
  const cambioObservaciones = (base.observaciones || null) !== (despues.observaciones || null);
  const cambio =
    base.estado !== despues.estado ||
    (base.fecha_limite || null) !== (despues.fecha_limite || null) ||
    (base.fecha_cumplimiento || null) !== (despues.fecha_cumplimiento || null) ||
    cambioObservaciones;
  if (!cambio) return false;
  await ejecutar(
    `INSERT INTO cumplimientos_historial
       (cliente_id, obligacion_id, periodo, usuario_id, origen, estado_anterior, estado_nuevo,
        fecha_limite_anterior, fecha_limite_nueva, fecha_cumplimiento_anterior, fecha_cumplimiento_nueva, cambio_observaciones)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      clienteId,
      obligacionId,
      periodo,
      usuarioId,
      origen,
      antes ? antes.estado : null,
      despues.estado,
      antes ? antes.fecha_limite || null : null,
      despues.fecha_limite || null,
      antes ? antes.fecha_cumplimiento || null : null,
      despues.fecha_cumplimiento || null,
      cambioObservaciones ? 1 : 0,
    ]
  );
  return true;
}

const LIMITE_HISTORIAL = 50;

/**
 * Rebanada 124: últimos cambios de una celda, el más reciente primero. Si la cuenta de quien cambió ya no existe,
 * su nombre sale como «Usuario eliminado». Las observaciones solo traen el indicador `cambio_observaciones`.
 * @param {number} clienteId - Id del cliente (ya verificado en el alcance).
 * @param {number} obligacionId - Id de la obligación.
 * @param {string} periodo - AAAA-MM.
 * @returns {Promise<Object[]>} Hasta 50 entradas; fechas en AAAA-MM-DD y `creado_en` en hora local AAAA-MM-DD HH:mm:ss.
 */
async function listarHistorial(clienteId, obligacionId, periodo) {
  const filas = await query(
    `SELECT h.id, h.origen, h.estado_anterior, h.estado_nuevo, h.cambio_observaciones,
            DATE_FORMAT(h.fecha_limite_anterior, '%Y-%m-%d') AS fecha_limite_anterior,
            DATE_FORMAT(h.fecha_limite_nueva, '%Y-%m-%d') AS fecha_limite_nueva,
            DATE_FORMAT(h.fecha_cumplimiento_anterior, '%Y-%m-%d') AS fecha_cumplimiento_anterior,
            DATE_FORMAT(h.fecha_cumplimiento_nueva, '%Y-%m-%d') AS fecha_cumplimiento_nueva,
            DATE_FORMAT(h.creado_en, '%Y-%m-%d %H:%i:%s') AS creado_en,
            COALESCE(u.nombre, 'Usuario eliminado') AS usuario_nombre
     FROM cumplimientos_historial h LEFT JOIN usuarios u ON u.id = h.usuario_id
     WHERE h.cliente_id = ? AND h.obligacion_id = ? AND h.periodo = ?
     ORDER BY h.id DESC LIMIT ${LIMITE_HISTORIAL}`,
    [clienteId, obligacionId, periodo]
  );
  return filas.map((fila) => ({ ...fila, id: Number(fila.id), cambio_observaciones: fila.cambio_observaciones === 1 }));
}

const TOPE_EXPORTACION = 5000;

/**
 * Rebanada 124: el tablero del mes completo (sin página) con RFC y contadores de cada cliente, para el CSV. Usa las mismas
 * reglas de alcance, búsqueda y filtros del listado.
 * @param {string} periodo - AAAA-MM.
 * @param {{ id: number|string, rol: string }} usuario - `req.user`.
 * @param {{ q: string, contadorId?: number|null, semaforo?: string|null, orden?: string }} opciones - Ya validadas.
 * @returns {Promise<{ demasiados: true }|{ obligaciones: Array<{ id: number, nombre: string }>, clientes: Object[] }>}
 *   `demasiados` si el filtro trae más de 5000 clientes.
 */
async function exportarTablero(periodo, usuario, opciones) {
  const { total, clientes } = await listarTablero(periodo, usuario, { ...opciones, pagina: 1, limite: TOPE_EXPORTACION, conTotales: false });
  if (total > TOPE_EXPORTACION) return { demasiados: true };
  const obligaciones = await listarObligaciones(periodo);
  if (clientes.length === 0) return { obligaciones, clientes: [] };
  const marcas = clientes.map(() => '?').join(', ');
  const ids = clientes.map((cliente) => cliente.id);
  const rfcs = new Map((await query(`SELECT id, rfc FROM clientes WHERE id IN (${marcas})`, ids)).map((fila) => [Number(fila.id), fila.rfc]));
  const contadores = new Map();
  const filas = await query(
    `SELECT cc.cliente_id, u.nombre FROM cliente_contador cc JOIN usuarios u ON u.id = cc.usuario_id
     WHERE cc.cliente_id IN (${marcas}) ORDER BY u.nombre ASC, u.id ASC`,
    ids
  );
  for (const fila of filas) {
    const lista = contadores.get(Number(fila.cliente_id)) || [];
    lista.push(fila.nombre);
    contadores.set(Number(fila.cliente_id), lista);
  }
  return {
    obligaciones,
    clientes: clientes.map((cliente) => ({ ...cliente, rfc: rfcs.get(Number(cliente.id)) || null, contadores: contadores.get(Number(cliente.id)) || [] })),
  };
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
      `SELECT 1 FROM cliente_obligaciones co
       JOIN cumplimiento_obligaciones o ON o.id = co.obligacion_id AND o.activo = 1 AND ${condicionDeCelda(periodo)}
       WHERE co.cliente_id = ? AND co.obligacion_id = ?`,
      [clienteId, obligacionId]
    );
    if (asignada.length === 0) return { noAsignada: true };
    const antes = await leerCeldaGuardada(ejecutar, clienteId, obligacionId, periodo);
    await ejecutar(
      `INSERT INTO cumplimientos (cliente_id, obligacion_id, periodo, estado, fecha_limite, fecha_cumplimiento, observaciones, actualizado_por)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE estado = VALUES(estado), fecha_limite = VALUES(fecha_limite),
         fecha_cumplimiento = VALUES(fecha_cumplimiento), observaciones = VALUES(observaciones), actualizado_por = VALUES(actualizado_por)`,
      [clienteId, obligacionId, periodo, datos.estado, datos.fecha_limite, datos.fecha_cumplimiento, datos.observaciones, Number(usuario.id)]
    );
    await registrarCambioDeCelda(ejecutar, {
      clienteId,
      obligacionId,
      periodo,
      usuarioId: Number(usuario.id),
      origen: 'celda',
      antes,
      despues: datos,
    });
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
    const [obligacion] = await ejecutar(
      `SELECT o.nombre, o.dia_limite, o.mes_entrega FROM cumplimiento_obligaciones o WHERE o.id = ? AND o.activo = 1 AND ${condicionDeMes(periodo)}`,
      [obligacionId]
    );
    if (!obligacion) return { obligacionInvalida: true };
    const marcas = clienteIds.map(() => '?').join(', ');
    const condicion = condicionDeElegibles(usuario);
    const enAlcance = await ejecutar(`SELECT id, rfc, dictaminada, anual_mes, anual_dia FROM clientes WHERE activo = 1 AND id IN (${marcas}) AND ${condicion.sql}`, [
      ...clienteIds,
      ...condicion.params,
    ]);
    const clientesEnAlcance = new Map(enAlcance.map((fila) => [Number(fila.id), fila]));
    const asignados = new Set(
      (
        await ejecutar(
          `SELECT co.cliente_id FROM cliente_obligaciones co
           JOIN cumplimiento_obligaciones o ON o.id = co.obligacion_id AND ${condicionDeCelda(periodo)}
           WHERE co.obligacion_id = ? AND co.cliente_id IN (${marcas})`,
          [obligacionId, ...clienteIds]
        )
      ).map((fila) => Number(fila.cliente_id))
    );
    // Rebanada 124: lo guardado antes, para escribir en el historial solo lo que cambia.
    const previas = new Map(
      (
        await ejecutar(
          `SELECT cliente_id, estado, observaciones, DATE_FORMAT(fecha_limite, '%Y-%m-%d') AS fecha_limite,
                  DATE_FORMAT(fecha_cumplimiento, '%Y-%m-%d') AS fecha_cumplimiento
           FROM cumplimientos WHERE obligacion_id = ? AND periodo = ? AND cliente_id IN (${marcas}) FOR UPDATE`,
          [obligacionId, periodo, ...clienteIds]
        )
      ).map((fila) => [Number(fila.cliente_id), { ...fila, observaciones: fila.observaciones || null }])
    );
    const omitidos = [];
    let actualizados = 0;
    for (const clienteId of clienteIds) {
      if (!clientesEnAlcance.has(clienteId)) {
        omitidos.push({ cliente_id: clienteId, motivo: 'fuera_de_alcance' });
      } else if (!asignados.has(clienteId)) {
        omitidos.push({ cliente_id: clienteId, motivo: 'sin_obligacion' });
      } else {
        const fechaLimite = fechaLimiteDeCliente(periodo, obligacion, clientesEnAlcance.get(clienteId));
        await ejecutar(
          `INSERT INTO cumplimientos (cliente_id, obligacion_id, periodo, estado, fecha_limite, fecha_cumplimiento, actualizado_por)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE estado = VALUES(estado), fecha_cumplimiento = VALUES(fecha_cumplimiento), actualizado_por = VALUES(actualizado_por)`,
          [clienteId, obligacionId, periodo, estado, fechaLimite, fechaCumplimiento, Number(usuario.id)]
        );
        const antes = previas.get(clienteId) || null;
        await registrarCambioDeCelda(ejecutar, {
          clienteId,
          obligacionId,
          periodo,
          usuarioId: Number(usuario.id),
          origen: 'masivo',
          antes,
          despues: {
            estado,
            fecha_limite: antes ? antes.fecha_limite : fechaLimite,
            fecha_cumplimiento: fechaCumplimiento,
            observaciones: antes ? antes.observaciones : null,
          },
        });
        actualizados += 1;
      }
    }
    return { actualizados, omitidos };
  });
}

module.exports = {
  SIN_ASIGNAR,
  listarContadoresConClientes,
  listarObligaciones,
  listarObligacionesConDia,
  actualizarDiaLimite,
  clienteEnAlcance,
  obligacionesDeCliente,
  reemplazarObligaciones,
  generarCeldasDelMes,
  listarTablero,
  guardarCelda,
  guardarMasivo,
  registrarCambioDeCelda,
  listarHistorial,
  exportarTablero,
  TOPE_EXPORTACION,
};
