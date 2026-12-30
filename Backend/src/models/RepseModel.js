const { query } = require('../config/db');
const { aRevision, condicionDeCartera, ultimasRevisiones } = require('./SatModel');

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
    efirmaDias,
  };
}

/** Días que le quedan a la e.firma por RFC, con la misma regla y cartera del Monitoreo SAT (rebanada 197). */
async function diasEfirmaPorRfc(usuario) {
  const hoy = new Date();
  return new Map((await ultimasRevisiones(usuario)).map((r) => [normalizarRfc(r.rfc), aRevision(r, hoy).efirmaDias]));
}

/**
 * Clientes activos de la cartera de quien consulta, con su último resultado.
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
            DATE_FORMAT(r.consultado_en, '%Y-%m-%d %H:%i:%s') AS consultado_en
       FROM clientes LEFT JOIN repse_registros r ON r.cliente_id = clientes.id
      WHERE clientes.activo = 1 AND ${cartera.sql} ${clienteId ? 'AND clientes.id = ?' : ''}
      ORDER BY clientes.nombre ASC, clientes.id ASC`,
    clienteId ? [...cartera.params, clienteId] : cartera.params
  );
  const efirmas = await diasEfirmaPorRfc(usuario);
  return filas.map((f) => aFila(f, efirmas.get(normalizarRfc(f.rfc)) ?? null));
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
     ON DUPLICATE KEY UPDATE rfc_consultado = VALUES(rfc_consultado), resultado = VALUES(resultado), folio = VALUES(folio),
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

/** Cambia «¿Requiere REPSE?» (true, false o null) de uno o varios clientes, sin tocar el resultado. */
async function guardarRequiere(clienteIds, requiere) {
  const valor = requiere === null ? null : Number(requiere);
  await query(
    `INSERT INTO repse_registros (cliente_id, requiere) VALUES ${clienteIds.map(() => '(?, ?)').join(', ')}
     ON DUPLICATE KEY UPDATE requiere = VALUES(requiere)`,
    clienteIds.flatMap((id) => [id, valor])
  );
}

module.exports = { listar, obtener, guardarResultado, guardarRequiere, normalizarRfc };
