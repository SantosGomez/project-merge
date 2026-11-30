// Pruebas del servicio de clientes elegibles (rebanada 63b-2): GET /clientes/elegibles.
// Sin red: se inyecta una api falsa que registra las llamadas.

import test from 'node:test'
import assert from 'node:assert/strict'

import { crearClienteElegibleService } from '../src/services/clienteElegibleService.js'

const crearApiFalsa = (respuesta) => {
  const llamadas = []
  return {
    llamadas,
    get: async (url, config) => {
      llamadas.push({ url, config })
      if (respuesta instanceof Error) throw respuesta
      return respuesta
    },
  }
}

test('buscarClientesElegibles hace GET /clientes/elegibles con q y limite y devuelve la lista', async () => {
  const api = crearApiFalsa({
    data: { clientes: [{ id: 3, clave: 'A01', nombre: 'Comercializadora Aurora' }] },
  })
  const servicio = crearClienteElegibleService({ api })

  const lista = await servicio.buscarClientesElegibles({ q: 'aur', limite: 30 })

  assert.deepEqual(lista, [{ id: 3, clave: 'A01', nombre: 'Comercializadora Aurora' }])
  assert.equal(api.llamadas.length, 1)
  assert.equal(api.llamadas[0].url, '/clientes/elegibles')
  assert.deepEqual(api.llamadas[0].config, { params: { q: 'aur', limite: 30 } })
})

test('sin argumentos busca sin texto con el límite por omisión', async () => {
  const api = crearApiFalsa({ data: { clientes: [] } })
  const servicio = crearClienteElegibleService({ api })

  assert.deepEqual(await servicio.buscarClientesElegibles(), [])
  assert.deepEqual(api.llamadas[0].config, { params: { q: '', limite: 50 } })
})

test('una respuesta sin lista de clientes lanza el error de tres partes', async () => {
  const servicio = crearClienteElegibleService({ api: crearApiFalsa({ data: {} }) })

  await assert.rejects(servicio.buscarClientesElegibles(), (error) => {
    assert.ok(error.mensaje.includes('Qué ocurrió:'))
    assert.ok(error.mensaje.includes('Sobre:'))
    assert.ok(error.mensaje.includes('Qué hacer:'))
    return true
  })
})

test('si la api falla, el error llega tal cual a quien llama', async () => {
  const fallo = new Error('sin red')
  const servicio = crearClienteElegibleService({ api: crearApiFalsa(fallo) })

  await assert.rejects(servicio.buscarClientesElegibles({ q: 'x' }), fallo)
})
