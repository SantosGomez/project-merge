// Copia en el frontend del catálogo de permisos por sección (Backend/src/config/permisos.js, rebanada 65a).
// El diálogo «Permisos» la usa para recalcular el nivel «según su rol» cuando se cambia el rol en
// Documentos sin esperar al servidor. Una prueba (permisosUsuario.test.js) compara esta copia con la
// del backend: si una cambia, cambia la otra.

export const NIVELES = ['sin_acceso', 'lectura', 'edicion']

export const CATALOGO = {
  seguimiento: {
    roles: ['administrador', 'contador', 'auxiliar', 'recepcionista', 'usuarios_de_sistema'],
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
      },
      directorio: { recepcionista: 'lectura' },
    },
  },
  documentos: {
    roles: ['administrador', 'contador', 'recepcionista', 'practicante', 'sistemas'],
    secciones: {
      recepcion: { administrador: 'edicion', recepcionista: 'edicion', sistemas: 'edicion' },
      direccionamiento: { administrador: 'edicion', recepcionista: 'edicion', sistemas: 'edicion' },
      dashboard: {
        administrador: 'edicion',
        contador: 'edicion',
        practicante: 'lectura',
        sistemas: 'edicion',
      },
      clientes: {
        administrador: 'lectura',
        contador: 'lectura',
        practicante: 'lectura',
        sistemas: 'lectura',
      },
      seguimiento: {
        administrador: 'lectura',
        contador: 'lectura',
        practicante: 'lectura',
        sistemas: 'lectura',
      },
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
