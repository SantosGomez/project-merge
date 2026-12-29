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

const { proyectosEspecialesHabilitados } = require('./modulos');

const NIVELES = ['sin_acceso', 'lectura', 'edicion'];

const CATALOGO = {
  seguimiento: {
    roles: ['administrador', 'contador', 'auxiliar', 'recepcionista', 'administrativo', 'usuarios_de_sistema'],
    secciones: {
      resumen_equipo: { administrador: 'edicion' },
      mi_resumen: { contador: 'edicion', auxiliar: 'edicion' },
      mi_trabajo: { contador: 'edicion', auxiliar: 'edicion' },
      auditorias: { administrador: 'edicion', contador: 'edicion' },
      calendario: {
        administrador: 'edicion',
        contador: 'edicion',
        auxiliar: 'edicion',
        recepcionista: 'edicion',
        administrativo: 'edicion',
        usuarios_de_sistema: 'edicion',
      },
      directorio: { recepcionista: 'lectura' },
      // Rebanada 107: el contador ya no entra por omisión; la recibe por excepción «edicion» (la única útil).
      honorarios: { administrador: 'edicion', administrativo: 'edicion' },
      // Rebanada 75: editar los datos de todos los clientes en Ajustes. Por omisión solo quien ya los edita;
      // contador y administrativo la reciben por excepción (la única útil es «edicion»). Rebanada 77: a
      // administrador y sistemas nunca se les quita (no pueden recibir excepciones en esta sección).
      clientes_ajustes: { administrador: 'edicion', usuarios_de_sistema: 'edicion' },
      // Rebanada 100: alta y edición de clientes de la cartera propia («Mi perfil»). Ningún rol la tiene por omisión;
      // contador y auxiliar la reciben por excepción (la única útil es «edicion»).
      cartera_clientes: {},
      // Rebanada 104a: tablero de cumplimientos fiscales por cliente y mes. El auxiliar la recibe por excepción.
      cumplimientos: { administrador: 'edicion', contador: 'edicion' },
      // Rebanada 105: «Resumen del equipo» con todo el despacho para un contador de apoyo. Ningún rol la tiene por
      // omisión; solo el contador la recibe por excepción (la útil es «edicion»).
      resumen_despacho: {},
      // Rebanada 121: cambiar el día límite de cada obligación de Cumplimientos en Ajustes. Administrador y sistemas por
      // su rol; un contador la recibe por excepción (la útil es «edicion»).
      obligaciones_ajustes: { administrador: 'edicion', usuarios_de_sistema: 'edicion' },
      // Rebanada 128: catálogo de proyectos especiales. Por omisión solo el administrador; administrativo y contador la
      // reciben por excepción. Una excepción «lectura» sí da acceso (consulta la lista sin crear ni editar).
      proyectos: { administrador: 'edicion' },
    },
  },
  documentos: {
    roles: ['administrador', 'contador', 'recepcionista', 'practicante', 'sistemas'],
    secciones: {
      // Rebanada 74: el rol sistemas sigue en `roles` pero no tiene nivel en ninguna sección (sin acceso).
      recepcion: { administrador: 'edicion', recepcionista: 'edicion' },
      direccionamiento: { administrador: 'edicion', recepcionista: 'edicion' },
      dashboard: { administrador: 'edicion', contador: 'edicion', practicante: 'lectura' },
      clientes: { administrador: 'lectura', contador: 'lectura', practicante: 'lectura' },
      seguimiento: { administrador: 'lectura', contador: 'lectura', practicante: 'lectura' },
      // Rebanada 97: resumen de supervisión del administrador (solo consulta).
      resumen: { administrador: 'lectura' },
      // Borradores de recepción: preparar la recepción sin firmas ni registro, para ayudar a recepción. Ningún rol la
      // tiene por omisión (administrador y recepcionista ya usan «Nueva recepción»); el contador la recibe por
      // excepción (la útil es «edicion»).
      borradores: {},
    },
  },
  // Monitoreo SAT (rebanada 105): como Seguimiento, el rol es el general de la cuenta; el acceso es una fila en
  // `usuario_modulos` (el administrador la tiene siempre). Por omisión solo el administrador edita; el contador, el
  // administrativo y el auxiliar (rebanada 186) consultan; a los demás se les da por excepción.
  sat: {
    roles: ['administrador', 'contador', 'auxiliar', 'recepcionista', 'administrativo', 'usuarios_de_sistema'],
    secciones: {
      monitoreo: { administrador: 'edicion', contador: 'lectura', administrativo: 'lectura', auxiliar: 'lectura' },
      // Rebanada 133: registrar la e.firma de un cliente desde producción (buzón cifrado). Cualquier rol del módulo la
      // puede recibir por excepción.
      efirma: { administrador: 'edicion', contador: 'edicion' },
      // Rebanada 189: padrón del REPSE. «Lectura» ve lo guardado; «edición» consulta y marca quién lo requiere.
      repse: { administrador: 'edicion', contador: 'edicion', administrativo: 'lectura', auxiliar: 'lectura' },
    },
  },
  // Recursos Humanos (rebanada 139): como Documentos, el rol es propio del módulo (`usuario_modulos.rol`): `rh` gestiona
  // y `empleado` solo pide y consulta. El administrador tiene el módulo siempre con el rol `rh`. Esta rebanada es solo el
  // esqueleto: las secciones existen pero aún no tienen lógica de negocio.
  rh: {
    roles: ['rh', 'empleado'],
    secciones: {
      mis_solicitudes: { rh: 'edicion', empleado: 'edicion' },
      aprobaciones: { rh: 'edicion' },
      calendario_ausencias: { rh: 'lectura', empleado: 'lectura' },
      vacaciones_ajustes: { rh: 'edicion' },
      // Rebanada 166: confirmar que se repusieron las horas, sin poder aprobar. Ningún rol la tiene por omisión: el rol
      // `rh` ya lo hace desde «Aprobaciones»; un empleado la recibe por excepción (la única útil es «edicion»).
      reposiciones: {},
    },
  },
};

