import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { crearCumplimientosService } from '../src/services/cumplimientosService.js'

/*
 * Rebanada 122: selector «Ordenar por» de Cumplimientos («Nombre» por omisión o «Fecha límite más cercana»),
 * guardado en la URL como `?orden=` y enviado al backend como `orden`.
 */

const leer = (ruta) =>
  readFileSync(fileURLToPath(new URL(ruta, import.meta.url)), 'utf8').replace(/\r\n/g, '\n')

const pagina = leer('../src/pages/CumplimientosPage.vue')

const servicioCon = () => {
  const llamadas = []
  const api = {
    get: async (ruta, opciones) => {
      llamadas.push({ ruta, params: opciones?.params })
      return { data: { clientes: [] } }
    },
  }
  return { servicio: crearCumplimientosService({ api }), llamadas }
}

describe('servicio: obtenerTablero y el parámetro orden', () => {
  it('manda orden cuando se pide por fecha límite', async () => {
    const { servicio, llamadas } = servicioCon()
    await servicio.obtenerTablero({ periodo: '2026-05', orden: 'fecha_limite' })
    assert.equal(llamadas[0].params.orden, 'fecha_limite')
  })

  it('no manda orden si no se indica o si es el de nombre (el backend ya lo usa por omisión)', async () => {
    const { servicio, llamadas } = servicioCon()
    await servicio.obtenerTablero({ periodo: '2026-05' })
    await servicio.obtenerTablero({ periodo: '2026-05', orden: 'nombre' })
    assert.equal('orden' in llamadas[0].params, false)
    assert.equal('orden' in llamadas[1].params, false)
  })
})

describe('CumplimientosPage: selector «Ordenar por»', () => {
  it('tiene un q-select con etiqueta visible, las dos opciones y emit-value con map-options', () => {
    assert.match(pagina, /for="cumplimientos-orden"/)
    assert.match(pagina, /label="Ordenar por"/)
    assert.match(pagina, /value: 'nombre', label: 'Nombre'/)
    assert.match(pagina, /value: 'fecha_limite', label: 'Fecha límite más cercana'/)
    const inicio = pagina.indexOf('for="cumplimientos-orden"')
    const selector = pagina.slice(inicio, pagina.indexOf('/>', inicio))
    assert.match(selector, /emit-value/)
    assert.match(selector, /map-options/)
  })

  it('el selector no lleva tooltip', () => {
    const inicio = pagina.indexOf('for="cumplimientos-orden"')
    const fin = pagina.indexOf('/>', inicio)
    assert.ok(inicio > 0 && fin > inicio)
    assert.doesNotMatch(pagina.slice(inicio, fin), /q-tooltip/)
  })

  it('lee ?orden= de la URL solo con los dos valores válidos y manda el orden al servicio', () => {
    assert.match(pagina, /\['nombre', 'fecha_limite'\]\.includes\(route\.query\.orden\)/)
    assert.match(pagina, /orden: orden\.value/)
  })

  it('al cambiar el orden vuelve a la página 1, recarga y conserva en la URL periodo, semáforo y orden', () => {
    assert.match(pagina, /const alElegirOrden = /)
    assert.match(pagina, /router\.replace\(/)
    assert.match(pagina, /orden: orden\.value/)
    const bloque = pagina.slice(pagina.indexOf('const alElegirOrden'))
    assert.match(bloque.slice(0, 600), /pagina\.value = 1/)
    assert.match(bloque.slice(0, 600), /cargar\(/)
  })

  it('no desborda en celular: el control es flexible y no pasa del ancho', () => {
    assert.match(pagina, /\.cumplimientos-page__orden\s*\{[^}]*max-width: 100%/)
  })
})
