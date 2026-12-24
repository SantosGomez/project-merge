// Rebanada 148: empresas de transporte, obligaciones anuales y el interruptor del cliente.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import {
  cambiosDeCliente,
  crearAjustesService,
  formularioDeCliente,
} from '../src/services/ajustesService.js'
import { crearCarteraService } from '../src/services/carteraService.js'
import { obligacionesDelMes, textoDeEntregaAnual } from '../src/utils/semaforoCumplimiento.js'

const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), 'utf8')

const catalogo = [
  { id: 1, nombre: 'ISR', mes_entrega: null },
  { id: 8, nombre: 'Avisos de transporte', mes_entrega: 3 },
  { id: 9, nombre: 'Estímulos de transporte' },
  { id: 10, nombre: 'Anual de enero', mes_entrega: 1 },
]
const idsDe = (periodo) => obligacionesDelMes(catalogo, periodo).map((o) => o.id)

describe('obligacionesDelMes', () => {
  it('una anual solo sale en el periodo que se entrega en su mes', () => {
    assert.deepEqual(idsDe('2026-02'), [1, 8, 9])
    assert.deepEqual(idsDe('2026-03'), [1, 9])
    assert.deepEqual(idsDe('2026-12'), [1, 9, 10])
  })
})

describe('textoDeEntregaAnual', () => {
  it('nombra el mes de entrega y no dice nada de las mensuales', () => {
    assert.equal(textoDeEntregaAnual(3), 'Una vez al año: se entrega en marzo')
    assert.equal(textoDeEntregaAnual(null), '')
    assert.equal(textoDeEntregaAnual(undefined), '')
  })
})

describe('«Empresa de transporte» al guardar un cliente', () => {
  const cliente = { clave: 'A1', nombre: 'Uno', rfc: '', email: '', telefono: '' }

  it('al editar solo viaja si cambió', () => {
    const antes = { ...cliente, transporte: false }
    assert.deepEqual(cambiosDeCliente(antes, { ...antes, transporte: true }), { transporte: true })
    assert.deepEqual(cambiosDeCliente(antes, { ...antes }), {})
  })

  it('el alta la envía en Ajustes y en la cartera propia', async () => {
    const enviados = []
    const api = {
      post: async (ruta, cuerpo) => {
        enviados.push(cuerpo.transporte)
        return { data: { cliente: { id: 1 } } }
      },
    }
    await crearAjustesService({ api }).crearCliente({
      ...cliente,
      transporte: true,
      contadores: [],
    })
    await crearCarteraService({ api }).crearClientePropio({ ...cliente, transporte: true })
    assert.deepEqual(enviados, [true, true])
  })

  it('los dos diálogos de cliente traen el interruptor, con su ayuda', () => {
    for (const archivo of ['ClienteCatalogoDialog', 'ClienteCarteraDialog']) {
      const dialogo = leer(`../src/components/${archivo}.vue`)
      assert.match(dialogo, /<ClienteFormulario/)
      assert.match(dialogo, /Object\.assign\(form, formularioDeCliente\(props\.cliente\)\)/)
    }
    const fuente = leer('../src/components/ClienteFormulario.vue')
    assert.match(fuente, /<q-toggle\s+v-model="form\.transporte"/)
    assert.match(fuente, /label="Empresa de transporte"/)
    assert.match(
      fuente.replace(/\s+/g, ' '),
      /Se le agregan «Estímulos de transporte», cada mes, y «Avisos de transporte», una vez al año, en marzo\./,
    )
    assert.equal(formularioDeCliente({ transporte: true }).transporte, true)
    assert.equal(formularioDeCliente(null).transporte, false)
  })
})

describe('pantallas con obligaciones anuales', () => {
  it('«Cumplimientos» usa solo las del mes en la tabla, las tarjetas y la barra masiva', () => {
    const fuente = leer('../src/pages/CumplimientosPage.vue')
    assert.match(fuente, /obligacionesDelMes\(catalogo\.value, periodo\.value\)/)
    assert.match(fuente, /agruparPorSeccion\(catalogoDelMes\.value\)/)
    assert.match(fuente, /:obligaciones="catalogoDelMes"/)
  })

  it('la barra masiva olvida la obligación elegida si el mes ya no la tiene', () => {
    const fuente = leer('../src/components/CumplimientosMasivoBarra.vue')
    assert.match(fuente, /watch\(\s*\(\) => props\.obligaciones/)
  })

  it('el diálogo de obligaciones y Ajustes avisan cuándo se entrega la anual', () => {
    for (const archivo of ['ObligacionesClienteDialog', 'AjustesObligaciones']) {
      assert.match(leer(`../src/components/${archivo}.vue`), /textoDeEntregaAnual\(/)
    }
  })
})
