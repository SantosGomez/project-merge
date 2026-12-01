/*
 * Service worker de la app (Quasar > pwa > workboxMode: "InjectManifest").
 * - Guarda en caché los archivos de la app para abrirla rápido y sin conexión.
 * - Recibe los avisos push (Web Push) y los muestra en la barra de notificaciones, aunque la app
 *   esté cerrada, y abre la app en el aviso al tocarlos.
 */

import { clientsClaim } from 'workbox-core'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from 'workbox-precaching'

import { atenderClic, atenderPush, leerAviso } from './avisosPush.js'

self.skipWaiting()
clientsClaim()

// Use with precache injection
precacheAndRoute(self.__WB_MANIFEST)

cleanupOutdatedCaches()

if (import.meta.env.QUASAR_PROD) {
  // Non-SSR/SSG fallbacks to index.html
  // Production SSR/SSG fallbacks to offline.html (except for dev)
  registerRoute(
    new NavigationRoute(createHandlerBoundToURL(import.meta.env.QUASAR_PWA_FALLBACK_HTML), {
      denylist: [
        // La API (detrás de Nginx en /api) nunca se responde con la página de la app
        /^\/api\//,
        new RegExp(import.meta.env.QUASAR_PWA_SERVICE_WORKER_REGEX),
        /workbox-(.)*\.js$/,
      ],
    }),
  )
}

const ventanasDeLaApp = () => self.clients.matchAll({ type: 'window', includeUncontrolled: true })

// Llega un aviso: se muestra salvo que la app esté abierta y a la vista.
self.addEventListener('push', (evento) => {
  evento.waitUntil(
    (async () => {
      await atenderPush({
        aviso: leerAviso(evento),
        ventanas: await ventanasDeLaApp(),
        alcance: self.registration.scope,
        mostrar: (titulo, opciones) => self.registration.showNotification(titulo, opciones),
      })
    })(),
  )
})

// Se toca la notificación: se abre o enfoca la app en el caso, la junta o el chat del aviso.
self.addEventListener('notificationclick', (evento) => {
  evento.notification.close()
  evento.waitUntil(
    (async () => {
      await atenderClic({
        url: evento.notification.data?.url,
        ventanas: await ventanasDeLaApp(),
        alcance: self.registration.scope,
        abrir: (destino) => self.clients.openWindow(destino),
      })
    })(),
  )
})
