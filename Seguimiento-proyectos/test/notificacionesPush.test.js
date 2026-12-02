// Avisos push en este equipo (rebanada 44): la lógica vive en `utils/notificacionesPush.js` con el
// navegador, la ventana, la API Notification y el servicio inyectados, así que se prueba sin navegador.

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'fs'
import { fileURLToPath } from 'url'

import { crearNotificadorPush } from '../src/utils/notificacionesPush.js'

const leer = (relativa) => readFileSync(fileURLToPath(new URL(relativa, import.meta.url)), 'utf8')

const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/abc'
const SUSCRIPCION = { endpoint: ENDPOINT, keys: { p256dh: 'p', auth: 'a' } }

/** Entorno falso con soporte completo; cada parámetro permite romper una pieza. */
const crearEntorno = ({
  permiso = 'granted',
  respuestaPermiso,
  suscripcionPrevia = false,
  conRegistro = true,
  registroActivo = true,
  errorClave,
  errorServidor,
  errorSubscribe,
  conServiceWorker = true,
  conPushManager = true,
  contextoSeguro = true,
  userAgent = 'Mozilla/5.0 (Linux; Android 14) Chrome/130',
  standalone = false,
  clave = 'AQID',
} = {}) => {
  const registro_ = { subscribe: [], unsubscribe: 0, servidor: [], permisos: 0 }
  const suscripcion = {
    endpoint: ENDPOINT,
    toJSON: () => SUSCRIPCION,
    unsubscribe: async () => {
      registro_.unsubscribe += 1
      return true
    },
  }
  let actual = suscripcionPrevia ? suscripcion : null

  const registro = {
    active: registroActivo ? {} : null,
    pushManager: {
      getSubscription: async () => actual,
      subscribe: async (opciones) => {
        registro_.subscribe.push(opciones)
        if (errorSubscribe) throw errorSubscribe
        actual = suscripcion
        return suscripcion
      },
    },
  }

  class NotificacionFalsa {
    static permission = permiso
    static async requestPermission() {
      registro_.permisos += 1
      NotificacionFalsa.permission = respuestaPermiso ?? permiso
      return NotificacionFalsa.permission
    }
  }

  const servicio = {
    obtenerClave: async () => {
      if (errorClave) throw errorClave
      return clave
    },
    suscribir: async (datos) => {
      registro_.servidor.push({ accion: 'suscribir', datos })
      if (errorServidor) throw errorServidor
    },
    desuscribir: async (endpoint) => {
      registro_.servidor.push({ accion: 'desuscribir', endpoint })
      if (errorServidor) throw errorServidor
    },
  }

  const navegador = {
    userAgent,
    platform: 'Linux armv81',
    maxTouchPoints: 5,
    standalone,
    ...(conServiceWorker
      ? {
          serviceWorker: {
            getRegistration: async () => (conRegistro ? registro : undefined),
            ready: Promise.resolve(registro),
          },
        }
      : {}),
  }
  const ventana = {
    ...(conPushManager ? { PushManager: function PushManager() {} } : {}),
    isSecureContext: contextoSeguro,
    matchMedia: (consulta) => ({ matches: standalone && consulta.includes('standalone') }),
  }

  const crear = (extra = {}) =>
    crearNotificadorPush({
      servicio,
      navegador,
      ventana,
      Notificacion: NotificacionFalsa,
      ...extra,
    })

  return { registro: registro_, crear, Notificacion: NotificacionFalsa, navegador, ventana }
}

describe('soporte', () => {
  it('hay soporte con service worker, PushManager, Notification y contexto seguro', () => {
    assert.equal(crearEntorno().crear().soportado, true)
  })

  it('sin alguna de las piezas no hay soporte (la campana sigue con la notificación de siempre)', () => {
    assert.equal(crearEntorno({ conServiceWorker: false }).crear().soportado, false)
    assert.equal(crearEntorno({ conPushManager: false }).crear().soportado, false)
    assert.equal(crearEntorno({ contextoSeguro: false }).crear().soportado, false)
    assert.equal(crearEntorno().crear({ Notificacion: undefined }).soportado, false)
  })
})

