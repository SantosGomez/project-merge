const { buildError } = require('../utils/errorUtils');
const { usuarioTieneActividades, proyectosEspecialesHabilitados } = require('../config/modulos');

/**
 * Middleware que deja pasar solo a las cuentas con el módulo «Mis actividades» habilitado.
 * Va después de `authenticateToken` y del middleware de rol.
 * @param {Object} req - Petición Express con req.user (id, rol).
 * @param {Object} res - Respuesta Express.
 * @param {Function} next - Siguiente middleware.
 */
async function requireModuloActividades(req, res, next) {
  if (req.user && usuarioTieneActividades(req.user.id)) {
    next();
    return;
  }
  res.status(403).json(
    buildError(
      'Módulo no habilitado',
      'Mis actividades',
      'Este módulo está en pruebas y aún no está disponible para tu cuenta'
    )
  );
}

/**
 * Middleware que deja pasar solo si «Proyectos especiales» está encendido (`PROYECTOS_ESPECIALES_HABILITADOS`).
 * Lo usan las rutas que no dependen de la sección `proyectos` (proponer y consultar propuestas).
 */
function requireProyectosEspeciales(req, res, next) {
  if (proyectosEspecialesHabilitados()) {
    next();
    return;
  }
  res.status(403).json(
    buildError('Función no habilitada', 'proyectos especiales', 'Esta función aún no está disponible; se avisará cuando se habilite')
  );
}

module.exports = { requireModuloActividades, requireProyectosEspeciales };
