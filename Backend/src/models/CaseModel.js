const { query } = require('../config/db');
const { formatLocalDate, nowLocal, formatearFechaISO } = require('../utils/dateUtils');
const { nombreDe } = require('./ClienteModel');

/**
 * Busca un caso por su ID.
 * RF-14, RF-16.
 * @param {number} id - ID del caso.
 * @returns {Promise<Object|null>} El caso encontrado o null.
 */
async function findById(id) {
  const rows = await query('SELECT * FROM casos WHERE id = ?', [id]);
  return rows.length > 0 ? rows[0] : null;
}

/**
 * Devuelve los casos asignados a un contador.
 * RF-14, RF-15.
 * @param {number} contadorId - ID del contador.
 * @param {{ soloImportantes?: boolean }} [opciones] - solo los casos marcados como importantes.
 * @returns {Promise<Array>} Lista de casos del contador.
 */
async function findByCounter(contadorId, { soloImportantes = false } = {}) {
  const rows = await query(
    `SELECT * FROM casos WHERE contador_id = ?${soloImportantes ? ' AND importante = 1' : ''} ORDER BY id DESC`,
    [contadorId]
  );
  return rows;
}

// Casos escalados: los que un contador marcó como importantes en la cuenta de uno de sus auxiliares.
// El auxiliar no puede marcar «Importante»; así el caso llega al administrador bajo su contador.
const ESCALADOS_DE_SUS_AUXILIARES =
  '(c.importante = 1 AND c.contador_id IN (SELECT auxiliar_id FROM contador_auxiliar WHERE contador_id = ?))';

/**
 * Casos que el administrador ve de una cuenta: los propios y, si es un contador, los casos
 * escalados de sus auxiliares. Cada caso trae `nombre_contador` (su dueño).
 * @param {number} usuarioId - ID del contador o del auxiliar.
 * @param {{ soloImportantes?: boolean }} [opciones] - de los propios, solo los importantes.
 * @returns {Promise<Array>} Casos, del más reciente al más antiguo.
 */
async function findParaAdministrador(usuarioId, { soloImportantes = false, soloPropios = false } = {}) {
  // Modo despacho completo (105): solo los casos de la cuenta, sin importar si son importantes.
  if (soloPropios) return query('SELECT c.*, u.nombre AS nombre_contador FROM casos c JOIN usuarios u ON u.id = c.contador_id WHERE c.contador_id = ? ORDER BY c.id DESC', [usuarioId]);
  return query(
    `SELECT c.*, u.nombre AS nombre_contador
     FROM casos c
     JOIN usuarios u ON u.id = c.contador_id
     WHERE (c.contador_id = ?${soloImportantes ? ' AND c.importante = 1' : ''})
        OR ${ESCALADOS_DE_SUS_AUXILIARES}
     ORDER BY c.id DESC`,
    [usuarioId, usuarioId]
  );
}

/**
 * Casos importantes de todos los contadores y los escalados de sus auxiliares (calendario del
 * administrador). Un auxiliar sin contador no escala nada. Cada caso trae `nombre_contador` (su
 * dueño) y, si el dueño es auxiliar, el contador que apoya. Las fechas DATE salen en AAAA-MM-DD.
 * @returns {Promise<Array>} Casos importantes, del más reciente al más antiguo.
 */
async function findImportantesParaCalendario() {
  return query(
    `SELECT c.id, c.contador_id, c.cliente, c.cliente_id, c.estado, c.prioridad, c.importante, c.descripcion, c.observaciones,
            DATE_FORMAT(c.fecha_inicio, '%Y-%m-%d') AS fecha_inicio,
            DATE_FORMAT(c.fecha_vencimiento, '%Y-%m-%d') AS fecha_vencimiento,
            c.creado_en, c.actualizado_en, c.en_proceso_en,
            u.nombre AS nombre_contador,
            apoyado.id AS contador_que_apoya_id,
            apoyado.nombre AS contador_que_apoya
     FROM casos c
     JOIN usuarios u ON u.id = c.contador_id
     LEFT JOIN contador_auxiliar ca ON ca.auxiliar_id = c.contador_id
     LEFT JOIN usuarios apoyado ON apoyado.id = ca.contador_id
     WHERE c.importante = 1
       AND (u.rol = 'contador' OR (u.rol = 'auxiliar' AND apoyado.id IS NOT NULL))
     ORDER BY c.id DESC`
  );
}

