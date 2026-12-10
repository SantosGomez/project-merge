// 103: separar los acuses de un folio de sus adjuntos para el detalle de Seguimiento.
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { separarAcuses, ETIQUETA_ACUSE } from './acusesVista.js'

const archivo = (nombre, tipoAcuse = null) => ({ id: nombre, nombre, tipoAcuse })

describe('separarAcuses', () => {
  test('aparta los acuses de los adjuntos y los ordena: recepción, interno, entrega al cliente', () => {
    const { acuses, adjuntos } = separarAcuses([
      archivo('acuse-entrega-F.pdf', 'entrega_cliente'),
      archivo('facturas.xml'),
      archivo('acuse-interno-F.pdf', 'interno'),
      archivo('acuse-F.pdf', 'recepcion'),
      archivo('estado.pdf'),
    ])
    assert.deepEqual(
      acuses.map((a) => a.nombre),
      ['acuse-F.pdf', 'acuse-interno-F.pdf', 'acuse-entrega-F.pdf'],
    )
    assert.deepEqual(
      adjuntos.map((a) => a.nombre),
      ['facturas.xml', 'estado.pdf'],
    )
  })

  test('cada acuse trae su etiqueta en español', () => {
    const { acuses } = separarAcuses([archivo('a.pdf', 'recepcion'), archivo('b.pdf', 'interno')])
    assert.equal(acuses[0].etiqueta, 'Acuse de recepción')
    assert.equal(acuses[1].etiqueta, 'Acuse interno de entrega al contador')
    assert.equal(ETIQUETA_ACUSE.entrega_cliente, 'Acuse de entrega al cliente')
  })

  test('sin archivos (o sin lista) devuelve listas vacías', () => {
    assert.deepEqual(separarAcuses([]), { acuses: [], adjuntos: [] })
    assert.deepEqual(separarAcuses(undefined), { acuses: [], adjuntos: [] })
  })

  test('un tipo desconocido se queda entre los adjuntos', () => {
    const { acuses, adjuntos } = separarAcuses([archivo('x.pdf', 'otro')])
    assert.equal(acuses.length, 0)
    assert.equal(adjuntos.length, 1)
  })
})
