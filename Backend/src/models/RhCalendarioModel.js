const { query } = require('../config/db');

/**
 * Calendario de ausencias (rebanada 143), solo lectura. Devuelve solo lo que se muestra: persona, tipo, fechas y horario.
 * Nunca selecciona el motivo, las observaciones, el folio ni el tipo de una incapacidad.
 */

const FORMATO_FECHA = (columna) => `DATE_FORMAT(${columna}, '%Y-%m-%d')`;

/** Forma pública de una fila: la persona va anidada. */
const aAusencia = (fila) => ({
  persona: { id: fila.persona_id, nombre: fila.persona_nombre },
  tipo: fila.tipo,
  fecha_inicio: fila.fecha_inicio,
  fecha_fin: fila.fecha_fin,
  hora_inicio: fila.hora_inicio ?? null,
  hora_fin: fila.hora_fin ?? null,
});

/**
 * Ausencias que tocan el rango (inclusive), de la de inicio más próximo a la más lejana.
 * @param {string} desde - AAAA-MM-DD.
 * @param {string} hasta - AAAA-MM-DD.
 * @param {boolean} conIncapacidades - Solo se consultan si quien pregunta puede ver la sección de incapacidades.
 * @returns {Promise<Array<Object>>}
 */
async function ausenciasEntre(desde, hasta, conIncapacidades) {
  const solicitudes = await query(
    `SELECT u.id AS persona_id, u.nombre AS persona_nombre, s.tipo,
            ${FORMATO_FECHA('s.fecha_inicio')} AS fecha_inicio, ${FORMATO_FECHA('s.fecha_fin')} AS fecha_fin,
            TIME_FORMAT(s.hora_inicio, '%H:%i') AS hora_inicio, TIME_FORMAT(s.hora_fin, '%H:%i') AS hora_fin,
            s.id AS orden_id
       FROM rh_solicitudes s
       JOIN usuarios u ON u.id = s.usuario_id
      WHERE s.estado = 'aprobada' AND s.fecha_inicio <= ? AND s.fecha_fin >= ?`,
    [hasta, desde]
  );
  const incapacidades = conIncapacidades
    ? await query(
        `SELECT u.id AS persona_id, u.nombre AS persona_nombre, 'incapacidad' AS tipo,
                ${FORMATO_FECHA('i.fecha_inicio')} AS fecha_inicio, ${FORMATO_FECHA('i.fecha_fin')} AS fecha_fin,
                NULL AS hora_inicio, NULL AS hora_fin, i.id AS orden_id
           FROM rh_incapacidades i
           JOIN usuarios u ON u.id = i.usuario_id
          WHERE i.fecha_inicio <= ? AND i.fecha_fin >= ?`,
        [hasta, desde]
      )
    : [];
  return [...solicitudes, ...incapacidades]
    .sort(
      (a, b) =>
        a.fecha_inicio.localeCompare(b.fecha_inicio) ||
        a.persona_nombre.localeCompare(b.persona_nombre) ||
        a.tipo.localeCompare(b.tipo) ||
        a.orden_id - b.orden_id
    )
    .map(aAusencia);
}

module.exports = { ausenciasEntre };