/**
 * Devuelve los casos del equipo de un contador (casos en conjunto): los suyos, los de sus
 * auxiliares y los de los contadores a los que apoya como auxiliar, sin duplicados.
 * `solo_estado` es true en los casos de un contador al que apoya: ahí solo cambia el estado.
 * En los propios y en los de sus auxiliares la edición es completa.
 * RF-AX-07.
 * @param {number} contadorId - ID del contador.
 * @param {{ soloImportantes?: boolean }} [opciones] - solo los casos marcados como importantes.
 * @returns {Promise<Array>} Casos con nombre_contador (dueño) y solo_estado (boolean).
 */
async function findByCounterYAuxiliares(contadorId, { soloImportantes = false } = {}) {
  const filtroImportante = soloImportantes ? ' AND c.importante = 1' : '';
  const rows = await query(
    `SELECT c.*, u.nombre AS nombre_contador,
       NOT (c.contador_id = ? OR c.contador_id IN (
         SELECT auxiliar_id FROM contador_auxiliar WHERE contador_id = ?
       )) AS solo_estado
     FROM casos c
     JOIN usuarios u ON u.id = c.contador_id
     WHERE (c.contador_id = ?
       OR c.contador_id IN (SELECT auxiliar_id FROM contador_auxiliar WHERE contador_id = ?)
       OR c.contador_id IN (SELECT contador_id FROM contador_auxiliar WHERE auxiliar_id = ?)
     )${filtroImportante}
     ORDER BY c.id DESC`,
    [contadorId, contadorId, contadorId, contadorId, contadorId]
  );
  return rows.map((fila) => ({ ...fila, solo_estado: Boolean(Number(fila.solo_estado)) }));
}

/**
 * Devuelve el conteo de casos por estado para un contador, incluyendo ceros.
 * Cuenta sus casos y los escalados de sus auxiliares.
 * RF-13.
 * @param {number} contadorId - ID del contador.
 * @param {{ soloImportantes?: boolean }} [opciones] - contar solo los casos marcados como importantes.
 * @returns {Promise<{pendiente: number, en_proceso: number, finalizado: number}>} Conteos por estado.
 */
async function countByStatus(contadorId, { soloImportantes = false, soloPropios = false } = {}) {
  // Modo despacho completo (105): solo los casos de la cuenta, sin los escalados de sus auxiliares.
  const rows = soloPropios
    ? await query('SELECT c.estado, COUNT(*) AS cantidad FROM casos c WHERE c.contador_id = ? GROUP BY c.estado', [contadorId])
    : await query(
        `SELECT c.estado, COUNT(*) AS cantidad
     FROM casos c
     WHERE (c.contador_id = ?${soloImportantes ? ' AND c.importante = 1' : ''})
        OR ${ESCALADOS_DE_SUS_AUXILIARES}
     GROUP BY c.estado`,
        [contadorId, contadorId]
      );

  const conteos = { pendiente: 0, en_proceso: 0, finalizado: 0 };
  rows.forEach((row) => {
    if (row.estado === 'Pendiente') {
      conteos.pendiente = row.cantidad;
    } else if (row.estado === 'En proceso') {
      conteos.en_proceso = row.cantidad;
    } else if (row.estado === 'Finalizado') {
      conteos.finalizado = row.cantidad;
    }
  });
  return conteos;
}

/** Campos del resumen de casos de un contador (dashboard del administrador). */
const CAMPOS_RESUMEN = ['pendiente', 'en_proceso', 'finalizado', 'abiertos', 'vencidos', 'alta_abiertos'];

