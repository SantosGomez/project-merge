const { detalleDeCuenta } = require('../models/PermisoModel');

/**
 * Permisos por sección (rebanada 65c).
 * El nivel efectivo se calcula leyendo la base de datos en cada petición (no del token), así un
 * cambio de permisos aplica en la siguiente petición sin volver a entrar.
 */

const ORDEN_DE_NIVELES = { sin_acceso: 0, lectura: 1, edicion: 2 };

/**
 * Qué alcance de datos tiene la persona en las secciones que le abren la ruta.
 * - 'todo': alguna de esas secciones ya la da su rol (ve lo mismo que el rol habitual).
 * - 'propio': solo la tiene por una excepción guardada (se le subió): ve solo sus registros.
 * @param {Array<{nivel: string, nivelDelRol: string}>} secciones - Secciones que cumplen el nivel pedido.
 * @returns {'todo'|'propio'}
 */
function alcanceDe(secciones) {
  return secciones.some((s) => s.nivelDelRol !== 'sin_acceso') ? 'todo' : 'propio';
}

/**
 * Middleware: exige al menos `nivel` en el módulo y la sección (o en cualquiera de las secciones
 * si se pasa una lista, para rutas que consultan dos secciones).
 * Deja en `req.alcance` 'todo' o 'propio'. Responde 403 en el formato de /doc ({ error, mensaje }).
 * Va después de `authenticateToken`.
 * @param {string} modulo - Módulo del catálogo ('documentos').
 * @param {string|string[]} secciones - Sección o secciones que abren la ruta.
 * @param {'lectura'|'edicion'} nivel - Nivel mínimo.
 * @param {string} mensaje - Texto del 403 (qué pasó, sobre qué y qué hacer).
 * @returns {Function} Middleware de Express.
 */
function requierePermiso(modulo, secciones, nivel, mensaje) {
  const lista = Array.isArray(secciones) ? secciones : [secciones];
  const minimo = ORDEN_DE_NIVELES[nivel];

  return async function permisoPorSeccion(req, res, next) {
    try {
      // Un solo cálculo por petición, aunque la ruta pase por varios middlewares.
      if (!req.detallePermisos) {
        req.detallePermisos = await detalleDeCuenta({ id: req.user.id, rol: req.user.rol });
      }
      const delModulo = req.detallePermisos.modulos.find((m) => m.modulo === modulo);
      const cumplen = ((delModulo && delModulo.secciones) || []).filter(
        (s) => lista.includes(s.seccion) && ORDEN_DE_NIVELES[s.nivel] >= minimo,
      );
      if (cumplen.length === 0) {
        return res.status(403).json({ error: 'SIN_PERMISO', mensaje });
      }
      req.alcance = alcanceDe(cumplen);
      return next();
    } catch (error) {
      return next(error);
    }
  };
}

module.exports = { requierePermiso, alcanceDe };
