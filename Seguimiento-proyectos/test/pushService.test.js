// Servicio de avisos push (rebanada 44): clave pública, suscribir y desuscribir el equipo.
// Sin red: se inyecta una api falsa.

import test from 'node:test'
import assert from 'node:assert/strict'

import { crearPushService } from '../src/services/pushService.js'

const crearApiFalsa = ({ datos, error } = {}) => {
  const llamadas = []
  const responder = async (metodo, url, cuerpo, config) => {
    llamadas.push({ metodo, url, cuerpo, config })
    if (error) throw error
    return { data: datos }
  }
  return {
    llamadas,
    get: (url) => responder('GET', url),
    post: (url, cuerpo) => responder('POST', url, cuerpo),
    delete: (url, config) => responder('DELETE', url, undefined, config),
  }
}

test('obtenerClave lee GET /push/clave y devuelve la clave pública', async () => {
  const api = crearApiFalsa({ datos: { clave: 'BClavePublica' } })
  const servicio = crearPushService({ api })

  assert.equal(await servicio.obtenerClave(), 'BClavePublica')
  assert.deepEqual(
    api.llamadas.map(({ metodo, url }) => ({ metodo, url })),
    [{ metodo: 'GET', url: '/push/clave' }],
  )
})

test('obtenerClave rechaza con error de respuesta inesperada si no llega la clave', async () => {
  const servicio = crearPushService({ api: crearApiFalsa({ datos: {} }) })

  await assert.rejects(servicio.obtenerClave(), (error) => error.estado === 'respuesta_inesperada')
})

test('suscribir envía la suscripción del navegador a POST /push/suscripciones', async () => {
  const api = crearApiFalsa({ datos: { mensaje: 'ok' } })
  const servicio = crearPushService({ api })
  const suscripcion = { endpoint: 'https://fcm.googleapis.com/x', keys: { p256dh: 'p', auth: 'a' } }

  await servicio.suscribir(suscripcion)

  assert.equal(api.llamadas[0].metodo, 'POST')
  assert.equal(api.llamadas[0].url, '/push/suscripciones')
  assert.deepEqual(api.llamadas[0].cuerpo, suscripcion)
})

test('desuscribir envía el endpoint en el cuerpo de DELETE /push/suscripciones', async () => {
  const api = crearApiFalsa({ datos: { mensaje: 'ok' } })
  const servicio = crearPushService({ api })

  await servicio.desuscribir('https://fcm.googleapis.com/x')

  assert.equal(api.llamadas[0].metodo, 'DELETE')
  assert.equal(api.llamadas[0].url, '/push/suscripciones')
  assert.deepEqual(api.llamadas[0].config, { data: { endpoint: 'https://fcm.googleapis.com/x' } })
})

test('los errores de la api se propagan tal cual', async () => {
  const error = { estado: 'servidor', mensaje: 'falló' }
  const servicio = crearPushService({ api: crearApiFalsa({ error }) })

  await assert.rejects(servicio.suscribir({ endpoint: 'x', keys: {} }), (e) => e === error)
})
