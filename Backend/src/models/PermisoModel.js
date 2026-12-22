const { query, conTransaccion } = require('../config/db');
const { modulosDeUsuario, fijarRolDeModulo, MODULOS_POR_ROL } = require('./UsuarioModuloModel');
const {
  CATALOGO,
  MODULOS_CON_ROL_GENERAL,
  DEPENDE_DE,
  modulosDelCatalogo,
  seccionesDe,
  nivelPorOmision,
  puedeRecibirSeccion,
} = require('../config/permisos');

/**
 * Permisos por sección (rebanada 65a).
 * Nivel efectivo = excepción guardada en `usuario_permisos` ?? nivel por omisión del rol.
 * Una cuenta sin un módulo tiene todas sus secciones en `sin_acceso`, sin importar las excepciones.
 * Seguimiento no se quita de `usuario_modulos`: su `tieneAcceso` es falso cuando todas sus secciones están en `sin_acceso`.
 */

/** Nombre del módulo para los mensajes de error. */
const NOMBRE_DE_MODULO = { seguimiento: 'Seguimiento', sat: 'Monitoreo SAT', rh: 'Solicitud de Permisos' };

/** Error de validación que se detecta dentro de la transacción (el controlador lo responde con su estado). */
class ErrorDePermisos extends Error {
  constructor(estado, queOcurrio, sobreQue, queHacer) {
    super(queOcurrio);
    this.estado = estado;
    this.queOcurrio = queOcurrio;
    this.sobreQue = sobreQue;
    this.queHacer = queHacer;
  }
}

/**
 * @param {number} usuarioId - Cuenta.
 * @param {Function} [ejecutar] - Ejecutor de consultas (por defecto `query`).
 * @returns {Promise<Map<string, string>>} Excepciones guardadas, con clave `modulo|seccion`.
 */
async function leerExcepciones(usuarioId, ejecutar = query) {
  const filas = await ejecutar('SELECT modulo, seccion, nivel FROM usuario_permisos WHERE usuario_id = ?', [usuarioId]);
  return new Map(filas.map((f) => [`${f.modulo}|${f.seccion}`, f.nivel]));
}

/** Rol que cuenta para los niveles por omisión: el general en Seguimiento, el del módulo en los demás. */
function rolEnModulo(cuenta, modulo, fila) {
  if (MODULOS_CON_ROL_GENERAL.includes(modulo)) return cuenta.rol;
  return fila ? fila.rol : null;
}

/**
 * Arma el detalle de todos los módulos del catálogo para una cuenta.
 * @param {{rol: string}} cuenta - Cuenta con su rol general.
 * @param {Array<{modulo: string, rol: string|null}>} modulosCuenta - Módulos que tiene la cuenta.
 * @param {Map<string, string>} excepciones - Excepciones guardadas.
 * @returns {Array} `[{ modulo, rol, tieneAcceso, secciones: [{ seccion, nivel, nivelDelRol, personalizado }] }]`
 */
function construirDetalle(cuenta, modulosCuenta, excepciones) {
  return modulosDelCatalogo().map((modulo) => {
    const fila = modulosCuenta.find((m) => m.modulo === modulo);
    const rol = rolEnModulo(cuenta, modulo, fila);
    const secciones = seccionesDe(modulo).map((seccion) => {
      // Seguimiento sin fila (cuenta que solo tiene Documentos): se muestra apagado pero con el nivel del rol general,
      // para que encenderlo (101) cree la fila y deje cada sección en ese nivel.
      const nivelDelRol = fila || MODULOS_CON_ROL_GENERAL.includes(modulo) ? nivelPorOmision(modulo, rol, seccion) : 'sin_acceso';
      // Una excepción guardada en una sección que el rol no puede recibir (65e) no cuenta.
      const recibe = puedeRecibirSeccion(modulo, rol, seccion);
      const excepcion = fila && recibe ? excepciones.get(`${modulo}|${seccion}`) : undefined;
      return {
        seccion,
        nivel: fila ? (excepcion ?? nivelDelRol) : 'sin_acceso',
        nivelDelRol,
        personalizado: excepcion !== undefined && excepcion !== nivelDelRol,
      };
    });
    // Rebanada 133: una sección que depende de otra (e.firma de Monitoreo SAT) queda sin acceso si la otra lo está.
    for (const [seccion, deQuien] of Object.entries(DEPENDE_DE[modulo] || {})) {
      const propia = secciones.find((s) => s.seccion === seccion);
      const base = secciones.find((s) => s.seccion === deQuien);
      if (propia && base && base.nivel === 'sin_acceso') propia.nivel = 'sin_acceso';
    }
    // Rebanada 101: Seguimiento se apaga dejando todas sus secciones en sin_acceso (el rol general no cambia).
    const conSeccionAbierta = secciones.some((s) => s.nivel !== 'sin_acceso');
    const tieneAcceso = Boolean(fila) && (!MODULOS_CON_ROL_GENERAL.includes(modulo) || conSeccionAbierta);
    return { modulo, rol, tieneAcceso, secciones };
  });
}

