const { query, conTransaccion } = require('../config/db');
const { parseFechaInicio, formatearFechaISO } = require('../utils/dateUtils');
const { resumenDeSaldo, kardexDeVacaciones, antiguedad, minimoDeLey } = require('../utils/rhVacaciones');

/** Solicitudes de permiso de Recursos Humanos (rebanada 140). */

/** Condición: la cuenta `alias` tiene acceso al módulo (es administrador o tiene fila `rh` en `usuario_modulos`). */
const condicionDeAcceso = (alias) =>
  `(${alias}.rol = 'administrador' OR EXISTS (SELECT 1 FROM usuario_modulos m WHERE m.usuario_id = ${alias}.id AND m.modulo = 'rh'))`;

/** La misma para cuentas con alias `u`. La usan vacaciones e incapacidades. */
const CONDICION_ACCESO_RH = condicionDeAcceso('u');

/*
 * Áreas y encargado (rebanada 163). Estas tres definiciones son el único lugar de la regla; todo lo demás las usa.
 */

/** Área efectiva de la cuenta `u`: la escrita; si no tiene, la de la clave que le toca por su rol; si no, ninguna. */
const AREA_EFECTIVA = `COALESCE(u.area, (SELECT ac.nombre FROM rh_areas ac WHERE ac.clave =
    CASE WHEN u.rol IN ('contador', 'auxiliar') THEN 'contabilidad' WHEN u.rol = 'usuarios_de_sistema' THEN 'sistemas' END))`;

/**
 * ¿`persona` es encargada de alguna área? Entonces no tiene encargado automático y sus solicitudes las aprueba un
 * administrador. Se calcula al consultar, no se guarda.
 */
const esEncargadaDeArea = (persona) => `EXISTS (SELECT 1 FROM rh_areas x WHERE x.encargado_id = ${persona})`;

/**
 * Una fila por cuenta: área efectiva y encargado. El efectivo es el que RH eligió a mano y, si no, el automático:
 * ninguno para una encargada de área; el contador al que apoya (el de menor id); el encargado de su área. Nunca uno
 * mismo. El acceso al módulo del que resulta se revisa aparte: si no lo tiene, no se salta al siguiente.
 */
