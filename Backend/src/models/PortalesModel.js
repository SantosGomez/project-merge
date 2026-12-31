const { query, pool } = require('../config/db');

/**
 * Accesos de un cliente a los portales (`cliente_accesos`, rebanada 201): REPSE, Infonavit empresas e IDSE. La contraseña y el `.key` solo llegan cifrados con la llave pública del motor.
 */

const MINUTOS_ENTRE_REINTENTOS = 60;
const SIN_CIFRADO = 'cer = NULL, llave_cifrada = NULL, iv = NULL, paquete_cifrado = NULL';

/** Corre `trabajo(conexion)` en una transacción. */
async function enTransaccion(trabajo) {
  const conexion = await pool.getConnection();
  try {
    await conexion.beginTransaction();
    const resultado = await trabajo(conexion);
    await conexion.commit();
    return resultado;
  } catch (error) {
    await conexion.rollback();
    throw error;
  } finally {
    conexion.release();
  }
}

/** @returns {Promise<boolean>} Si el cliente existe (activo o no). */
async function existeCliente(clienteId) {
  if (!Number.isSafeInteger(clienteId) || clienteId <= 0) return false;
  return (await query('SELECT 1 FROM clientes WHERE id = ?', [clienteId])).length > 0;
}

/** @returns {Promise<string>} Su RFC en mayúsculas y sin espacios, o '' si no tiene. */
async function rfcDelCliente(clienteId) {
  const [cliente] = await query('SELECT rfc FROM clientes WHERE id = ?', [clienteId]);
  return String(cliente?.rfc ?? '').replace(/\s+/g, '').toUpperCase();
}

/**
 * La e.firma de la empresa registrada en Monitoreo SAT: la que subió alguien (registrada o por registrarse) o la que usó
 * el motor en su última revisión; gana la que vence después.
 * @param {string} rfc
 * @param {number|null} diasDeRevision - Días que le quedan según la última revisión (`RepseModel`).
 * @returns {Promise<{ vence: string, vigente: boolean }|null>}
 */
async function efirmaDelSat(rfc, diasDeRevision) {
  const [{ vence, vigente }] = await query(
    `SELECT DATE_FORMAT(MAX(v), '%Y-%m-%d') AS vence, MAX(v) >= CURDATE() AS vigente FROM (
       SELECT vence_efirma AS v FROM sat_solicitudes_efirma
        WHERE rfc = ? AND (estado = 'registrado' OR (estado = 'pendiente' AND creado_en >= DATE_SUB(NOW(), INTERVAL 7 DAY)))
       UNION ALL SELECT DATE_ADD(CURDATE(), INTERVAL ? DAY)
     ) AS vencimientos`,
    [rfc, diasDeRevision]
  );
  return vence ? { vence, vigente: Boolean(vigente) } : null;
}

/** «¿Descargar constancia y opinión 32-D?» (rebanada 208). Sin elegir es «Sí». */
async function descargaSat(clienteId) {
  const [fila] = await query('SELECT descargar FROM sat_clientes WHERE cliente_id = ?', [clienteId]);
  return fila ? Boolean(fila.descargar) : true;
}

async function guardarDescargaSat(clienteId, descargar) {
  await query('INSERT INTO sat_clientes (cliente_id, descargar) VALUES (?, ?) ON DUPLICATE KEY UPDATE descargar = VALUES(descargar)', [
    clienteId,
    Number(descargar),
  ]);
}

/**
 * RFC a los que el motor no les descarga la constancia ni la 32-D. Dar de baja al cliente no la reactiva; otro cliente
 * activo con el mismo RFC que sí la quiere, sí.
 * @returns {Promise<string[]>}
 */
async function rfcsSinDescargaSat() {
  const filas = await query(
    `SELECT UPPER(TRIM(c.rfc)) AS rfc FROM clientes c LEFT JOIN sat_clientes s ON s.cliente_id = c.id
      WHERE TRIM(COALESCE(c.rfc, '')) <> ''
      GROUP BY UPPER(TRIM(c.rfc))
     HAVING SUM(COALESCE(s.descargar, 1) = 0) > 0 AND SUM(c.activo = 1 AND COALESCE(s.descargar, 1) = 1) = 0`
  );
  return filas.map((f) => f.rfc);
}

/** Accesos visibles de un cliente: sin `.cer` ni nada cifrado, y sin los que esperan borrarse. */
async function listarAccesos(clienteId) {
  return query(
    `SELECT a.id, a.portal, a.identificador, a.correo, DATE_FORMAT(a.vence_efirma, '%Y-%m-%d') AS vence_efirma,
            a.estado, a.mensaje, u.nombre AS capturado_por,
            DATE_FORMAT(a.capturado_en, '%Y-%m-%d %H:%i:%s') AS capturado_en
       FROM cliente_accesos a LEFT JOIN usuarios u ON u.id = a.capturado_por
      WHERE a.cliente_id = ? AND a.estado <> 'borrar'
      ORDER BY a.portal, a.identificador`,
    [clienteId]
  );
}

/**
 * Crea o reemplaza (mismo cliente, portal e identificador) un acceso: sube la versión y vuelve a «pendiente».
 * El REPSE y el IDSE llevan una sola e.firma; el candado sobre el cliente evita capturar dos a la vez.
 * @returns {Promise<number|null>} El id, o null si ya hay una e.firma con otro RFC en ese portal.
 */
