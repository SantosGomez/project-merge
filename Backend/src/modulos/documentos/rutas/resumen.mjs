import { clasificarFallo, mensajeDeFallo } from '../logica/errores.mjs';
import { armarResumen } from '../logica/resumen.mjs';

const dos = (n) => String(n).padStart(2, '0');

/**
 * GET /resumen?periodo=AAAA-MM
 *
 * Resumen del administrador: cifras clave, carga por contador, documentos que requieren atención, tiempos
 * por etapa, clientes con más movimiento y volumen por tipo y vía (estos tres, solo de lo recibido en el mes).
 * Mismo criterio de periodo que GET /documentos (lo recibido en el mes por fecha de recepción, más lo que
 * sigue vivo de meses anteriores); aquí «vivo» incluye los completados que aún no se entregan al cliente.
 * El contador de un documento es `contador_id` y, si no lo tiene, el primero de `cliente_contador`.
 *
 * @param {Pool} pool - Conexiones de base de datos.
 * @param {{ periodo?: string }} query - `periodo` en formato AAAA-MM (sin él, el mes en curso).
 * @param {Date} [hoy=new Date()] - Día de referencia (inyectable para las pruebas).
 * @returns {Promise<{ status: number, body: object }>}
 */
export async function rutaResumen(pool, query = {}, hoy = new Date()) {
  const diaHoy = `${hoy.getFullYear()}-${dos(hoy.getMonth() + 1)}-${dos(hoy.getDate())}`;
  const periodo = query.periodo ?? diaHoy.slice(0, 7);
  const [, anio, mes] = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(typeof periodo === 'string' ? periodo : '') ?? [];
  if (!anio) {
    return {
      status: 400,
      body: {
        error: 'PERIODO_INVALIDO',
        mensaje: 'No se pudo mostrar el resumen porque el mes no tiene el formato AAAA-MM. Elige un mes del selector.',
      },
    };
  }

  const inicioMes = `${anio}-${mes}-01 00:00:00`;
  const inicioSiguiente = Number(mes) === 12 ? `${Number(anio) + 1}-01-01 00:00:00` : `${anio}-${dos(Number(mes) + 1)}-01 00:00:00`;

  try {
    const [filas] = await pool.query(
      `SELECT d.id, d.folio, c.nombre AS cliente, d.estado,
              DATE_FORMAT(d.fecha_recepcion, '%Y-%m-%d') AS fechaRecepcion,
              DATE_FORMAT(d.fecha_limite_sla, '%Y-%m-%d') AS fechaLimite,
              u.id AS contadorId, u.nombre AS contador, d.cliente_id AS clienteId,
              t.nombre AS tipo, d.via_entrega AS via,
              DATE_FORMAT(d.fecha_recepcion, '%Y-%m-%d %H:%i:%s') AS fechaRecepcionHora,
              (SELECT DATE_FORMAT(MIN(h.created_at), '%Y-%m-%d %H:%i:%s') FROM documento_historial h
                WHERE h.documento_id = d.id AND h.estado_nuevo = 'EN_PROCESO') AS enProceso,
              (SELECT DATE_FORMAT(MIN(h.created_at), '%Y-%m-%d %H:%i:%s') FROM documento_historial h
                WHERE h.documento_id = d.id AND h.estado_nuevo = 'COMPLETADO') AS completado,
              (SELECT DATE_FORMAT(MIN(h.created_at), '%Y-%m-%d %H:%i:%s') FROM documento_historial h
                WHERE h.documento_id = d.id AND h.estado_nuevo = 'ENTREGADO_CLIENTE') AS entregado
       FROM documentos d
       JOIN clientes c ON c.id = d.cliente_id
       JOIN tipos_documento t ON t.id = d.tipo_doc_id
       LEFT JOIN usuarios u ON u.id = COALESCE(
         d.contador_id,
         (SELECT MIN(cc.usuario_id) FROM cliente_contador cc WHERE cc.cliente_id = d.cliente_id))
       WHERE (d.fecha_recepcion >= ? AND d.fecha_recepcion < ?)
          OR (d.fecha_recepcion < ? AND d.estado IN ('RECEPCIONADO', 'EN_PROCESO', 'PENDIENTE_CLIENTE', 'COMPLETADO'))`,
      [inicioMes, inicioSiguiente, inicioMes],
    );
    return { status: 200, body: armarResumen(filas, { hoy: diaHoy, periodo }) };
  } catch (error) {
    const motivo = clasificarFallo(error);
    if (motivo === 'SIN_CONEXION' || motivo === 'ESQUEMA_NO_APLICADO') {
      return { status: 503, body: { error: motivo, mensaje: mensajeDeFallo(motivo) } };
    }
    return { status: 500, body: { error: 'INTERNO', mensaje: mensajeDeFallo('OTRO') } };
  }
}
