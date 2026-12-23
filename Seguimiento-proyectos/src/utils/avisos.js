const ROLES_CALENDARIO = [
  'administrador',
  'contador',
  'auxiliar',
  'recepcionista',
  'administrativo',
  'usuarios_de_sistema',
]

const tiene = (id) => id !== null && id !== undefined && id !== ''

/**
 * Pantallas que la campana abre con la `ruta` que guardó el servidor; una ruta que no está aquí no se enlaza.
 * `relee`: la pantalla atiende `?aviso=` (`usarAvisoDeCampana`) para actualizarse aunque ya esté abierta. La ficha de
 * auditoría no lo necesita: atiende `?chat=1` cada vez que llega.
 */
const PANTALLAS = [
  { patron: /^\/rh\//, texto: 'las solicitudes', icono: 'assignment_ind', relee: true },
  { patron: /^\/auditorias\/\d+(\?|$)/, texto: 'los mensajes', icono: 'forum', relee: false },
  { patron: /^\/proyectos(\?|$)/, texto: 'los proyectos', icono: 'folder_special', relee: true },
  {
    patron: /^\/contador\/casos(\?|$)/,
    texto: 'tus propuestas',
    icono: 'folder_special',
    relee: true,
  },
]

/** Pantalla de un aviso que no es de una junta ni de un caso; sin ruta conocida, undefined. */
const pantallaDe = (aviso) =>
  tiene(aviso?.juntaId) || tiene(aviso?.casoId)
    ? undefined
    : PANTALLAS.find(({ patron }) => patron.test(aviso?.ruta ?? ''))

/** Texto del enlace de un aviso que sí tiene destino. */
export const textoDelEnlace = (aviso) => {
  if (tiene(aviso?.juntaId)) return 'Toca para ver la junta'
  return `Toca para ver ${pantallaDe(aviso)?.texto ?? 'el caso'}`
}

/** Icono de un aviso según a qué se refiere. */
export const iconoDeAviso = (aviso) => {
  if (tiene(aviso?.juntaId)) return 'event'
  return pantallaDe(aviso)?.icono ?? 'flag'
}

/**
 * Destino de un aviso de la campana.
 * - Aviso de una junta: «Juntas» en el periodo de la junta (`?fecha=`) y con su ficha abierta
 *   (`?juntaId=`), para los 4 roles del calendario.
 * - Aviso de un caso: el contador va a «Mis casos» con el caso indicado (`?casoId=`), que la pantalla
 *   pone a la vista y resalta. Solo contadores y auxiliares reciben avisos de casos; en otro rol no hay
 *   enlace.
 * - Aviso de una solicitud, del chat de una auditoría o de un proyecto: la pantalla que guardó el servidor
 *   (`ruta`), si está en `PANTALLAS`.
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
  const pantalla = pantallaDe(aviso)
  if (pantalla) {
    const { pathname, searchParams } = new URL(aviso.ruta, 'http://app.local')
    const query = Object.fromEntries(searchParams)
    if (pantalla.relee) query.aviso = String(aviso.id)
    return { path: pathname, query }
  }
  const casoId = aviso?.casoId
  if (!tiene(casoId) || !['contador', 'auxiliar'].includes(rol)) {
    return null
  }
  return { name: 'contador-casos', query: { casoId: String(casoId) } }
}
