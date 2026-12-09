import { clasificarFallo, mensajeDeFallo } from "../logica/errores.mjs";
import { clientePropio } from "../logica/alcance.mjs";

/**
 * Agrega a cada cliente los datos de su última recepción (`ultima`), para que el
 * autollenado repita esa entrega en lugar de usar plantillas inventadas. No incluye
 * observaciones, periodo, archivos ni firmas: esos son de cada entrega.
 *
 * @param {Pool} pool - Grupo de conexiones mysql2.
 * @param {Array<{ id: number }>} clientes - Clientes frecuentes.
 * @returns {Promise<Array<object>>} Los mismos clientes con `ultima` (o `null`).
 */
async function conUltimaRecepcion(pool, clientes) {
  if (!clientes.length) return clientes;
  const marcas = clientes.map(() => "?").join(", ");
  const [ultimas] = await pool.query(
    `SELECT d.cliente_id AS clienteId, d.id, d.asunto, e.nombre AS empresa,
            dp.nombre AS departamento, d.prioridad, d.contador_id AS contadorId,
            d.via_entrega AS viaEntrega, d.notificar_correo AS notificarCorreo,
            d.num_carpetas AS numCarpetas, td.nombre AS tipoPrincipal
       FROM documentos d
       JOIN (SELECT cliente_id, MAX(id) AS id FROM documentos
              WHERE cliente_id IN (${marcas}) GROUP BY cliente_id) u ON u.id = d.id
       LEFT JOIN empresas e ON e.id = d.empresa_id
       LEFT JOIN departamentos dp ON dp.id = d.departamento_id
       LEFT JOIN tipos_documento td ON td.id = d.tipo_doc_id`,
    clientes.map((c) => c.id),
  );
  const tiposPorDocumento = new Map();
  if (ultimas.length) {
    const [tipos] = await pool.query(
      `SELECT dt.documento_id AS documentoId, t.nombre
         FROM documento_tipos dt JOIN tipos_documento t ON t.id = dt.tipo_doc_id
        WHERE dt.documento_id IN (${ultimas.map(() => "?").join(", ")})
        ORDER BY t.nombre`,
      ultimas.map((u) => u.id),
    );
    for (const { documentoId, nombre } of tipos) {
      tiposPorDocumento.set(documentoId, [...(tiposPorDocumento.get(documentoId) ?? []), nombre]);
    }
  }
  const porCliente = new Map(ultimas.map((u) => [u.clienteId, u]));
  return clientes.map((c) => {
    const u = porCliente.get(c.id);
    if (!u) return { ...c, ultima: null };
    // Recepciones anteriores a `documento_tipos` solo tienen el tipo principal.
    const nombresTipos = tiposPorDocumento.get(u.id) ?? (u.tipoPrincipal ? [u.tipoPrincipal] : []);
    return {
      ...c,
      ultima: {
        asunto: u.asunto,
        empresa: u.empresa,
        departamento: u.departamento,
        tiposDocumento: [u.tipoPrincipal, ...nombresTipos].filter(
          (n, i, lista) => n && lista.indexOf(n) === i,
        ),
        prioridad: u.prioridad,
        contadorId: u.contadorId,
        viaEntrega: u.viaEntrega,
        notificarCorreo: Boolean(u.notificarCorreo),
        numCarpetas: u.numCarpetas,
      },
    };
  });
}

/**
 * GET /clientes/frecuentes
 *
 * Clientes ACTIVO con al menos una recepción registrada en `documentos`. Es la
 * lista que alimenta el modal de autollenado de la recepción: no sirve cualquier
 * cliente, solo los que ya han entregado papelería alguna vez.
 *
 * @param {Pool} pool - Grupo de conexiones mysql2.
 * @param {number|null} [soloPropiosDe=null] - Cuenta cuyos clientes propios se listan (sección subida, 65c).
 * @returns {Promise<{ status: number, body: object }>} `{ clientes: [...] }`.
 */
export async function rutaClientesFrecuentes(pool, soloPropiosDe = null) {
  try {
    const propio = soloPropiosDe ? clientePropio(soloPropiosDe) : null;
    const [filas] = await pool.query(
      `SELECT c.id, c.clave, c.nombre AS razonSocial, c.rfc
         FROM clientes c
        WHERE c.activo = 1
          AND EXISTS (SELECT 1 FROM documentos d WHERE d.cliente_id = c.id)${propio ? ` AND ${propio.sql}` : ""}
        ORDER BY c.nombre ASC`,
      propio ? propio.params : [],
    );

    return { status: 200, body: { clientes: await conUltimaRecepcion(pool, filas) } };
  } catch (error) {
    const motivo = clasificarFallo(error);
    if (motivo === "SIN_CONEXION" || motivo === "ESQUEMA_NO_APLICADO") {
      return {
        status: 503,
        body: { error: motivo, mensaje: mensajeDeFallo(motivo) },
      };
    }
    return {
      status: 500,
      body: { error: "INTERNO", mensaje: mensajeDeFallo("OTRO") },
    };
  }
}
