const { query, conTransaccion } = require('../config/db');
const { parseFechaInicio } = require('../utils/dateUtils');
const { resumenDeSaldo, minimoDeLey } = require('../utils/rhVacaciones');

/** Solicitudes de permiso de Recursos Humanos (rebanada 140). */

/** Cuentas (alias `u`) con acceso al módulo: administradores o con fila `rh` en `usuario_modulos`. La usan vacaciones e incapacidades. */
const CONDICION_ACCESO_RH = `(u.rol = 'administrador' OR EXISTS (SELECT 1 FROM usuario_modulos m WHERE m.usuario_id = u.id AND m.modulo = 'rh'))`;

// Fechas y horas como las usa la API: DATE → AAAA-MM-DD, TIME → HH:MM, DATETIME en hora local.
const COLUMNAS = `
  s.id, s.usuario_id, s.tipo,
  DATE_FORMAT(s.fecha_inicio, '%Y-%m-%d') AS fecha_inicio,
  DATE_FORMAT(s.fecha_fin, '%Y-%m-%d') AS fecha_fin,
  TIME_FORMAT(s.hora_inicio, '%H:%i') AS hora_inicio,
  TIME_FORMAT(s.hora_fin, '%H:%i') AS hora_fin,
  s.dias_habiles, s.motivo, s.estado, s.resuelto_por,
  DATE_FORMAT(s.resuelto_en, '%Y-%m-%d %H:%i:%s') AS resuelto_en,
  s.motivo_rechazo,
  DATE_FORMAT(s.creado_en, '%Y-%m-%d %H:%i:%s') AS creado_en`;

/**
 * @param {number} id - Solicitud.
 * @param {Function} [ejecutar] - `query` o el ejecutor de una transacción.
 * @returns {Promise<Object|null>} La solicitud con el nombre de quien la pidió y de quien la resolvió.
 */
async function buscarPorId(id, ejecutar = query) {
  const [fila] = await ejecutar(
    `SELECT ${COLUMNAS}, u.nombre AS nombre_solicitante, r.nombre AS nombre_resuelto_por
       FROM rh_solicitudes s
       JOIN usuarios u ON u.id = s.usuario_id
       LEFT JOIN usuarios r ON r.id = s.resuelto_por
      WHERE s.id = ?`,
    [id]
  );
  return fila ?? null;
}

/** Solicitudes de una persona, de la más reciente a la más antigua. */
async function listarDeUsuario(usuarioId) {
  return query(`SELECT ${COLUMNAS} FROM rh_solicitudes s WHERE s.usuario_id = ? ORDER BY s.id DESC`, [usuarioId]);
}

/**
 * Solicitudes de todos para Recursos Humanos.
 * @param {'pendiente'|'historial'} vista - `pendiente`: las más antiguas primero; `historial`: aprobadas, rechazadas y canceladas, las más recientes primero.
 */
async function listarParaAprobar(vista) {
  const pendientes = vista === 'pendiente';
  return query(
    `SELECT ${COLUMNAS}, u.nombre AS nombre_solicitante, r.nombre AS nombre_resuelto_por
       FROM rh_solicitudes s
       JOIN usuarios u ON u.id = s.usuario_id
       LEFT JOIN usuarios r ON r.id = s.resuelto_por
      WHERE s.estado ${pendientes ? "= 'pendiente'" : "<> 'pendiente'"}
      ORDER BY s.id ${pendientes ? 'ASC' : 'DESC'}`
  );
}

/**
 * Guarda una solicitud si no se traslapa con otra pendiente o aprobada de la misma persona.
 * Bloquea la fila de la cuenta durante la revisión para que dos peticiones iguales a la vez no pasen las dos.
 * Dos solicitudes se traslapan si comparten algún día y, cuando ambas son por horas, también las horas
 * (las horas contiguas, como 9-11 y 11-12, no se traslapan). Un permiso de día completo choca con cualquiera de ese día.
 * @returns {Promise<number|null>} id de la solicitud creada, o null si hay traslape.
 */
