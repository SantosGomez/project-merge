const fs = require('node:fs/promises');
const path = require('node:path');
const { query } = require('../config/db');
const { carpetaSat } = require('../config/sat');
const { condicionDeElegibles } = require('./ClienteModel');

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

/** Condición SQL sobre `clientes`: los del contador y los asignados a quienes lo apoyan (rebanada 188). */
function condicionDeEquipo({ id }) {
  return {
    sql: `EXISTS (SELECT 1 FROM cliente_contador cc WHERE cc.cliente_id = clientes.id
              AND (cc.usuario_id = ? OR cc.usuario_id IN (SELECT auxiliar_id FROM contador_auxiliar WHERE contador_id = ?)))`,
    params: [Number(id), Number(id)],
  };
}

/** ¿El rol ve a todos los clientes del despacho? */
const veTodos = (usuario) => !usuario || usuario.rol === 'administrador' || usuario.rol === 'administrativo';

/**
 * Regla de cartera del módulo, como condición SQL sobre `clientes` (también la usa REPSE, rebanada 189).
 * Administrador y administrativo ven todos; el contador, los suyos y los propios de sus auxiliares
 * (rebanada 188, solo para consultar); el resto usa `condicionDeElegibles`.
 */
function condicionDeCartera(usuario) {
  if (veTodos(usuario)) return { sql: '1 = 1', params: [] };
  return usuario.rol === 'contador' ? condicionDeEquipo(usuario) : condicionDeElegibles(usuario);
}

/** La regla de cartera aplicada a `sat_revisiones` (alias `r`). */
function filtroCartera(usuario) {
  if (veTodos(usuario)) return { sql: '', params: [] };
  const cond = condicionDeCartera(usuario);
  return {
    sql: `AND r.cliente_id IS NOT NULL AND EXISTS (SELECT 1 FROM clientes WHERE clientes.id = r.cliente_id AND clientes.activo = 1 AND ${cond.sql})`,
    params: cond.params,
  };
}

/**
 * Última revisión de cada RFC, con el nombre del catálogo de clientes si existe y su última opinión 32-D conocida
 * (`ultima_opinion` y `fecha_opinion`), que puede ser de una revisión anterior si la más reciente no la obtuvo.
 * @param {{ id: number|string, rol: string }} [usuario] - Si es contador o auxiliar, filtra por su cartera.
 * @returns {Promise<Array>} Filas en bruto, ordenadas por nombre.
 */
async function ultimasRevisiones(usuario = null) {
  const filtro = filtroCartera(usuario);
  // Con cartera, `pdfVigente` solo entrega PDFs de revisiones ligadas a un cliente propio: el botón sigue la misma regla.
  const mismoCliente = filtro.sql ? 'AND p.cliente_id = r.cliente_id' : '';
  return query(
    `SELECT r.*, c.nombre AS cliente_nombre, o.opinion AS ultima_opinion, o.fecha_revision AS fecha_opinion,
            EXISTS (SELECT 1 FROM sat_revisiones p
                     WHERE p.rfc = r.rfc AND p.opinion_archivo IS NOT NULL ${mismoCliente}) AS hay_pdf_opinion
       FROM sat_revisiones r
       JOIN (SELECT rfc, MAX(fecha_revision) AS fecha FROM sat_revisiones GROUP BY rfc) u
         ON u.rfc = r.rfc AND u.fecha = r.fecha_revision
       LEFT JOIN (SELECT rfc, MAX(fecha_revision) AS fecha FROM sat_revisiones
                   WHERE opinion_ok = 1 AND opinion <> '' GROUP BY rfc) uo ON uo.rfc = r.rfc
       LEFT JOIN sat_revisiones o ON o.rfc = uo.rfc AND o.fecha_revision = uo.fecha
       LEFT JOIN clientes c ON c.id = r.cliente_id
      WHERE 1 = 1 ${filtro.sql}
      ORDER BY COALESCE(NULLIF(r.nombre, ''), c.nombre, r.rfc) ASC, r.rfc ASC`,
    filtro.params
  );
}

