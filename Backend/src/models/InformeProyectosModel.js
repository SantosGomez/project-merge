const { query } = require('../config/db');
const { formatLocalDate } = require('../utils/dateUtils');

/**
 * Consulta del informe de horas por proyecto especial (rebanada 130). A diferencia de los informes de la 16, aquí
 * entran los bloques de todas las personas. Solo cuentan bloques de proyecto terminados (`fin` no es NULL): el
 * cronómetro en marcha no cuenta hasta detenerse, y los bloques de renglón (cliente y tipo) no tienen `proyecto_id`.
 * Un bloque pertenece al día de su `inicio`.
 */

/**
 * Bloques de proyecto terminados cuyo inicio cae en el rango, del más reciente al más antiguo.
 * Incluye proyectos terminados y personas de cuentas ya desactivadas.
 * @param {{ desde: string, hasta: string, proyectoId: number|null, usuarioId: number|null }} filtros - Ya validados.
 * @returns {Promise<Array<Object>>}
 */
async function listarBloques({ desde, hasta, proyectoId, usuarioId }) {
  const condiciones = ['r.proyecto_id IS NOT NULL', 'r.fin IS NOT NULL', 'DATE(r.inicio) >= ?', 'DATE(r.inicio) <= ?'];
  const parametros = [desde, hasta];
  if (proyectoId !== null) {
    condiciones.push('r.proyecto_id = ?');
    parametros.push(proyectoId);
  }
  if (usuarioId !== null) {
    condiciones.push('r.usuario_id = ?');
    parametros.push(usuarioId);
  }
  const filas = await query(
    `SELECT r.id, r.proyecto_id, p.nombre AS proyecto, p.estado, r.usuario_id, u.nombre AS persona,
            r.inicio, r.fin, r.minutos, r.manual
       FROM registros_tiempo r
       INNER JOIN proyectos p ON p.id = r.proyecto_id
       INNER JOIN usuarios u ON u.id = r.usuario_id
      WHERE ${condiciones.join(' AND ')}
      ORDER BY r.inicio DESC, r.id DESC`,
    parametros
  );
  return filas.map((fila) => {
    const inicio = formatLocalDate(fila.inicio);
    return {
      id: fila.id,
      fecha: inicio.slice(0, 10),
      proyecto_id: fila.proyecto_id,
      proyecto: fila.proyecto,
      estado: fila.estado,
      usuario_id: fila.usuario_id,
      persona: fila.persona,
      inicio,
      fin: formatLocalDate(fila.fin),
      minutos: fila.minutos,
      manual: Boolean(fila.manual),
    };
  });
}

module.exports = { listarBloques };