async function crearSinTraslape(usuarioId, datos) {
  return conTransaccion(async (ejecutar) => {
    await ejecutar('SELECT id FROM usuarios WHERE id = ? FOR UPDATE', [usuarioId]);
    if (await hayChoque(ejecutar, usuarioId, datos)) return null;
    const resultado = await ejecutar(
      `INSERT INTO rh_solicitudes (usuario_id, fecha_inicio, fecha_fin, hora_inicio, hora_fin, motivo)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [usuarioId, datos.fecha_inicio, datos.fecha_fin, datos.hora_inicio, datos.hora_fin, datos.motivo]
    );
    return resultado.insertId;
  });
}

/** ¿Choca con una solicitud pendiente o aprobada de la misma persona? (reglas en `crearSinTraslape`) */
async function hayChoque(ejecutar, usuarioId, datos) {
  const choques = await ejecutar(
    `SELECT id FROM rh_solicitudes
      WHERE usuario_id = ? AND estado IN ('pendiente', 'aprobada')
        AND fecha_inicio <= ? AND fecha_fin >= ?
        AND (hora_inicio IS NULL OR ? IS NULL OR (hora_inicio < ? AND hora_fin > ?))
      LIMIT 1`,
    [usuarioId, datos.fecha_fin, datos.fecha_inicio, datos.hora_inicio, datos.hora_fin, datos.hora_inicio]
  );
  return choques.length > 0;
}

/** Política de días por antigüedad (`rh_vacaciones_politica`), de menor a mayor tramo. */
async function leerPolitica(ejecutar = query) {
  return ejecutar('SELECT anios_desde, dias FROM rh_vacaciones_politica ORDER BY anios_desde');
}

/** Solicitudes de vacaciones que reservan saldo (pendientes y aprobadas), con su fecha de inicio, para repartirlas por periodo. */
const SOLICITUDES_CON_SALDO = `SELECT id, DATE_FORMAT(fecha_inicio, '%Y-%m-%d') AS fecha_inicio, dias_habiles, estado FROM rh_solicitudes
  WHERE tipo = 'vacaciones' AND estado IN ('pendiente', 'aprobada')`;

/**
 * Saldo de vacaciones de una persona a `hoy`, por periodo anual: cada solicitud se descuenta del periodo más antiguo
 * que siga vigente el día en que empieza (ver `resumenDeSaldo`).
 * @param {number} usuarioId - Cuenta.
 * @param {Date} hoy - Hoy en hora local.
 * @param {Function} [ejecutar] - `query` o el ejecutor de una transacción.
 * @param {{ fechaIngreso?: string|null, agregar?: Array }} [cambio] - Fecha de ingreso hipotética y solicitudes hipotéticas
 *   (para revisar un cambio antes de guardarlo).
 */
async function saldoDeVacaciones(usuarioId, hoy, ejecutar = query, cambio = {}) {
  const [persona] = await ejecutar("SELECT DATE_FORMAT(fecha_ingreso, '%Y-%m-%d') AS fecha_ingreso FROM usuarios WHERE id = ?", [usuarioId]);
  const solicitudes = await ejecutar(`${SOLICITUDES_CON_SALDO} AND usuario_id = ?`, [usuarioId]);
  const ingreso = 'fechaIngreso' in cambio ? cambio.fechaIngreso : persona?.fecha_ingreso;
  return resumenDeSaldo({
    fechaIngreso: ingreso ? parseFechaInicio(ingreso) : null,
    hoy,
    solicitudes: [...solicitudes.map((f) => ({ ...f, dias_habiles: Number(f.dias_habiles) })), ...(cambio.agregar ?? [])],
    politica: await leerPolitica(ejecutar),
  });
}

/**
 * Guarda una solicitud de vacaciones si no choca con otra y cabe en los periodos vigentes el día en que empieza. Todo
 * bajo el mismo bloqueo de la cuenta, así dos peticiones a la vez no pasan las dos aunque juntas excedan el saldo.
 * @returns {Promise<{ id: number }|{ motivo: 'sin_ingreso'|'traslape'|'saldo', disponibles?: number }>} En `saldo`,
 *   `disponibles` son los días de esta solicitud que sí cabían.
 */
async function crearVacacionesSinTraslape(usuarioId, datos, hoy) {
  return conTransaccion(async (ejecutar) => {
    await ejecutar('SELECT id FROM usuarios WHERE id = ? FOR UPDATE', [usuarioId]);
    const saldo = await saldoDeVacaciones(usuarioId, hoy, ejecutar);
    if (!saldo.fecha_ingreso) return { motivo: 'sin_ingreso' };
    if (await hayChoque(ejecutar, usuarioId, { ...datos, hora_inicio: null, hora_fin: null })) return { motivo: 'traslape' };
    const nueva = { fecha_inicio: datos.fecha_inicio, dias_habiles: datos.dias_habiles, estado: 'pendiente' };
    const conNueva = await saldoDeVacaciones(usuarioId, hoy, ejecutar, { agregar: [nueva] });
    if (conNueva.sin_cubrir > 0) return { motivo: 'saldo', disponibles: Math.max(datos.dias_habiles - conNueva.sin_cubrir, 0) };
    const resultado = await ejecutar(
      `INSERT INTO rh_solicitudes (usuario_id, tipo, fecha_inicio, fecha_fin, motivo, dias_habiles)
       VALUES (?, 'vacaciones', ?, ?, ?, ?)`,
      [usuarioId, datos.fecha_inicio, datos.fecha_fin, datos.motivo, datos.dias_habiles]
    );
    return { id: resultado.insertId };
  });
}

/**
 * Cuentas con acceso al módulo (por `usuario_modulos` o por ser administrador) con su fecha de ingreso y saldo resumido.
 * @returns {Promise<Array>}
 */
async function listarEmpleadosConSaldo(hoy) {
  const personas = await query(
    `SELECT u.id, u.nombre, DATE_FORMAT(u.fecha_ingreso, '%Y-%m-%d') AS fecha_ingreso
       FROM usuarios u
      WHERE ${CONDICION_ACCESO_RH}
      ORDER BY u.nombre`
  );
  const solicitudes = await query(SOLICITUDES_CON_SALDO.replace('SELECT id,', 'SELECT id, usuario_id,'));
  const politica = await leerPolitica();
  return personas.map((p) => {
    const saldo = resumenDeSaldo({
      fechaIngreso: p.fecha_ingreso ? parseFechaInicio(p.fecha_ingreso) : null,
      hoy,
      solicitudes: solicitudes.filter((f) => f.usuario_id === p.id).map((f) => ({ ...f, dias_habiles: Number(f.dias_habiles) })),
      politica,
    });
    return {
      id: p.id,
      nombre: p.nombre,
      fecha_ingreso: p.fecha_ingreso,
      anios_cumplidos: saldo.anios_cumplidos,
      ganados: saldo.ganados,
      caducados: saldo.caducados,
      tomados: saldo.tomados,
      pendientes: saldo.pendientes,
      disponibles: saldo.disponibles,
    };
  });
}

/**
 * Fija o limpia la fecha de ingreso. Bajo el bloqueo de la cuenta revisa que todas sus solicitudes sigan cabiendo.
 * @returns {Promise<'ok'|'no_existe'|'saldo_negativo'>}
 */
async function fijarFechaDeIngreso(usuarioId, fechaIngreso, hoy) {
  return conTransaccion(async (ejecutar) => {
    const bloqueada = await ejecutar('SELECT id FROM usuarios WHERE id = ? FOR UPDATE', [usuarioId]);
    if (bloqueada.length === 0) return 'no_existe';
    const saldo = await saldoDeVacaciones(usuarioId, hoy, ejecutar, { fechaIngreso });
    if (saldo.sin_cubrir > 0) return 'saldo_negativo';
    await ejecutar('UPDATE usuarios SET fecha_ingreso = ? WHERE id = ?', [fechaIngreso, usuarioId]);
    return 'ok';
  });
}

/** Tramos de la política con el mínimo de ley de cada uno. */
async function listarPolitica() {
  return (await leerPolitica()).map((t) => ({ anios_desde: t.anios_desde, dias: t.dias, minimo_ley: minimoDeLey(t.anios_desde) }));
}

/** Cambia los días de un tramo. @returns {Promise<boolean>} false si el tramo no existe. */
async function fijarDiasDeTramo(aniosDesde, dias) {
  const r = await query('UPDATE rh_vacaciones_politica SET dias = ? WHERE anios_desde = ?', [dias, aniosDesde]);
  return r.affectedRows === 1;
}

/**
 * Cancela una solicitud pendiente de su dueño (UPDATE condicional).
 * @returns {Promise<boolean>} true si la cambió; false si ya no estaba pendiente.
 */
async function cancelarPendiente(id, usuarioId) {
  const r = await query(
    "UPDATE rh_solicitudes SET estado = 'cancelada' WHERE id = ? AND usuario_id = ? AND estado = 'pendiente'",
    [id, usuarioId]
  );
  return r.affectedRows === 1;
}

/**
 * Resuelve una solicitud pendiente (UPDATE condicional: solo una de dos resoluciones simultáneas la cambia).
 * @param {number} id - Solicitud.
 * @param {number} resueltoPor - Quien resuelve.
 * @param {'aprobada'|'rechazada'} estado - Resultado.
 * @param {string|null} motivoRechazo - Solo al rechazar.
 * @param {string} resueltoEn - Fecha y hora local (AAAA-MM-DD HH:mm:ss).
 * @returns {Promise<boolean>} true si la cambió; false si ya no estaba pendiente.
 */
async function resolverPendiente(id, resueltoPor, estado, motivoRechazo, resueltoEn) {
  const r = await query(
    `UPDATE rh_solicitudes
        SET estado = ?, resuelto_por = ?, resuelto_en = ?, motivo_rechazo = ?
      WHERE id = ? AND estado = 'pendiente'`,
    [estado, resueltoPor, resueltoEn, motivoRechazo, id]
  );
  return r.affectedRows === 1;
}

module.exports = {
  CONDICION_ACCESO_RH,
  buscarPorId,
  listarDeUsuario,
  listarParaAprobar,
  crearSinTraslape,
  cancelarPendiente,
  resolverPendiente,
  saldoDeVacaciones,
  crearVacacionesSinTraslape,
  listarEmpleadosConSaldo,
  fijarFechaDeIngreso,
  listarPolitica,
  fijarDiasDeTramo,
};