const PERSONAS = `(SELECT t.id, t.area_efectiva, t.requiere_administrador, t.automatico_id, t.automatico_origen,
    COALESCE(t.manual_id, t.automatico_id) AS encargado_id,
    IF(t.manual_id IS NULL, t.automatico_origen, 'manual') AS origen
  FROM (SELECT u.id, NULLIF(u.encargado_id, u.id) AS manual_id, ${AREA_EFECTIVA} AS area_efectiva,
      ${esEncargadaDeArea('u.id')} AS requiere_administrador,
      CASE WHEN ${esEncargadaDeArea('u.id')} THEN NULL
        ELSE COALESCE(c.contador_id, NULLIF(a.encargado_id, u.id)) END AS automatico_id,
      CASE WHEN ${esEncargadaDeArea('u.id')} THEN NULL
        WHEN c.contador_id IS NOT NULL THEN 'contador'
        WHEN NULLIF(a.encargado_id, u.id) IS NOT NULL THEN 'area' END AS automatico_origen
    FROM usuarios u
    LEFT JOIN (SELECT auxiliar_id, MIN(contador_id) AS contador_id FROM contador_auxiliar
                WHERE contador_id <> auxiliar_id GROUP BY auxiliar_id) c ON c.auxiliar_id = u.id
    LEFT JOIN rh_areas a ON a.nombre = ${AREA_EFECTIVA}) t)`;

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
  DATE_FORMAT(s.reposicion_confirmada_en, '%Y-%m-%d %H:%i:%s') AS reposicion_confirmada_en,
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
    u.nombre AS nombre_solicitante, ${AREA_EFECTIVA} AS area, ${esEncargadaDeArea('s.usuario_id')} AS requiere_administrador,
    e.nombre AS nombre_encargado, r.nombre AS nombre_resuelto_por, c.nombre AS nombre_reposicion_confirmada_por
  FROM rh_solicitudes s
  JOIN usuarios u ON u.id = s.usuario_id
  LEFT JOIN usuarios e ON e.id = s.encargado_id
  LEFT JOIN usuarios r ON r.id = s.resuelto_por
  LEFT JOIN usuarios c ON c.id = s.reposicion_confirmada_por`;

const comoSolicitud = (fila) => ({ ...fila, requiere_administrador: Boolean(Number(fila.requiere_administrador)) });

/** Ejecuta `SELECCION` con su condición y orden. */
const seleccionar = async (resto, params, ejecutar = query) =>
  (await ejecutar(`${SELECCION} ${resto}`, params)).map(comoSolicitud);

/**
 * @param {number} id - Solicitud.
 * @param {Function} [ejecutar] - `query` o el ejecutor de una transacción.
 * @returns {Promise<Object|null>} La solicitud con los nombres de quien la pidió, su encargado y quien la resolvió.
 */
async function buscarPorId(id, ejecutar = query) {
  const [fila] = await seleccionar('WHERE s.id = ?', [id], ejecutar);
  return fila ?? null;
}

/** Las listas de solicitudes no muestran el historial capturado por RH (rebanada 165): se ve en el kardex. */
const SIN_REGISTROS_ANTERIORES = 's.registro_anterior = 0';

/** Solicitudes de una persona, de la más reciente a la más antigua. */
async function listarDeUsuario(usuarioId) {
  return seleccionar(`WHERE s.usuario_id = ? AND ${SIN_REGISTROS_ANTERIORES} ORDER BY s.id DESC`, [usuarioId]);
}

/**
 * Solicitudes de todos para Recursos Humanos.
 * @param {'pendiente'|'historial'} vista - `pendiente`: las más antiguas primero; `historial`: aprobadas, rechazadas y canceladas, las más recientes primero.
 */
async function listarParaAprobar(vista) {
  const pendientes = vista === 'pendiente';
  const estado = pendientes ? "= 'pendiente'" : "<> 'pendiente'";
  return seleccionar(`WHERE s.estado ${estado} AND ${SIN_REGISTROS_ANTERIORES} ORDER BY s.id ${pendientes ? 'ASC' : 'DESC'}`);
}

/**
 * Solicitudes cuyo encargado guardado es `encargadoId` (rebanada 157).
 * @param {'pendiente'|'historial'} vista - `pendiente`: esperan su respuesta, las más antiguas primero; `historial`: las
 *   demás, las más recientes primero.
 */
async function listarDeEquipo(encargadoId, vista) {
  const pendientes = vista === 'pendiente';
  return seleccionar(
    `WHERE s.encargado_id = ? AND ${SIN_REGISTROS_ANTERIORES} AND ${pendientes ? '' : 'NOT '}(${ESPERA_AL_ENCARGADO})
     ORDER BY s.id ${pendientes ? 'ASC' : 'DESC'}`,
    [encargadoId]
  );
}

/**
 * Permisos aprobados con horas por reponer, de todos menos los de quien consulta (rebanada 166).
 * @param {number} usuarioId - Quien consulta: la propia no la confirma nadie.
 * @param {'pendiente'|'historial'} vista - `pendiente`: sin confirmar, el día de reposición más antiguo primero;
 *   `historial`: confirmados, los más recientes primero.
 */
async function listarReposiciones(usuarioId, vista) {
  const pendientes = vista === 'pendiente';
  return seleccionar(
    `WHERE s.estado = 'aprobada' AND s.reposicion_fecha IS NOT NULL AND s.usuario_id <> ? AND ${SIN_REGISTROS_ANTERIORES}
       AND s.reposicion_confirmada_en IS ${pendientes ? '' : 'NOT '}NULL
     ORDER BY ${pendientes ? 's.reposicion_fecha, s.id' : 's.reposicion_confirmada_en DESC, s.id DESC'}`,
    [usuarioId]
  );
}

/** ¿Es el encargado efectivo de alguien o tiene alguna solicitud a su cargo? */
async function esEncargado(usuarioId) {
  const [fila] = await query(
    `SELECT EXISTS (SELECT 1 FROM usuarios u JOIN ${PERSONAS} p ON p.id = u.id WHERE p.encargado_id = ? AND ${CONDICION_ACCESO_RH})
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

/** Encargado que se copia en una solicitud nueva: el efectivo si tiene acceso al módulo; si no, null (va a RH). */
async function encargadoVigente(usuarioId, ejecutar) {
  const [fila] = await ejecutar(
    `SELECT u.id FROM ${PERSONAS} p JOIN usuarios u ON u.id = p.encargado_id WHERE p.id = ? AND ${CONDICION_ACCESO_RH}`,
    [usuarioId]
  );
  return fila?.id ?? null;
}

