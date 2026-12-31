const fs = require('node:fs/promises');
const path = require('node:path');
const { query } = require('../config/db');
const { carpetaSat } = require('../config/sat');
const { clienteDelRfc, condicionDeCartera, filtroCartera, leerArchivoSeguro } = require('./SatModel');

/**
 * Opinión de cumplimiento del IMSS (rebanada 204b): una fila por RFC y día, con su PDF en disco. Va aparte de
 * `sat_revisiones` porque ahí la revisión más reciente define el estado del SAT. Usa la misma regla de cartera.
 */

/**
 * Guarda la opinión de un día. La última del día gana: una con fecha anterior a la guardada no la reemplaza.
 * @param {{ rfc: string, fecha: string, sentido: string, vigencia: string|null, pdf: Buffer }} o - Ya validada.
 * @returns {Promise<{ id: number, clienteId: number|null }>}
 */
async function guardarOpinion({ rfc, fecha, sentido, vigencia, pdf }) {
  const dia = fecha.slice(0, 10);
  const buscar = () => query('SELECT id, cliente_id, fecha_consulta > ? AS mas_nueva FROM imss_opiniones WHERE rfc = ? AND dia = ?', [fecha, rfc, dia]);
  const [previa] = await buscar();
  if (previa && previa.mas_nueva) return { id: previa.id, clienteId: previa.cliente_id };

  const archivo = `${rfc}/${rfc}_IMSS_${dia.replaceAll('-', '')}.pdf`;
  const destino = path.join(carpetaSat(), archivo);
  await fs.mkdir(path.dirname(destino), { recursive: true });
  await fs.writeFile(destino, pdf);
  await query(
    `INSERT INTO imss_opiniones (rfc, cliente_id, dia, fecha_consulta, sentido, vigencia, archivo)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE cliente_id = VALUES(cliente_id), fecha_consulta = VALUES(fecha_consulta),
       sentido = VALUES(sentido), vigencia = VALUES(vigencia), archivo = VALUES(archivo)`,
    [rfc, await clienteDelRfc(rfc), dia, fecha, sentido, vigencia, archivo]
  );
  await query(
    `UPDATE imss_clientes i JOIN clientes c ON c.id = i.cliente_id SET i.error = NULL, i.rfc_intento = ?, i.intento_en = NOW()
      WHERE UPPER(TRIM(c.rfc)) = ?`,
    [rfc, rfc]
  );
  const [fila] = await buscar();
  return { id: fila.id, clienteId: fila.cliente_id };
}

/**
 * Clientes con alguna opinión o marcados para la descarga diaria: `[{ rfc, nombre, conOpinion }]` (nombre vacío si no están
 * en el catálogo).
 */
async function clientesConOpinion(usuario) {
  const filtro = filtroCartera(usuario);
  const filas = await query(
    `SELECT r.rfc, COALESCE(MAX(c.nombre), '') AS nombre, MAX(r.con_opinion) AS con_opinion
       FROM (SELECT rfc, cliente_id, 1 AS con_opinion FROM imss_opiniones
             UNION ALL
             SELECT UPPER(TRIM(m.rfc)), m.id, 0 FROM imss_clientes i JOIN clientes m ON m.id = i.cliente_id
              WHERE i.requiere = 1 AND m.activo = 1 AND TRIM(COALESCE(m.rfc, '')) <> '') r
       LEFT JOIN clientes c ON c.id = r.cliente_id
      WHERE 1 = 1 ${filtro.sql}
      GROUP BY r.rfc
      ORDER BY r.rfc`,
    filtro.params
  );
  return filas.map((f) => ({ rfc: f.rfc, nombre: f.nombre, conOpinion: Boolean(f.con_opinion) }));
}

/** Opiniones de un RFC, de la más reciente a la más antigua, con las claves que usa el historial del visor. */
async function historialDeCliente(rfc, usuario) {
  const filtro = filtroCartera(usuario);
  const filas = await query(
    `SELECT r.id, r.sentido, DATE_FORMAT(r.fecha_consulta, '%Y-%m-%d %H:%i:%s') AS fecha
       FROM imss_opiniones r
      WHERE r.rfc = ? ${filtro.sql}
      ORDER BY r.dia DESC
      LIMIT 1000`,
    [rfc, ...filtro.params]
  );
  return filas.map((f) => ({ id: f.id, fechaRevision: f.fecha, opinionResultado: f.sentido || null, tieneImss: true }));
}

/** @returns {Promise<{ contenido: Buffer, rfc: string }|null>} null si no existe, no es de su cartera o falta el archivo. */
async function pdfDeOpinion(id, usuario) {
  const filtro = filtroCartera(usuario);
  const [fila] = await query(`SELECT r.rfc, r.archivo FROM imss_opiniones r WHERE r.id = ? ${filtro.sql}`, [id, ...filtro.params]);
  const contenido = fila ? await leerArchivoSeguro(fila.archivo) : null;
  return contenido && { contenido, rfc: fila.rfc };
}