/**
 * Detalle de permisos de una cuenta (lo que muestra el diálogo «Permisos»).
 * @param {{id: number, rol: string}} cuenta - Cuenta.
 * @returns {Promise<{modulos: Array}>}
 */
async function detalleDeCuenta(cuenta) {
  const [modulosCuenta, excepciones] = await Promise.all([modulosDeUsuario(cuenta), leerExcepciones(cuenta.id)]);
  return { modulos: construirDetalle(cuenta, modulosCuenta, excepciones) };
}

/**
 * Resumen de todas las cuentas para el directorio de Usuarios (65b): módulos con su rol y si alguna
 * sección difiere del rol. Tres consultas en total, sin una por cuenta.
 * @returns {Promise<Array<{id: number, modulos: Array<{modulo: string, rol: string|null}>, personalizado: boolean}>>}
 */
async function resumenDeCuentas() {
  const [cuentas, filasModulos, filasExcepciones] = await Promise.all([
    query('SELECT id, rol FROM usuarios ORDER BY id'),
    query('SELECT usuario_id, modulo, rol FROM usuario_modulos'),
    query('SELECT usuario_id, modulo, seccion, nivel FROM usuario_permisos'),
  ]);
  const agrupar = (filas) => {
    const porCuenta = new Map();
    for (const f of filas) {
      if (!porCuenta.has(f.usuario_id)) porCuenta.set(f.usuario_id, []);
      porCuenta.get(f.usuario_id).push(f);
    }
    return porCuenta;
  };
  const modulosPorCuenta = agrupar(filasModulos);
  const excepcionesPorCuenta = agrupar(filasExcepciones);
  return cuentas.map((cuenta) => {
    const modulosCuenta = [...(modulosPorCuenta.get(cuenta.id) || []).map(({ modulo, rol }) => ({ modulo, rol }))];
    for (const extra of MODULOS_POR_ROL[cuenta.rol] || []) {
      if (!modulosCuenta.some((m) => m.modulo === extra.modulo)) modulosCuenta.push({ ...extra });
    }
    const excepciones = new Map(
      (excepcionesPorCuenta.get(cuenta.id) || []).map((f) => [`${f.modulo}|${f.seccion}`, f.nivel]),
    );
    const detalle = construirDetalle(cuenta, modulosCuenta, excepciones);
    return {
      id: cuenta.id,
      modulos: detalle
        .filter((m) => m.tieneAcceso)
        .map(({ modulo, rol }) => ({ modulo, rol }))
        .sort((a, b) => a.modulo.localeCompare(b.modulo)),
      personalizado: detalle.some((m) => m.secciones.some((s) => s.personalizado)),
    };
  });
}

/**
 * Niveles efectivos ya calculados, para login y perfil.
 * @param {{id: number, rol: string}} cuenta - Cuenta.
 * @returns {Promise<Object>} `{ [modulo]: { [seccion]: nivel } }`
 */
async function permisosEfectivos(cuenta) {
  const { modulos } = await detalleDeCuenta(cuenta);
  const salida = {};
  for (const m of modulos) {
    salida[m.modulo] = Object.fromEntries(m.secciones.map((s) => [s.seccion, s.nivel]));
  }
  return salida;
}

