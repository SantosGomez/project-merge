const { query, pool, validarParametros } = require('../config/db');
const { tipoDeRfc } = require('../utils/datosCliente');

/** Buzón de e.firma (rebanada 133): ajustes de la PC del motor. */

const CLAVE_LLAVE = 'llave_publica_buzon';

/** Guarda la llave pública de la PC del motor (PEM SPKI), reemplazando la anterior. */
async function guardarLlavePublica(pem) {
  await query(
    `INSERT INTO sat_ajustes (clave, valor) VALUES (?, ?)
     ON DUPLICATE KEY UPDATE valor = VALUES(valor)`,
    [CLAVE_LLAVE, pem]
  );
}

/** @returns {Promise<string|null>} La llave pública guardada, o null si la PC aún no la ha subido. */
async function obtenerLlavePublica() {
  const filas = await query('SELECT valor FROM sat_ajustes WHERE clave = ?', [CLAVE_LLAVE]);
  return filas.length ? filas[0].valor : null;
}

const DIAS_DE_VIGENCIA = 7;

/**
 * Pasa a `vencida` las pendientes con más de 7 días y les borra lo cifrado y el .cer. Se llama al consultar
 * (y la usará el recogido de la PC del motor): no hay tareas programadas en el servidor.
 */
async function vencerAntiguas() {
  await query(
    `UPDATE sat_solicitudes_efirma
     SET estado = 'vencida', cer = NULL, llave_cifrada = NULL, iv = NULL, paquete_cifrado = NULL,
         mensaje = 'Pasaron 7 días sin que se registrara. Vuelve a subir la e.firma.', procesado_en = NOW()
     WHERE estado = 'pendiente' AND creado_en < DATE_SUB(NOW(), INTERVAL ${DIAS_DE_VIGENCIA} DAY)`
  );
}

// Los RFC se comparan en mayúsculas y sin espacios, porque el catálogo se captura a mano.
const RFC_NORMALIZADO_SQL = "UPPER(REGEXP_REPLACE(rfc, '[[:space:]]+', ''))";
const normalizarRfc = (rfc) => String(rfc ?? '').replace(/\s+/g, '').toUpperCase();

/** @returns {Promise<{ id: number, nombre: string, activo: number }|undefined>} El cliente con ese RFC (el activo primero), si existe. */
async function clientePorRfc(rfc) {
  const filas = await query(
    `SELECT id, nombre, activo FROM clientes WHERE ${RFC_NORMALIZADO_SQL} = ? ORDER BY activo DESC, id LIMIT 1`,
    [normalizarRfc(rfc)]
  );
  return filas[0];
}

const SEGUNDOS_DE_ESPERA_DEL_CANDADO = 5;

/**
 * Guarda una solicitud pendiente solo si el RFC no tiene otra. La comprobación y el INSERT van bajo un candado
 * por RFC (GET_LOCK, en la misma conexión, para que lo escrito ya esté guardado al soltarlo).
 * Con `completarRfcDelCliente` (rebanada 135) el cliente elegido no tiene RFC en el catálogo: bajo el mismo
 * candado se comprueba todo antes de escribir (no hay pendiente, el cliente no tiene otro RFC y ningún otro
 * cliente tiene este) y luego el RFC y la solicitud se escriben en una sola transacción.
 * @returns {Promise<{ resultado: 'creada', id: number, rfcCompletado: boolean }
 *   |{ resultado: 'pendiente' }
 *   |{ resultado: 'otro_rfc', rfcDelCliente: string }
 *   |{ resultado: 'rfc_de_otro_cliente' }>}
 */
