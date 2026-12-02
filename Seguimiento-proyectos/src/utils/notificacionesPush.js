// Avisos push («Web Push») en este equipo: llegan a la barra de notificaciones aunque la app esté
// cerrada. Sin Vue: el navegador, la ventana, la API Notification y el servicio se pueden inyectar
// para probarlo sin navegador.
//
// - Necesita HTTPS (o localhost), service worker registrado y, en iPhone, la app instalada en la
//   pantalla de inicio (iOS 16.4 o posterior).
// - `activar()` nunca lanza: devuelve un texto con lo ocurrido para que la pantalla lo explique y,
//   si no hay push, siga con la notificación de la pestaña (`notificacionesNavegador.js`).

import * as servicioPorDefecto from '../services/pushService.js'

/** Cuánto se espera a que el service worker recién registrado quede activo. */
const ESPERA_REGISTRO_MS = 5000

/** Clave pública VAPID (base64 de URL) → bytes, el formato que pide `pushManager.subscribe`. */
const claveABytes = (clave) => {
  const relleno = '='.repeat((4 - (clave.length % 4)) % 4)
  const base64 = (clave + relleno).replace(/-/g, '+').replace(/_/g, '/')
  const texto = globalThis.atob(base64)
  return Uint8Array.from(texto, (caracter) => caracter.charCodeAt(0))
}

/**
 * Crea el notificador push con dependencias inyectables.
 * @param {Object} [opciones]
 * @param {Object} [opciones.servicio] - `{ obtenerClave, suscribir, desuscribir }` de `pushService.js`.
 * @param {Object} [opciones.navegador] - `navigator`.
 * @param {Object} [opciones.ventana] - `window`.
 * @param {Function} [opciones.Notificacion] - API `Notification`.
 * @returns {{ soportado: boolean, esIphoneSinInstalar: Function, estaActivo: Function, activar: Function, asegurarSuscripcion: Function, desactivar: Function }}
 */
export const crearNotificadorPush = (opciones = {}) => {
  const servicio = opciones.servicio ?? servicioPorDefecto
  const navegador = 'navegador' in opciones ? opciones.navegador : globalThis.navigator
  const ventana = 'ventana' in opciones ? opciones.ventana : globalThis.window
  const Notificacion =
    'Notificacion' in opciones
      ? opciones.Notificacion
      : typeof globalThis.Notification === 'function'
        ? globalThis.Notification
        : undefined
  const esperaRegistroMs = opciones.esperaRegistroMs ?? ESPERA_REGISTRO_MS
  const programar = opciones.programar ?? ((funcion, ms) => globalThis.setTimeout(funcion, ms))
  const cancelar = opciones.cancelar ?? ((pendiente) => globalThis.clearTimeout(pendiente))

  const soportado =
    Boolean(navegador?.serviceWorker) &&
    Boolean(ventana?.PushManager) &&
    typeof Notificacion === 'function' &&
    ventana?.isSecureContext !== false

  /** iPhone o iPad con la página abierta en Safari: ahí solo funciona con la app en la pantalla de inicio. */
  const esIphoneSinInstalar = () => {
    const agente = String(navegador?.userAgent ?? '')
    const esApple =
      /iPhone|iPad|iPod/.test(agente) ||
      (navegador?.platform === 'MacIntel' && Number(navegador?.maxTouchPoints) > 1)
    if (!esApple) return false
    const instalada =
      navegador?.standalone === true ||
      ventana?.matchMedia?.('(display-mode: standalone)')?.matches === true
    return !instalada
  }

  /** Registro del service worker; espera (con límite) a que esté activo. Null si no hay ninguno. */
  const obtenerRegistro = async () => {
    const registro = await navegador.serviceWorker.getRegistration()
    if (!registro) return null
    if (registro.active) return registro
    let pendiente
    const limite = new Promise((resolver) => {
      pendiente = programar(() => resolver(null), esperaRegistroMs)
    })
    try {
      return await Promise.race([navegador.serviceWorker.ready, limite])
    } finally {
      cancelar(pendiente)
    }
  }

  /** Suscripción push de este equipo, o null. */
  const suscripcionActual = async () => {
    if (!soportado) return null
    const registro = await navegador.serviceWorker.getRegistration()
    return (await registro?.pushManager?.getSubscription()) ?? null
  }

  /** Hay permiso concedido y una suscripción push en este equipo. */
  const estaActivo = async () => {
    try {
      if (!soportado || Notificacion.permission !== 'granted') return false
      return (await suscripcionActual()) !== null
    } catch {
      return false
    }
  }

  /**
   * Pide el permiso si hace falta, suscribe este equipo y manda la suscripción al backend.
   * @returns {Promise<'suscrito'|'sin-soporte'|'denied'|'default'|'sin-llaves'|'error'>}
   */
  const activar = async () => {
    if (!soportado) return 'sin-soporte'
    try {
      if (Notificacion.permission === 'denied') return 'denied'
      if (Notificacion.permission !== 'granted') {
        const permiso = await Notificacion.requestPermission()
        if (permiso !== 'granted') return permiso
      }

      return await suscribirEquipo()
    } catch {
      return 'error'
    }
  }

  /**
   * Suscribe este equipo (si falta) y registra la suscripción en el backend. Si el backend no la guarda,
   * quita la del navegador para no quedar «suscrito» en el equipo y sin fila en el servidor.
   * @returns {Promise<'suscrito'|'sin-soporte'|'sin-llaves'>} lanza si el backend no responde.
   */
  const suscribirEquipo = async () => {
    const registro = await obtenerRegistro()
    if (!registro) return 'sin-soporte'

    let clave
    try {
      clave = await servicio.obtenerClave()
    } catch {
      return 'sin-llaves'
    }

    const previa = await registro.pushManager.getSubscription()
    const suscripcion =
      previa ??
      (await registro.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: claveABytes(clave),
      }))
    try {
      await servicio.suscribir(suscripcion.toJSON())
    } catch (fallo) {
      if (!previa) await suscripcion.unsubscribe().catch(() => {})
      throw fallo
    }
    return 'suscrito'
  }

  /**
   * Renueva la suscripción de este equipo sin pedir permiso: solo si el permiso ya está concedido.
   * Sirve al abrir la app, porque cerrar sesión borra la suscripción del servidor. Nunca lanza.
   * @returns {Promise<boolean>} true si el equipo quedó registrado en el backend.
   */
  const asegurarSuscripcion = async () => {
    try {
      if (!soportado || Notificacion.permission !== 'granted') return false
      return (await suscribirEquipo()) === 'suscrito'
    } catch {
      return false
    }
  }

  /**
   * Quita la suscripción de este equipo (backend y navegador). Nunca lanza: se usa al cerrar sesión.
   * @returns {Promise<boolean>} true si había una suscripción que quitar.
   */
  const desactivar = async () => {
    try {
      const suscripcion = await suscripcionActual()
      if (!suscripcion) return false
      try {
        await servicio.desuscribir(suscripcion.endpoint)
      } catch {
        // Si el backend no responde, igual se quita en el navegador: el servicio push la dará de baja al fallar.
      }
      await suscripcion.unsubscribe()
      return true
    } catch {
      return false
    }
  }

  return { soportado, esIphoneSinInstalar, estaActivo, activar, asegurarSuscripcion, desactivar }
}
