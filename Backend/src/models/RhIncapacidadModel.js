const { query, conTransaccion } = require('../config/db');
const { CONDICION_ACCESO_RH } = require('./RhModel');

/** Incapacidades de Recursos Humanos (rebanada 142). Los días son naturales y se calculan al leer. */

const COLUMNAS = `
  i.id, i.usuario_id, i.tipo,
  DATE_FORMAT(i.fecha_inicio, '%Y-%m-%d') AS fecha_inicio,
  DATE_FORMAT(i.fecha_fin, '%Y-%m-%d') AS fecha_fin,
  DATEDIFF(i.fecha_fin, i.fecha_inicio) + 1 AS dias,
  i.folio, i.observaciones, i.registrado_por,
  DATE_FORMAT(i.creado_en, '%Y-%m-%d %H:%i:%s') AS creado_en`;

const UNIONES = `
  FROM rh_incapacidades i
  JOIN usuarios u ON u.id = i.usuario_id
  LEFT JOIN usuarios r ON r.id = i.registrado_por`;

/** @returns {Promise<Object|null>} La incapacidad con el nombre de la persona y de quien la registró. */
async function buscarPorId(id, ejecutar = query) {
  const [fila] = await ejecutar(
    `SELECT ${COLUMNAS}, u.nombre AS nombre_persona, r.nombre AS nombre_registrado_por ${UNIONES} WHERE i.id = ?`,
    [id]
  );
  return fila ?? null;
}

/**
 * Incapacidades, de la de inicio más reciente a la más antigua.
 * @param {{ usuarioId?: number, anio?: number }} [filtros] - `anio`: las que tocan ese año (aunque crucen de un año a otro).
 */
async function listar({ usuarioId, anio } = {}) {
  const condiciones = [];
  const parametros = [];
  if (usuarioId !== undefined) {
    condiciones.push('i.usuario_id = ?');
    parametros.push(usuarioId);
  }
  if (anio !== undefined) {
    condiciones.push('i.fecha_inicio <= ? AND i.fecha_fin >= ?');
    parametros.push(`${anio}-12-31`, `${anio}-01-01`);
  }
  return query(
    `SELECT ${COLUMNAS}, u.nombre AS nombre_persona, r.nombre AS nombre_registrado_por ${UNIONES}
      ${condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : ''}
      ORDER BY i.fecha_inicio DESC, i.id DESC`,
    parametros
  );
}

/** Personas que se pueden elegir: las mismas cuentas del módulo que usa Ajustes de vacaciones. */
async function listarPersonas() {
  return query(`SELECT u.id, u.nombre FROM usuarios u WHERE ${CONDICION_ACCESO_RH} ORDER BY u.nombre`);
}

/** ¿Choca con otra incapacidad de la misma persona? (comparten algún día; `excluirId` deja fuera la propia) */
async function hayTraslape(ejecutar, usuarioId, datos, excluirId = null) {
  const choques = await ejecutar(
    `SELECT id FROM rh_incapacidades
      WHERE usuario_id = ? AND fecha_inicio <= ? AND fecha_fin >= ? AND id <> ?
      LIMIT 1`,
    [usuarioId, datos.fecha_fin, datos.fecha_inicio, excluirId ?? 0]
  );
  return choques.length > 0;
}

/**
 * Registra una incapacidad si la persona tiene acceso al módulo y no se traslapa con otra suya.
 * Todo bajo el bloqueo de la fila de la cuenta, así dos peticiones iguales a la vez no pasan las dos.
 * @returns {Promise<{ id: number }|{ motivo: 'sin_acceso'|'traslape' }>}
 */
async function crearSinTraslape(usuarioId, datos, registradoPor) {
  return conTransaccion(async (ejecutar) => {
    const bloqueada = await ejecutar(
      `SELECT u.id FROM usuarios u WHERE u.id = ? AND ${CONDICION_ACCESO_RH} FOR UPDATE`,
      [usuarioId]
    );
    if (bloqueada.length === 0) return { motivo: 'sin_acceso' };
    if (await hayTraslape(ejecutar, usuarioId, datos)) return { motivo: 'traslape' };
    const resultado = await ejecutar(
      `INSERT INTO rh_incapacidades (usuario_id, tipo, fecha_inicio, fecha_fin, folio, observaciones, registrado_por)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [usuarioId, datos.tipo, datos.fecha_inicio, datos.fecha_fin, datos.folio, datos.observaciones, registradoPor]
    );
    return { id: resultado.insertId };
  });
}

/**
 * Corrige una incapacidad (no cambia a la persona) bajo el bloqueo de su cuenta.
 * @returns {Promise<'ok'|'no_existe'|'traslape'>}
 */
async function actualizarSinTraslape(id, datos) {
  return conTransaccion(async (ejecutar) => {
    const [actual] = await ejecutar('SELECT usuario_id FROM rh_incapacidades WHERE id = ?', [id]);
    if (!actual) return 'no_existe';
    await ejecutar('SELECT id FROM usuarios WHERE id = ? FOR UPDATE', [actual.usuario_id]);
    if (await hayTraslape(ejecutar, actual.usuario_id, datos, id)) return 'traslape';
    await ejecutar(
      'UPDATE rh_incapacidades SET tipo = ?, fecha_inicio = ?, fecha_fin = ?, folio = ?, observaciones = ? WHERE id = ?',
      [datos.tipo, datos.fecha_inicio, datos.fecha_fin, datos.folio, datos.observaciones, id]
    );
    return 'ok';
  });
}

module.exports = { buscarPorId, listar, listarPersonas, crearSinTraslape, actualizarSinTraslape };