/**
 * Resumen de casos de cada contador en una sola consulta, con ceros para quien no tiene casos.
 * Vencido = vencimiento anterior a `hoy` y no finalizado; alta abierta = prioridad Alta no finalizada.
 * Solo cuentan las cuentas con rol contador; cada una suma los casos escalados de sus auxiliares.
 * @param {string} hoy - Fecha AAAA-MM-DD de hoy en hora local.
 * @param {{ soloImportantes?: boolean }} [opciones] - contar solo los casos marcados como importantes.
 * @returns {Promise<Array<{contador_id: number, pendiente: number, en_proceso: number, finalizado: number, abiertos: number, vencidos: number, alta_abiertos: number}>>}
 */
async function resumenPorContador(hoy, { soloImportantes = false, despachoCompleto = false } = {}) {
  const filtroImportante = soloImportantes ? ' AND c.importante = 1' : '';
  // Modo despacho completo (105): una fila por contador y por auxiliar, cada una con solo sus casos.
  const rows = despachoCompleto
    ? await query(
        `SELECT u.id AS contador_id,
            SUM(c.estado = 'Pendiente') AS pendiente,
            SUM(c.estado = 'En proceso') AS en_proceso,
            SUM(c.estado = 'Finalizado') AS finalizado,
            SUM(c.estado <> 'Finalizado') AS abiertos,
            SUM(c.estado <> 'Finalizado' AND c.fecha_vencimiento < ?) AS vencidos,
            SUM(c.estado <> 'Finalizado' AND c.prioridad = 'Alta') AS alta_abiertos
     FROM usuarios u
     LEFT JOIN casos c ON c.contador_id = u.id
     WHERE u.rol IN ('contador', 'auxiliar')
     GROUP BY u.id
     ORDER BY u.id`,
        [hoy]
      )
    : await query(
    `SELECT u.id AS contador_id,
            SUM(c.estado = 'Pendiente') AS pendiente,
            SUM(c.estado = 'En proceso') AS en_proceso,
            SUM(c.estado = 'Finalizado') AS finalizado,
            SUM(c.estado <> 'Finalizado') AS abiertos,
            SUM(c.estado <> 'Finalizado' AND c.fecha_vencimiento < ?) AS vencidos,
            SUM(c.estado <> 'Finalizado' AND c.prioridad = 'Alta') AS alta_abiertos
     FROM usuarios u
     LEFT JOIN casos c ON (c.contador_id = u.id${filtroImportante})
       OR (c.importante = 1 AND c.contador_id IN (
         SELECT ca.auxiliar_id FROM contador_auxiliar ca WHERE ca.contador_id = u.id
       ))
     WHERE u.rol = 'contador'
     GROUP BY u.id
     ORDER BY u.id`,
    [hoy]
  );

  // SUM llega como texto (DECIMAL) o null sin casos: se normaliza a número.
  return rows.map((row) => {
    const fila = { contador_id: row.contador_id };
    for (const campo of CAMPOS_RESUMEN) fila[campo] = Number(row[campo]) || 0;
    return fila;
  });
}

/**
 * Crea un nuevo caso y devuelve el ID insertado.
 * RF-17, RF-18.
 * @param {Object} datos - Datos del caso: contador_id, cliente, estado, prioridad, creado_en, actualizado_en.
 * @param {Function} [ejecutar] - `query` o la función de una transacción (`conTransaccion`).
 * @returns {Promise<number>} ID del caso insertado.
 */
