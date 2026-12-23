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
  s.tipo_motivo,
  DATE_FORMAT(s.reposicion_fecha, '%Y-%m-%d') AS reposicion_fecha,
  TIME_FORMAT(s.reposicion_hora_inicio, '%H:%i') AS reposicion_hora_inicio,
  TIME_FORMAT(s.reposicion_hora_fin, '%H:%i') AS reposicion_hora_fin,
  DATE_FORMAT(s.resuelto_en, '%Y-%m-%d %H:%i:%s') AS resuelto_en,
  s.motivo_rechazo,
  DATE_FORMAT(s.creado_en, '%Y-%m-%d %H:%i:%s') AS creado_en,
  s.encargado_id,
  DATE_FORMAT(s.encargado_resuelto_en, '%Y-%m-%d %H:%i:%s') AS encargado_resuelto_en`;

/** Condición (alias `s`): pendiente y sin la respuesta de su encargado. */
const ESPERA_AL_ENCARGADO = "s.estado = 'pendiente' AND s.encargado_id IS NOT NULL AND s.encargado_resuelto_en IS NULL";

/** Consulta de solicitudes como las devuelve la API, con los nombres de las personas y en qué paso está. */
const SELECCION = `SELECT ${COLUMNAS},
    CASE WHEN ${ESPERA_AL_ENCARGADO} THEN 'encargado' WHEN s.estado = 'pendiente' THEN 'rh' END AS paso,
    u.nombre AS nombre_solicitante, u.area, e.nombre AS nombre_encargado, r.nombre AS nombre_resuelto_por
  FROM rh_solicitudes s
  JOIN usuarios u ON u.id = s.usuario_id
  LEFT JOIN usuarios e ON e.id = s.encargado_id
  LEFT JOIN usuarios r ON r.id = s.resuelto_por`;

/**
 * @param {number} id - Solicitud.
 * @param {Function} [ejecutar] - `query` o el ejecutor de una transacción.
 * @returns {Promise<Object|null>} La solicitud con los nombres de quien la pidió, su encargado y quien la resolvió.
 */
async function buscarPorId(id, ejecutar = query) {
  const [fila] = await ejecutar(`${SELECCION} WHERE s.id = ?`, [id]);
  return fila ?? null;
}

/** Solicitudes de una persona, de la más reciente a la más antigua. */
async function listarDeUsuario(usuarioId) {
  return query(`${SELECCION} WHERE s.usuario_id = ? ORDER BY s.id DESC`, [usuarioId]);
}

/**
 * Solicitudes de todos para Recursos Humanos.
 * @param {'pendiente'|'historial'} vista - `pendiente`: las más antiguas primero; `historial`: aprobadas, rechazadas y canceladas, las más recientes primero.
 */
async function listarParaAprobar(vista) {
  const pendientes = vista === 'pendiente';
  return query(
    `${SELECCION} WHERE s.estado ${pendientes ? "= 'pendiente'" : "<> 'pendiente'"}
      ORDER BY s.id ${pendientes ? 'ASC' : 'DESC'}`
  );
}

/**
 * Solicitudes cuyo encargado guardado es `encargadoId` (rebanada 157).
 * @param {'pendiente'|'historial'} vista - `pendiente`: esperan su respuesta, las más antiguas primero; `historial`: las
 *   demás, las más recientes primero.
 */
async function listarDeEquipo(encargadoId, vista) {
  const pendientes = vista === 'pendiente';
  return query(
    `${SELECCION} WHERE s.encargado_id = ? AND ${pendientes ? '' : 'NOT '}(${ESPERA_AL_ENCARGADO})
      ORDER BY s.id ${pendientes ? 'ASC' : 'DESC'}`,
    [encargadoId]
  );
}

/** ¿Tiene personas asignadas o alguna solicitud a su cargo? */
async function esEncargado(usuarioId) {
  const [fila] = await query(
    `SELECT EXISTS (SELECT 1 FROM usuarios WHERE encargado_id = ?)
         OR EXISTS (SELECT 1 FROM rh_solicitudes WHERE encargado_id = ?) AS es`,
    [usuarioId, usuarioId]
  );
  return Boolean(Number(fila.es));
}

/** ¿La cuenta existe y tiene acceso al módulo? */
async function tieneAccesoRh(usuarioId, ejecutar = query) {
  const filas = await ejecutar(`SELECT u.id FROM usuarios u WHERE u.id = ? AND ${CONDICION_ACCESO_RH}`, [usuarioId]);
  return filas.length > 0;
}

/** Encargado que se copia en una solicitud nueva: el de la persona si sigue con acceso al módulo; si no, null. */
async function encargadoVigente(usuarioId, ejecutar) {
  const [persona] = await ejecutar('SELECT encargado_id FROM usuarios WHERE id = ?', [usuarioId]);
  const id = persona?.encargado_id ?? null;
  return id !== null && id !== Number(usuarioId) && (await tieneAccesoRh(id, ejecutar)) ? id : null;
}

/** Cuentas con el rol `rh` del módulo (el administrador lo tiene si la tabla no le da otro). */
async function idsDeRecursosHumanos() {
  const filas = await query(
    `SELECT u.id FROM usuarios u
       LEFT JOIN usuario_modulos m ON m.usuario_id = u.id AND m.modulo = 'rh'
      WHERE m.rol = 'rh' OR (u.rol = 'administrador' AND m.usuario_id IS NULL)`
  );
  return filas.map((f) => f.id);
}

/**
 * Lo que lleva el pase de un permiso (rebanada 161): la solicitud, el nombre y el área guardados al aprobarse (si es
 * de antes, los actuales) y sus firmas. Es la única consulta que devuelve las imágenes.
 * @returns {Promise<Object|null>}
 */
async function buscarPase(id) {
  const solicitud = await buscarPorId(id);
  if (!solicitud) return null;
  const [guardado] = await query('SELECT pase_nombre, pase_area FROM rh_solicitudes WHERE id = ?', [id]);
  const firmas = await query(
    `SELECT paso, nombre, DATE_FORMAT(firmado_en, '%Y-%m-%d %H:%i:%s') AS firmado_en, imagen
       FROM rh_firmas WHERE solicitud_id = ? ORDER BY paso`,
    [id]
  );
  const { nombre_solicitante: nombreActual, area: areaActual, ...datos } = solicitud;
  return {
    ...datos,
    nombre: guardado.pase_nombre ?? nombreActual,
    area: guardado.pase_nombre === null ? areaActual : guardado.pase_area,
    firmas: firmas.map((f) => ({ ...f, imagen: `data:image/png;base64,${f.imagen.toString('base64')}` })),
  };
}

/** Guarda la firma de un paso (rebanada 160); el nombre se copia de la cuenta que firma. */
async function guardarFirma(ejecutar, solicitudId, paso, usuarioId, imagen, firmadoEn) {
  await ejecutar(
    `INSERT INTO rh_firmas (solicitud_id, paso, usuario_id, nombre, imagen, firmado_en)
     SELECT ?, ?, id, nombre, ?, ? FROM usuarios WHERE id = ?`,
    [solicitudId, paso, imagen, firmadoEn, usuarioId]
  );
}

/**
 * Guarda una solicitud si no se traslapa con otra pendiente o aprobada de la misma persona.
 * Bloquea la fila de la cuenta durante la revisión para que dos peticiones iguales a la vez no pasen las dos.
 * Dos solicitudes se traslapan si comparten algún día y, cuando ambas son por horas, también las horas
 * (las horas contiguas, como 9-11 y 11-12, no se traslapan). Un permiso de día completo choca con cualquiera de ese día.
 * @param {Buffer|null} firma - PNG de la firma del empleado; se guarda en la misma transacción.
 * @param {string} firmadoEn - Fecha y hora local de la firma.
 * @returns {Promise<{ id: number }|{ motivo: 'traslape'|'sin_firma' }>} El traslape se revisa antes que la firma.
 */
async function crearSinTraslape(usuarioId, datos, firma, firmadoEn) {
  return conTransaccion(async (ejecutar) => {
    await ejecutar('SELECT id FROM usuarios WHERE id = ? FOR UPDATE', [usuarioId]);
    if (await hayChoque(ejecutar, usuarioId, datos)) return { motivo: 'traslape' };
    if (!firma) return { motivo: 'sin_firma' };
    const resultado = await ejecutar(
      `INSERT INTO rh_solicitudes (usuario_id, encargado_id, fecha_inicio, fecha_fin, hora_inicio, hora_fin, motivo,
         tipo_motivo, reposicion_fecha, reposicion_hora_inicio, reposicion_hora_fin)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        usuarioId,
        await encargadoVigente(usuarioId, ejecutar),
        datos.fecha_inicio,
        datos.fecha_fin,
        datos.hora_inicio,
        datos.hora_fin,
        datos.motivo,
        datos.tipo_motivo,
        datos.reposicion_fecha,
        datos.reposicion_hora_inicio,
        datos.reposicion_hora_fin,
      ]
    );
    await guardarFirma(ejecutar, resultado.insertId, 'empleado', usuarioId, firma, firmadoEn);
    return { id: resultado.insertId };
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
      `INSERT INTO rh_solicitudes (usuario_id, encargado_id, tipo, fecha_inicio, fecha_fin, motivo, dias_habiles)
       VALUES (?, ?, 'vacaciones', ?, ?, ?, ?)`,
      [usuarioId, await encargadoVigente(usuarioId, ejecutar), datos.fecha_inicio, datos.fecha_fin, datos.motivo, datos.dias_habiles]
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
    `SELECT u.id, u.nombre, DATE_FORMAT(u.fecha_ingreso, '%Y-%m-%d') AS fecha_ingreso,
            u.area, u.encargado_id, e.nombre AS nombre_encargado
       FROM usuarios u
       LEFT JOIN usuarios e ON e.id = u.encargado_id
      WHERE ${CONDICION_ACCESO_RH}
      ORDER BY u.nombre`
  );
  // Sugerencia de encargado: el contador al que apoya, si también tiene acceso al módulo.
  const contadores = await query(
    `SELECT ca.auxiliar_id, u.id, u.nombre FROM contador_auxiliar ca
       JOIN usuarios u ON u.id = ca.contador_id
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
    const contador = p.encargado_id === null ? contadores.find((c) => c.auxiliar_id === p.id) : undefined;
    return {
      id: p.id,
      nombre: p.nombre,
      area: p.area,
      encargado_id: p.encargado_id,
      nombre_encargado: p.nombre_encargado,
      encargado_sugerido: contador ? { id: contador.id, nombre: contador.nombre } : null,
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

/** Guarda el área y el encargado de una persona (rebanadas 156 y 157). No toca las solicitudes ya hechas. */
async function fijarDatosDePersona(usuarioId, area, encargadoId) {
  await query('UPDATE usuarios SET area = ?, encargado_id = ? WHERE id = ?', [area, encargadoId, usuarioId]);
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
 * Visto bueno del encargado sin resolver (la solicitud sigue pendiente en RH). UPDATE condicional; la firma (si la
 * lleva) se guarda en la misma transacción.
 * @returns {Promise<boolean>} false si ya no esperaba su respuesta.
 */
async function darVistoBueno(id, encargadoId, fechaHora, firma = null) {
  return conTransaccion(async (ejecutar) => {
    const r = await ejecutar(
      `UPDATE rh_solicitudes s SET s.encargado_resuelto_en = ? WHERE s.id = ? AND s.encargado_id = ? AND ${ESPERA_AL_ENCARGADO}`,
      [fechaHora, id, encargadoId]
    );
    if (r.affectedRows !== 1) return false;
    if (firma) await guardarFirma(ejecutar, id, 'encargado', encargadoId, firma, fechaHora);
    return true;
  });
}

/**
 * Rechazo del encargado. UPDATE condicional.
 * @returns {Promise<boolean>} false si ya no esperaba su respuesta.
 */
async function rechazarComoEncargado(id, encargadoId, motivoRechazo, fechaHora) {
  const r = await query(
    `UPDATE rh_solicitudes s SET s.estado = 'rechazada', s.resuelto_por = ?, s.resuelto_en = ?, s.motivo_rechazo = ?
      WHERE s.id = ? AND s.encargado_id = ? AND ${ESPERA_AL_ENCARGADO}`,
    [encargadoId, fechaHora, motivoRechazo, id, encargadoId]
  );
  return r.affectedRows === 1;
}

/**
 * Cambia (o quita) el encargado de una solicitud que todavía espera su respuesta. UPDATE condicional.
 * @returns {Promise<boolean>} false si ya no la esperaba.
 */
async function cambiarEncargado(id, encargadoId) {
  const r = await query(`UPDATE rh_solicitudes s SET s.encargado_id = ? WHERE s.id = ? AND ${ESPERA_AL_ENCARGADO}`, [
    encargadoId,
    id,
  ]);
  return r.affectedRows === 1;
}

/**
 * Resuelve una solicitud pendiente (UPDATE condicional: solo una de dos resoluciones simultáneas la cambia).
 * @param {number} id - Solicitud.
 * @param {number} resueltoPor - Quien resuelve.
 * @param {'aprobada'|'rechazada'} estado - Resultado.
 * @param {string|null} motivoRechazo - Solo al rechazar.
 * @param {string} resueltoEn - Fecha y hora local (AAAA-MM-DD HH:mm:ss).
 * Si espera al encargado, solo la resuelve él mismo, y entonces su aprobación vale también como visto bueno.
 * @param {Buffer|null} [firma] - Al aprobar un permiso: se guarda como `rh` y, si esperaba a su encargado, también
 *   como `encargado`, en la misma transacción.
 * @returns {Promise<boolean>} true si la cambió; false si ya no estaba pendiente o espera a otra persona.
 */
async function resolverPendiente(id, resueltoPor, estado, motivoRechazo, resueltoEn, firma = null) {
  return conTransaccion(async (ejecutar) => {
    // Bloqueada antes de cambiarla: hay que saber si todavía esperaba a su encargado para firmar también ese paso.
    const [antes] = await ejecutar(
      `SELECT (${ESPERA_AL_ENCARGADO}) AS esperaba FROM rh_solicitudes s WHERE s.id = ? FOR UPDATE`,
      [id]
    );
    const r = await ejecutar(
      `UPDATE rh_solicitudes
        SET estado = ?, resuelto_por = ?, resuelto_en = ?, motivo_rechazo = ?,
            encargado_resuelto_en = IF(encargado_id = ? AND encargado_resuelto_en IS NULL AND ? = 'aprobada', ?, encargado_resuelto_en)
      WHERE id = ? AND estado = 'pendiente'
        AND (encargado_id IS NULL OR encargado_resuelto_en IS NOT NULL OR encargado_id = ?)`,
      [estado, resueltoPor, resueltoEn, motivoRechazo, resueltoPor, estado, resueltoEn, id, resueltoPor]
    );
    if (r.affectedRows !== 1) return false;
    if (estado === 'aprobada') {
      // Rebanada 161: copia del nombre y el área en el momento en que el permiso queda aprobado.
      await ejecutar(
        `UPDATE rh_solicitudes s JOIN usuarios u ON u.id = s.usuario_id
            SET s.pase_nombre = u.nombre, s.pase_area = u.area
          WHERE s.id = ? AND s.tipo = 'permiso'`,
        [id]
      );
    }
    if (firma) {
      if (Number(antes.esperaba)) await guardarFirma(ejecutar, id, 'encargado', resueltoPor, firma, resueltoEn);
      await guardarFirma(ejecutar, id, 'rh', resueltoPor, firma, resueltoEn);
    }
    return true;
  });
}

module.exports = {
  CONDICION_ACCESO_RH,
  buscarPorId,
  buscarPase,
  listarDeUsuario,
  listarParaAprobar,
  listarDeEquipo,
  esEncargado,
  tieneAccesoRh,
  idsDeRecursosHumanos,
  darVistoBueno,
  rechazarComoEncargado,
  cambiarEncargado,
  fijarDatosDePersona,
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
