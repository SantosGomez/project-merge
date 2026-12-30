import test from 'node:test'
import assert from 'node:assert/strict'
import { MAX_ESPERAS, conEspera } from '../src/modulos/sat/logica/reintentarPorLimite.js'

// Rebanada 195: el servidor acepta 60 escrituras por minuto y «Elegir carpeta» puede necesitar más.
const LIMITE = { estado: 'demasiados_intentos', mensaje: 'Demasiadas escrituras' }

const correr = async (respuestas) => {
  const pendientes = [...respuestas]
  const eventos = []
  let intentos = 0
  const accion = async () => {
    intentos += 1
    const r = pendientes.shift()
    if (r?.estado) throw r
    return r
  }
  const opciones = {
    dormir: async (ms) => eventos.push(ms),
    alEsperar: () => eventos.push('aviso'),
  }
  const resultado = await conEspera(accion, opciones).catch((error) => ({ error }))
  return { resultado, intentos, eventos }
}

test('al llegar al límite avisa, espera más de un minuto y repite la misma petición', async () => {
  const r = await correr([LIMITE, 'listo'])
  assert.deepEqual(r, { resultado: 'listo', intentos: 2, eventos: ['aviso', 61000] })
})

test('no espera si no hace falta ni ante otros errores', async () => {
  assert.deepEqual(await correr(['listo']), { resultado: 'listo', intentos: 1, eventos: [] })
  const otro = { estado: 'servidor' }
  assert.deepEqual(await correr([otro]), { resultado: { error: otro }, intentos: 1, eventos: [] })
})

test('si el límite no cede, se rinde con el error del servidor', async () => {
  const r = await correr(Array(20).fill(LIMITE))
  assert.equal(r.resultado.error, LIMITE)
  assert.equal(r.intentos, MAX_ESPERAS + 1)
})