/** @returns {Promise<{ motivo: string, en: string }|null>} Por qué falló el último intento de un cliente marcado, o null. */
async function ultimaFalla(rfc, usuario) {
  const filtro = filtroCartera(usuario);
  const [fila] = await query(
    `SELECT r.error AS motivo, DATE_FORMAT(r.intento_en, '%Y-%m-%d %H:%i:%s') AS en
       FROM imss_clientes r JOIN clientes c ON c.id = r.cliente_id
      WHERE UPPER(TRIM(c.rfc)) = ? AND c.activo = 1 AND r.requiere = 1 AND r.error IS NOT NULL AND r.rfc_intento = UPPER(TRIM(c.rfc)) ${filtro.sql}
      ORDER BY r.intento_en DESC LIMIT 1`,
    [rfc, ...filtro.params]
  );
  return fila ? { motivo: fila.motivo, en: fila.en } : null;
}

/**
 * Lo del IMSS para la tabla «Seguridad social» (rebanada 205): la última opinión por RFC, con la misma cartera que su PDF, y la
 * marca y la falla por cliente.
 * @returns {Promise<(clienteId: number, rfc: string) => { requiere: boolean|null, opinion: Object|null, falla: Object|null }>}
 */
async function buscadorPorCliente(usuario) {
  const filtro = filtroCartera(usuario);
  const opiniones = await query(
    `SELECT id, rfc, sentido, fecha
       FROM (SELECT r.id, r.rfc, r.sentido, DATE_FORMAT(r.fecha_consulta, '%Y-%m-%d %H:%i:%s') AS fecha,
                    ROW_NUMBER() OVER (PARTITION BY r.rfc ORDER BY r.dia DESC) AS lugar
               FROM imss_opiniones r WHERE 1 = 1 ${filtro.sql}) o
      WHERE lugar = 1`,
    filtro.params
  );
  const marcas = await query(
    `SELECT i.cliente_id, i.requiere, IF(i.requiere = 1 AND i.rfc_intento = UPPER(TRIM(c.rfc)), i.error, NULL) AS motivo,
            DATE_FORMAT(i.intento_en, '%Y-%m-%d %H:%i:%s') AS en
       FROM imss_clientes i JOIN clientes c ON c.id = i.cliente_id`
  );
  const porRfc = new Map(opiniones.map((o) => [o.rfc, { id: o.id, sentido: o.sentido || null, fecha: o.fecha }]));
  const porCliente = new Map(marcas.map((m) => [m.cliente_id, m]));
  return (clienteId, rfc) => {
    const marca = porCliente.get(clienteId);
    return {
      requiere: marca && marca.requiere !== null ? Boolean(marca.requiere) : null,
      opinion: porRfc.get(rfc) ?? null,
      falla: marca?.motivo ? { motivo: marca.motivo, en: marca.en } : null,
    };
  };
}

/** «¿Descargar opinión del IMSS?» de un cliente activo de la cartera. @returns {Promise<{ requiere: boolean|null }|null>} */
async function marcaDe(clienteId, usuario) {
  const cartera = condicionDeCartera(usuario);
  const [fila] = await query(
    `SELECT i.requiere FROM clientes LEFT JOIN imss_clientes i ON i.cliente_id = clientes.id
      WHERE clientes.id = ? AND clientes.activo = 1 AND ${cartera.sql}`,
    [clienteId, ...cartera.params]
  );
  return fila ? { requiere: fila.requiere === null ? null : Boolean(fila.requiere) } : null;
}

async function guardarMarca(clienteId, requiere) {
  await query('INSERT INTO imss_clientes (cliente_id, requiere) VALUES (?, ?) ON DUPLICATE KEY UPDATE requiere = VALUES(requiere)', [
    clienteId,
    requiere === null ? null : Number(requiere),
  ]);
}

/** Clientes activos marcados «Sí», con el día de su última opinión y la última falla. El RFC lo valida quien llama. */
async function listarParaMotor() {
  return query(
    `SELECT c.id AS clienteId, UPPER(TRIM(c.rfc)) AS rfc,
            (SELECT DATE_FORMAT(MAX(o.dia), '%Y-%m-%d') FROM imss_opiniones o WHERE o.rfc = UPPER(TRIM(c.rfc))) AS ultima,
            IF(i.rfc_intento = UPPER(TRIM(c.rfc)), i.error, NULL) AS error
       FROM clientes c JOIN imss_clientes i ON i.cliente_id = c.id
      WHERE c.activo = 1 AND i.requiere = 1 ORDER BY c.id`
  );
}

/** Anota una falla del motor. @returns {Promise<boolean>} `false` si el cliente ya no está marcado o cambió de RFC. */
async function guardarFalla(clienteId, { rfc, error }) {
  const r = await query(
    `UPDATE imss_clientes i JOIN clientes c ON c.id = i.cliente_id SET i.intento_en = NOW(), i.rfc_intento = ?, i.error = ?
      WHERE i.cliente_id = ? AND c.activo = 1 AND i.requiere = 1 AND UPPER(TRIM(c.rfc)) = ?`,
    [rfc, error, clienteId, rfc]
  );
  return r.affectedRows > 0;
}

module.exports = {
  guardarOpinion,
  clientesConOpinion,
  historialDeCliente,
  pdfDeOpinion,
  ultimaFalla,
  buscadorPorCliente,
  marcaDe,
  guardarMarca,
  listarParaMotor,
  guardarFalla,
};
