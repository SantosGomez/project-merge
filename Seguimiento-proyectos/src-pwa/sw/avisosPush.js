// Lógica de los avisos push dentro del service worker. Sin API del service worker a la vista:
// las ventanas y las funciones para mostrar o abrir se inyectan, así que se prueba sin navegador.

const TITULO_POR_DEFECTO = 'Seguimiento de Proyectos'
const ICONO = 'icons/icon-192x192.png'

/**
 * Ruta interna a la que lleva el aviso. Solo rutas de la propia app (una sola barra inicial);
 * cualquier otra cosa lleva a la pantalla principal.
 * @param {*} url - ruta que mandó el servidor.
 * @returns {string}
 */
export const rutaSegura = (url) =>
  typeof url === 'string' && url.startsWith('/') && !url.startsWith('//') ? url : '/'

/**
 * Dirección completa para abrir la app en la ruta del aviso (el router usa modo hash).
 * @param {string} alcance - `registration.scope` del service worker.
 * @param {string} url - ruta interna del aviso.
 * @returns {string}
 */
export const urlDeDestino = (alcance, url) => new URL(`#${rutaSegura(url)}`, alcance).href

/**
 * Lee el mensaje push: `{ titulo, cuerpo, url }` en JSON; si llega texto suelto, lo usa de cuerpo.
 * @param {{ data: { json: Function, text: Function }|null }} evento - evento `push`.
 * @returns {{ titulo: string, cuerpo: string, url: string }}
 */
export const leerAviso = (evento) => {
  let datos = {}
  if (evento?.data) {
    try {
      datos = evento.data.json() ?? {}
    } catch {
      datos = { cuerpo: evento.data.text() }
    }
  }
  return {
    titulo: typeof datos.titulo === 'string' && datos.titulo ? datos.titulo : TITULO_POR_DEFECTO,
    cuerpo: typeof datos.cuerpo === 'string' ? datos.cuerpo : '',
    url: rutaSegura(datos.url),
  }
}

/**
 * Muestra el aviso salvo que la app esté abierta y a la vista (ahí la campana ya se actualiza sola).
 * @param {{ aviso: Object, ventanas: Array<{ visibilityState: string }>, alcance: string, mostrar: Function }} datos
 * @returns {Promise<boolean>} true si se mostró la notificación.
 */
export const atenderPush = async ({ aviso, ventanas, alcance, mostrar }) => {
  if (ventanas.some((ventana) => ventana.visibilityState === 'visible')) return false
  await mostrar(aviso.titulo, {
    body: aviso.cuerpo,
    icon: new URL(ICONO, alcance).href,
    badge: new URL(ICONO, alcance).href,
    lang: 'es',
    data: { url: aviso.url },
  })
  return true
}

/**
 * Al tocar la notificación: enfoca la ventana de la app que ya está abierta y la lleva al aviso, o
 * abre una nueva. Si no hay sesión, el router de la app pasa por el inicio de sesión.
 * @param {{ url: string, ventanas: Array<Object>, alcance: string, abrir: Function }} datos
 */
export const atenderClic = async ({ url, ventanas, alcance, abrir }) => {
  const destino = urlDeDestino(alcance, url)
  const abierta = ventanas.find((ventana) => String(ventana.url).startsWith(alcance))
  if (!abierta) {
    await abrir(destino)
    return
  }
  await abierta.focus()
  if (abierta.url !== destino) await abierta.navigate(destino)
}
