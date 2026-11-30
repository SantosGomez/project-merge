// Pruebas del servicio del mapeo asistido (rebanada 63c): casos y auditorías sin cliente del catálogo y
// ligarlos uno por uno. Sin red: se inyecta una api falsa que registra las llamadas.

import test from 'node:test'
import assert from 'node:assert/strict'

import { crearMapeoClientesService } from '../src/services/mapeoClientesService.js'

const crearApiFalsa = (respuesta) => {
  const llamadas = []
  const responder = async (metodo, url, cuerpo) => {
    llamadas.push({ metodo, url, cuerpo })
    if (respuesta instanceof Error || respuesta.estado) throw respuesta
    return respuesta
  }
  return {
    llamadas,
    get: (url) => responder('get', url),
    put: (url, cuerpo) => responder('put', url, cuerpo),
  }
}

const sugerencia = { id: 3, clave: 'A01', nombre: 'Comercializadora Aurora' }

test('listarSinCliente de casos hace GET /casos/sin-cliente y devuelve los casos con sus sugerencias', async () => {
  const api = crearApiFalsa({
    data: { casos: [{ id: 9, cliente: 'aurora', sugerencias: [sugerencia] }] },
  })
  const servicio = crearMapeoClientesService({ api })

  const lista = await servicio.listarSinCliente('casos')

  assert.deepEqual(lista, [{ id: 9, cliente: 'aurora', sugerencias: [sugerencia] }])
  assert.deepEqual(api.llamadas, [{ metodo: 'get', url: '/casos/sin-cliente', cuerpo: undefined }])
})

test('listarSinCliente de auditorías hace GET /auditorias/sin-cliente', async () => {
  const api = crearApiFalsa({
    data: { auditorias: [{ id: 4, cliente: 'x', no_expediente: 'E-1', sugerencias: [] }] },
  })
  const servicio = crearMapeoClientesService({ api })

  const lista = await servicio.listarSinCliente('auditorias')

  assert.equal(lista.length, 1)
  assert.equal(api.llamadas[0].url, '/auditorias/sin-cliente')
})

test('ligar hace PUT /casos/:id/cliente y /auditorias/:id/cliente con cliente_id', async () => {
  const api = crearApiFalsa({ data: { mensaje: 'ok' } })
  const servicio = crearMapeoClientesService({ api })

  await servicio.ligar('casos', 9, 3)
  await servicio.ligar('auditorias', 4, 5)

  assert.deepEqual(api.llamadas, [
    { metodo: 'put', url: '/casos/9/cliente', cuerpo: { cliente_id: 3 } },
    { metodo: 'put', url: '/auditorias/4/cliente', cuerpo: { cliente_id: 5 } },
  ])
})

test('una respuesta sin la lista lanza el error de tres partes', async () => {
  const servicio = crearMapeoClientesService({ api: crearApiFalsa({ data: {} }) })

  await assert.rejects(servicio.listarSinCliente('casos'), (error) => {
    assert.ok(error.mensaje.includes('Qué ocurrió:'))
    assert.ok(error.mensaje.includes('Sobre:'))
    assert.ok(error.mensaje.includes('Qué hacer:'))
    return true
  })
})

test('un tipo desconocido o un cliente inválido se rechazan sin llamar a la api', async () => {
  const api = crearApiFalsa({ data: {} })
  const servicio = crearMapeoClientesService({ api })

  await assert.rejects(
    servicio.listarSinCliente('juntas'),
    (error) => error.estado === 'datos_invalidos',
  )
  await assert.rejects(
    servicio.ligar('casos', 9, null),
    (error) => error.estado === 'datos_invalidos',
  )
  await assert.rejects(
    servicio.ligar('juntas', 9, 3),
    (error) => error.estado === 'datos_invalidos',
  )
  assert.equal(api.llamadas.length, 0)
})

test('si la api falla, el error llega tal cual a quien llama', async () => {
  const fallo = { estado: 'servidor', mensaje: 'x', codigoHttp: 409 }
  const servicio = crearMapeoClientesService({ api: crearApiFalsa(fallo) })

  await assert.rejects(servicio.ligar('casos', 9, 3), (error) => error === fallo)
})