/** Fecha local (sin hora) de un DATE/DATETIME de la BD, que llega como Date o como `AAAA-MM-DD…`. */
function diaLocal(valor) {
  if (valor instanceof Date) return Number.isNaN(valor.getTime()) ? null : [valor.getFullYear(), valor.getMonth(), valor.getDate()];
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(valor ?? ''));
  return m ? [Number(m[1]), Number(m[2]) - 1, Number(m[3])] : null;
}

/** Días de calendario de `desde` a `hasta` (negativo si `hasta` ya pasó). */
const diasEntre = (desde, hasta) => Math.round((Date.UTC(...hasta) - Date.UTC(...desde)) / 86400000);

/**
 * Días que le quedan a la e.firma contados hoy: desde `efirma_vence` si existe; si no, los días que envió el programa
 * menos los que pasaron desde esa revisión. Así la cuenta avanza aunque el programa no corra.
 */
function diasEfirma(fila, hoy) {
  const diaHoy = diaLocal(hoy);
  const vence = diaLocal(fila.efirma_vence);
  if (vence) return diasEntre(diaHoy, vence);
  if (fila.efirma_dias === null || fila.efirma_dias === undefined) return null;
  const revisado = diaLocal(fila.fecha_revision);
  return revisado ? fila.efirma_dias - diasEntre(revisado, diaHoy) : fila.efirma_dias;
}

// Qué significa un resultado de la 32-D que no es positivo ni negativo, según el texto del SAT.
const EXPLICACION_OPINION = {
  sin_obligaciones:
    'Opinión 32-D: inscrito en el RFC, sin obligaciones fiscales de presentar declaraciones. El SAT la considera negativa para contratar con el gobierno',
  no_inscrito: 'Opinión 32-D: el SAT indica que no está inscrito en el RFC',
};

/**
 * Convierte una fila de `sat_revisiones` en lo que ve el frontend. Las del resumen traen además la última opinión
 * conocida; las del historial no, y usan la suya.
 */