async function create({ contador_id, cliente, cliente_id = null, estado, prioridad, importante = false, creado_en, actualizado_en, fecha_inicio, fecha_vencimiento, descripcion, observaciones }, ejecutar = query) {
  const ahora = formatLocalDate(nowLocal());
  // Las columnas son DATE: se envía solo la fecha, nunca una fecha con hora.
  const hoy = formatearFechaISO(nowLocal());
  // Rebanada 63a: con `cliente_id` el texto es la copia del nombre del catálogo.
  if (cliente_id !== null && cliente_id !== undefined) cliente = await nombreDe(cliente_id, ejecutar);
  const result = await ejecutar(
    `INSERT INTO casos (contador_id, cliente, cliente_id, estado, prioridad, importante, descripcion, observaciones, fecha_inicio, fecha_vencimiento, creado_en, actualizado_en)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      contador_id,
      cliente,
      cliente_id ?? null,
      estado,
      prioridad,
      importante,
      descripcion,
      observaciones,
      fecha_inicio || hoy,
      fecha_vencimiento || hoy,
      creado_en || ahora,
      actualizado_en || ahora,
    ]
  );
  return result.insertId;
}

/**
 * Actualiza el estado de un caso.
 * RF-22.
 * @param {number} id - ID del caso.
 * @param {string} estado - Nuevo estado (Pendiente, En proceso, Finalizado).
 */
async function updateStatus(id, estado) {
  const ahora = formatLocalDate(nowLocal());
  await query(
    'UPDATE casos SET estado = ?, actualizado_en = ? WHERE id = ?',
    [estado, ahora, id]
  );
}

/**
 * Actualiza la prioridad de un caso.
 * RF-22.
 * @param {number} id - ID del caso.
 * @param {string} prioridad - Nueva prioridad (Alta, Media, Baja).
 */
async function updatePriority(id, prioridad) {
  const ahora = formatLocalDate(nowLocal());
  await query(
    'UPDATE casos SET prioridad = ?, actualizado_en = ? WHERE id = ?',
    [prioridad, ahora, id]
  );
}

// Columnas que updatePatch puede cambiar; cualquier otra clave se ignora.
const COLUMNAS_EDITABLES = [
  'cliente',
  'cliente_id',
  'estado',
  'prioridad',
  'fecha_inicio',
  'fecha_vencimiento',
  'descripcion',
  'observaciones',
  'importante',
];

/**
 * Actualiza los campos editables de un caso en un solo UPDATE,
 * que es atómico: o se guardan todos los campos o ninguno.
 * Solo toca los campos definidos; si no viene ninguno, no hace nada.
 * @param {number} id - ID del caso.
 * @param {Object} campos - { cliente, estado, prioridad, fecha_inicio, fecha_vencimiento (AAAA-MM-DD),
 *   descripcion, observaciones }, todos opcionales; null guarda NULL.
 * @param {Function} [ejecutar] - `query` o la función de una transacción (`conTransaccion`).
 * @returns {Promise<void>}
 */
async function updatePatch(id, campos = {}, ejecutar = query) {
  const asignaciones = [];
  const valores = [];
  // Rebanada 63a: con `cliente_id` el texto se copia del catálogo; si solo cambia el texto, el vínculo
  // se quita (el texto nuevo ya no es el del cliente ligado). MariaDB evalúa los SET de izquierda a
  // derecha, así que `cliente_id` va antes de `cliente` para comparar con el texto anterior.
  if (campos.cliente_id !== undefined && campos.cliente_id !== null) {
    campos = { ...campos, cliente: await nombreDe(campos.cliente_id, ejecutar) };
  } else if (campos.cliente !== undefined && campos.cliente_id === undefined) {
    asignaciones.push('cliente_id = IF(cliente = ?, cliente_id, NULL)');
    valores.push(campos.cliente);
  }
  for (const columna of COLUMNAS_EDITABLES) {
    const valor = campos[columna];
    if (valor !== undefined) {
      asignaciones.push(`${columna} = ?`);
      valores.push(valor);
    }
  }

  if (asignaciones.length === 0) {
    return;
  }

  const ahora = formatLocalDate(nowLocal());
  // Solo la primera vez que pasa a «En proceso»: si ya tiene fecha, se conserva
  if (campos.estado === 'En proceso') {
    asignaciones.push('en_proceso_en = COALESCE(en_proceso_en, ?)');
    valores.push(ahora);
  }

  await ejecutar(`UPDATE casos SET ${asignaciones.join(', ')}, actualizado_en = ? WHERE id = ?`, [...valores, ahora, id]);
}

/**
 * Cambia el dueño de un caso con un UPDATE condicional: solo si el dueño sigue siendo el leído
 * y quien lo recibe y quien lo pierde siguen en el equipo del contador (o son él).
 * Solo toca `contador_id` y `actualizado_en`.
 * @param {number} id - ID del caso.
 * @param {{ anteriorId: number, nuevoId: number, contadorId: number }} datos - dueño leído, nuevo dueño y contador que pasa el caso.
 * @param {Function} [ejecutar] - `query` o la función de una transacción (`conTransaccion`).
 * @returns {Promise<boolean>} true si el caso cambió de dueño; false si algo cambió mientras tanto.
 */
async function cambiarResponsable(id, { anteriorId, nuevoId, contadorId }, ejecutar = query) {
  const enEquipo = '(? = ? OR EXISTS (SELECT 1 FROM contador_auxiliar WHERE contador_id = ? AND auxiliar_id = ?))';
  const resultado = await ejecutar(
    `UPDATE casos SET contador_id = ?, actualizado_en = ?
      WHERE id = ? AND contador_id = ? AND ${enEquipo} AND ${enEquipo}`,
    [
      nuevoId,
      formatLocalDate(nowLocal()),
      id,
      anteriorId,
      nuevoId, contadorId, contadorId, nuevoId,
      anteriorId, contadorId, contadorId, anteriorId,
    ]
  );
  return resultado.affectedRows === 1;
}

/**
 * Pasa un caso a otra cuenta sin exigir que sean del mismo equipo (rebanada 105: contador con «Resumen del despacho»).
 * UPDATE condicional: solo cambia si el dueño sigue siendo `anteriorId` y el destino es una cuenta de contador o
 * auxiliar. No toca la relación contador-auxiliar.
 * @param {number} id - ID del caso.
 * @param {{ anteriorId: number, nuevoId: number }} datos - Dueño leído y dueño nuevo.
 * @param {Function} [ejecutar] - `query` o la función de una transacción.
 * @returns {Promise<boolean>} true si cambió; false si algo cambió desde la lectura o el destino no es válido.
 */
async function cambiarResponsableDespacho(id, { anteriorId, nuevoId }, ejecutar = query) {
  const resultado = await ejecutar(
    `UPDATE casos SET contador_id = ?, actualizado_en = ?
      WHERE id = ? AND contador_id = ?
        AND EXISTS (SELECT 1 FROM usuarios WHERE id = ? AND rol IN ('contador', 'auxiliar'))`,
    [nuevoId, formatLocalDate(nowLocal()), id, anteriorId, nuevoId]
  );
  return resultado.affectedRows === 1;
}

/**
 * Casos de una cuenta que todavía no tienen cliente del catálogo (rebanada 63c), los más recientes primero.
 * @param {number} contadorId - Dueño de los casos (`contador_id`).
 * @returns {Promise<Array<{ id: number, cliente: string }>>}
 */
async function findSinClienteDe(contadorId) {
  return query('SELECT id, cliente FROM casos WHERE contador_id = ? AND cliente_id IS NULL ORDER BY id DESC', [contadorId]);
}

/**
 * Liga un caso con un cliente del catálogo. Solo pone `cliente_id`: no cambia el texto ni la fecha de
 * actualización, y no pisa un vínculo ya puesto (UPDATE condicional).
 * @param {number} id - ID del caso.
 * @param {number} clienteId - Cliente del catálogo ya validado.
 * @returns {Promise<boolean>} true si lo ligó; false si el caso ya tenía cliente.
 */
async function ligarCliente(id, clienteId) {
  const resultado = await query('UPDATE casos SET cliente_id = ? WHERE id = ? AND cliente_id IS NULL', [clienteId, id]);
  return resultado.affectedRows === 1;
}

module.exports = { findSinClienteDe, ligarCliente, findById, findByCounter, findParaAdministrador, findImportantesParaCalendario, findByCounterYAuxiliares, countByStatus, resumenPorContador, create, updateStatus, updatePriority, updatePatch, cambiarResponsable, cambiarResponsableDespacho };
