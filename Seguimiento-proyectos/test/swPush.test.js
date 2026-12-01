// Service worker de los avisos push (rebanada 44). La lógica vive en `src-pwa/sw/avisosPush.js`
// con las ventanas y la API de notificaciones inyectadas, así que se prueba sin navegador.
// El archivo del service worker y la configuración de Quasar se revisan como texto.

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'fs'
import { fileURLToPath } from 'url'

import {
  atenderClic,
  atenderPush,
  leerAviso,
  rutaSegura,
  urlDeDestino,
} from '../src-pwa/sw/avisosPush.js'

const leer = (relativa) => readFileSync(fileURLToPath(new URL(relativa, import.meta.url)), 'utf8')
const ALCANCE = 'https://app.example/'

const eventoConDatos = (datos) => ({
  data: { json: () => datos, text: () => JSON.stringify(datos) },
})

describe('leerAviso', () => {
  it('toma título, cuerpo y url del mensaje push', () => {
    assert.deepEqual(
      leerAviso(eventoConDatos({ titulo: 'T', cuerpo: 'C', url: '/juntas?juntaId=4' })),
      {
        titulo: 'T',
        cuerpo: 'C',
        url: '/juntas?juntaId=4',
      },
    )
  })

  it('con datos incompletos o sin cuerpo usa el título de la app y la pantalla principal', () => {
    assert.deepEqual(leerAviso(eventoConDatos({ cuerpo: 'Hola' })), {
      titulo: 'Seguimiento de Proyectos',
      cuerpo: 'Hola',
      url: '/',
    })
    assert.deepEqual(leerAviso({ data: null }), {
      titulo: 'Seguimiento de Proyectos',
      cuerpo: '',
      url: '/',
    })
  })

  it('si el mensaje no es JSON lo muestra como texto', () => {
    const evento = {
      data: {
        json: () => {
          throw new SyntaxError('no es json')
        },
        text: () => 'Texto suelto',
      },
    }
    assert.equal(leerAviso(evento).cuerpo, 'Texto suelto')
  })
})

describe('rutaSegura y urlDeDestino', () => {
  it('solo acepta rutas internas que empiezan con una sola barra', () => {
    assert.equal(rutaSegura('/contador/casos?casoId=7'), '/contador/casos?casoId=7')
    for (const mala of [
      '//otro.example',
      'https://otro.example/',
      'javascript:alert(1)',
      '',
      null,
      5,
    ]) {
      assert.equal(rutaSegura(mala), '/', String(mala))
    }
  })

  it('arma la dirección con la ruta del router en modo hash, bajo el alcance del service worker', () => {
    assert.equal(
      urlDeDestino(ALCANCE, '/contador/casos?casoId=7'),
      'https://app.example/#/contador/casos?casoId=7',
    )
    assert.equal(
      urlDeDestino('https://app.example/app/', '/juntas'),
      'https://app.example/app/#/juntas',
    )
    assert.equal(urlDeDestino(ALCANCE, '//otro.example'), 'https://app.example/#/')
  })
})

describe('atenderPush', () => {
  const crear = (ventanas) => {
    const mostradas = []
    return {
      mostradas,
      parametros: {
        aviso: {
          titulo: 'Seguimiento de Proyectos',
          cuerpo: 'Ana te escribió',
          url: '/auditorias/5?chat=1',
        },
        ventanas,
        alcance: ALCANCE,
        mostrar: async (titulo, opciones) => mostradas.push({ titulo, opciones }),
      },
    }
  }

  it('sin ventana de la app a la vista muestra la notificación con el texto y el destino', async () => {
    const { mostradas, parametros } = crear([{ visibilityState: 'hidden' }])

    assert.equal(await atenderPush(parametros), true)

    assert.equal(mostradas.length, 1)
    assert.equal(mostradas[0].titulo, 'Seguimiento de Proyectos')
    assert.equal(mostradas[0].opciones.body, 'Ana te escribió')
    assert.deepEqual(mostradas[0].opciones.data, { url: '/auditorias/5?chat=1' })
    assert.equal(mostradas[0].opciones.icon, 'https://app.example/icons/icon-192x192.png')
    assert.equal(mostradas[0].opciones.lang, 'es')
  })

  it('con la app abierta y a la vista no duplica el aviso', async () => {
    const { mostradas, parametros } = crear([
      { visibilityState: 'hidden' },
      { visibilityState: 'visible' },
    ])

    assert.equal(await atenderPush(parametros), false)
    assert.equal(mostradas.length, 0)
  })

  it('sin ventanas abiertas también muestra la notificación', async () => {
    const { mostradas, parametros } = crear([])

    assert.equal(await atenderPush(parametros), true)
    assert.equal(mostradas.length, 1)
  })
})

describe('atenderClic', () => {
  const ventana = (url) => {
    const acciones = []
    return {
      url,
      acciones,
      focus: async () => acciones.push('focus'),
      navigate: async (destino) => acciones.push(`navigate ${destino}`),
    }
  }

  it('enfoca la ventana de la app que ya está abierta y la lleva al aviso', async () => {
    const abierta = ventana('https://app.example/#/mis-casos')
    const abiertas = []

    await atenderClic({
      url: '/contador/casos?casoId=7',
      ventanas: [ventana('https://otro.example/'), abierta],
      alcance: ALCANCE,
      abrir: async (destino) => abiertas.push(destino),
    })

    assert.deepEqual(abierta.acciones, [
      'focus',
      'navigate https://app.example/#/contador/casos?casoId=7',
    ])
    assert.deepEqual(abiertas, [])
  })

  it('sin ventana de la app abre una nueva en la dirección del aviso', async () => {
    const abiertas = []

    await atenderClic({
      url: '/juntas?juntaId=4',
      ventanas: [ventana('https://otro.example/')],
      alcance: ALCANCE,
      abrir: async (destino) => abiertas.push(destino),
    })

    assert.deepEqual(abiertas, ['https://app.example/#/juntas?juntaId=4'])
  })

  it('una url peligrosa no sale de la app', async () => {
    const abiertas = []

    await atenderClic({
      url: '//otro.example/robo',
      ventanas: [],
      alcance: ALCANCE,
      abrir: async (destino) => abiertas.push(destino),
    })

    assert.deepEqual(abiertas, ['https://app.example/#/'])
  })
})

describe('service worker y configuración', () => {
  const sw = leer('../src-pwa/sw/custom-sw.js')
  const config = leer('../quasar.config.js')

  it('Quasar usa InjectManifest para que el service worker propio reciba los push', () => {
    assert.match(config, /workboxMode:\s*'InjectManifest'/)
    assert.match(config, /extendPWAInjectManifestOptions\s*\(cfg\)/)
  })

  it('el service worker escucha push y notificationclick y conserva la caché de la app', () => {
    assert.match(sw, /addEventListener\('push'/)
    assert.match(sw, /addEventListener\('notificationclick'/)
    assert.match(sw, /precacheAndRoute\(self\.__WB_MANIFEST\)/)
    assert.match(sw, /clients\.matchAll\(/)
  })

  it('el service worker no intercepta la API (/api) al navegar', () => {
    assert.match(sw, /denylist:\s*\[[\s\S]*?\/\^\\\/api\\\//)
  })
})
