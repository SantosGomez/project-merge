import { clasificarFallo, mensajeDeFallo } from '../logica/errores.mjs';
import { clientePropio } from '../logica/alcance.mjs';
import { createRequire } from 'node:module';

// El modelo de contadores es CommonJS: aquí solo se toma su subconsulta del contador principal.
const { SQL_PRINCIPAL_DE_C } = createRequire(import.meta.url)('../../../models/ClienteContadorModel.js');

/**
 * GET /catalogos
 * Devuelve los 5 catálogos en una sola llamada para poblar los q-select del formulario.
 *
 * Catálogos obligatorios (empresas, tiposDocumento, departamentos):
 *   - Si la tabla está vacía → devuelve lista vacía [], NO error.
 *   - El frontend (T27) deshabilitará el q-select y mostrará qué falta.
 *
 * Catálogos filtrados por activo:
 *   - contadores: solo usuarios con rol 'Contador' y activo = 1.
 *   - clientes: solo clientes con estado = 'ACTIVO' (para que un cliente suspendido
 *     no pueda recibir documentos nuevos).
 *
 * @param {Pool} pool - Grupo de conexiones mysql2.
 * @param {number|null} [clientesPropiosDe=null] - Cuenta cuyos clientes propios se ofrecen (Recepción subida, 65e).
 * @returns {{status: number, body: object}} Respuesta con los 5 catálogos.
 */
export async function rutaCatalogos(pool, clientesPropiosDe = null) {
  try {
    // 1. Empresas (obligatorio: si vacío → [])
    const [empresas] = await pool.query(
      `SELECT id, nombre FROM empresas ORDER BY nombre`
    );

    // 2. Tipos de documento (obligatorio: si vacío → [])
    const [tiposDocumento] = await pool.query(
      `SELECT id, nombre, descripcion FROM tipos_documento ORDER BY nombre`
    );

    // 3. Departamentos (obligatorio: si vacío → [])
    const [departamentos] = await pool.query(
      `SELECT id, nombre FROM departamentos ORDER BY nombre`
    );

    // 4. Contadores: cuentas con el módulo de documentos y rol 'contador' en él (unión, fase 3)
    const [contadores] = await pool.query(
      `SELECT u.id, u.nombre
       FROM usuarios u
       JOIN usuario_modulos m ON m.usuario_id = u.id AND m.modulo = 'documentos' AND m.rol = 'contador'
       ORDER BY u.nombre`
    );

    // 5. Clientes: todos (sin filtrar por estado), para que el formulario
    // pueda elegir incluso clientes suspendidos; el guardado validará.
    // contadorId es el contador principal (cliente_contador), el que Recepción propone, y solo si tiene
    // rol Contador en Documentos (el principal puede ser, por ejemplo, un auxiliar): si no, es null.
    // Unión, fase 3: el catálogo único de clientes guarda la razón social en 'nombre'.
    const propio = clientesPropiosDe ? clientePropio(clientesPropiosDe) : null;
    const [clientes] = await pool.query(
      `SELECT c.id, c.clave, c.nombre AS razonSocial, c.rfc,
              (c.email IS NOT NULL AND TRIM(c.email) <> '') AS tieneCorreo,
              c.grupo_id AS grupoId,
              (SELECT p.usuario_id FROM usuario_modulos p
               WHERE p.usuario_id = ${SQL_PRINCIPAL_DE_C} AND p.modulo = 'documentos' AND p.rol = 'contador') AS contadorId
       FROM clientes c${propio ? `
       WHERE ${propio.sql}` : ''}
       ORDER BY c.nombre`,
      propio ? propio.params : []
    );

    // 6. Grupos de clientes activos (Recepción puede registrar por empresa o con un folio del grupo).
    const [grupos] = await pool.query(
      `SELECT id, nombre FROM grupos_clientes WHERE activo = 1 ORDER BY nombre`
    );

    return {
      status: 200,
      body: {
        empresas,
        grupos,
        tiposDocumento,
        departamentos,
        contadores,
        clientes: clientes.map((c) => ({ ...c, tieneCorreo: Boolean(c.tieneCorreo) })),
      },
    };
  } catch (error) {
    const motivo = clasificarFallo(error);
    if (motivo === 'SIN_CONEXION' || motivo === 'ESQUEMA_NO_APLICADO') {
      return {
        status: 503,
        body: { error: motivo, mensaje: mensajeDeFallo(motivo) },
      };
    }
    // Cualquier otro fallo es interno
    return {
      status: 500,
      body: { error: 'INTERNO', mensaje: mensajeDeFallo('OTRO') },
    };
  }
}