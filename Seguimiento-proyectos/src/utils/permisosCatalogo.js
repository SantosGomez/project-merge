// Copia en el frontend del catálogo de permisos por sección (Backend/src/config/permisos.js, rebanada 65a).
// El diálogo «Permisos» la usa para recalcular el nivel «según su rol» cuando se cambia el rol en
// Documentos sin esperar al servidor. Una prueba (permisosUsuario.test.js) compara esta copia con la
// del backend: si una cambia, cambia la otra.

export const NIVELES = ['sin_acceso', 'lectura', 'edicion']

export const CATALOGO = {
  seguimiento: {
    roles: [
      'administrador',
      'contador',
      'auxiliar',
      'recepcionista',
      'administrativo',
      'usuarios_de_sistema',
    ],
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
      honorarios: { administrador: 'edicion', administrativo: 'edicion' },
      // Rebanada 75: editar los datos de todos los clientes en Ajustes. Por omisión solo quien ya los edita;
      // contador y administrativo la reciben por excepción (la única útil es «edicion»). Rebanada 77: a
      // administrador y sistemas nunca se les quita (no pueden recibir excepciones en esta sección).
      clientes_ajustes: { administrador: 'edicion', usuarios_de_sistema: 'edicion' },
      // Rebanada 100: alta y edición de clientes de la cartera propia («Mi perfil»). Ningún rol la tiene por
      // omisión; contador y auxiliar la reciben por excepción (la única útil es «edicion»).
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
      // Rebanada 132: preparar la recepción sin firmas ni registro. Ningún rol la tiene; el contador la recibe por excepción.
      borradores: {},
    },
  },
  // Monitoreo SAT (rebanada 105): el rol es el general de la cuenta; el acceso es una fila de `usuario_modulos`.
  sat: {
    roles: [
      'administrador',
      'contador',
      'auxiliar',
      'recepcionista',
      'administrativo',
      'usuarios_de_sistema',
    ],
    secciones: {
      monitoreo: {
        administrador: 'edicion',
        contador: 'lectura',
        administrativo: 'lectura',
        auxiliar: 'lectura',
      },
      // Rebanada 133: registrar la e.firma de un cliente desde producción (buzón cifrado). Cualquier rol del módulo la
      // puede recibir por excepción.
      efirma: { administrador: 'edicion', contador: 'edicion' },
      // Rebanada 189: padrón del REPSE. «Lectura» ve lo guardado; «edición» consulta y marca quién lo requiere.
      repse: {
        administrador: 'edicion',
        contador: 'edicion',
        administrativo: 'lectura',
        auxiliar: 'lectura',
      },
    },
  },
  // Recursos Humanos (rebanada 139): rol propio del módulo (`usuario_modulos.rol`): `rh` gestiona y `empleado` solo pide
  // y consulta. El administrador tiene el módulo siempre con el rol `rh`.
  rh: {
    roles: ['rh', 'empleado'],
    secciones: {
      mis_solicitudes: { rh: 'edicion', empleado: 'edicion' },
      aprobaciones: { rh: 'edicion' },
      calendario_ausencias: { rh: 'lectura', empleado: 'lectura' },
      vacaciones_ajustes: { rh: 'edicion' },
      // Rebanada 166: ningún rol la tiene por omisión; un empleado la recibe por excepción.
      reposiciones: {},
    },
  },
}

/** Secciones de un módulo, en orden; vacío si el módulo no existe. */
export const seccionesDe = (modulo) =>
  CATALOGO[modulo] ? Object.keys(CATALOGO[modulo].secciones) : []

/** Nivel que da el rol por omisión en una sección; `sin_acceso` si el rol, la sección o el módulo no existen. */
export const nivelPorOmision = (modulo, rol, seccion) => {
  const porRol = CATALOGO[modulo]?.secciones[seccion]
  return (
    (porRol && typeof rol === 'string' && Object.hasOwn(porRol, rol) && porRol[rol]) || 'sin_acceso'
  )
}

/**
 * Roles que pueden recibir una sección por excepción (65e). Una sección que no aparece aquí la puede recibir
 * cualquier rol. «Resumen del equipo» solo es para administrador, contador y auxiliar; «Auditorías», para
 * administrador y contador.
 */
export const ROLES_QUE_PUEDEN_RECIBIR = {
  seguimiento: {
    resumen_equipo: ['administrador', 'contador', 'auxiliar'],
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
    resumen: ['administrador'],
    borradores: ['contador'],
  },
  // Solo RH aprueba: las secciones de gestión las puede recibir únicamente el rol `rh` del módulo.
  rh: {
    aprobaciones: ['rh'],
    vacaciones_ajustes: ['rh'],
    reposiciones: ['empleado'],
  },
}

/**
 * Secciones que solo admiten «sin acceso» o «edición» (rebanada 119): todas sus rutas exigen edición, así que
 * «lectura» no daría ningún acceso. Copia de `SOLO_EDICION` del backend.
 */
export const SOLO_EDICION = {
  seguimiento: ['honorarios'],
  rh: ['reposiciones'],
}

/** `false` si la sección no admite el nivel «lectura». */
export const admiteLectura = (modulo, seccion) => !SOLO_EDICION[modulo]?.includes(seccion)

const ROL_EN_PLURAL = {
  administrador: 'administradores',
  contador: 'contadores',
  auxiliar: 'auxiliares',
  administrativo: 'administrativos',
  usuarios_de_sistema: 'usuarios de sistema',
  rh: 'personal de Recursos Humanos',
  empleado: 'empleados',
}

/** Texto con quiénes pueden tener una sección restringida, p. ej. «administradores y contadores». */
export const quienesPuedenRecibir = (modulo, seccion) => {
  const nombres = (ROLES_QUE_PUEDEN_RECIBIR[modulo]?.[seccion] ?? []).map(
    (rol) => ROL_EN_PLURAL[rol] ?? rol,
  )
  return nombres.length > 1
    ? `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`
    : nombres.join('')
}

/** `false` si la sección no se le puede dar a ese rol por excepción. */
export const puedeRecibirSeccion = (modulo, rol, seccion) => {
  const permitidos = ROLES_QUE_PUEDEN_RECIBIR[modulo]?.[seccion]
  return !permitidos || permitidos.includes(rol)
}
