// Rebanada 190: buscador por cliente, un solo filtro de plazo y filtros plegados en celular.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'fs'
import { fileURLToPath } from 'url'

import { FILTROS_INICIALES, contarFiltros, filtrarCasos } from '../src/utils/filtrosCasos.js'

const filtros = readFileSync(
  fileURLToPath(new URL('../src/components/FiltrosCasos.vue', import.meta.url)),
  'utf8',
)
const caso = (id, cliente) => ({
  id,
  cliente,
  estado: 'pendiente',
  prioridad: 'baja',
  fecha_vencimiento: `2026-12-0${id}`,
})

describe('buscar un caso por cliente (190)', () => {
  const casos = [caso(1, 'Panadería Ñandú SA'), caso(2, 'Constructora del Norte'), caso(3, null)]
  const buscar = (texto) =>
    filtrarCasos(casos, { ...FILTROS_INICIALES, texto }, '2026-12-01').map((c) => c.id)

  it('no distingue acentos, mayúsculas ni espacios en los extremos', () => {
    assert.deepEqual(buscar(' PANADERIA '), [1])
    assert.deepEqual(buscar('del norte'), [2])
    assert.deepEqual(buscar('no existe'), [])
  })

  it('sin texto salen todos', () => {
    assert.deepEqual(buscar(''), [1, 2, 3])
    assert.equal(FILTROS_INICIALES.texto, '')
  })
})

describe('filtros puestos que dice el botón «Filtros» (190)', () => {
  it('cuenta los filtros sin la búsqueda, que siempre está a la vista', () => {
    assert.equal(contarFiltros(FILTROS_INICIALES), 0)
    assert.equal(contarFiltros({ ...FILTROS_INICIALES, texto: 'norte' }), 0)
    assert.equal(
      contarFiltros({ ...FILTROS_INICIALES, estado: 'todos', soloAlta: true, texto: 'x' }),
      2,
    )
  })
})

describe('barra de filtros (190)', () => {
  it('el plazo se elige en un solo grupo: vencidos y próximos no se encienden juntos', () => {
    assert.doesNotMatch(filtros, /cambiar\(\{ soloVencidos: valor \}\)/)
    assert.doesNotMatch(filtros, /cambiar\(\{ soloProximos: valor \}\)/)
    assert.match(
      filtros,
      /cambiar\(\{\s*soloVencidos: valor === 'vencidos',\s*soloProximos: valor === 'proximos',?\s*\}\)/,
    )
  })

  it('en celular los filtros se pliegan tras un botón que dice si están abiertos', () => {
    assert.match(filtros, /:aria-expanded="abiertos \? 'true' : 'false'"/)
    assert.match(filtros, /aria-controls="filtros-casos-panel"/)
    assert.match(filtros, /id="filtros-casos-panel"/)
  })
})
