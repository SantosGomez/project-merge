// Lógica del diálogo «Permisos» y de los chips del directorio de Usuarios (rebanada 65b).
// Sin Vue ni Quasar: el formulario es un objeto plano que el diálogo edita y compara con el original.

import {
  CATALOGO,
  admiteLectura,
  nivelPorOmision,
  puedeRecibirSeccion,
  quienesPuedenRecibir,
} from './permisosCatalogo.js'

export const NOMBRES_MODULO = Object.freeze({
  seguimiento: 'Seguimiento',
  documentos: 'Documentos',
  sat: 'Monitoreo SAT',
  rh: 'Solicitud de Permisos',
})

/** Módulos cuyo rol es el general de la cuenta: se encienden y apagan sin elegir un rol propio. */
const MODULOS_CON_ROL_GENERAL = Object.freeze(['seguimiento', 'sat'])

export const NOMBRES_ROL_DOCUMENTOS = Object.freeze({
  administrador: 'Administrador',
  contador: 'Contador',
  recepcionista: 'Recepcionista',
  practicante: 'Practicante',
  sistemas: 'Sistemas',
})

/** Rol que se propone al dar acceso a Documentos: el de menos permisos. */
export const ROL_DOCUMENTOS_INICIAL = 'practicante'

/** Módulos con rol propio en `usuario_modulos` (se elige en el diálogo y se quita con `rol: null`). */
const MODULOS_CON_ROL_PROPIO = Object.freeze(['documentos', 'rh'])

export const NOMBRES_ROL_RH = Object.freeze({ rh: 'RH', empleado: 'Empleado' })

/** Rol que se propone al dar acceso a Recursos Humanos: el de menos permisos. */
export const ROL_RH_INICIAL = 'empleado'

const SECCIONES = Object.freeze({
  seguimiento: {
    resumen_equipo: {
      nombre: 'Resumen del equipo',
      ayuda:
        'Abrir la pantalla «Resumen del despacho» con los casos importantes de su equipo. El administrador ve a todos los contadores.',
    },
    mi_resumen: { nombre: 'Mi resumen', ayuda: 'Cifras y pendientes de la propia cuenta.' },
    mi_trabajo: { nombre: 'Mi trabajo', ayuda: 'Registro y seguimiento de los propios casos.' },
    auditorias: { nombre: 'Auditorías', ayuda: 'Registro y seguimiento de auditorías.' },
    calendario: { nombre: 'Mi Calendario', ayuda: 'Juntas y agenda.' },
    directorio: { nombre: 'Directorio', ayuda: 'Consulta de las cuentas del equipo.' },
    honorarios: { nombre: 'Honorarios', ayuda: 'Honorarios por mes y su reparto.' },
    clientes_ajustes: {
      nombre: 'Modificar clientes (Ajustes)',
      ayuda:
        'Dar de alta clientes y editar la razón social, clave, RFC, correo y teléfono de cualquiera en Ajustes. No activa, desactiva ni cambia contadores.',
    },
    cartera_clientes: {
      nombre: 'Modificar mi cartera de clientes',
      ayuda:
        'Dar de alta (solo contador) y editar la razón social, RFC, correo y teléfono de los clientes de su cartera en Mi perfil. No cambia la clave, el estado ni los contadores.',
    },
    cumplimientos: {
      nombre: 'Cumplimientos',
      ayuda: 'Seguimiento mensual de las obligaciones fiscales de cada cliente de su cartera.',
    },
    obligaciones_ajustes: {
      nombre: 'Días límite de obligaciones (Ajustes)',
      ayuda:
        'Cambiar en Ajustes el día del mes siguiente en que vence cada obligación de Cumplimientos. No crea ni borra obligaciones.',
    },
    proyectos: {
      nombre: 'Proyectos especiales',
      ayuda:
        'Ver la lista de proyectos especiales (solo lectura) o también crearlos y editarlos, con su responsable y sus fechas.',
    },
    resumen_despacho: {
      nombre: 'Resumen del despacho',
      ayuda:
        'Ver todo el despacho en la pantalla «Resumen del despacho»: todos los contadores, auxiliares y casos. Con «Puede editar» también cambia la prioridad y pasa casos de cualquier persona. Ve las auditorías de todos, sin editar las ajenas.',
    },
  },
  documentos: {
    recepcion: { nombre: 'Nueva recepción', ayuda: 'Recibir documentos de los clientes.' },
    direccionamiento: {
      nombre: 'Direccionamiento',
      ayuda: 'Entregar al contador los documentos recibidos.',
    },
    dashboard: { nombre: 'Documentos', ayuda: 'Estado de los documentos de cada cliente.' },
    clientes: { nombre: 'Clientes', ayuda: 'Consulta del catálogo de clientes.' },
    seguimiento: { nombre: 'Seguimiento por folio o RFC', ayuda: 'Búsqueda de un documento.' },
    resumen: {
      nombre: 'Resumen de documentos',
      ayuda: 'Cifras, carga por contador y documentos que requieren atención.',
    },
    borradores: {
      nombre: 'Borradores de recepción',
      ayuda:
        'Preparar la recepción de un cliente sin firmas ni registro, para que recepción la termine. Con «Puede editar» guarda, trae y borra borradores.',
    },
  },
  sat: {
    monitoreo: {
      nombre: 'Monitoreo SAT',
      ayuda: 'Constancia, opinión 32-D y e.firma de cada cliente.',
    },
    efirma: {
      nombre: 'Registrar e.firma',
      ayuda:
        'Subir la e.firma de un cliente para que el equipo del motor la registre. Con «Puede editar» sube y cancela solicitudes. Requiere tener también acceso a Monitoreo SAT.',
    },
    repse: {
      nombre: 'Seguridad social',
      ayuda:
        'Ver el registro REPSE y la última opinión del IMSS de los clientes de su cartera. Con «Puede editar» consulta el REPSE en el padrón de la STPS y marca quién lo requiere. Requiere tener también acceso a Monitoreo SAT.',
    },
  },
  rh: {
    mis_solicitudes: {
      nombre: 'Mis solicitudes',
      ayuda: 'Pedir permisos y vacaciones y ver el estado de las propias solicitudes.',
    },
    aprobaciones: {
      nombre: 'Aprobaciones',
      ayuda: 'Aprobar o rechazar las solicitudes del equipo. Solo personal de Recursos Humanos.',
    },
    calendario_ausencias: {
      nombre: 'Calendario de ausencias',
      ayuda: 'Ver quién falta y cuándo.',
    },
    vacaciones_ajustes: {
      nombre: 'Ajustes de vacaciones',
      ayuda: 'Días de vacaciones y sus reglas. Solo personal de Recursos Humanos.',
    },
    reposiciones: {
      nombre: 'Confirmar horas repuestas',
      ayuda:
        'Marcar quién ya repuso las horas de su permiso, sin aprobar solicitudes ni ver el motivo.',
    },
  },
})