/**
 * Guarda en una sola transacción el cambio de rol en Documentos y las excepciones por sección.
 * Solo se guarda lo que difiere del nivel del rol: mandar el nivel del rol borra la excepción.
 * @param {{id: number, rol: string}} cuenta - Cuenta que cambia.
 * @param {Array<{modulo: string, rol?: string|null, secciones: Array<{seccion: string, nivel: string}>}>} modulos - Ya validados contra el catálogo.
 * @param {number} actualizadoPor - Quien hace el cambio.
 * @returns {Promise<Array>} Cambios aplicados, para la bitácora.
 * @throws {ErrorDePermisos} Si el cambio deja a la cuenta en un estado no permitido (se deshace todo).
 */
async function guardarPermisos(cuenta, modulos, actualizadoPor) {
  return conTransaccion(async (ejecutar) => {
    const cambios = [];

    for (const m of modulos) {
      if (m.rol === undefined) continue;
      if (m.rol === null && cuenta.rol === 'administrador') {
        throw new ErrorDePermisos(
          400,
          'No se puede quitar el acceso',
          'el módulo de una cuenta administrador',
          'Déjale un rol en el módulo; el administrador siempre tiene acceso',
        );
      }
      await fijarRolDeModulo(cuenta.id, m.modulo, m.rol, ejecutar);
      if (m.rol === null) {
        await ejecutar('DELETE FROM usuario_permisos WHERE usuario_id = ? AND modulo = ?', [cuenta.id, m.modulo]);
      }
      cambios.push({ tipo: 'rol', modulo: m.modulo, rol: m.rol });
    }

    // 101: encender Seguimiento en una cuenta sin fila la crea con su rol general (el de la base, nunca el del cliente).
    for (const m of modulos) {
      const enciende = MODULOS_CON_ROL_GENERAL.includes(m.modulo) && m.secciones.some((s) => s.nivel !== 'sin_acceso');
      if (!enciende) continue;
      const tieneFila = (await modulosDeUsuario(cuenta, ejecutar)).some((x) => x.modulo === m.modulo);
      if (tieneFila) continue;
      if (!CATALOGO[m.modulo].roles.includes(cuenta.rol)) {
        throw new ErrorDePermisos(
          400,
          `No se puede dar acceso a ${NOMBRE_DE_MODULO[m.modulo]}`,
          'una cuenta sin rol general válido',
          'Asigna a la cuenta un rol general en Usuarios y vuelve a guardar',
        );
      }
      await fijarRolDeModulo(cuenta.id, m.modulo, cuenta.rol, ejecutar);
      cambios.push({ tipo: 'rol', modulo: m.modulo, rol: cuenta.rol });
    }

    const modulosCuenta = await modulosDeUsuario(cuenta, ejecutar);
    for (const m of modulos) {
      const fila = modulosCuenta.find((x) => x.modulo === m.modulo);
      for (const { seccion, nivel } of m.secciones) {
        // Una cuenta sin Seguimiento ya está en sin_acceso: apagarlo de nuevo no hay nada que guardar.
        if (!fila && MODULOS_CON_ROL_GENERAL.includes(m.modulo) && nivel === 'sin_acceso') continue;
        if (!fila) {
          throw new ErrorDePermisos(
            400,
            'La cuenta no tiene acceso al módulo',
            `la sección «${seccion}» de ${m.modulo}`,
            'Dale primero acceso al módulo y vuelve a guardar',
          );
        }
        const delRol = nivelPorOmision(m.modulo, rolEnModulo(cuenta, m.modulo, fila), seccion);
        if (nivel === delRol) {
          await ejecutar('DELETE FROM usuario_permisos WHERE usuario_id = ? AND modulo = ? AND seccion = ?', [
            cuenta.id,
            m.modulo,
            seccion,
          ]);
        } else {
          await ejecutar(
            `INSERT INTO usuario_permisos (usuario_id, modulo, seccion, nivel, actualizado_por)
             VALUES (?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE nivel = VALUES(nivel), actualizado_por = VALUES(actualizado_por)`,
            [cuenta.id, m.modulo, seccion, nivel, actualizadoPor],
          );
        }
        cambios.push({ tipo: 'seccion', modulo: m.modulo, seccion, nivel, restablecido: nivel === delRol });
      }
    }
    return cambios;
  });
}

module.exports = { ErrorDePermisos, detalleDeCuenta, resumenDeCuentas, permisosEfectivos, guardarPermisos };
