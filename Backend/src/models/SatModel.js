const fs = require('node:fs/promises');
const path = require('node:path');
const { query } = require('../config/db');
const { carpetaSat } = require('../config/sat');

/**
 * Monitoreo SAT (rebanada 105): revisiones enviadas por el programa de descarga y sus PDFs.
 * Una revisión es única por RFC y fecha: reenviarla la actualiza sin duplicarla ni borrar sus PDFs.
 */

const TIPOS_PDF = { csf: { columna: 'csf_archivo', marca: 'CSF' }, '32d': { columna: 'opinion_archivo', marca: '32D' } };

const json = (valor) => JSON.stringify(Array.isArray(valor) ? valor : []);
const lista = (texto) => {
  try {
    const valor = JSON.parse(texto || '[]');
    return Array.isArray(valor) ? valor : [];
  } catch {
    return [];
  }
};

/** @returns {Promise<number|null>} Id del cliente con ese RFC en el catálogo (si hay varios, el primero). */
async function clienteDelRfc(rfc) {
  const filas = await query('SELECT id FROM clientes WHERE UPPER(rfc) = ? ORDER BY activo DESC, id ASC LIMIT 1', [rfc]);
  return filas.length ? filas[0].id : null;
}

/**
 * Guarda una revisión (o la actualiza si ya existía el mismo RFC y fecha).
 * @param {Object} r - Revisión ya validada (`rfc` en mayúsculas y `fecha_revision` como `AAAA-MM-DD HH:mm:ss`).
 * @returns {Promise<{ id: number, rfc: string, clienteId: number|null }>}
 */
async function guardarRevision(r) {
  const clienteId = await clienteDelRfc(r.rfc);
  await query(
    `INSERT INTO sat_revisiones
       (rfc, cliente_id, nombre, fecha_revision, metodo, csf_ok, opinion_ok, opinion, folio_32d, estatus,
        regimenes, codigo_postal, efirma_vence, efirma_dias, alertas, errores)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE cliente_id = VALUES(cliente_id), nombre = VALUES(nombre), metodo = VALUES(metodo),
       csf_ok = VALUES(csf_ok), opinion_ok = VALUES(opinion_ok), opinion = VALUES(opinion),
       folio_32d = VALUES(folio_32d), estatus = VALUES(estatus), regimenes = VALUES(regimenes),
       codigo_postal = VALUES(codigo_postal), efirma_vence = VALUES(efirma_vence),
       efirma_dias = VALUES(efirma_dias), alertas = VALUES(alertas), errores = VALUES(errores)`,
    [
      r.rfc,
      clienteId,
      r.nombre,
      r.fecha_revision,
      r.metodo,
      r.csf_ok ? 1 : 0,
      r.opinion_ok ? 1 : 0,
      r.opinion,
      r.folio_32d,
      r.estatus,
      json(r.regimenes),
      r.codigo_postal,
      r.efirma_vence,
      r.efirma_dias,
      json(r.alertas),
      json(r.errores),
    ]
  );
  const [fila] = await query('SELECT id FROM sat_revisiones WHERE rfc = ? AND fecha_revision = ?', [r.rfc, r.fecha_revision]);
  return { id: fila.id, rfc: r.rfc, clienteId };
}

/**
 * Última revisión de cada RFC, con el nombre del catálogo de clientes si existe.
 * @returns {Promise<Array>} Filas en bruto, ordenadas por nombre.
 */
async function ultimasRevisiones() {
  return query(
    `SELECT r.*, c.nombre AS cliente_nombre
       FROM sat_revisiones r
       JOIN (SELECT rfc, MAX(fecha_revision) AS fecha FROM sat_revisiones GROUP BY rfc) u
         ON u.rfc = r.rfc AND u.fecha = r.fecha_revision
       LEFT JOIN clientes c ON c.id = r.cliente_id
      ORDER BY COALESCE(NULLIF(r.nombre, ''), c.nombre, r.rfc) ASC, r.rfc ASC`
  );
}

