const { query } = require('../config/db');
const { aRevision, condicionDeCartera, ultimasRevisiones } = require('./SatModel');
const { buscadorPorCliente } = require('./ImssModel');

/** REPSE (rebanada 189): `repse_registros`, una fila por cliente. «Por vencer» y «Vencido» los calcula quien lee. */

// RFC válido y no genérico (XAXX/XEXX son de público en general y de extranjeros): solo esos se mandan al portal.
const RFC = /^(?!X[AE]XX010101000)[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/;

const normalizarRfc = (rfc) => String(rfc ?? '').trim().toUpperCase();
const esConsultable = (rfc) => RFC.test(normalizarRfc(rfc));

const lista = (texto) => {
  try {
    const valor = JSON.parse(texto || '[]');
    return Array.isArray(valor) ? valor : [];
  } catch {
    return [];
  }
};

function aFila(f, efirmaDias = null) {
  // El resultado de otro RFC no se muestra: el cliente vuelve a «Sin consultar».
  const vigente = f.resultado && f.rfc_consultado === normalizarRfc(f.rfc);
  const dato = (valor) => (vigente ? (valor ?? null) : null);
  // Lo leído en el portal vale mientras el padrón siga diciendo lo mismo que al leerlo.
  const leido =
    vigente &&
    f.resultado === 'vigente' &&
    f.portal_leido_en &&
    f.portal_folio === f.folio &&
    f.portal_vencimiento === f.fecha_vencimiento;
  return {
    clienteId: f.id,
    nombre: f.nombre,
    rfc: f.rfc ?? '',
    consultable: esConsultable(f.rfc),
    requiere: f.requiere === null ? null : Boolean(f.requiere),
    resultado: dato(f.resultado),
    folio: dato(f.folio),
    aviso: dato(f.aviso),
    razonSocial: dato(f.razon_social),
    entidad: dato(f.entidad),
    municipio: dato(f.municipio),
    fechaRegistro: dato(f.fecha_registro),
    fechaVencimiento: dato(f.fecha_vencimiento),
    servicios: vigente ? lista(f.servicios) : [],
    consultadoEn: dato(f.consultado_en),
    // Periodo que da el portal con la e.firma (202b); `portalError`, solo si la última lectura falló.
    portal: leido ? { inicio: f.portal_inicio, fin: f.portal_fin, leidoEn: f.portal_leido_en } : null,
    portalError: vigente && f.portal_error ? { motivo: f.portal_error, en: f.portal_intento_en } : null,
    efirmaDias,
  };
}

/** Días que le quedan a la e.firma por RFC, con la misma regla y cartera del Monitoreo SAT (rebanada 197). */
async function diasEfirmaPorRfc(usuario) {
  const hoy = new Date();
  return new Map((await ultimasRevisiones(usuario)).map((r) => [normalizarRfc(r.rfc), aRevision(r, hoy).efirmaDias]));
}

/** Días de la e.firma registrada para cada cliente con su RFC de hoy: el motor puede tenerla sin revisarlo (rebanada 208). */
async function diasEfirmaRegistrada() {
  const filas = await query(
    `SELECT s.cliente_id, DATEDIFF(MAX(s.vence_efirma), CURDATE()) AS dias
       FROM sat_solicitudes_efirma s JOIN clientes c ON c.id = s.cliente_id AND UPPER(TRIM(c.rfc)) = s.rfc
      WHERE s.estado = 'registrado' AND s.vence_efirma IS NOT NULL
      GROUP BY s.cliente_id`
  );
  return new Map(filas.map((f) => [f.cliente_id, f.dias]));
}

/** @returns {number|null} El mayor de los que se conocen. */
function mayorDe(...dias) {
  const conocidos = dias.filter((d) => typeof d === 'number');
  return conocidos.length ? Math.max(...conocidos) : null;
}

/**
 * Clientes activos de la cartera de quien consulta, con su último resultado del REPSE y lo del IMSS (rebanada 205).
 * @param {{ id: number|string, rol: string }} usuario - `req.user`.
 * @param {number} [clienteId] - Para uno solo.
 */
async function listar(usuario, clienteId) {
  const cartera = condicionDeCartera(usuario);
  const filas = await query(
    `SELECT clientes.id, clientes.nombre, clientes.rfc, r.requiere, r.rfc_consultado, r.resultado, r.folio, r.aviso,
            r.razon_social, r.entidad, r.municipio, r.servicios,
            DATE_FORMAT(r.fecha_registro, '%Y-%m-%d') AS fecha_registro,
            DATE_FORMAT(r.fecha_vencimiento, '%Y-%m-%d') AS fecha_vencimiento,
            DATE_FORMAT(r.consultado_en, '%Y-%m-%d %H:%i:%s') AS consultado_en,
            r.portal_folio, r.portal_error,
            DATE_FORMAT(r.portal_inicio, '%Y-%m-%d') AS portal_inicio, DATE_FORMAT(r.portal_fin, '%Y-%m-%d') AS portal_fin,
            DATE_FORMAT(r.portal_vencimiento, '%Y-%m-%d') AS portal_vencimiento,
            DATE_FORMAT(r.portal_leido_en, '%Y-%m-%d %H:%i:%s') AS portal_leido_en,
            DATE_FORMAT(r.portal_intento_en, '%Y-%m-%d %H:%i:%s') AS portal_intento_en
       FROM clientes LEFT JOIN repse_registros r ON r.cliente_id = clientes.id
      WHERE clientes.activo = 1 AND ${cartera.sql} ${clienteId ? 'AND clientes.id = ?' : ''}
      ORDER BY clientes.nombre ASC, clientes.id ASC`,
    clienteId ? [...cartera.params, clienteId] : cartera.params
  );
  const efirmas = await diasEfirmaPorRfc(usuario);
  const registradas = await diasEfirmaRegistrada();
  const imssDe = await buscadorPorCliente(usuario);
  return filas.map((f) => {
    const rfc = normalizarRfc(f.rfc);
    return { ...aFila(f, mayorDe(efirmas.get(rfc), registradas.get(f.id))), imss: imssDe(f.id, rfc) };
  });
}

/** @returns {Promise<Object|null>} La fila del cliente si está activo y en la cartera del usuario. */
async function obtener(clienteId, usuario) {
  return Number.isInteger(clienteId) && clienteId > 0 ? ((await listar(usuario, clienteId))[0] ?? null) : null;
}

/** Guarda una consulta correcta sin tocar `requiere`. */
async function guardarResultado(clienteId, rfc, r, usuarioId) {
  await query(
    `INSERT INTO repse_registros
       (cliente_id, rfc_consultado, resultado, folio, aviso, razon_social, entidad, municipio, fecha_registro,
        fecha_vencimiento, servicios, consultado_en, consultado_por)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), ?)
     ON DUPLICATE KEY UPDATE
       portal_error = IF(rfc_consultado <=> VALUES(rfc_consultado), portal_error, NULL), -- antes de cambiar el RFC
       rfc_consultado = VALUES(rfc_consultado), resultado = VALUES(resultado), folio = VALUES(folio),
       aviso = VALUES(aviso), razon_social = VALUES(razon_social), entidad = VALUES(entidad), municipio = VALUES(municipio),
       fecha_registro = VALUES(fecha_registro), fecha_vencimiento = VALUES(fecha_vencimiento),
       servicios = VALUES(servicios), consultado_en = VALUES(consultado_en), consultado_por = VALUES(consultado_por)`,
    [
      clienteId,
      rfc,
      r.resultado,
      r.folio ?? null,
      r.aviso ?? null,
      r.razonSocial ?? null,
      r.entidad ?? null,
      r.municipio ?? null,
      r.fechaRegistro ?? null,
      r.fechaVencimiento ?? null,
      JSON.stringify(r.servicios ?? []),
      usuarioId,
    ]
  );
}

/** Cambia «¿Requiere REPSE?» (true, false o null) sin tocar el resultado. */
async function guardarRequiere(clienteId, requiere) {
  await query(
    `INSERT INTO repse_registros (cliente_id, requiere) VALUES (?, ?)
     ON DUPLICATE KEY UPDATE requiere = VALUES(requiere)`,
    [clienteId, requiere === null ? null : Number(requiere)]
  );
}

/**
 * Clientes que el motor puede leer en el portal: activos, marcados «Sí» y con RFC consultable. `accesoId` es la e.firma
 * capturada en «Portales» que el motor ya guardó (201), por si falta la del Monitoreo SAT.
 */
async function listarParaMotor() {
  const filas = await query(
    `SELECT c.id, c.rfc,
            (SELECT MAX(a.id) FROM cliente_accesos a WHERE a.cliente_id = c.id AND a.portal = 'repse'
                AND a.estado = 'guardado' AND a.identificador = UPPER(TRIM(c.rfc))) AS acceso_id
       FROM clientes c JOIN repse_registros r ON r.cliente_id = c.id
      WHERE c.activo = 1 AND r.requiere = 1 ORDER BY c.id`
  );
  return filas.filter((f) => esConsultable(f.rfc)).map((f) => ({ clienteId: f.id, rfc: normalizarRfc(f.rfc), accesoId: f.acceso_id }));
}

// El RFC es el que leyó el motor: si cambió, o ya no está marcado, el resultado no se guarda.
const DEL_MOTOR = `UPDATE repse_registros r JOIN clientes c ON c.id = r.cliente_id SET`;
const SIGUE_IGUAL = `WHERE r.cliente_id = ? AND c.activo = 1 AND r.requiere = 1 AND r.rfc_consultado = ? AND UPPER(TRIM(c.rfc)) = r.rfc_consultado`;

/** Guarda el periodo leído. @returns {Promise<boolean>} `false` si el folio o el vencimiento no son los del padrón o algo cambió. */
async function guardarLectura(clienteId, { rfc, folio, fechaVencimiento, inicio, fin }) {
  const r = await query(
    `${DEL_MOTOR} r.portal_folio = r.folio, r.portal_inicio = ?, r.portal_fin = ?, r.portal_vencimiento = r.fecha_vencimiento,
       r.portal_leido_en = NOW(), r.portal_intento_en = NOW(), r.portal_error = NULL
     ${SIGUE_IGUAL} AND r.resultado = 'vigente' AND r.folio = ? AND r.fecha_vencimiento <=> ?`,
    [inicio, fin, clienteId, rfc, folio, fechaVencimiento]
  );
  return r.affectedRows > 0;
}

/** Anota una lectura fallida sin tocar el último periodo leído. */
async function guardarFallaDeLectura(clienteId, { rfc, error }) {
  const r = await query(`${DEL_MOTOR} r.portal_intento_en = NOW(), r.portal_error = ? ${SIGUE_IGUAL}`, [error, clienteId, rfc]);
  return r.affectedRows > 0;
}

module.exports = {
  listar,
  obtener,
  guardarResultado,
  guardarRequiere,
  normalizarRfc,
  listarParaMotor,
  guardarLectura,
  guardarFallaDeLectura,
};