function aRevision(fila, hoy) {
  const alertas = lista(fila.alertas);
  const errores = lista(fila.errores);
  const fecha = fila.fecha_revision instanceof Date ? fila.fecha_revision : new Date(fila.fecha_revision);
  const mismoDia = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const esHoy = mismoDia(fecha, hoy);
  const propia = fila.opinion_ok && fila.opinion ? fila.opinion : null;
  const opinionResultado = fila.ultima_opinion || propia;
  const fechaOpinion = opinionResultado ? fila.fecha_opinion || fila.fecha_revision : null;
  const explicacion = EXPLICACION_OPINION[opinionResultado];
  const observaciones = [...(explicacion ? [explicacion] : []), ...alertas, ...errores.filter((e) => !alertas.includes(e))];
  return {
    id: fila.id,
    rfc: fila.rfc,
    nombre: fila.nombre || fila.cliente_nombre || '',
    enCatalogo: fila.cliente_id !== null,
    fechaRevision: fila.fecha_revision,
    constancia: fila.csf_ok && esHoy ? 'hoy' : 'pendiente',
    estatus: fila.estatus || '—',
    opinion: fechaOpinion && mismoDia(new Date(fechaOpinion), hoy) ? opinionResultado : 'pendiente',
    // Último resultado conocido aunque no sea de hoy: un negativo no deja de ser alerta porque la descarga falló.
    opinionResultado,
    fechaOpinion,
    folio32d: fila.folio_32d,
    regimenes: lista(fila.regimenes),
    codigoPostal: fila.codigo_postal,
    efirmaVence: fila.efirma_vence,
    efirmaDias: diasEfirma(fila, hoy),
    observaciones: observaciones.length ? observaciones.join(' · ') : 'Sin novedades',
    tieneConstancia: Boolean(fila.csf_archivo),
    tieneOpinion: Boolean(fila.opinion_archivo || fila.hay_pdf_opinion),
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

/** Lee un PDF guardado en `carpetaSat()` validando que la ruta no escape del directorio raíz. */
async function leerArchivoSeguro(relativa) {
  if (!relativa) return null;
  const raiz = path.resolve(carpetaSat());
  const completa = path.resolve(raiz, relativa);
  if (!completa.startsWith(raiz + path.sep)) return null;
  try {
    return await fs.readFile(completa);
  } catch {
    return null;
  }
}

/**
 * Lee el PDF vigente (el de la revisión más reciente que lo tenga) de un RFC.
 * @returns {Promise<Buffer|null>} Contenido, o null si no hay, no está en la cartera del usuario o el archivo no existe.
 */
async function pdfVigente(rfc, tipo, usuario = null) {
  const { columna } = TIPOS_PDF[tipo];
  const filtro = filtroCartera(usuario);
  const filas = await query(
    `SELECT r.${columna} AS archivo
       FROM sat_revisiones r
      WHERE r.rfc = ? AND r.${columna} IS NOT NULL ${filtro.sql}
      ORDER BY r.fecha_revision DESC LIMIT 1`,
    [rfc, ...filtro.params]
  );
  if (!filas.length) return null;
  return leerArchivoSeguro(filas[0].archivo);
}

/** Condición SQL: `r` es el primer intento de su día que obtuvo ese documento (las demás corridas repiten el mismo archivo). */
const primerIntentoDelDia = (columna) => `(r.${columna} IS NOT NULL AND NOT EXISTS (
          SELECT 1 FROM sat_revisiones p
           WHERE p.rfc = r.rfc AND p.${columna} IS NOT NULL
             AND p.fecha_revision >= DATE(r.fecha_revision) AND p.fecha_revision < r.fecha_revision))`;

/**
 * Historial de un RFC, de la revisión más reciente a la más antigua: por día, el primer intento que obtuvo cada documento.
 * @returns {Promise<Object[]>}
 */
async function historialDeCliente(rfc, usuario = null) {
  const filtro = filtroCartera(usuario);
  const filas = await query(
    `SELECT r.*, c.nombre AS cliente_nombre
       FROM sat_revisiones r
       LEFT JOIN clientes c ON c.id = r.cliente_id
      WHERE r.rfc = ? ${filtro.sql}
        AND (${primerIntentoDelDia(TIPOS_PDF.csf.columna)} OR ${primerIntentoDelDia(TIPOS_PDF['32d'].columna)})
      ORDER BY r.fecha_revision DESC
      LIMIT 1000`,
    [rfc, ...filtro.params]
  );
  const hoy = new Date();
  return filas.map((fila) => aRevision(fila, hoy));
}

/**
 * Lee el PDF de una revisión específica por su id.
 * @returns {Promise<{ contenido: Buffer, rfc: string, fechaRevision: Date|string }|null>}
 */
async function pdfDeRevision(id, tipo, usuario = null) {
  const { columna } = TIPOS_PDF[tipo];
  const filtro = filtroCartera(usuario);
  const filas = await query(
    `SELECT r.${columna} AS archivo, r.rfc, r.fecha_revision
       FROM sat_revisiones r
      WHERE r.id = ? AND r.${columna} IS NOT NULL ${filtro.sql}
      LIMIT 1`,
    [id, ...filtro.params]
  );
  if (!filas.length) return null;
  const contenido = await leerArchivoSeguro(filas[0].archivo);
  if (!contenido) return null;
  return { contenido, rfc: filas[0].rfc, fechaRevision: filas[0].fecha_revision };
}

module.exports = {
  guardarRevision,
  ultimasRevisiones,
  aRevision,
  revisionPorId,
  guardarPdf,
  pdfVigente,
  historialDeCliente,
  pdfDeRevision,
  TIPOS_PDF,
  condicionDeCartera,
  clienteDelRfc,
  filtroCartera,
  leerArchivoSeguro,
};