/** Convierte una fila de `sat_revisiones` en lo que ve el frontend. */
function aRevision(fila, hoy) {
  const alertas = lista(fila.alertas);
  const errores = lista(fila.errores);
  const fecha = fila.fecha_revision instanceof Date ? fila.fecha_revision : new Date(fila.fecha_revision);
  const mismoDia = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const esHoy = mismoDia(fecha, hoy);
  const observaciones = [...alertas, ...errores.filter((e) => !alertas.includes(e))];
  return {
    id: fila.id,
    rfc: fila.rfc,
    nombre: fila.nombre || fila.cliente_nombre || '',
    enCatalogo: fila.cliente_id !== null,
    fechaRevision: fila.fecha_revision,
    constancia: fila.csf_ok && esHoy ? 'hoy' : 'pendiente',
    estatus: fila.estatus || '—',
    opinion: fila.opinion_ok && esHoy && fila.opinion ? fila.opinion : 'pendiente',
    folio32d: fila.folio_32d,
    regimenes: lista(fila.regimenes),
    codigoPostal: fila.codigo_postal,
    efirmaVence: fila.efirma_vence,
    efirmaDias: fila.efirma_dias,
    observaciones: observaciones.length ? observaciones.join(' · ') : 'Sin novedades',
    tieneConstancia: Boolean(fila.csf_archivo),
    tieneOpinion: Boolean(fila.opinion_archivo),
  };
}

/** Nombre de archivo seguro para un PDF: `RFC/RFC_CSF_AAAAMMDD.pdf`. */
function rutaRelativaPdf(rfc, tipo, fechaRevision) {
  const f = fechaRevision instanceof Date ? fechaRevision : new Date(fechaRevision);
  const aaaammdd = `${f.getFullYear()}${String(f.getMonth() + 1).padStart(2, '0')}${String(f.getDate()).padStart(2, '0')}`;
  return `${rfc}/${rfc}_${TIPOS_PDF[tipo].marca}_${aaaammdd}.pdf`;
}

/** @returns {Promise<Object|null>} Revisión (fila en bruto) o null. */
async function revisionPorId(id) {
  const filas = await query('SELECT * FROM sat_revisiones WHERE id = ?', [id]);
  return filas[0] ?? null;
}

/**
 * Guarda el PDF de una revisión en disco y anota su ruta.
 * @param {Object} revision - Fila en bruto de la revisión.
 * @param {'csf'|'32d'} tipo
 * @param {Buffer} contenido
 */
async function guardarPdf(revision, tipo, contenido) {
  const relativa = rutaRelativaPdf(revision.rfc, tipo, revision.fecha_revision);
  const destino = path.join(carpetaSat(), relativa);
  await fs.mkdir(path.dirname(destino), { recursive: true });
  await fs.writeFile(destino, contenido);
  await query(`UPDATE sat_revisiones SET ${TIPOS_PDF[tipo].columna} = ? WHERE id = ?`, [relativa, revision.id]);
  return relativa;
}

/**
 * Lee el PDF vigente (el de la revisión más reciente que lo tenga) de un RFC.
 * @returns {Promise<Buffer|null>} Contenido, o null si no hay o el archivo ya no existe.
 */
async function pdfVigente(rfc, tipo) {
  const { columna } = TIPOS_PDF[tipo];
  const filas = await query(
    `SELECT ${columna} AS archivo FROM sat_revisiones WHERE rfc = ? AND ${columna} IS NOT NULL ORDER BY fecha_revision DESC LIMIT 1`,
    [rfc]
  );
  if (!filas.length) return null;
  const raiz = path.resolve(carpetaSat());
  const completa = path.resolve(raiz, filas[0].archivo);
  if (!completa.startsWith(raiz + path.sep)) return null;
  try {
    return await fs.readFile(completa);
  } catch {
    return null;
  }
}

module.exports = { guardarRevision, ultimasRevisiones, aRevision, revisionPorId, guardarPdf, pdfVigente, TIPOS_PDF };
