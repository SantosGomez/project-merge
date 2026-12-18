import { register } from 'register-service-worker'
import { Notify } from 'quasar'
import { accionAlActualizar } from '../src/utils/actualizacionApp.js'

const CLAVE_ULTIMA_RECARGA = 'delgrow-flow:recarga-por-version'

// Lee o guarda en sessionStorage sin romper si el navegador lo bloquea.
const leerUltimaRecarga = () => {
  try {
    return Number(sessionStorage.getItem(CLAVE_ULTIMA_RECARGA)) || null
  } catch {
    return null
  }
}
const guardarUltimaRecarga = (momento) => {
  try {
    sessionStorage.setItem(CLAVE_ULTIMA_RECARGA, String(momento))
  } catch {
    // Sin sessionStorage solo se pierde la protección contra recargas seguidas.
  }
}

// «updated» llega cuando la versión nueva ya se descargó pero aún no controla la página: recargar en ese
// momento cargaría otra vez la vieja. Se espera a que tome el control (el service worker hace skipWaiting),
// con un tope por si el evento no llega.
const recargarCuandoTomeElControl = () => {
  let recargado = false
  const recargar = () => {
    if (recargado) return
    recargado = true
    window.location.reload()
  }
  navigator.serviceWorker.addEventListener('controllerchange', recargar, { once: true })
  setTimeout(recargar, 3000)
}

// Hay versión nueva lista: al abrir la app se recarga sola; si ya estaba trabajando, se le avisa.
const alHaberVersionNueva = () => {
  const ahora = Date.now()
  const ultima = leerUltimaRecarga()
  const accion = accionAlActualizar({
    msDesdeCarga: performance.now(),
    msDesdeUltimaRecarga: ultima === null ? null : ahora - ultima,
  })
  if (accion === 'recargar') {
    guardarUltimaRecarga(ahora)
    recargarCuandoTomeElControl()
    return
  }
  Notify.create({
    type: 'info',
    message: 'Hay una versión nueva de Delgrow Flow.',
    caption: 'Recarga cuando termines lo que estás haciendo para usarla.',
    timeout: 0,
    group: 'version-nueva',
    actions: [
      { label: 'Recargar', color: 'white', handler: recargarCuandoTomeElControl },
      { label: 'Después', color: 'white' },
    ],
  })
}

// The ready(), registered(), cached(), updatefound() and updated()
// events passes a ServiceWorkerRegistration instance in their arguments.
// ServiceWorkerRegistration: https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerRegistration

register(import.meta.env.QUASAR_SERVICE_WORKER_FILE, {
  // The registrationOptions object will be passed as the second argument
  // to ServiceWorkerContainer.register()
  // https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerContainer/register#Parameter

  // registrationOptions: { scope: './' },

  ready(/* registration */) {
    // console.log('Service worker is active.')
  },

  registered(/* registration */) {
    // console.log('Service worker has been registered.')
  },

  cached(/* registration */) {
    // console.log('Content has been cached for offline use.')
  },

  updatefound(/* registration */) {
    // console.log('New content is downloading.')
  },

  updated() {
    alHaberVersionNueva()
  },

  offline() {
    // console.log('No internet connection found. App is running in offline mode.')
  },

  error(/* err */) {
    // console.error('Error during service worker registration:', err)
  },
})
