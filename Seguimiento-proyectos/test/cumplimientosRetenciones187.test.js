// Rebanada 187: retenciones separadas, siglas en la tabla y vigencia por periodo.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { obligacionesDelMes, textoDeVigencia } from '../src/utils/semaforoCumplimiento.js'
import { impuestosDeCliente } from '../src/utils/vencimientosEnCalendario.js'

const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), 'utf8').replace(/\s+/g, ' ')

describe('vigencia en la pantalla', () => {
  const catalogo = [
    { id: 1 },
    { id: 2, desde: '2026-12', hasta: null },
    { id: 3, desde: null, hasta: '2026-11' },
  ]
  const idsDe = (periodo) => obligacionesDelMes(catalogo, periodo).map((o) => o.id)

  it('noviembre muestra la anterior y ninguna nueva; diciembre, al revés', () => {
    assert.deepEqual(idsDe('2026-11'), [1, 3])
    assert.deepEqual(idsDe('2026-12'), [1, 2])
    assert.deepEqual(idsDe('2027-01'), [1, 2])
  })

  it('dice desde o hasta cuándo, y nada sin vigencia', () => {
    assert.equal(textoDeVigencia(catalogo[1]), 'Desde diciembre de 2026')
    assert.equal(textoDeVigencia(catalogo[2]), 'Hasta noviembre de 2026')
    assert.equal(textoDeVigencia(catalogo[0]), '')
  })

  it('el diálogo de obligaciones y Ajustes la muestran', () => {
    for (const archivo of ['ObligacionesClienteDialog', 'AjustesObligaciones']) {
      assert.match(leer(`../src/components/${archivo}.vue`), /textoDeVigencia\(/)
    }
  })
})

describe('«Mi Calendario» con las retenciones separadas', () => {
  it('usa las siglas, en orden fiscal', () => {
    const obligaciones = [
      'Pagos Definitivos de ISR Retenciones por Arrendamientos',
      'Pagos Definitivos de ISR Retenciones por Servicios Profesionales/RESICO',
      'Pagos Definitivos de ISR Retenciones por Asimilables a Salarios',
      'Pagos Definitivos de ISR Retenciones por Sueldos y Salarios',
      'Pagos Definitivos de IVA Retenciones',
      'Pagos Definitivos de IVA',
      'Pagos Provisionales de ISR',
    ]
    const vencimiento = { obligacion: 'Declaración mensual', clientes: [{ obligaciones }] }
    assert.deepEqual(
      impuestosDeCliente(vencimiento, { obligaciones }).map((i) => i.nombre),
      ['ISR', 'IVA', 'IVA RET', 'ISR RET S&S', 'ISR RET ASIM', 'ISR RET SP', 'ISR RET ARREND'],
    )
  })

  it('con más de tres impuestos, cada cliente muestra solo los que le faltan, con salto', () => {
    const dialogo = leer('../src/components/CumplimientoClientesDialog.vue')
    assert.match(dialogo, /length > 3/)
    assert.match(dialogo, /--apilada \.cumplimiento-clientes__impuesto--sin-falta \{ display: none/)
  })
})

describe('tabla de «Cumplimientos»', () => {
  const pagina = leer('../src/pages/CumplimientosPage.vue')

  it('el encabezado muestra las siglas, con el nombre completo en tooltip y para lectores', () => {
    assert.match(pagina, /<template v-if="obligacion\.siglas">/)
    assert.match(pagina, /<span class="sr-only">\{\{ obligacion\.nombre \}\}<\/span>/)
    assert.match(pagina, /<q-tooltip>\{\{ obligacion\.nombre \}\}<\/q-tooltip>/)
  })

  it('se muestra desde 1360 px y, si no cabe, se desliza con las columnas fijas y con teclado', () => {
    assert.match(pagina, /\$q\.screen\.width < ANCHO_MINIMO_TABLA\)/)
    assert.match(pagina, /const ANCHO_MINIMO_TABLA = 1360/)
    assert.match(pagina, /const ANCHO_COLUMNA_OBLIGACION = 104/)
    assert.match(pagina, /min-width: var\(--ancho-tabla\)/)
    assert.match(pagina, /position: sticky/)
    assert.match(pagina, /setAttribute\('tabindex', '0'\)/)
  })
})
