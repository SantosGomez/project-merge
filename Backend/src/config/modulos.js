/**
 * Acceso por usuario a módulos que se habilitan poco a poco (hoy: «Mis actividades»).
 *
 * Variable de entorno USUARIOS_CON_ACTIVIDADES:
 * - lista de ids separados por comas (`7917` o `7917,8001`): solo esas cuentas entran al módulo;
 * - `*`: todas las cuentas que ya trabajan casos (contador y auxiliar);
 * - definida pero vacía: nadie entra;
 * - sin definir: abierta para todos en desarrollo y pruebas, y cerrada para todos en producción
 *   (si se olvida configurarla, el módulo no se abre por accidente).
 * Se lee en cada consulta para poder cambiarla en pruebas sin reiniciar.
 */

/**
 * Indica si una cuenta puede usar el módulo «Mis actividades».
 * @param {number|string} usuarioId - id de la cuenta (del token).
 * @param {Object} [env] - variables de entorno (por defecto process.env).
 * @returns {boolean} true si la cuenta tiene el módulo habilitado.
 */
function usuarioTieneActividades(usuarioId, env = process.env) {
  const valor = env.USUARIOS_CON_ACTIVIDADES;
  if (valor === undefined) {
    return env.NODE_ENV !== 'production';
  }
  const ids = valor.split(',').map((id) => id.trim()).filter(Boolean);
  return ids.includes('*') || ids.includes(String(usuarioId));
}

/**
 * Interruptor de «Proyectos especiales» (rebanadas 128-131): mientras esté apagado, nadie tiene la sección, ni siquiera
 * el administrador, y no se pueden proponer proyectos.
 *
 * Variable de entorno PROYECTOS_ESPECIALES_HABILITADOS:
 * - `true`: encendido;
 * - cualquier otro valor, incluso vacío: apagado;
 * - sin definir: encendido en desarrollo y pruebas, y apagado en producción (si se olvida, no se abre por accidente).
 * Se lee en cada consulta, así que cambiarla solo exige reiniciar el backend.
 *
 * @param {Object} [env] - variables de entorno (por defecto process.env).
 * @returns {boolean} true si la función está encendida.
 */
function proyectosEspecialesHabilitados(env = process.env) {
  const valor = env.PROYECTOS_ESPECIALES_HABILITADOS;
  if (valor === undefined) {
    return env.NODE_ENV !== 'production';
  }
  return valor.trim().toLowerCase() === 'true';
}

module.exports = { usuarioTieneActividades, proyectosEspecialesHabilitados };
