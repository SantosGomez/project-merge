const UserModel = require('../models/UserModel');
const PermisoModel = require('../models/PermisoModel');
const { buildError } = require('../utils/errorUtils');
const bitacora = require('../utils/bitacoraSeguridad');
const {
  NIVELES,
  CATALOGO,
  MODULOS_CON_ROL_GENERAL,
  MODULOS_CON_ROL_PROPIO,
  seccionesDe,
  puedeRecibirSeccion,
  admiteLectura,
  nivelPorOmision,
  quienesPuedenRecibir,
  nombreSeccionRestringida,
} = require('../config/permisos');

/**
 * Permisos por sección de una cuenta (rebanada 65a). Rutas en /ajustes/usuarios/:id/permisos,
 * solo para administrador y usuarios_de_sistema.
 */

/**
 * Valida y normaliza el cuerpo del PUT contra el catálogo.
 * @param {*} cuerpo - `req.body`.
 * @returns {{error: string}|{modulos: Array}} Mensaje de error, o los módulos normalizados.
 */
function validarCuerpo(cuerpo) {
  if (!cuerpo || !Array.isArray(cuerpo.modulos)) {
    return { error: 'Falta la lista «modulos» con los módulos a cambiar' };
  }
  const modulos = [];
  for (const item of cuerpo.modulos) {
    if (!item || typeof item !== 'object' || !Object.hasOwn(CATALOGO, item.modulo)) {
      return { error: `El módulo «${item && item.modulo}» no existe` };
    }
    const normalizado = { modulo: item.modulo, secciones: [] };
    // Solo Documentos y Recursos Humanos tienen rol propio; en Seguimiento y Monitoreo SAT el rol es el general de la
    // cuenta y no se cambia aquí.
    if (MODULOS_CON_ROL_PROPIO.includes(item.modulo) && item.rol !== undefined) {
      if (item.rol !== null && !CATALOGO[item.modulo].roles.includes(item.rol)) {
        return {
          error: `El rol debe ser uno de: ${CATALOGO[item.modulo].roles.join(', ')}, o null para quitar el acceso`,
        };
      }
      normalizado.rol = item.rol;
    }
    if (item.secciones !== undefined) {
      if (!Array.isArray(item.secciones)) {
        return { error: `Las secciones de ${item.modulo} deben ir en una lista` };
      }
      for (const s of item.secciones) {
        if (!s || !seccionesDe(item.modulo).includes(s.seccion)) {
          return { error: `La sección «${s && s.seccion}» no existe en ${item.modulo}` };
        }
        if (!NIVELES.includes(s.nivel)) {
          return { error: `El nivel de «${s.seccion}» debe ser uno de: ${NIVELES.join(', ')}` };
        }
        normalizado.secciones.push({ seccion: s.seccion, nivel: s.nivel });
      }
    }
    modulos.push(normalizado);
  }
  return { modulos };
}

/** Busca la cuenta del parámetro `:id`; responde 404 y devuelve null si no existe. */
async function cuentaDeLaRuta(req, res) {
  const id = Number(req.params.id);
  const cuenta = Number.isInteger(id) && id > 0 ? await UserModel.findById(id) : null;
  if (!cuenta) {
    res.status(404).json(buildError('Cuenta no encontrada', 'permisos', 'Revisa que el usuario siga existiendo'));
    return null;
  }
  return cuenta;
}

/** GET /ajustes/usuarios/permisos: resumen de módulos y excepciones de todas las cuentas (directorio). */
async function resumenPermisos(req, res) {
  return res.status(200).json({ usuarios: await PermisoModel.resumenDeCuentas() });
}

/** GET /ajustes/usuarios/:id/permisos */
async function obtenerPermisos(req, res) {
  const cuenta = await cuentaDeLaRuta(req, res);
  if (!cuenta) return undefined;
  return res.status(200).json(await PermisoModel.detalleDeCuenta(cuenta));
}

/** PUT /ajustes/usuarios/:id/permisos */
async function guardarPermisos(req, res) {
  if (Number(req.params.id) === Number(req.user.id)) {
    return res
      .status(403)
      .json(
        buildError('Acción no permitida', 'tus propios permisos', 'Pide a otra persona administradora que los cambie'),
      );
  }
  const cuenta = await cuentaDeLaRuta(req, res);
  if (!cuenta) return undefined;

  const validado = validarCuerpo(req.body);
  if (validado.error) {
    return res.status(400).json(buildError('Datos de permisos no válidos', 'los permisos', validado.error));
  }

  // 65e: hay secciones que no se le pueden dar a ciertos roles (p. ej. «Resumen del equipo» a una recepcionista).
  for (const m of validado.modulos) {
    const rol = MODULOS_CON_ROL_GENERAL.includes(m.modulo) ? cuenta.rol : undefined;
    for (const { seccion, nivel } of m.secciones) {
      // 119: «Honorarios» no tiene nivel de solo lectura (todas sus rutas exigen edición).
      if (nivel === 'lectura' && !admiteLectura(m.modulo, seccion)) {
        return res
          .status(400)
          .json(
            buildError(
              'Nivel no válido para esa sección',
              `la sección «${nombreSeccionRestringida(seccion)}» de esta cuenta`,
              'Elige «Sin acceso» o «Puede editar»: esa sección no tiene nivel de solo lectura',
            ),
          );
      }
      // Solo vale el nivel que ya da el rol: una sección restringida no se sube ni se le quita a quien no la recibe.
      if (
        rol !== undefined &&
        nivel !== nivelPorOmision(m.modulo, rol, seccion) &&
        !puedeRecibirSeccion(m.modulo, rol, seccion)
      ) {
        return res
          .status(400)
          .json(
            buildError(
              'No se puede dar esa sección',
              `la sección «${nombreSeccionRestringida(seccion)}» de esta cuenta`,
              `Esa sección solo la pueden tener ${quienesPuedenRecibir(m.modulo, seccion)}`,
            ),
          );
      }
    }
  }

  let cambios;
  try {
    cambios = await PermisoModel.guardarPermisos(cuenta, validado.modulos, req.user.id);
  } catch (error) {
    if (error instanceof PermisoModel.ErrorDePermisos) {
      return res.status(error.estado).json(buildError(error.queOcurrio, error.sobreQue, error.queHacer));
    }
    throw error;
  }

  for (const c of cambios) {
    if (c.tipo === 'rol') {
      bitacora.registrar('permiso_rol_modulo_cambiado', req, {
        destinoId: cuenta.id,
        modulo: c.modulo,
        rolNuevo: c.rol,
      });
    } else {
      bitacora.registrar('permiso_seccion_cambiado', req, {
        destinoId: cuenta.id,
        modulo: c.modulo,
        seccion: c.seccion,
        nivel: c.nivel,
        restablecido: c.restablecido,
      });
    }
  }
  return res.status(200).json(await PermisoModel.detalleDeCuenta(cuenta));
}

module.exports = { resumenPermisos, obtenerPermisos, guardarPermisos };