export const OPCIONES_NIVEL = Object.freeze([
  { value: 'sin_acceso', label: 'Sin acceso' },
  { value: 'lectura', label: 'Solo lectura' },
  { value: 'edicion', label: 'Puede editar' },
])

/**
 * Opciones del selector de nivel de una sección (65e): si el rol no puede recibirla, solo está activo el nivel
 * que ya le da su rol (p. ej. «Sin acceso» a una recepcionista en «Auditorías», «Puede editar» a un administrador
 * en «Modificar clientes»).
 * @param {string} modulo
 * @param {string|null} rol - Rol de la cuenta en el módulo.
 * @param {string} seccion
 */
export const opcionesDeNivel = (modulo, rol, seccion, nivelActual) => {
  // 119: una sección que no admite «Solo lectura» no la ofrece; si ya hay una excepción «lectura» guardada,
  // se sigue mostrando (desactivada) para que el selector no enseñe el valor crudo.
  const opciones = admiteLectura(modulo, seccion)
    ? OPCIONES_NIVEL
    : OPCIONES_NIVEL.filter((o) => o.value !== 'lectura' || nivelActual === 'lectura').map((o) =>
        o.value === 'lectura' ? { ...o, disable: true } : o,
      )
  if (puedeRecibirSeccion(modulo, rol, seccion)) return opciones
  return opciones.map((opcion) => ({
    ...opcion,
    disable: opcion.value !== nivelPorOmision(modulo, rol, seccion),
  }))
}

/**
 * Nota corta bajo una sección del diálogo: por qué no se puede subir (65e) o qué no cambia «Puede editar».
 * @returns {string} Texto, o cadena vacía si la sección no necesita nota.
 */
export const notaDeSeccion = (modulo, rol, seccion) => {
  if (modulo === 'rh' && seccion === 'reposiciones' && rol === 'rh') {
    return 'Con este rol ya se confirman las horas en el historial de «Aprobaciones»; no necesita este permiso.'
  }
  if (!puedeRecibirSeccion(modulo, rol, seccion)) {
    const nivelDelRol = nivelPorOmision(modulo, rol, seccion)
    if (nivelDelRol !== 'sin_acceso') {
      return `Su rol ya le da «${etiquetaNivel(nivelDelRol)}» en esta sección; no se cambia aquí.`
    }
    return `Esta sección solo la pueden tener ${quienesPuedenRecibir(modulo, seccion)}.`
  }
  if (
    modulo === 'documentos' &&
    seccion === 'dashboard' &&
    ['recepcionista', 'practicante'].includes(rol)
  ) {
    return 'Con este rol, «Puede editar» no permite cambiar el estado de los documentos: eso solo lo hacen el contador asignado y el administrador.'
  }
  return ''
}

