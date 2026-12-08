import { test, describe } from 'node:test'
import assert from 'node:assert/strict'

import { filtrarTiposDocumento } from './tiposDocumentoVista.js'

const TIPOS = [
  {
    id: 1,
    nombre: 'Estado de cuenta bancario',
    descripcion: 'Por banco y cuenta (pesos o dólares)',
  },
  { id: 2, nombre: 'Nómina, IMSS e Infonavit', descripcion: 'SIPARE, ISRTPS y tarjeta patronal' },
  { id: 3, nombre: 'Otro', descripcion: null },
]

describe('filtrarTiposDocumento', () => {
  test('sin término devuelve todos', () => {
    assert.equal(filtrarTiposDocumento(TIPOS, '').length, 3)
    assert.equal(filtrarTiposDocumento(TIPOS, '   ').length, 3)
    assert.equal(filtrarTiposDocumento(TIPOS, null).length, 3)
  })

  test('busca en el nombre sin importar mayúsculas ni acentos', () => {
    assert.deepEqual(
      filtrarTiposDocumento(TIPOS, 'NOMINA').map((t) => t.id),
      [2],
    )
  })

  test('busca también en la descripción', () => {
    assert.deepEqual(
      filtrarTiposDocumento(TIPOS, 'sipare').map((t) => t.id),
      [2],
    )
    assert.deepEqual(
      filtrarTiposDocumento(TIPOS, 'dolares').map((t) => t.id),
      [1],
    )
  })

  test('un tipo sin descripción no rompe la búsqueda', () => {
    assert.deepEqual(
      filtrarTiposDocumento(TIPOS, 'otro').map((t) => t.id),
      [3],
    )
  })

  test('sin coincidencias devuelve una lista vacía', () => {
    assert.deepEqual(filtrarTiposDocumento(TIPOS, 'zzz'), [])
  })
})