describe('activar', () => {
  it('sin soporte no hace nada y lo dice', async () => {
    const entorno = crearEntorno({ conPushManager: false })
    assert.equal(await entorno.crear().activar(), 'sin-soporte')
    assert.deepEqual(entorno.registro.servidor, [])
    assert.deepEqual(entorno.registro.subscribe, [])
  })

  it('con el permiso bloqueado no se suscribe', async () => {
    const entorno = crearEntorno({ permiso: 'denied' })
    assert.equal(await entorno.crear().activar(), 'denied')
    assert.deepEqual(entorno.registro.subscribe, [])
  })

  it('pide el permiso si aún no se ha decidido y se detiene si no lo conceden', async () => {
    const entorno = crearEntorno({ permiso: 'default', respuestaPermiso: 'default' })
    assert.equal(await entorno.crear().activar(), 'default')
    assert.equal(entorno.registro.permisos, 1)
    assert.deepEqual(entorno.registro.subscribe, [])
  })

  it('con el permiso concedido se suscribe con la clave del servidor y manda la suscripción al backend', async () => {
    const entorno = crearEntorno({ permiso: 'default', respuestaPermiso: 'granted' })

    assert.equal(await entorno.crear().activar(), 'suscrito')

    assert.equal(entorno.registro.subscribe.length, 1)
    const [opciones] = entorno.registro.subscribe
    assert.equal(opciones.userVisibleOnly, true)
    assert.ok(opciones.applicationServerKey instanceof Uint8Array)
    assert.deepEqual(
      [...opciones.applicationServerKey],
      [1, 2, 3],
      'la clave base64 de URL se decodifica',
    )
    assert.deepEqual(entorno.registro.servidor, [{ accion: 'suscribir', datos: SUSCRIPCION }])
  })

  it('si el equipo ya estaba suscrito reutiliza la suscripción y solo la confirma al backend', async () => {
    const entorno = crearEntorno({ suscripcionPrevia: true })

    assert.equal(await entorno.crear().activar(), 'suscrito')

    assert.deepEqual(entorno.registro.subscribe, [])
    assert.deepEqual(entorno.registro.servidor, [{ accion: 'suscribir', datos: SUSCRIPCION }])
  })

  it('sin service worker registrado (modo desarrollo) responde sin-soporte sin esperar', async () => {
    const entorno = crearEntorno({ conRegistro: false })
    assert.equal(await entorno.crear().activar(), 'sin-soporte')
    assert.deepEqual(entorno.registro.servidor, [])
  })

  it('si el service worker aún no está activo espera a que lo esté, con un límite', async () => {
    const lento = crearEntorno({ registroActivo: false })
    assert.equal(await lento.crear().activar(), 'suscrito', 'ready resuelve y se suscribe')

    const atascado = crearEntorno({ registroActivo: false })
    atascado.navegador.serviceWorker.ready = new Promise(() => {})
    const notificador = atascado.crear({ programar: (funcion) => funcion(), cancelar: () => {} })
    assert.equal(await notificador.activar(), 'sin-soporte')
  })

  it('si el servidor no tiene llaves VAPID no se suscribe y queda la notificación de siempre', async () => {
    const entorno = crearEntorno({ errorClave: { estado: 'servidor' } })
    assert.equal(await entorno.crear().activar(), 'sin-llaves')
    assert.deepEqual(entorno.registro.subscribe, [])
  })

  it('si el navegador no puede suscribirse responde error sin lanzar', async () => {
    const entorno = crearEntorno({ errorSubscribe: new Error('AbortError') })
    assert.equal(await entorno.crear().activar(), 'error')
    assert.deepEqual(entorno.registro.servidor, [])
  })

  it('si el backend no guarda la suscripción responde error sin lanzar', async () => {
    const entorno = crearEntorno({ errorServidor: { estado: 'servidor' } })
    assert.equal(await entorno.crear().activar(), 'error')
  })
})

describe('estaActivo', () => {
  it('es verdadero con permiso concedido y una suscripción en este equipo', async () => {
    assert.equal(await crearEntorno({ suscripcionPrevia: true }).crear().estaActivo(), true)
  })

  it('es falso sin suscripción, sin permiso o sin soporte', async () => {
    assert.equal(await crearEntorno().crear().estaActivo(), false)
    assert.equal(
      await crearEntorno({ suscripcionPrevia: true, permiso: 'denied' }).crear().estaActivo(),
      false,
    )
    assert.equal(await crearEntorno({ conPushManager: false }).crear().estaActivo(), false)
    assert.equal(await crearEntorno({ conRegistro: false }).crear().estaActivo(), false)
  })
})

