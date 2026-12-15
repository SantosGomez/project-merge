// Rebanada 112: la tabla de «Honorarios» cabe sin desborde horizontal desde 1280 px de ventana.
// Sin navegador: la medición real (scrollWidth - clientWidth) está en el reporte de la rebanada.

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'fs'
import { fileURLToPath } from 'url'

import { fechaCorta } from '../src/utils/honorarios.js'

const leer = (relativa) =>
  readFileSync(fileURLToPath(new URL(relativa, import.meta.url)), 'utf8').replace(/\r\n/g, '\n')

describe('fechaCorta', () => {
  it('acorta el año a dos cifras y conserva el día y el mes', () => {
    assert.equal(fechaCorta('01-12-2026'), '01-12-26')
    assert.equal(fechaCorta('31-01-2099'), '31-01-99')
  })

  it('deja igual lo que no es una fecha DD-MM-AAAA (el guion de «sin fecha»)', () => {
    assert.equal(fechaCorta('—'), '—')
    assert.equal(fechaCorta(''), '')
    assert.equal(fechaCorta(null), '')
  })
})

describe('tabla de Honorarios desde 1280 px', () => {
  const mes = leer('../src/components/HonorariosMes.vue')
  const pagina = leer('../src/pages/HonorariosPage.vue')

  it('la tabla aparece desde 1280 px o menos', () => {
    const ancho = Number(pagina.match(/const ANCHO_MINIMO_TABLA = (\d+)/)[1])
    assert.ok(ancho <= 1280, `ANCHO_MINIMO_TABLA vale ${ancho}`)
  })

  it('«Periodo» usa fecha corta con la fecha completa a la mano, y «Cobro» solo líneas cortas', () => {
    const periodo = mes.match(/#body-cell-periodo[\s\S]*?<\/template>/)[0]
    assert.match(periodo, /fechaCorta\(fechaDeTrabajo\(props\.row\.fecha_inicio\)\)/)
    assert.match(periodo, /fechaCorta\(fechaDeTrabajo\(props\.row\.fecha_fin\)\)/)
    assert.match(periodo, /<q-tooltip/)
    const cobro = mes.match(/#body-cell-cobro[\s\S]*?<\/template>/)[0]
    assert.match(cobro, /lineasDeCobro\(props\.row\)/)
    assert.match(cobro, /chipDeCobro\(props\.row\)/)
  })

  it('los botones de acciones de la tabla son compactos (sin el área táctil de 44 px) y llevan aria-label y tooltip', () => {
    const celda = mes.match(/#body-cell-acciones[\s\S]*?<\/template>/)[0]
    assert.doesNotMatch(celda, /control-touch/)
    assert.equal(celda.match(/<q-btn/g).length, 4)
    assert.equal(celda.match(/:aria-label=/g).length, 4)
    assert.equal(celda.match(/<q-tooltip/g).length, 4)
  })

  it('las acciones van en una cuadrícula de 2 columnas: Ver y Cobros arriba, Editar y Borrar abajo, cada una en su celda fija', () => {
    const celda = mes.match(/#body-cell-acciones[\s\S]*?<\/template>/)[0]
    const orden = [...celda.matchAll(/honorarios-mes__accion--(ver|cobros|editar|borrar)\b/g)].map(
      (m) => m[1],
    )
    assert.deepEqual(orden, ['ver', 'cobros', 'editar', 'borrar'])
    const regla = mes.match(/\.honorarios-mes__acciones\s*\{[^}]*\}/)[0]
    assert.match(regla, /display: grid/)
    assert.match(regla, /grid-template-columns: repeat\(2, /)
    assert.match(regla, /grid-template-areas:\s*'ver cobros'\s*'editar borrar'/)
    for (const nombre of ['ver', 'cobros', 'editar', 'borrar']) {
      assert.match(
        mes,
        new RegExp(`\\.honorarios-mes__accion--${nombre}\\s*\\{[^}]*grid-area: ${nombre}`),
      )
    }
  })

  it('los botones de la matriz miden 32 px', () => {
    assert.match(mes, /\.honorarios-mes__acciones \.q-btn\s*\{[^}]*width: 32px[^}]*height: 32px/)
  })

  it('los encabezados parten en varias líneas y las celdas son compactas', () => {
    assert.match(mes, /\.honorarios-mes__tabla :deep\(th\)[^{]*\{[^}]*white-space: normal/)
    assert.match(mes, /\.honorarios-mes__tabla :deep\(td\)[^{]*\{[^}]*padding-left: 4px/)
  })
})