/** Nombre legible de una sección (el identificador si no se conoce). */
export const nombreDeSeccion = (modulo, seccion) => SECCIONES[modulo]?.[seccion]?.nombre ?? seccion

/** Explicación corta de una sección. */
export const ayudaDeSeccion = (modulo, seccion) => SECCIONES[modulo]?.[seccion]?.ayuda ?? ''

/** Texto de un nivel: «Sin acceso», «Solo lectura» o «Puede editar». */
export const etiquetaNivel = (nivel) =>
  OPCIONES_NIVEL.find((opcion) => opcion.value === nivel)?.label ?? OPCIONES_NIVEL[0].label

/** Roles de Documentos para el selector, con su nombre legible. */
export const OPCIONES_ROL_DOCUMENTOS = Object.freeze(
  CATALOGO.documentos.roles.map((rol) => ({ value: rol, label: NOMBRES_ROL_DOCUMENTOS[rol] })),
)

/** Roles de Recursos Humanos para el selector, con su nombre legible. */
export const OPCIONES_ROL_RH = Object.freeze(
  CATALOGO.rh.roles.map((rol) => ({ value: rol, label: NOMBRES_ROL_RH[rol] })),
)

/**
 * Copia editable del detalle que entrega GET /ajustes/usuarios/:id/permisos.
 * @param {{ modulos: Array }} detalle
 * @returns {{ modulos: Array }}
 */
export const formularioDesdeDetalle = (detalle) => ({
  modulos: detalle.modulos.map((m) => ({
    modulo: m.modulo,
    rol: m.rol ?? null,
    tieneAcceso: Boolean(m.tieneAcceso),
    secciones: m.secciones.map((s) => ({
      seccion: s.seccion,
      nivel: s.nivel,
      nivelDelRol: s.nivelDelRol,
    })),
  })),
})

const moduloDe = (form, modulo) => form.modulos.find((m) => m.modulo === modulo)

/**
 * Aplica el rol actual del módulo a sus secciones. Las que seguían al rol anterior (no eran
 * excepción) toman el nivel del rol nuevo; solo se conservan las excepciones.
 */
const aplicarRol = (m) => {
  for (const s of m.secciones) {
    const seguiaAlRol = s.nivel === s.nivelDelRol
    s.nivelDelRol = m.tieneAcceso ? nivelPorOmision(m.modulo, m.rol, s.seccion) : 'sin_acceso'
    if (seguiaAlRol) s.nivel = s.nivelDelRol
  }
}

/** Cambia el rol en Documentos; las secciones que seguían al rol siguen al rol nuevo. */
export const cambiarRolDocumentos = (form, rol) => {
  const m = moduloDe(form, 'documentos')
  m.rol = rol
  aplicarRol(m)
}

/**
 * Da o quita el acceso a Documentos. Al darlo se propone el rol de menos permisos y cada sección
 * toma el nivel de ese rol; al quitarlo todas quedan sin acceso.
 */
export const cambiarAccesoDocumentos = (form, tieneAcceso) => {
  const m = moduloDe(form, 'documentos')
  m.tieneAcceso = tieneAcceso
  m.rol = tieneAcceso ? (m.rol ?? ROL_DOCUMENTOS_INICIAL) : null
  for (const s of m.secciones) s.nivel = s.nivelDelRol
  aplicarRol(m)
}

/** Cambia el rol en Recursos Humanos; las secciones que seguían al rol siguen al rol nuevo. */
export const cambiarRolRh = (form, rol) => {
  const m = moduloDe(form, 'rh')
  m.rol = rol
  aplicarRol(m)
}

/**
 * Da o quita el acceso a Recursos Humanos. Al darlo se propone el rol de menos permisos (empleado) y cada sección toma
 * el nivel de ese rol; al quitarlo todas quedan sin acceso.
 */
export const cambiarAccesoRh = (form, tieneAcceso) => {
  const m = moduloDe(form, 'rh')
  m.tieneAcceso = tieneAcceso
  m.rol = tieneAcceso ? (m.rol ?? ROL_RH_INICIAL) : null
  for (const s of m.secciones) s.nivel = s.nivelDelRol
  aplicarRol(m)
}

/**
 * Da o quita el acceso a Seguimiento (101). Apagar deja todas sus secciones en «Sin acceso» (se guardan como
 * excepción; el rol general no cambia); encender quita las excepciones y cada sección vuelve al nivel del rol.
 */
export const cambiarAccesoSeguimiento = (form, tieneAcceso) => {
  const m = moduloDe(form, 'seguimiento')
  m.tieneAcceso = tieneAcceso
  for (const s of m.secciones) s.nivel = tieneAcceso ? s.nivelDelRol : 'sin_acceso'
}

