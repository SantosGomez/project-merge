const ROLES_CALENDARIO = [
  'administrador',
  'contador',
  'auxiliar',
  'recepcionista',
  'administrativo',
  'usuarios_de_sistema',
]

const tiene = (id) => id !== null && id !== undefined && id !== ''

/** Un aviso de una solicitud (permisos y vacaciones) trae la ruta de su pantalla, dentro de `/rh/`. */
const esDeSolicitud = (aviso) =>
  !tiene(aviso?.juntaId) && !tiene(aviso?.casoId) && String(aviso?.ruta ?? '').startsWith('/rh/')

/** Texto del enlace de un aviso que sí tiene destino. */
export const textoDelEnlace = (aviso) => {
  if (tiene(aviso?.juntaId)) return 'Toca para ver la junta'
  return esDeSolicitud(aviso) ? 'Toca para ver las solicitudes' : 'Toca para ver el caso'
}

/** Icono de un aviso según a qué se refiere. */
export const iconoDeAviso = (aviso) => {
  if (tiene(aviso?.juntaId)) return 'event'
  return esDeSolicitud(aviso) ? 'assignment_ind' : 'flag'
}

/**
 * Destino de un aviso de la campana.
 * - Aviso de una junta: «Juntas» en el periodo de la junta (`?fecha=`) y con su ficha abierta
 *   (`?juntaId=`), para los 4 roles del calendario.
 * - Aviso de un caso: el contador va a «Mis casos» con el caso indicado (`?casoId=`), que la pantalla
 *   pone a la vista y resalta. Solo contadores y auxiliares reciben avisos de casos; sin caso (p. ej.
 *   chat de auditoría) o en otro rol no hay enlace.
 * - Aviso de una solicitud: la pantalla de «Solicitud de Permisos» que guardó el servidor (`ruta`), con
 *   `?aviso=` para que relea aunque ya esté abierta. Las rutas de otros módulos aún no se enlazan.
 * No se arrastra la consulta de la pantalla actual: un filtro previo podría ocultar el caso.
 * @param {{ casoId?: number|string|null, juntaId?: number|string|null, juntaInicio?: string|null, ruta?: string }} aviso - aviso de `notificacionService`.
 * @param {string} rol - rol de la sesión.
 * @returns {{ name?: string, path?: string, query: Object }|null}
 */
export const destinoDeAviso = (aviso, rol) => {
  const juntaId = aviso?.juntaId
  if (tiene(juntaId)) {
    if (!ROLES_CALENDARIO.includes(rol)) return null
    const fecha = typeof aviso.juntaInicio === 'string' ? aviso.juntaInicio.slice(0, 10) : ''
    return {
      name: 'juntas',
      query: fecha ? { fecha, juntaId: String(juntaId) } : { juntaId: String(juntaId) },
    }
  }
  if (esDeSolicitud(aviso)) {
    const { pathname, searchParams } = new URL(aviso.ruta, 'http://app.local')
    return {
      path: pathname,
      query: { ...Object.fromEntries(searchParams), aviso: String(aviso.id) },
    }
  }
  const casoId = aviso?.casoId
  if (!tiene(casoId) || !['contador', 'auxiliar'].includes(rol)) {
    return null
  }
  return { name: 'contador-casos', query: { casoId: String(casoId) } }
}