async function guardarAcceso(datos) {
  const { clienteId, portal, identificador, correo, venceEfirma, cer, llaveCifrada, iv, paqueteCifrado, usuarioId } = datos;
  return enTransaccion(async (conexion) => {
    await conexion.query('SELECT id FROM clientes WHERE id = ? FOR UPDATE', [clienteId]);
    if (portal !== 'infonavit') {
      const [otros] = await conexion.query(
        "SELECT 1 FROM cliente_accesos WHERE cliente_id = ? AND portal = ? AND identificador <> ? AND estado <> 'borrar'",
        [clienteId, portal, identificador]
      );
      if (otros.length > 0) return null;
    }
    const [r] = await conexion.query(
      `INSERT INTO cliente_accesos
         (cliente_id, portal, identificador, correo, vence_efirma, cer, llave_cifrada, iv, paquete_cifrado, capturado_por, capturado_en)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())
       ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id), correo = VALUES(correo), vence_efirma = VALUES(vence_efirma),
         cer = VALUES(cer), llave_cifrada = VALUES(llave_cifrada), iv = VALUES(iv), paquete_cifrado = VALUES(paquete_cifrado),
         estado = 'pendiente', mensaje = NULL, version = version + 1, capturado_por = VALUES(capturado_por),
         capturado_en = VALUES(capturado_en), procesado_en = NULL`,
      [clienteId, portal, identificador, correo, venceEfirma, cer, llaveCifrada, iv, paqueteCifrado, usuarioId]
    );
    return r.insertId;
  });
}

const PASAR_A_BORRAR = `UPDATE cliente_accesos
  SET estado = 'borrar', version = version + 1, mensaje = NULL, procesado_en = NULL, ${SIN_CIFRADO}`;

/**
 * Borra lo cifrado y deja la fila en «borrar» hasta que el motor confirme. La versión sube para que el resultado de una
 * captura anterior ya no se acepte.
 * @returns {Promise<{ portal: string }|null>} null si ese cliente no tiene ese acceso.
 */
async function retirarAcceso(clienteId, id) {
  const [fila] = await query("SELECT portal FROM cliente_accesos WHERE id = ? AND cliente_id = ? AND estado <> 'borrar'", [id, clienteId]);
  if (!fila) return null;
  await query(`${PASAR_A_BORRAR} WHERE id = ? AND cliente_id = ? AND estado <> 'borrar'`, [id, clienteId]);
  return fila;
}

/** Las filas que se quedaron sin cliente (borrado o fusionado) pasan a «borrar». */
async function retirarSinCliente() {
  await query(`${PASAR_A_BORRAR} WHERE cliente_id IS NULL AND estado <> 'borrar'`);
}

/** Lo que el motor tiene por hacer: guardar las pendientes y borrar las quitadas (las que fallaron esperan una hora). */
async function listarParaMotor() {
  await retirarSinCliente();
  return query(
    `SELECT id, version, estado, cliente_id, portal, identificador, correo, cer, llave_cifrada, iv, paquete_cifrado
       FROM cliente_accesos
      WHERE estado IN ('pendiente', 'borrar')
        AND (procesado_en IS NULL OR procesado_en < DATE_SUB(NOW(), INTERVAL ${MINUTOS_ENTRE_REINTENTOS} MINUTE))
      ORDER BY procesado_en IS NOT NULL, procesado_en, id`
  );
}

/** @returns {Promise<{ portal: string, cliente_id: number|null, estado: string }|undefined>} */
async function accesoPorId(id) {
  const [fila] = await query('SELECT portal, cliente_id, estado FROM cliente_accesos WHERE id = ?', [id]);
  return fila;
}

/**
 * Aplica el resultado del motor solo si la versión y el estado siguen siendo los que procesó.
 * Un borrado confirmado quita la fila; uno fallido la conserva en «borrar».
 * @returns {Promise<boolean>} false si cambió mientras tanto.
 */
async function registrarResultado(id, { version, estadoLeido, ok, mensaje, reintentar }) {
  const condicion = 'WHERE id = ? AND version = ? AND estado = ?';
  const claves = [id, version, estadoLeido];
  let r;
  if (estadoLeido === 'borrar' && ok) {
    r = await query(`DELETE FROM cliente_accesos ${condicion}`, claves);
  } else if (estadoLeido === 'borrar' || (!ok && reintentar)) {
    r = await query(`UPDATE cliente_accesos SET mensaje = ?, procesado_en = NOW() ${condicion}`, [mensaje, ...claves]);
  } else if (estadoLeido === 'pendiente') {
    r = await query(`UPDATE cliente_accesos SET estado = ?, mensaje = ?, procesado_en = NOW(), ${SIN_CIFRADO} ${condicion}`, [
      ok ? 'guardado' : 'error',
      mensaje,
      ...claves,
    ]);
  } else {
    return false;
  }
  return r.affectedRows > 0;
}

module.exports = {
  existeCliente,
  rfcDelCliente,
  efirmaDelSat,
  descargaSat,
  guardarDescargaSat,
  rfcsSinDescargaSat,
  listarAccesos,
  guardarAcceso,
  retirarAcceso,
  retirarSinCliente,
  listarParaMotor,
  accesoPorId,
  registrarResultado,
};
