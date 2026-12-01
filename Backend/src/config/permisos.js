/**
 * Catálogo de permisos por sección (rebanada 65a).
 *
 * Cada módulo tiene secciones; cada sección, un nivel por omisión según el rol de la cuenta
 * (la «plantilla»). Por persona solo se guardan excepciones en `usuario_permisos`.
 * Un rol que no aparece en una sección no tiene acceso a ella (`sin_acceso`).
 *
 * Seguimiento se rige por `usuarios.rol` (`meta.perfil` del router del frontend);
 * Documentos, por el rol de la cuenta en el módulo (`PERMISOS` de `documentos/logica/errores.mjs`).
 */

const NIVELES = ['sin_acceso', 'lectura', 'edicion'];

const CATALOGO = {
  seguimiento: {
    roles: ['administrador', 'contador', 'auxiliar', 'recepcionista', 'usuarios_de_sistema'],
    secciones: {
      resumen_equipo: { administrador: 'edicion' },
      mi_resumen: { contador: 'edicion', auxiliar: 'edicion' },
      mi_trabajo: { contador: 'edicion', auxiliar: 'edicion' },
      auditorias: { administrador: 'edicion', contador: 'edicion' },
      calendario: { administrador: 'edicion', contador: 'edicion', auxiliar: 'edicion', recepcionista: 'edicion' },
      directorio: { recepcionista: 'lectura' },
    },
  },
  documentos: {
    roles: ['administrador', 'contador', 'recepcionista', 'practicante', 'sistemas'],
    secciones: {
      recepcion: { administrador: 'edicion', recepcionista: 'edicion', sistemas: 'edicion' },
      direccionamiento: { administrador: 'edicion', recepcionista: 'edicion', sistemas: 'edicion' },
      dashboard: { administrador: 'edicion', contador: 'edicion', practicante: 'lectura', sistemas: 'edicion' },
      clientes: { administrador: 'lectura', contador: 'lectura', practicante: 'lectura', sistemas: 'lectura' },
      seguimiento: { administrador: 'lectura', contador: 'lectura', practicante: 'lectura', sistemas: 'lectura' },
    },
  },
};

/** @returns {string[]} Módulos del catálogo. */
function modulosDelCatalogo() {
  return Object.keys(CATALOGO);
}

/**
 * @param {string} modulo - Módulo del catálogo.
 * @returns {string[]} Secciones del módulo, en orden; vacío si el módulo no existe.
 */
function seccionesDe(modulo) {
  return CATALOGO[modulo] ? Object.keys(CATALOGO[modulo].secciones) : [];
}

/**
 * Nivel que da el rol por omisión en una sección.
 * @param {string} modulo - Módulo del catálogo.
 * @param {string|null} rol - Rol de la cuenta en ese módulo.
 * @param {string} seccion - Sección del módulo.
 * @returns {'sin_acceso'|'lectura'|'edicion'} `sin_acceso` si el rol, la sección o el módulo no existen.
 */
function nivelPorOmision(modulo, rol, seccion) {
  const porRol = CATALOGO[modulo] && CATALOGO[modulo].secciones[seccion];
  return (porRol && typeof rol === 'string' && Object.hasOwn(porRol, rol) && porRol[rol]) || 'sin_acceso';
}

module.exports = { NIVELES, CATALOGO, modulosDelCatalogo, seccionesDe, nivelPorOmision };
