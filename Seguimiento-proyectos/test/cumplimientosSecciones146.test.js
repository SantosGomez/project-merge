// Rebanada 146: secciones de «Cumplimientos», mes de trabajo y «Empresa dictaminada».
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { cambiosDeCliente, crearAjustesService } from '../src/services/ajustesService.js'
import { crearCarteraService } from '../src/services/carteraService.js'
import { agruparPorSeccion, mesDeTrabajo } from '../src/utils/semaforoCumplimiento.js'

const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), 'utf8')

describe('mesDeTrabajo', () => {
  it('es el mes anterior al de hoy, también el día 31 y en enero', () => {
    assert.equal(mesDeTrabajo(new Date(2026, 11, 22)), '2026-11')
    assert.equal(mesDeTrabajo(new Date(2026, 11, 31)), '2026-11')
    assert.equal(mesDeTrabajo(new Date(2027, 0, 1)), '2026-12')
  })
})

describe('agruparPorSeccion', () => {
  it('junta las obligaciones de cada sección y respeta el orden de la API', () => {
    const catalogo = [
      { id: 1, nombre: 'ISR', seccion: 'Parte fiscal' },
      { id: 5, nombre: 'IMSS', seccion: 'Seguro social' },
      { id: 2, nombre: 'IVA', seccion: 'Parte fiscal' },
      { id: 9, nombre: 'Sin sección' },
    ]
    assert.deepEqual(
      agruparPorSeccion(catalogo).map((s) => [s.nombre, s.obligaciones.map((o) => o.id)]),
      [
        ['Parte fiscal', [1, 2]],
        ['Seguro social', [5]],
        ['Otros', [9]],
      ],
    )
    assert.deepEqual(agruparPorSeccion([]), [])
  })
})

describe('«Empresa dictaminada» al guardar un cliente', () => {
  const cliente = { clave: 'A1', nombre: 'Uno', rfc: '', email: '', telefono: '' }

  it('al editar solo viaja si cambió', () => {
    const antes = { ...cliente, dictaminada: false }
    assert.deepEqual(cambiosDeCliente(antes, { ...antes, dictaminada: true }), {
      dictaminada: true,
    })
    assert.deepEqual(cambiosDeCliente(antes, { ...antes }), {})
  })

  it('el alta la envía en Ajustes y en la cartera propia', async () => {
    const enviados = []
    const api = {
      post: async (ruta, cuerpo) => {
        enviados.push(cuerpo.dictaminada)
        return { data: { cliente: { id: 1 } } }
      },
    }
    await crearAjustesService({ api }).crearCliente({
      ...cliente,
      dictaminada: true,
      contadores: [],
    })
    await crearCarteraService({ api }).crearClientePropio({ ...cliente, dictaminada: true })
    assert.deepEqual(enviados, [true, true])
  })

  it('los dos diálogos de cliente traen el interruptor', () => {
    for (const archivo of ['ClienteCatalogoDialog', 'ClienteCarteraDialog']) {
      assert.match(leer(`../src/components/${archivo}.vue`), /<ClienteFormulario/)
    }
    const fuente = leer('../src/components/ClienteFormulario.vue')
    assert.match(fuente, /<q-toggle\s+v-model="form\.dictaminada"/)
    assert.match(fuente, /label="Empresa dictaminada"/)
  })
})