describe('asegurarSuscripcion', () => {
  it('con permiso y sin suscripción suscribe el equipo y lo registra en el backend, sin pedir permiso', async () => {
    const entorno = crearEntorno()
    assert.equal(await entorno.crear().asegurarSuscripcion(), true)
    assert.equal(entorno.registro.permisos, 0)
    assert.equal(entorno.registro.subscribe.length, 1)
    assert.deepEqual(entorno.registro.servidor, [{ accion: 'suscribir', datos: SUSCRIPCION }])
  })

  it('con una suscripción previa la vuelve a registrar en el backend (pudo borrarse al cerrar sesión)', async () => {
    const entorno = crearEntorno({ suscripcionPrevia: true })
    assert.equal(await entorno.crear().asegurarSuscripcion(), true)
    assert.equal(entorno.registro.subscribe.length, 0)
    assert.equal(entorno.registro.servidor.length, 1)
  })

  it('sin permiso concedido no pide permiso ni suscribe', async () => {
    const entorno = crearEntorno({ permiso: 'default' })
    assert.equal(await entorno.crear().asegurarSuscripcion(), false)
    assert.equal(entorno.registro.permisos, 0)
    assert.equal(entorno.registro.subscribe.length, 0)
  })

  it('si el backend no la guarda responde falso, sin lanzar (la pestaña sigue avisando por su cuenta)', async () => {
    const entorno = crearEntorno({ errorServidor: { estado: 'servidor' } })
    assert.equal(await entorno.crear().asegurarSuscripcion(), false)
  })

  it('sin soporte responde falso', async () => {
    assert.equal(await crearEntorno({ conPushManager: false }).crear().asegurarSuscripcion(), false)
  })
})

describe('desactivar', () => {
  it('quita la suscripción en el backend y en el navegador', async () => {
    const entorno = crearEntorno({ suscripcionPrevia: true })

    assert.equal(await entorno.crear().desactivar(), true)

    assert.deepEqual(entorno.registro.servidor, [{ accion: 'desuscribir', endpoint: ENDPOINT }])
    assert.equal(entorno.registro.unsubscribe, 1)
  })

  it('aunque el backend falle, la suscripción del navegador se quita y no lanza', async () => {
    const entorno = crearEntorno({ suscripcionPrevia: true, errorServidor: { estado: 'red' } })

    assert.equal(await entorno.crear().desactivar(), true)

    assert.equal(entorno.registro.unsubscribe, 1)
  })

  it('sin suscripción, sin registro o sin soporte no hace nada ni lanza', async () => {
    for (const opciones of [{}, { conRegistro: false }, { conPushManager: false }]) {
      const entorno = crearEntorno(opciones)
      assert.equal(await entorno.crear().desactivar(), false)
      assert.deepEqual(entorno.registro.servidor, [])
    }
  })
})

describe('esIphoneSinInstalar', () => {
  const IPHONE =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1'

  it('es verdadero en iPhone o iPad con la página abierta en Safari', () => {
    assert.equal(crearEntorno({ userAgent: IPHONE }).crear().esIphoneSinInstalar(), true)
    assert.equal(
      crearEntorno({ userAgent: IPHONE.replace('iPhone', 'iPad') })
        .crear()
        .esIphoneSinInstalar(),
      true,
    )
  })

  it('es falso si la app ya está en la pantalla de inicio o en otros equipos', () => {
    assert.equal(
      crearEntorno({ userAgent: IPHONE, standalone: true }).crear().esIphoneSinInstalar(),
      false,
    )
    assert.equal(crearEntorno().crear().esIphoneSinInstalar(), false)
  })
})

describe('integración en la campana', () => {
  const campana = leer('../src/components/CampanaAvisos.vue')

  it('el mismo botón activa el push y la campana explica cómo hacerlo en iPhone', () => {
    assert.match(campana, /crearNotificadorPush/)
    assert.match(
      campana,
      /En iPhone, agrega la app a la pantalla de inicio \(Compartir → Agregar a pantalla de inicio\) y actívalos desde ahí\./,
    )
  })

  it('la campana renueva la suscripción al abrirse y solo da por activo el push si el backend la guardó', () => {
    assert.match(campana, /asegurarSuscripcion/)
    assert.doesNotMatch(campana, /pushActivo\.value = await notificadorPush\.estaActivo\(\)/)
  })

  it('el botón de activar vuelve a aparecer si la preferencia está activa pero el push no', () => {
    assert.match(campana, /notificadorPush\.soportado && !pushActivo\.value/)
  })
})
