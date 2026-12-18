import test from 'node:test'
import assert from 'node:assert/strict'
import {
  opinionMostrada,
  tieneAlerta,
  ordenarPorUrgencia,
  ordenarOpinion,
} from '../src/modulos/sat/logica/urgenciaSat.js'

// Fila mínima como la que devuelve GET /sat/resumen.
const fila = (extra = {}) => ({
  rfc: 'ZZT000000AA0',
  nombre: 'Cliente',
  constancia: 'hoy',
  opinion: 'positivo',
  opinionResultado: 'positivo',
  efirmaDias: 200,
  ...extra,
})

test('la opinión mostrada es la de hoy o, si falta, el último resultado conocido', () => {
  assert.equal(opinionMostrada(fila({ opinion: 'negativo' })), 'negativo')
  assert.equal(
    opinionMostrada(fila({ opinion: 'pendiente', opinionResultado: 'negativo' })),
    'negativo',
  )
  assert.equal(opinionMostrada(fila({ opinion: 'pendiente', opinionResultado: null })), 'pendiente')
})

test('hay alerta con opinión negativa (aunque sea de otro día) o e.firma a 30 días o menos', () => {
  assert.equal(tieneAlerta(fila({ opinion: 'pendiente', opinionResultado: 'negativo' })), true)
  assert.equal(tieneAlerta(fila({ efirmaDias: 30 })), true)
  assert.equal(tieneAlerta(fila({ efirmaDias: -2 })), true)
  assert.equal(tieneAlerta(fila({ efirmaDias: 31 })), false)
  assert.equal(tieneAlerta(fila({ efirmaDias: null })), false)
})

test('orden por urgencia: e.firma vencida, negativo, e.firma por vencer, pendientes y el resto', () => {
  const filas = [
    fila({ nombre: 'E al día' }),
    fila({ nombre: 'D pendiente', constancia: 'pendiente' }),
    fila({ nombre: 'C por vencer', efirmaDias: 12 }),
    fila({ nombre: 'B negativo', opinion: 'pendiente', opinionResultado: 'negativo' }),
    fila({ nombre: 'A vencida', efirmaDias: -3 }),
  ]
  assert.deepEqual(
    ordenarPorUrgencia(filas).map((f) => f.nombre),
    ['A vencida', 'B negativo', 'C por vencer', 'D pendiente', 'E al día'],
  )
})

test('dentro del mismo grupo se ordena por nombre y no se modifica la lista original', () => {
  const filas = [fila({ nombre: 'Zeta' }), fila({ nombre: 'Álamo' }), fila({ nombre: 'beta' })]
  const copia = [...filas]
  assert.deepEqual(
    ordenarPorUrgencia(filas).map((f) => f.nombre),
    ['Álamo', 'beta', 'Zeta'],
  )
  assert.deepEqual(filas, copia)
})

test('una opinión de hoy pendiente sin resultado previo cuenta como pendiente', () => {
  const filas = [
    fila({ nombre: 'A al día' }),
    fila({ nombre: 'B sin opinión', opinion: 'pendiente', opinionResultado: null }),
  ]
  assert.deepEqual(
    ordenarPorUrgencia(filas).map((f) => f.nombre),
    ['B sin opinión', 'A al día'],
  )
})

test('al ordenar la columna de opinión: negativo, pendiente y positivo', () => {
  const negativo = fila({ opinion: 'negativo' })
  const pendiente = fila({ opinion: 'pendiente', opinionResultado: null })
  const positivo = fila()
  const lista = [positivo, pendiente, negativo].sort((a, b) => ordenarOpinion(a, b))
  assert.deepEqual(lista, [negativo, pendiente, positivo])
})
