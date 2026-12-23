const { detalleDeCuenta } = require('../models/PermisoModel');
const { buildError } = require('../utils/errorUtils');

/**
 * Permisos por sección (rebanadas 65c y 65d).
 * El nivel efectivo se calcula leyendo la base de datos en cada petición (no del token), así un
 * cambio de permisos aplica en la siguiente petición sin volver a entrar.
 */

const ORDEN_DE_NIVELES = { sin_acceso: 0, lectura: 1, edicion: 2 };

// Nombre con el que se nombra cada sección de Seguimiento en el 403.
const ETIQUETAS_SEGUIMIENTO = {
  resumen_equipo: 'Resumen del equipo',
  mi_resumen: 'Mi resumen',
  mi_trabajo: 'Mi trabajo',
  auditorias: 'Auditorías',
  calendario: 'Mi Calendario',
  directorio: 'Directorio',
  honorarios: 'Honorarios',
  clientes_ajustes: 'Modificar clientes (Ajustes)',
  cartera_clientes: 'Modificar mi cartera de clientes',
  cumplimientos: 'Cumplimientos',
  resumen_despacho: 'Resumen del despacho',
  obligaciones_ajustes: 'Días límite de obligaciones (Ajustes)',
  proyectos: 'Proyectos especiales',
};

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
 * 403 de Seguimiento en el formato de tres partes de la app (`buildError`, en tú).
 * @param {string[]} lista - Secciones que abren la ruta.
 * @param {boolean} tieneLectura - La cuenta puede consultar alguna de ellas (le falta editar).
 * @returns {{ mensaje: string }}
 */
function errorDeSeguimiento(lista, tieneLectura) {
  const nombres = lista.map((s) => `«${ETIQUETAS_SEGUIMIENTO[s] ?? s}»`).join(' o ');
  const sobre = `la sección ${nombres}`;
  return tieneLectura
    ? buildError('Solo puedes consultar', sobre, 'Pide a un administrador que te dé permiso para editarla')
    : buildError('Acceso denegado', sobre, 'Pide a un administrador que te dé acceso a esta sección');
}

/**
 * Middleware: exige al menos `nivel` en el módulo y la sección (o en cualquiera de las secciones
 * si se pasa una lista, para rutas que consultan dos secciones).
 * Deja en `req.alcance` 'todo' o 'propio'. Responde 403: en `/doc` con { error, mensaje } y en
 * Seguimiento con el formato de `buildError` ({ mensaje }). Va después de `authenticateToken`.
 * @param {string} modulo - Módulo del catálogo ('documentos' o 'seguimiento').
 * @param {string|string[]} secciones - Sección o secciones que abren la ruta.
 * @param {'lectura'|'edicion'} nivel - Nivel mínimo.
 * @param {string} [mensaje] - Texto del 403 de documentos (qué pasó, sobre qué y qué hacer); Seguimiento lo arma solo.
 * @param {{ rolesExentos?: string[], seccionesExtraPorRol?: Object<string, string[]> }} [opciones]
 *   - `rolesExentos`: roles generales que pasan sin revisar la sección (el directorio lo usan siempre
 *     administrador y sistemas desde Ajustes).
 *   - `seccionesExtraPorRol`: secciones que, para ese rol, también abren la ruta (el administrador elige
 *     contadores en «Auditorías» con la misma lista del «Resumen del equipo»).
 * @returns {Function} Middleware de Express.
 */
function requierePermiso(modulo, secciones, nivel, mensaje, opciones = {}) {
  const lista = Array.isArray(secciones) ? secciones : [secciones];
  const minimo = ORDEN_DE_NIVELES[nivel];
  const rolesExentos = opciones.rolesExentos ?? [];
  const extraPorRol = opciones.seccionesExtraPorRol ?? {};

  return async function permisoPorSeccion(req, res, next) {
    try {
      if (rolesExentos.includes(req.user.rol)) {
        req.alcance = 'todo';
        return next();
      }
      // Un solo cálculo por petición, aunque la ruta pase por varios middlewares.
      if (!req.detallePermisos) {
        req.detallePermisos = await detalleDeCuenta({ id: req.user.id, rol: req.user.rol });
      }
      const delModulo = req.detallePermisos.modulos.find((m) => m.modulo === modulo);
      const quePuedenAbrir = [...lista, ...(extraPorRol[req.user.rol] ?? [])];
      const deLaRuta = ((delModulo && delModulo.secciones) || []).filter((s) => quePuedenAbrir.includes(s.seccion));
      const cumplen = deLaRuta.filter((s) => ORDEN_DE_NIVELES[s.nivel] >= minimo);
      if (cumplen.length === 0) {
        if (modulo === 'seguimiento') {
          const tieneLectura = deLaRuta.some((s) => ORDEN_DE_NIVELES[s.nivel] >= ORDEN_DE_NIVELES.lectura);
          return res.status(403).json(errorDeSeguimiento(lista, tieneLectura));
        }
        return res.status(403).json({ error: 'SIN_PERMISO', mensaje });
      }
      req.alcance = alcanceDe(cumplen);
      return next();
    } catch (error) {
      return next(error);
    }
  };
}

/**
 * Nivel efectivo de una sección (por omisión, de Seguimiento) para quien hace la petición. Lee la BD una vez por petición.
 * @param {Object} req - Petición Express con `req.user` ya verificado.
 * @param {string} nombre - Sección del catálogo.
 * @param {string} [modulo='seguimiento'] - Módulo de la sección.
 * @returns {Promise<'sin_acceso'|'lectura'|'edicion'>}
 */
async function nivelDeSeccion(req, nombre, modulo = 'seguimiento') {
  if (!req.detallePermisos) {
    req.detallePermisos = await detalleDeCuenta({ id: req.user.id, rol: req.user.rol });
  }
  const delModulo = req.detallePermisos.modulos.find((m) => m.modulo === modulo);
  const seccion = delModulo && delModulo.secciones.find((s) => s.seccion === nombre);
  return seccion ? seccion.nivel : 'sin_acceso';
}

/**
 * Nivel de «Resumen del despacho» (rebanada 105) de quien hace la petición. Solo el contador la recibe; para
 * cualquier otro rol (o sin la excepción) es `sin_acceso`. No usar `req.alcance` para esto: con una sección subida
 * por excepción `alcance` es 'propio' y no distingue una sección de otra. Lee la BD una vez por petición.
 * @param {Object} req - Petición Express con `req.user` ya verificado.
 * @returns {Promise<'sin_acceso'|'lectura'|'edicion'>}
 */
async function nivelDeDespacho(req) {
  return req.user.rol === 'contador' ? nivelDeSeccion(req, 'resumen_despacho') : 'sin_acceso';
}

module.exports = { requierePermiso, alcanceDe, nivelDeDespacho, nivelDeSeccion };
