import { clasificarFallo, mensajeDeFallo } from "../logica/errores.mjs";
import { claveDeBorrador, normalizarDatosBorrador } from "../logica/borradorRecepcion.mjs";

// Los borradores son compartidos por cliente o grupo: los ve y los usa cualquiera con acceso a la
// recepción o a «Borradores de recepción». `usuario_id` es quien los guardó por última vez.

const DESDE = `FROM documento_borradores b JOIN usuarios u ON u.id = b.usuario_id`;
const COLUMNAS = `b.id, b.clave, b.cliente_id AS clienteId, b.grupo_id AS grupoId, b.datos,
                  u.nombre AS autor,
                  DATE_FORMAT(b.updated_at, '%Y-%m-%d %H:%i:%s') AS actualizadoEn`;

const leerDatos = (texto) => {
  try {
    const datos = JSON.parse(texto);
    return datos && typeof datos === "object" && !Array.isArray(datos) ? datos : {};
  } catch {
    return {};
  }
};

const aBorrador = (fila) => ({ ...fila, datos: leerDatos(fila.datos) });

function respuestaDeFallo(error) {
  const motivo = clasificarFallo(error);
  if (motivo === "SIN_CONEXION" || motivo === "ESQUEMA_NO_APLICADO") {
    return { status: 503, body: { error: motivo, mensaje: mensajeDeFallo(motivo) } };
  }
  return { status: 500, body: { error: "INTERNO", mensaje: mensajeDeFallo("OTRO") } };
}

/** GET /borradores: todos los borradores, el más reciente primero. */
export async function rutaListarBorradores(pool) {
  try {
    const [filas] = await pool.query(
      `SELECT ${COLUMNAS} ${DESDE} ORDER BY b.updated_at DESC, b.id DESC`,
    );
    return { status: 200, body: { borradores: filas.map(aBorrador) } };
  } catch (error) {
    return respuestaDeFallo(error);
  }
}

/**
 * PUT /borradores: guarda el borrador del cliente o grupo; si ya había uno (de quien sea)
 * para el mismo destino, lo reemplaza y queda a nombre de quien lo guardó. Nunca guarda
 * firmas ni archivos.
 */
export async function rutaGuardarBorrador(pool, usuarioId, cuerpo = {}) {
  try {
    const grupoId = Number.isInteger(cuerpo.grupoId) && cuerpo.grupoId > 0 ? cuerpo.grupoId : null;
    const clienteId = grupoId
      ? null
      : Number.isInteger(cuerpo.clienteId) && cuerpo.clienteId > 0
        ? cuerpo.clienteId
        : null;
    const clave = claveDeBorrador({ clienteId, grupoId });
    if (!clave) {
      return {
        status: 400,
        body: {
          error: "VALIDACION",
          mensaje: "Elige un cliente o un grupo antes de guardar el borrador.",
        },
      };
    }

    const [existe] = await pool.query(
      grupoId
        ? "SELECT id FROM grupos_clientes WHERE id = ?"
        : "SELECT id FROM clientes WHERE id = ?",
      [grupoId ?? clienteId],
    );
    if (!existe.length) {
      return {
        status: 400,
        body: {
          error: "VALIDACION",
          mensaje: "El cliente o grupo elegido ya no existe. Elige otro y vuelve a guardar el borrador.",
        },
      };
    }

    const datos = JSON.stringify(normalizarDatosBorrador(cuerpo.datos));
    await pool.query(
      `INSERT INTO documento_borradores (usuario_id, clave, cliente_id, grupo_id, datos)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE usuario_id = VALUES(usuario_id), datos = VALUES(datos), cliente_id = VALUES(cliente_id), grupo_id = VALUES(grupo_id)`,
      [usuarioId, clave, clienteId, grupoId, datos],
    );
    const [filas] = await pool.query(
      `SELECT ${COLUMNAS} ${DESDE} WHERE b.clave = ?`,
      [clave],
    );
    return { status: 200, body: { borrador: aBorrador(filas[0]) } };
  } catch (error) {
    return respuestaDeFallo(error);
  }
}

/** DELETE /borradores/:id: borra un borrador (son compartidos); si ya no existe responde 404. */
export async function rutaEliminarBorrador(pool, id) {
  try {
    const [resultado] = await pool.query("DELETE FROM documento_borradores WHERE id = ?", [id]);
    if (!resultado.affectedRows) {
      return {
        status: 404,
        body: { error: "NO_ENCONTRADO", mensaje: "Ese borrador ya no existe." },
      };
    }
    return { status: 204, body: null };
  } catch (error) {
    return respuestaDeFallo(error);
  }
}
