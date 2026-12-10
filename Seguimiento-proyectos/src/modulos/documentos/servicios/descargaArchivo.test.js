// 103: pedir un archivo del folio como Blob (para verlo dentro de la app, sin descargarlo).
import { test, describe, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { descargarArchivoCrudo, ErrorHTTP, ErrorRed } from './cliente.js'

const fetchOriginal = globalThis.fetch
afterEach(() => {
  globalThis.fetch = fetchOriginal
})

const respuesta = ({ ok = true, status = 200, tipo = 'application/pdf', cuerpo = 'pdf' } = {}) => ({
  ok,
  status,
  headers: { get: (n) => (n.toLowerCase() === 'content-type' ? tipo : null) },
  blob: async () => new Blob([cuerpo], { type: tipo }),
  json: async () => JSON.parse(cuerpo),
})

describe('descargarArchivoCrudo', () => {
  test('pide con la cookie de sesión y devuelve el Blob', async () => {
    let usado
    globalThis.fetch = async (url, opciones) => {
      usado = { url, opciones }
      return respuesta()
    }
    const blob = await descargarArchivoCrudo('/api/doc/documentos/1/archivos/2')
    assert.ok(blob instanceof Blob)
    assert.equal(blob.type, 'application/pdf')
    assert.equal(usado.url, '/api/doc/documentos/1/archivos/2')
    assert.equal(usado.opciones.credentials, 'include')
    assert.equal(usado.opciones.method ?? 'GET', 'GET')
  })

  test('un error del servidor se traduce a ErrorHTTP con su código', async () => {
    globalThis.fetch = async () =>
      respuesta({
        ok: false,
        status: 404,
        tipo: 'application/json',
        cuerpo: JSON.stringify({
          error: 'NO_ENCONTRADO',
          mensaje: 'El archivo no está disponible.',
        }),
      })
    await assert.rejects(
      () => descargarArchivoCrudo('/x'),
      (err) => err instanceof ErrorHTTP && err.status === 404,
    )
  })

  test('sin conexión lanza ErrorRed', async () => {
    globalThis.fetch = async () => {
      throw new TypeError('fallo de red')
    }
    await assert.rejects(() => descargarArchivoCrudo('/x'), ErrorRed)
  })
})
