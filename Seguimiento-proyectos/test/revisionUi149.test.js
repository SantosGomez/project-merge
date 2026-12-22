// Rebanada 149: los cinco hallazgos graves de la revisión de interfaz.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { agruparPersonas } from '../src/utils/semaforoCumplimiento.js'

const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), 'utf8')

describe('agruparPersonas: lo urgente primero', () => {
  const persona = (id, rol, vencidos, porVencer) => ({ id, rol, vencidos, porVencer })

  it('ordena cada grupo por vencidos y luego por los que vencen pronto; los empates conservan su orden', () => {
    const personas = [
      persona(1, 'contador', 0, 0),
      persona(2, 'contador', 0, 3),
      persona(3, 'contador', 2, 0),
      persona(4, 'contador', 0, 0),
      persona(5, 'contador', 10, 0),
      persona(6, 'auxiliar', 0, 0),
      persona(7, 'auxiliar', 1, 0),
    ]
    assert.deepEqual(
      agruparPersonas(personas).map((g) => g.personas.map((p) => p.id)),
      [
        [7, 6],
        [5, 3, 2, 1, 4],
      ],
    )
    assert.equal(personas[0].id, 1, 'no cambia la lista recibida')
  })

  it('un grupo sin vencidos va después del que sí tiene; si no, primero los auxiliares', () => {
    const nombres = (personas) => agruparPersonas(personas).map((g) => g.nombre)
    const auxiliar = persona(1, 'auxiliar', 0, 5)
    assert.deepEqual(nombres([auxiliar, persona(2, 'contador', 1, 0)]), [
      'Contadores',
      'Auxiliares',
    ])
    assert.deepEqual(nombres([auxiliar, persona(2, 'contador', 0, 0)]), [
      'Auxiliares',
      'Contadores',
    ])
    assert.deepEqual(nombres([persona(1, 'auxiliar', 1, 0), persona(2, 'contador', 9, 0)]), [
      'Auxiliares',
      'Contadores',
    ])
  })
})

describe('pantallas', () => {
  it('RH: «Aprobar» pide confirmación antes de resolver', () => {
    const pagina = leer('../src/modulos/rh/pages/AprobacionesPage.vue')
    assert.match(pagina, /@click="pedirAprobacion\(solicitud\)"/)
    assert.doesNotMatch(pagina, /@click="aprobar\(/)
    assert.match(
      pagina,
      /const pedirAprobacion[\s\S]*?No se puede deshacer[\s\S]*?onOk\(\(\) => aprobar\(solicitud\)\)/,
    )
  })

  it('Resumen: ya no hay clientes fuera de la lista (154) y solo enlaza a quien puede verlos todos', () => {
    const equipo = leer('../src/components/CumplimientosEquipo.vue')
    assert.doesNotMatch(equipo, /no aparecen en esta lista/)
    assert.match(equipo, /agruparPersonas\(personas\.value, sinAsignar\.value\)/)
    assert.match(equipo, /v-if="veTodos"[\s\S]*?name: 'cumplimientos'/)
    assert.match(leer('../src/pages/AdminDashboardPage.vue'), /:ve-todos="veCumplimientos"/)
  })

  it('Cumplimientos: las tarjetas reparten las obligaciones en rejilla', () => {
    const estilo = leer('../src/pages/CumplimientosPage.vue').match(
      /\.cumplimientos-page__lista-obligaciones \{[^}]*\}/,
    )[0]
    assert.match(estilo, /display: grid;\s+grid-template-columns: repeat\(auto-fill, minmax\(/)
  })

  it('Obligaciones: cada casilla tiene nombre accesible', () => {
    const dialogo = leer('../src/components/ObligacionesClienteDialog.vue')
    assert.match(dialogo.match(/<q-checkbox[\s\S]*?\/>/)[0], /:aria-label="obligacion\.nombre"/)
  })
})