/**
 * Lo que ve cada quien de los equipos (rebanada 163): su encargado y la gente a su cargo, sin fechas ni saldos.
 * @returns {Promise<{ encargado: { nombre: string }|null, requiere_administrador: boolean, personas: Array }>}
 */
async function equipoDe(usuarioId) {
  const [yo] = await query(
    `SELECT p.requiere_administrador, e.nombre, ${condicionDeAcceso('e')} AS con_acceso
       FROM ${PERSONAS} p LEFT JOIN usuarios e ON e.id = p.encargado_id
      WHERE p.id = ?`,
    [usuarioId]
  );
  const personas = await query(
    `SELECT u.id, u.nombre, p.area_efectiva AS area FROM usuarios u JOIN ${PERSONAS} p ON p.id = u.id
      WHERE p.encargado_id = ? AND ${CONDICION_ACCESO_RH}
      ORDER BY u.nombre`,
    [usuarioId]
  );
  return {
    encargado: Number(yo?.con_acceso) ? { nombre: yo.nombre } : null,
    requiere_administrador: Boolean(Number(yo?.requiere_administrador)),
    personas: personas.map((p) => ({ id: p.id, nombre: p.nombre, area: p.area })),
  };
}

/** Cuentas con rol general administrador (quienes aprueban a las encargadas de área). */
async function idsDeAdministradores() {
  return (await query("SELECT id FROM usuarios WHERE rol = 'administrador'")).map((f) => f.id);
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
 * Lo que lleva el pase de un permiso (rebanada 161): la solicitud y el nombre y el área guardados al aprobarse (si es
 * de antes, los actuales).
 * @returns {Promise<Object|null>}
 */
async function buscarPase(id) {
  const solicitud = await buscarPorId(id);
  if (!solicitud) return null;
  const [guardado] = await query('SELECT pase_nombre, pase_area FROM rh_solicitudes WHERE id = ?', [id]);
  const { nombre_solicitante: nombreActual, area: areaActual, ...datos } = solicitud;
  return {
    ...datos,
    nombre: guardado.pase_nombre ?? nombreActual,
    area: guardado.pase_nombre === null ? areaActual : guardado.pase_area,
  };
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
const SOLICITUDES_CON_SALDO = `SELECT id, DATE_FORMAT(fecha_inicio, '%Y-%m-%d') AS fecha_inicio,
    DATE_FORMAT(fecha_fin, '%Y-%m-%d') AS fecha_fin, dias_habiles, estado, registro_anterior FROM rh_solicitudes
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
 * Kardex de una persona a `hoy` (rebanada 165), con los mismos datos que su saldo.
 * @param {Function} [ejecutar] - `query` o el ejecutor de una transacción.
 * @returns {Promise<Object|null>} null si la cuenta no existe.
 */
async function kardexDe(usuarioId, hoy, ejecutar = query) {
  const [persona] = await ejecutar(
    "SELECT id, nombre, DATE_FORMAT(fecha_ingreso, '%Y-%m-%d') AS fecha_ingreso FROM usuarios WHERE id = ?",
    [usuarioId]
  );
  if (!persona) return null;
  const filas = await ejecutar(`${SOLICITUDES_CON_SALDO} AND usuario_id = ?`, [usuarioId]);
  const ingreso = persona.fecha_ingreso ? parseFechaInicio(persona.fecha_ingreso) : null;
  // La antigüedad se cuenta a la fecha, sin la hora.
  const dia = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  return {
    persona: { id: persona.id, nombre: persona.nombre },
    fecha_ingreso: persona.fecha_ingreso,
    antiguedad: ingreso ? antiguedad(ingreso, dia) : null,
    al: formatearFechaISO(dia),
    ...kardexDeVacaciones({
      fechaIngreso: ingreso,
      hoy: dia,
      solicitudes: filas.map((f) => ({ ...f, dias_habiles: Number(f.dias_habiles) })),
      politica: await leerPolitica(ejecutar),
    }),
  };
}

/**
 * Guarda vacaciones ya tomadas como aprobadas (rebanada 165), bajo el bloqueo de la cuenta.
 * @returns {Promise<{ id: number }|{ motivo: 'sin_ingreso'|'antes_del_ingreso'|'traslape'|'saldo' }>}
 */
async function crearRegistroAnterior(usuarioId, datos, capturadoPor, fechaHora, hoy) {
  return conTransaccion(async (ejecutar) => {
    await ejecutar('SELECT id FROM usuarios WHERE id = ? FOR UPDATE', [usuarioId]);
    return agregarRegistroAnterior(ejecutar, usuarioId, datos, capturadoPor, fechaHora, hoy);
  });
}

/** Lo que hace `crearRegistroAnterior`, dentro de una transacción que ya bloqueó la cuenta. */
async function agregarRegistroAnterior(ejecutar, usuarioId, datos, capturadoPor, fechaHora, hoy) {
  const nuevo = { fecha_inicio: datos.fecha_inicio, dias_habiles: datos.dias_habiles, estado: 'aprobada' };
  const saldo = await saldoDeVacaciones(usuarioId, hoy, ejecutar, { agregar: [nuevo] });
  if (!saldo.fecha_ingreso) return { motivo: 'sin_ingreso' };
  if (datos.fecha_inicio < saldo.fecha_ingreso) return { motivo: 'antes_del_ingreso' };
  if (await hayChoque(ejecutar, usuarioId, { ...datos, hora_inicio: null, hora_fin: null })) return { motivo: 'traslape' };
  if (saldo.sin_cubrir > 0) return { motivo: 'saldo' };
  const resultado = await ejecutar(
    `INSERT INTO rh_solicitudes
       (usuario_id, tipo, fecha_inicio, fecha_fin, motivo, dias_habiles, estado, resuelto_por, resuelto_en, registro_anterior)
     VALUES (?, 'vacaciones', ?, ?, '', ?, 'aprobada', ?, ?, 1)`,
    [usuarioId, datos.fecha_inicio, datos.fecha_fin, datos.dias_habiles, capturadoPor, fechaHora]
  );
  return { id: resultado.insertId };
}

/** Señal para deshacer la transacción de un ensayo sin que cuente como error. */
const DESHACER_ENSAYO = Symbol('ensayo');

/**
 * Importa un kardex (rebanada 167): fecha de ingreso y vacaciones ya tomadas, todo bajo el bloqueo de la cuenta. Un
 * ensayo hace lo mismo y lo deshace, así lo que se revisa es lo que se guarda.
 * @param {number} usuarioId - Persona.
 * @param {{ ensayo: boolean, reemplazarIngreso: boolean, fechaIngreso: string, registros: Array<{ datos: Object }|{ mensaje: string }> }} importacion -
 *   Cada registro ya validado, o el mensaje de por qué no sirve.
 * @returns {Promise<{ motivo: 'vacaciones_antes'|'saldo_negativo' }|{ ingreso: Object, registros: Array, totales: Object }>}
 *   `registros` conserva el orden recibido: `nuevo`, `ya_estaba` o `rechazado` (con `motivo` o `mensaje`).
 */
async function importarKardex(usuarioId, importacion, capturadoPor, fechaHora, hoy) {
  let resultado;
  try {
    await conTransaccion(async (ejecutar) => {
      const [persona] = await ejecutar(
        "SELECT DATE_FORMAT(fecha_ingreso, '%Y-%m-%d') AS fecha_ingreso FROM usuarios WHERE id = ? FOR UPDATE",
        [usuarioId]
      );
      const anterior = persona.fecha_ingreso;
      const final = anterior && !importacion.reemplazarIngreso ? anterior : importacion.fechaIngreso;
      if (final !== anterior) {
        const cambio = await cambiarFechaDeIngreso(ejecutar, usuarioId, final, hoy);
        if (cambio !== 'ok') {
          resultado = { motivo: cambio };
          return;
        }
      }
      const registros = [...importacion.registros];
      // Del más antiguo al más reciente: cada uno se descuenta del periodo que le toca.
      const enOrden = registros
        .map((registro, i) => ({ i, datos: registro.datos }))
        .filter((r) => r.datos)
        .sort((a, b) => a.datos.fecha_inicio.localeCompare(b.datos.fecha_inicio));
      for (const { i, datos } of enOrden) {
        const [igual] = await ejecutar(
          `${SOLICITUDES_CON_SALDO} AND usuario_id = ? AND estado = 'aprobada' AND fecha_inicio = ? AND fecha_fin = ? AND dias_habiles = ? LIMIT 1`,
          [usuarioId, datos.fecha_inicio, datos.fecha_fin, datos.dias_habiles]
        );
        if (igual) {
          registros[i] = { resultado: 'ya_estaba' };
          continue;
        }
        const { motivo } = await agregarRegistroAnterior(ejecutar, usuarioId, datos, capturadoPor, fechaHora, hoy);
        registros[i] = motivo ? { resultado: 'rechazado', motivo } : { resultado: 'nuevo' };
      }
      const { totales } = await kardexDe(usuarioId, hoy, ejecutar);
      resultado = {
        ingreso: { anterior, final },
        registros: registros.map((r) => (r.resultado ? r : { resultado: 'rechazado', mensaje: r.mensaje })),
        totales,
      };
      if (importacion.ensayo) throw DESHACER_ENSAYO;
    });
  } catch (error) {
    if (error !== DESHACER_ENSAYO) throw error;
  }
  return resultado;
}

/** El registro anterior con ese id (de quién es y en qué estado está), o null. */
async function buscarRegistroAnterior(id) {
  const [fila] = await query('SELECT usuario_id, estado FROM rh_solicitudes WHERE id = ? AND registro_anterior = 1', [id]);
  return fila ?? null;
}

/**
 * Anula un registro anterior: queda cancelado, no se borra. UPDATE condicional.
 * @returns {Promise<boolean>} false si ya estaba anulado.
 */
async function anularRegistroAnterior(id) {
  const r = await query(
    "UPDATE rh_solicitudes SET estado = 'cancelada' WHERE id = ? AND registro_anterior = 1 AND estado = 'aprobada'",
    [id]
  );
  return r.affectedRows === 1;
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
    `SELECT u.id, u.nombre, DATE_FORMAT(u.fecha_ingreso, '%Y-%m-%d') AS fecha_ingreso, u.area, u.encargado_id,
            p.area_efectiva, p.requiere_administrador,
            p.encargado_id AS efectivo_id, p.origen, e.nombre AS efectivo_nombre, ${condicionDeAcceso('e')} AS efectivo_acceso,
            p.automatico_id, p.automatico_origen, au.nombre AS automatico_nombre, ${condicionDeAcceso('au')} AS automatico_acceso
       FROM usuarios u
       JOIN ${PERSONAS} p ON p.id = u.id
       LEFT JOIN usuarios e ON e.id = p.encargado_id
       LEFT JOIN usuarios au ON au.id = p.automatico_id
      WHERE ${CONDICION_ACCESO_RH}
      ORDER BY u.nombre`
  );
  const comoEncargado = (id, nombre, origen, acceso) =>
    id === null ? null : { id, nombre, origen, con_acceso: Boolean(Number(acceso)) };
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
      area: p.area,
      area_efectiva: p.area_efectiva,
      encargado_id: p.encargado_id,
      encargado: comoEncargado(p.efectivo_id, p.efectivo_nombre, p.origen, p.efectivo_acceso),
      // Quién resultaría sin elegirlo a mano: el diálogo lo dice junto a «Automático».
      encargado_automatico: comoEncargado(p.automatico_id, p.automatico_nombre, p.automatico_origen, p.automatico_acceso),
      requiere_administrador: Boolean(Number(p.requiere_administrador)),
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
 * Fija o limpia la fecha de ingreso. Bajo el bloqueo de la cuenta revisa que ninguna de sus vacaciones empiece antes y
 * que todas sigan cabiendo.
 * @returns {Promise<'ok'|'no_existe'|'vacaciones_antes'|'saldo_negativo'>}
 */
async function fijarFechaDeIngreso(usuarioId, fechaIngreso, hoy) {
  return conTransaccion(async (ejecutar) => {
    const bloqueada = await ejecutar('SELECT id FROM usuarios WHERE id = ? FOR UPDATE', [usuarioId]);
    if (bloqueada.length === 0) return 'no_existe';
    return cambiarFechaDeIngreso(ejecutar, usuarioId, fechaIngreso, hoy);
  });
}

/** Lo que hace `fijarFechaDeIngreso`, dentro de una transacción que ya bloqueó la cuenta. */
async function cambiarFechaDeIngreso(ejecutar, usuarioId, fechaIngreso, hoy) {
  if (fechaIngreso) {
    const anteriores = await ejecutar(`${SOLICITUDES_CON_SALDO} AND usuario_id = ? AND fecha_inicio < ? LIMIT 1`, [usuarioId, fechaIngreso]);
    if (anteriores.length > 0) return 'vacaciones_antes';
  }
  const saldo = await saldoDeVacaciones(usuarioId, hoy, ejecutar, { fechaIngreso });
  if (saldo.sin_cubrir > 0) return 'saldo_negativo';
  await ejecutar('UPDATE usuarios SET fecha_ingreso = ? WHERE id = ?', [fechaIngreso, usuarioId]);
  return 'ok';
}

/**
 * Guarda el área y el encargado de una persona (rebanadas 156, 157 y 163). No toca las solicitudes ya hechas. El área
 * debe estar en `rh_areas` y se guarda con el nombre que tiene ahí; se bloquea para que no la borren a la vez.
 * @returns {Promise<boolean>} false si el área no existe.
 */
async function fijarDatosDePersona(usuarioId, area, encargadoId) {
  return conTransaccion(async (ejecutar) => {
    let nombre = null;
    if (area !== null) {
      const [fila] = await ejecutar('SELECT nombre FROM rh_areas WHERE nombre = ? FOR UPDATE', [area]);
      if (!fila) return false;
      nombre = fila.nombre;
    }
    await ejecutar('UPDATE usuarios SET area = ?, encargado_id = ? WHERE id = ?', [nombre, encargadoId, usuarioId]);
    return true;
  });
}

/** Áreas con su encargado y cuántas personas con acceso al módulo caen en cada una (por su área efectiva). */
async function listarAreas() {
  const filas = await query(
    `SELECT ar.id, ar.nombre, ar.clave, ar.encargado_id, e.nombre AS nombre_encargado,
            ${condicionDeAcceso('e')} AS encargado_con_acceso, COALESCE(n.personas, 0) AS personas
       FROM rh_areas ar
       LEFT JOIN usuarios e ON e.id = ar.encargado_id
       LEFT JOIN (SELECT p.area_efectiva, COUNT(*) AS personas FROM usuarios u JOIN ${PERSONAS} p ON p.id = u.id
                   WHERE ${CONDICION_ACCESO_RH} GROUP BY p.area_efectiva) n ON n.area_efectiva = ar.nombre
      ORDER BY ar.nombre`
  );
  return filas.map((a) => ({ ...a, encargado_con_acceso: Boolean(Number(a.encargado_con_acceso)), personas: Number(a.personas) }));
}

const esRepetido = (error) => error.code === 'ER_DUP_ENTRY';

/** @returns {Promise<number|null>} id del área creada, o null si el nombre ya existe. */
async function crearArea(nombre, encargadoId) {
  try {
    return (await query('INSERT INTO rh_areas (nombre, encargado_id) VALUES (?, ?)', [nombre, encargadoId])).insertId;
  } catch (error) {
    if (esRepetido(error)) return null;
    throw error;
  }
}

/**
 * Cambia nombre y encargado de un área; el nombre nuevo pasa también a las cuentas que la tenían escrita.
 * @returns {Promise<'ok'|'no_existe'|'repetida'>}
 */
async function editarArea(id, nombre, encargadoId) {
  try {
    return await conTransaccion(async (ejecutar) => {
      const [anterior] = await ejecutar('SELECT nombre FROM rh_areas WHERE id = ? FOR UPDATE', [id]);
      if (!anterior) return 'no_existe';
      await ejecutar('UPDATE rh_areas SET nombre = ?, encargado_id = ? WHERE id = ?', [nombre, encargadoId, id]);
      await ejecutar('UPDATE usuarios SET area = ? WHERE area = ?', [nombre, anterior.nombre]);
      return 'ok';
    });
  } catch (error) {
    if (esRepetido(error)) return 'repetida';
    throw error;
  }
}

/**
 * No se borran las áreas con clave ni las de alguna persona con acceso al módulo. A quien ya no lo tiene se le quita el
 * área: no sale en la lista de personas y Recursos Humanos no podría cambiársela.
 * @returns {Promise<'ok'|'no_existe'|'con_clave'|'en_uso'>}
 */
async function borrarArea(id) {
  return conTransaccion(async (ejecutar) => {
    const [area] = await ejecutar('SELECT nombre, clave FROM rh_areas WHERE id = ? FOR UPDATE', [id]);
    if (!area) return 'no_existe';
    if (area.clave !== null) return 'con_clave';
    const enUso = await ejecutar(`SELECT u.id FROM usuarios u WHERE u.area = ? AND ${CONDICION_ACCESO_RH} LIMIT 1`, [area.nombre]);
    if (enUso.length > 0) return 'en_uso';
    await ejecutar('UPDATE usuarios SET area = NULL WHERE area = ?', [area.nombre]);
    await ejecutar('DELETE FROM rh_areas WHERE id = ?', [id]);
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
 * Visto bueno del encargado sin resolver (la solicitud sigue pendiente en RH). UPDATE condicional.
 * @returns {Promise<boolean>} false si ya no esperaba su respuesta.
 */
async function darVistoBueno(id, encargadoId, fechaHora) {
  const r = await query(
    `UPDATE rh_solicitudes s SET s.encargado_resuelto_en = ? WHERE s.id = ? AND s.encargado_id = ? AND ${ESPERA_AL_ENCARGADO}`,
    [fechaHora, id, encargadoId]
  );
  return r.affectedRows === 1;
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
 * La de una encargada de área solo la resuelve un administrador.
 * @returns {Promise<boolean>} true si la cambió; false si ya no estaba pendiente o espera a otra persona.
 */
async function resolverPendiente(id, resueltoPor, estado, motivoRechazo, resueltoEn) {
  return conTransaccion(async (ejecutar) => {
    const r = await ejecutar(
      `UPDATE rh_solicitudes
        SET estado = ?, resuelto_por = ?, resuelto_en = ?, motivo_rechazo = ?,
            encargado_resuelto_en = IF(encargado_id = ? AND encargado_resuelto_en IS NULL AND ? = 'aprobada', ?, encargado_resuelto_en)
      WHERE id = ? AND estado = 'pendiente'
        AND (encargado_id IS NULL OR encargado_resuelto_en IS NOT NULL OR encargado_id = ?)
        AND (NOT ${esEncargadaDeArea('rh_solicitudes.usuario_id')}
          OR EXISTS (SELECT 1 FROM usuarios r WHERE r.id = ? AND r.rol = 'administrador'))`,
      [estado, resueltoPor, resueltoEn, motivoRechazo, resueltoPor, estado, resueltoEn, id, resueltoPor, resueltoPor]
    );
    if (r.affectedRows !== 1) return false;
    if (estado === 'aprobada') {
      // Rebanada 161: copia del nombre y el área en el momento en que el permiso queda aprobado.
      await ejecutar(
        `UPDATE rh_solicitudes s JOIN usuarios u ON u.id = s.usuario_id
            SET s.pase_nombre = u.nombre, s.pase_area = ${AREA_EFECTIVA}
          WHERE s.id = ? AND s.tipo = 'permiso'`,
        [id]
      );
    }
    return true;
  });
}

/**
 * Marca o quita la confirmación de que se repusieron las horas de un permiso aprobado (rebanada 164). UPDATE condicional.
 * @param {boolean} cumplida - true la marca; false la quita.
 * @returns {Promise<boolean>} false si ya estaba así.
 */
async function confirmarReposicion(id, cumplida, quien, fechaHora) {
  const r = await query(
    `UPDATE rh_solicitudes SET reposicion_confirmada_por = ?, reposicion_confirmada_en = ?
      WHERE id = ? AND estado = 'aprobada' AND reposicion_fecha IS NOT NULL
        AND reposicion_confirmada_en IS ${cumplida ? '' : 'NOT '}NULL`,
    [cumplida ? quien : null, cumplida ? fechaHora : null, id]
  );
  return r.affectedRows === 1;
}

module.exports = {
  CONDICION_ACCESO_RH,
  buscarPorId,
  buscarPase,
  listarDeUsuario,
  listarParaAprobar,
  listarDeEquipo,
  listarReposiciones,
  esEncargado,
  tieneAccesoRh,
  idsDeRecursosHumanos,
  idsDeAdministradores,
  equipoDe,
  listarAreas,
  crearArea,
  editarArea,
  borrarArea,
  darVistoBueno,
  rechazarComoEncargado,
  cambiarEncargado,
  fijarDatosDePersona,
  crearSinTraslape,
  cancelarPendiente,
  resolverPendiente,
  confirmarReposicion,
  saldoDeVacaciones,
  crearVacacionesSinTraslape,
  listarEmpleadosConSaldo,
  kardexDe,
  crearRegistroAnterior,
  importarKardex,
  buscarRegistroAnterior,
  anularRegistroAnterior,
  fijarFechaDeIngreso,
  listarPolitica,
  fijarDiasDeTramo,
};