async function crearSolicitudSiNoHayPendiente({
  rfc,
  clienteId,
  usuarioId,
  nombreCliente,
  venceEfirma,
  cer,
  llaveCifrada,
  iv,
  paqueteCifrado,
  completarRfcDelCliente = false,
}) {
  const conexion = await pool.getConnection();
  const nombreDelCandado = `sat_efirma_${rfc}`;
  let candado = false;
  try {
    const [[{ obtenido }]] = await conexion.query('SELECT GET_LOCK(?, ?) AS obtenido', [nombreDelCandado, SEGUNDOS_DE_ESPERA_DEL_CANDADO]);
    if (Number(obtenido) !== 1) throw new Error('No se pudo obtener el candado de la solicitud de e.firma');
    candado = true;
    const [pendientes] = await conexion.query("SELECT 1 FROM sat_solicitudes_efirma WHERE rfc = ? AND estado = 'pendiente' LIMIT 1", [rfc]);
    if (pendientes.length > 0) return { resultado: 'pendiente' };

    let rfcCompletado = false;
    if (completarRfcDelCliente) {
      const [[elegido]] = await conexion.query('SELECT rfc FROM clientes WHERE id = ?', [clienteId]);
      const propio = normalizarRfc(elegido?.rfc);
      if (propio && propio !== rfc) return { resultado: 'otro_rfc', rfcDelCliente: propio };
      if (!propio) {
        const [otros] = await conexion.query(`SELECT 1 FROM clientes WHERE id <> ? AND ${RFC_NORMALIZADO_SQL} = ? LIMIT 1`, [clienteId, rfc]);
        if (otros.length > 0) return { resultado: 'rfc_de_otro_cliente' };
        rfcCompletado = true;
      }
    }

    const parametros = [rfc, clienteId, usuarioId, nombreCliente, venceEfirma, cer, llaveCifrada, iv, paqueteCifrado];
    validarParametros(parametros);
    const insertar = () =>
      conexion.query(
        `INSERT INTO sat_solicitudes_efirma
           (rfc, cliente_id, usuario_id, nombre_cliente, vence_efirma, cer, llave_cifrada, iv, paquete_cifrado)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        parametros
      );
    if (!rfcCompletado) {
      const [r] = await insertar();
      return { resultado: 'creada', id: r.insertId, rfcCompletado: false };
    }

    await conexion.beginTransaction();
    try {
      // UPDATE condicional: solo si el cliente sigue sin RFC (otro RFC pudo llegar por otro candado).
      const [u] = await conexion.query("UPDATE clientes SET rfc = ?, tipo_persona = COALESCE(?, tipo_persona) WHERE id = ? AND (rfc IS NULL OR REGEXP_REPLACE(rfc, '[[:space:]]+', '') = '')", [rfc, tipoDeRfc(rfc), clienteId]);
      if (u.affectedRows === 0) {
        await conexion.rollback();
        const [[actual]] = await conexion.query('SELECT rfc FROM clientes WHERE id = ?', [clienteId]);
        return { resultado: 'otro_rfc', rfcDelCliente: normalizarRfc(actual?.rfc) };
      }
      const [r] = await insertar();
      await conexion.commit();
      return { resultado: 'creada', id: r.insertId, rfcCompletado: true };
    } catch (error) {
      await conexion.rollback();
      throw error;
    }
  } finally {
    try {
      if (candado) await conexion.query('SELECT RELEASE_LOCK(?)', [nombreDelCandado]);
    } finally {
      conexion.release();
    }
  }
}

/**
 * Solicitudes sin el .cer ni lo cifrado.
 * @param {number|null} usuarioId - Solo las de esa persona; null para todas.
 */
async function listarSolicitudes(usuarioId) {
  const filtro = usuarioId === null ? '' : 'WHERE s.usuario_id = ?';
  return query(
    `SELECT s.id, s.rfc, s.cliente_id, s.nombre_cliente, s.usuario_id, u.nombre AS subido_por,
            DATE_FORMAT(s.vence_efirma, '%Y-%m-%d') AS vence_efirma, s.estado, s.mensaje,
            DATE_FORMAT(s.creado_en, '%Y-%m-%d %H:%i:%s') AS creado_en,
            DATE_FORMAT(s.procesado_en, '%Y-%m-%d %H:%i:%s') AS procesado_en
     FROM sat_solicitudes_efirma s LEFT JOIN usuarios u ON u.id = s.usuario_id
     ${filtro}
     ORDER BY s.creado_en DESC, s.id DESC`,
    usuarioId === null ? [] : [usuarioId]
  );
}

/** @returns {Promise<{ id: number, rfc: string, usuario_id: number|null, estado: string }|undefined>} */
async function solicitudPorId(id) {
  const filas = await query('SELECT id, rfc, usuario_id, estado FROM sat_solicitudes_efirma WHERE id = ?', [id]);
  return filas[0];
}

/** Borra la solicitud solo si sigue pendiente. @returns {Promise<boolean>} Si se borró. */
async function borrarPendiente(id) {
  const r = await query("DELETE FROM sat_solicitudes_efirma WHERE id = ? AND estado = 'pendiente'", [id]);
  return r.affectedRows > 0;
}

const MINUTOS_ENTRE_REINTENTOS = 60;

/**
 * Las que ya fallaron por el equipo del motor (pendientes con `procesado_en`) esperan una hora y van al final: el
 * motor atiende pocas por corrida y no deben quitarle el turno a las nuevas.
 * @returns {Promise<Array<{ id: number, rfc: string, cer: Buffer, llave_cifrada: Buffer, iv: Buffer, paquete_cifrado: Buffer }>>} Las pendientes, con lo cifrado, para la PC del motor.
 */
async function listarPendientesParaMotor() {
  return query(
    `SELECT id, rfc, nombre_cliente, cer, llave_cifrada, iv, paquete_cifrado FROM sat_solicitudes_efirma
     WHERE estado = 'pendiente'
       AND (procesado_en IS NULL OR procesado_en < DATE_SUB(NOW(), INTERVAL ${MINUTOS_ENTRE_REINTENTOS} MINUTE))
     ORDER BY procesado_en IS NOT NULL, procesado_en, id`
  );
}

/**
 * Cierra una solicitud pendiente con el resultado del motor y borra el .cer y lo cifrado (UPDATE condicional).
 * @returns {Promise<boolean>} Si estaba pendiente y se cerró.
 */
async function registrarResultado(id, ok, mensaje) {
  const r = await query(
    `UPDATE sat_solicitudes_efirma
     SET estado = ?, mensaje = ?, procesado_en = NOW(), cer = NULL, llave_cifrada = NULL, iv = NULL, paquete_cifrado = NULL
     WHERE id = ? AND estado = 'pendiente'`,
    [ok ? 'registrado' : 'error', mensaje, id]
  );
  return r.affectedRows > 0;
}

/**
 * Anota una falla del equipo del motor sin cerrar la solicitud: sigue pendiente y conserva lo cifrado para reintentar.
 * El plazo de 7 días cuenta desde que se subió. @returns {Promise<boolean>} Si seguía pendiente.
 */
async function posponerPorFalla(id, mensaje) {
  const r = await query("UPDATE sat_solicitudes_efirma SET mensaje = ?, procesado_en = NOW() WHERE id = ? AND estado = 'pendiente'", [mensaje, id]);
  return r.affectedRows > 0;
}

module.exports = {
  guardarLlavePublica,
  listarPendientesParaMotor,
  registrarResultado,
  posponerPorFalla,
  obtenerLlavePublica,
  vencerAntiguas,
  clientePorRfc,
  crearSolicitudSiNoHayPendiente,
  listarSolicitudes,
  solicitudPorId,
  borrarPendiente,
};
