// Rebanada 190: qué documentos están fuera de plazo y qué tipo de documento se entrega.
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

import { textoAtraso, vencidosPrimero } from '../composables/resumenDireccionamiento.js'

const PAGINA = fs.readFileSync(
  fileURLToPath(new URL('./DireccionamientoPage.vue', import.meta.url)),
  'utf8',
)
const HOY = new Date(2026, 11, 29, 9, 0)

describe('Direccionamiento: atraso a la vista (190)', () => {
  test('dice cuántos días lleva vencido; el de hoy sigue en plazo', () => {
    assert.equal(textoAtraso('2026-12-28T23:59:59', HOY), 'Venció hace 1 día')
    assert.equal(textoAtraso('2026-11-29T00:00:00', HOY), 'Venció hace 30 días')
    assert.equal(textoAtraso('2026-12-29T00:00:00', HOY), '')
    assert.equal(textoAtraso('2027-01-02T00:00:00', HOY), '')
    assert.equal(textoAtraso(null, HOY), '')
  })

  test('pone primero los vencidos, del más atrasado al menos, y no mueve los demás', () => {
    const filas = [
      { id: 1, fechaLimite: null },
      { id: 2, fechaLimite: '2026-12-28T00:00:00' },
      { id: 3, fechaLimite: '2027-01-05T00:00:00' },
      { id: 4, fechaLimite: '2026-12-01T00:00:00' },
      { id: 5, fechaLimite: '2026-12-29T00:00:00' },
    ]
    const copia = structuredClone(filas)
    assert.deepEqual(
      vencidosPrimero(filas, HOY).map((f) => f.id),
      [4, 2, 1, 3, 5],
    )
    assert.deepEqual(filas, copia)
  })

  test('el atraso va en la celda del cliente, visible en todos los anchos', () => {
    const inicio = PAGINA.indexOf('#body-cell-cliente')
    const celda = PAGINA.slice(inicio, PAGINA.indexOf('</q-td>', inicio))
    assert.match(celda, /atrasoDe\(props\.row\)/)
    assert.match(celda, /name="warning"/)
  })

  test('el diálogo de entrega lee el tipo con el nombre que manda el servidor', () => {
    assert.doesNotMatch(PAGINA, /\.tipoDocumento\b/)
  })
})