/**
 * Roles que pueden recibir una sección por excepción (65e). Una sección que no aparece aquí la puede recibir
 * cualquier rol. «Resumen del equipo» solo es para quien tiene o puede tener equipo: administrador, contador y
 * auxiliar; recepcionista y sistemas no la reciben aunque exista una excepción guardada.
 */
const ROLES_QUE_PUEDEN_RECIBIR = {
  seguimiento: {
    resumen_equipo: ['administrador', 'contador', 'auxiliar'],
    // Decisión del usuario (2026-12-02): las auditorías solo son de administradores y contadores.
    auditorias: ['administrador', 'contador'],
    honorarios: ['administrador', 'administrativo', 'contador'],
    clientes_ajustes: ['contador', 'administrativo'],
    cartera_clientes: ['contador', 'auxiliar'],
    cumplimientos: ['administrador', 'contador', 'auxiliar'],
    resumen_despacho: ['contador'],
    obligaciones_ajustes: ['contador'],
    proyectos: ['administrador', 'administrativo', 'contador'],
  },
  documentos: {
    // Decisión del usuario (2026-12-08): el resumen de Documentos es solo del administrador.
    resumen: ['administrador'],
    borradores: ['contador'],
  },
  // Decisión del usuario (2026-12-21): solo RH aprueba. Las secciones de gestión (aprobar y ajustes de
  // vacaciones) las puede recibir únicamente quien tiene el rol `rh` del módulo: un empleado no las gana por excepción.
  // «Mis solicitudes» y «Calendario de ausencias» no se restringen (las tiene cualquier rol del módulo).
  rh: {
    aprobaciones: ['rh'],
    vacaciones_ajustes: ['rh'],
    reposiciones: ['empleado'],
  },
};

/**
 * Secciones que solo admiten `sin_acceso` o `edicion` (rebanada 119): todas sus rutas exigen edición, así que
 * «lectura» no daría ningún acceso. Una excepción `lectura` que ya estuviera guardada sigue sin dar acceso.
 */
const SOLO_EDICION = {
  seguimiento: ['honorarios'],
  rh: ['reposiciones'],
};

/**
 * Secciones que dependen de otra del mismo módulo (rebanada 133): si la sección de la que dependen está en `sin_acceso`,
 * ellas también lo están, sin importar su rol ni sus excepciones. «Registrar e.firma» y «REPSE» exigen Monitoreo SAT. Solo el
 * backend lo aplica (`construirDetalle`); el frontend recibe ya los niveles efectivos.
 */
const DEPENDE_DE = {
  sat: { efirma: 'monitoreo', repse: 'monitoreo' },
};

/** @returns {boolean} false si la sección no admite el nivel `lectura` (solo `sin_acceso` o `edicion`). */
function admiteLectura(modulo, seccion) {
  return !(SOLO_EDICION[modulo] || []).includes(seccion);
}