/**
 * Da o quita el acceso a Monitoreo SAT. Igual que Seguimiento: apagar deja su sección en «Sin acceso» y encender la
 * devuelve al nivel del rol general de la cuenta.
 */
export const cambiarAccesoSat = (form, tieneAcceso) => {
  const m = moduloDe(form, 'sat')
  m.tieneAcceso = tieneAcceso
  for (const s of m.secciones) s.nivel = tieneAcceso ? s.nivelDelRol : 'sin_acceso'
}

/** Pone cada sección de los módulos con acceso en el nivel que da el rol. Se guarda con «Guardar». */
export const restablecerSegunRol = (form) => {
  for (const m of form.modulos) {
    if (!m.tieneAcceso) continue
    for (const s of m.secciones) s.nivel = s.nivelDelRol
  }
}

/** `true` si alguna sección de un módulo con acceso difiere de su rol (para habilitar «Restablecer»). */
export const hayDiferenciasConElRol = (form) =>
  form.modulos.some((m) => m.tieneAcceso && m.secciones.some((s) => s.nivel !== s.nivelDelRol))

/** Compara el formulario con el original: rol, acceso o algún nivel distinto. */
export const hayCambiosDePermisos = (original, form) =>
  form.modulos.some((m) => {
    const antes = moduloDe(original, m.modulo)
    return (
      m.tieneAcceso !== antes.tieneAcceso ||
      m.rol !== antes.rol ||
      m.secciones.some((s, i) => s.nivel !== antes.secciones[i].nivel)
    )
  })

/**
 * Cuerpo del PUT con solo lo que cambió. Si cambia el rol en Documentos se mandan todas las
 * secciones del módulo, para que el servidor borre las excepciones que ya coinciden con el rol nuevo.
 * Documentos y Recursos Humanos mandan rol propio. Seguimiento y Monitoreo SAT nunca mandan rol (lo da el rol general de la cuenta) y, apagados, mandan sus secciones en «Sin acceso».
 * @returns {{ modulos: Array }}
 */
export const cuerpoParaGuardar = (original, form) => {
  const modulos = []
  for (const m of form.modulos) {
    const antes = moduloDe(original, m.modulo)
    if (MODULOS_CON_ROL_PROPIO.includes(m.modulo) && !m.tieneAcceso) {
      if (antes.tieneAcceso) modulos.push({ modulo: m.modulo, rol: null })
      continue
    }
    if (!m.tieneAcceso && !MODULOS_CON_ROL_GENERAL.includes(m.modulo)) continue
    const rolCambio =
      MODULOS_CON_ROL_PROPIO.includes(m.modulo) && (m.rol !== antes.rol || !antes.tieneAcceso)
    const secciones = m.secciones
      .filter((s, i) => rolCambio || s.nivel !== antes.secciones[i].nivel)
      .map((s) => ({ seccion: s.seccion, nivel: s.nivel }))
    if (!rolCambio && secciones.length === 0) continue
    modulos.push({ modulo: m.modulo, ...(rolCambio ? { rol: m.rol } : {}), secciones })
  }
  return { modulos }
}

/**
 * Chips de módulos de una cuenta: «Seguimiento» y «Documentos · Contador».
 * @param {{ modulos: Array<{ modulo: string, rol: string|null }> }} [resumen] - Fila del resumen.
 * @returns {string[]}
 */
export const chipsDeModulos = (resumen) => {
  const orden = Object.keys(NOMBRES_MODULO)
  const modulos = [...(resumen?.modulos ?? [])].sort(
    (a, b) => orden.indexOf(a.modulo) - orden.indexOf(b.modulo),
  )
  const nombreDelRol = { documentos: NOMBRES_ROL_DOCUMENTOS, rh: NOMBRES_ROL_RH }
  return modulos.map(({ modulo, rol }) =>
    nombreDelRol[modulo] && rol
      ? `${NOMBRES_MODULO[modulo]} · ${nombreDelRol[modulo][rol] ?? rol}`
      : (NOMBRES_MODULO[modulo] ?? modulo),
  )
}

/**
 * Filas del directorio que tienen el módulo elegido.
 * @param {Array<{ id: number }>} filas
 * @param {Array<{ id: number, modulos: Array<{ modulo: string }> }>} resumen
 * @param {string} modulo - Un módulo o `todos`.
 */
export const filtrarPorModulo = (filas, resumen, modulo) => {
  if (modulo === 'todos') return filas
  const conModulo = new Set(
    resumen.filter((r) => r.modulos.some((m) => m.modulo === modulo)).map((r) => Number(r.id)),
  )
  return filas.filter((fila) => conModulo.has(Number(fila.id)))
}