// Nombre visible de las secciones con restricción y de los roles, para los mensajes de error.
const NOMBRE_SECCION_RESTRINGIDA = {
  resumen_equipo: 'Resumen del equipo',
  auditorias: 'Auditorías',
  honorarios: 'Honorarios',
  clientes_ajustes: 'Modificar clientes (Ajustes)',
  cartera_clientes: 'Modificar mi cartera de clientes',
  cumplimientos: 'Cumplimientos',
  resumen_despacho: 'Resumen del despacho',
  obligaciones_ajustes: 'Días límite de obligaciones (Ajustes)',
  proyectos: 'Proyectos especiales',
  resumen: 'Resumen (Documentos)',
  borradores: 'Borradores de recepción',
  aprobaciones: 'Aprobaciones',
  vacaciones_ajustes: 'Ajustes de vacaciones',
  reposiciones: 'Confirmar horas repuestas',
};
const ROL_EN_PLURAL = {
  administrador: 'administradores',
  contador: 'contadores',
  auxiliar: 'auxiliares',
  administrativo: 'administrativos',
  usuarios_de_sistema: 'usuarios de sistema',
  rh: 'personal de Recursos Humanos',
  empleado: 'empleados',
};

/**
 * Texto con quiénes pueden tener una sección restringida, p. ej. «administradores y contadores».
 * @param {string} modulo
 * @param {string} seccion
 * @returns {string}
 */
function quienesPuedenRecibir(modulo, seccion) {
  const nombres = ((ROLES_QUE_PUEDEN_RECIBIR[modulo] || {})[seccion] || []).map((rol) => ROL_EN_PLURAL[rol] || rol);
  return nombres.length > 1 ? `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}` : nombres.join('');
}

/** @returns {string} Nombre visible de una sección restringida. */
function nombreSeccionRestringida(seccion) {
  return NOMBRE_SECCION_RESTRINGIDA[seccion] || seccion;
}

/**
 * @param {string} modulo - Módulo del catálogo.
 * @param {string|null} rol - Rol de la cuenta en ese módulo.
 * @param {string} seccion - Sección del módulo.
 * @returns {boolean} false si la sección no se le puede dar a ese rol por excepción.
 */
function puedeRecibirSeccion(modulo, rol, seccion) {
  const permitidos = ROLES_QUE_PUEDEN_RECIBIR[modulo] && ROLES_QUE_PUEDEN_RECIBIR[modulo][seccion];
  return !permitidos || permitidos.includes(rol);
}

/**
 * Módulos cuyo rol es el general de la cuenta (no uno propio como Documentos): se encienden y apagan como
 * Seguimiento, con una fila en `usuario_modulos` y secciones en «sin_acceso».
 */
const MODULOS_CON_ROL_GENERAL = ['seguimiento', 'sat'];

/**
 * Módulos con rol propio en `usuario_modulos` (no el general de la cuenta): se asigna en «Permisos» y se puede quitar
 * con `rol: null`. Documentos y Recursos Humanos.
 */
const MODULOS_CON_ROL_PROPIO = ['documentos', 'rh'];

/** @returns {string[]} Módulos del catálogo. */
function modulosDelCatalogo() {
  return Object.keys(CATALOGO);
}

/**
 * @param {string} modulo - Módulo del catálogo.
 * @returns {string[]} Secciones del módulo, en orden; vacío si el módulo no existe.
 */
function seccionesDe(modulo) {
  if (!CATALOGO[modulo]) return [];
  const secciones = Object.keys(CATALOGO[modulo].secciones);
  // «Proyectos especiales» apagada: la sección no existe para nadie (ni en la sesión, ni en las rutas, ni en «Permisos»).
  return modulo === 'seguimiento' && !proyectosEspecialesHabilitados() ? secciones.filter((s) => s !== 'proyectos') : secciones;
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

module.exports = {
  NIVELES,
  CATALOGO,
  ROLES_QUE_PUEDEN_RECIBIR,
  MODULOS_CON_ROL_GENERAL,
  MODULOS_CON_ROL_PROPIO,
  SOLO_EDICION,
  DEPENDE_DE,
  admiteLectura,
  modulosDelCatalogo,
  seccionesDe,
  nivelPorOmision,
  puedeRecibirSeccion,
  quienesPuedenRecibir,
  nombreSeccionRestringida,
};
