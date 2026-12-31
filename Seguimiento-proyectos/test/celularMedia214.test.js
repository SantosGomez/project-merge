import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { paginaDe, CLIENTES_POR_PAGINA_CELULAR } from '../src/modulos/sat/logica/paginasSat.js'

// Rebanada 214: listas, tarjetas y botones de prioridad media en celular (menos de 600 px).
const leer = (ruta) =>
  readFileSync(new URL(`../src/${ruta}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n')
const enCelular = (fuente) =>
  [...fuente.matchAll(/@media \(max-width: 599px\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]).join('\n')

describe('Monitoreo SAT en celular (214)', () => {
  const filas = Array.from({ length: 33 }, (_, i) => i + 1)

  it('reparte los clientes de 10 en 10 y dice cuáles se ven', () => {
    assert.equal(CLIENTES_POR_PAGINA_CELULAR, 10)
    const primera = paginaDe(filas, 1)
    assert.deepEqual(primera.filas, filas.slice(0, 10))
    assert.equal(primera.total, 4)
    assert.equal(primera.texto, 'Mostrando 1–10 de 33')
    const ultima = paginaDe(filas, 4)
    assert.deepEqual(ultima.filas, [31, 32, 33])
    assert.equal(ultima.texto, 'Mostrando 31–33 de 33')
  })

  it('si la lista se acorta, muestra la última página que existe', () => {
    assert.equal(paginaDe(filas.slice(0, 12), 4).pagina, 2)
    assert.deepEqual(paginaDe([], 3), { pagina: 1, total: 1, filas: [], texto: '' })
  })

  it('solo pagina en celular y vuelve a la primera al buscar o filtrar', () => {
    const fuente = leer('modulos/sat/pages/MonitoreoSatPage.vue')
    assert.match(fuente, /:rows="\$q\.screen\.lt\.sm \? paginaCelular\.filas : filasVisibles"/)
    assert.match(fuente, /v-if="\$q\.screen\.lt\.sm && [^"]*paginaCelular\.total > 1/)
    assert.match(fuente, /watch\(\[filtros, busqueda\],[\s\S]*?pagina\.value = 1/)
  })

  it('las tarjetas de cifras van compactas, en dos columnas', () => {
    const css = enCelular(leer('modulos/sat/pages/MonitoreoSatPage.vue'))
    assert.match(css, /\.monitoreo-sat__tarjetas \{[^}]*grid-template-columns: repeat\(2, /)
  })
})

describe('Documentos en celular (214)', () => {
  it('Direccionamiento: las tres cifras caben en una fila', () => {
    const fuente = leer('modulos/documentos/pages/DireccionamientoPage.vue')
    assert.match(fuente, /class="[^"]*direccionamiento__cifras/)
    assert.match(
      enCelular(fuente),
      /\.direccionamiento__cifras \{[^}]*grid-template-columns: repeat\(3, /,
    )
  })

  it('Nueva recepción: «Guardar borrador» también está al final, solo en celular', () => {
    const botones = (
      leer('modulos/documentos/pages/IndexPage.vue').match(
        /<q-btn\b(?:"[^"]*"|[^">])*label="Guardar borrador"(?:"[^"]*"|[^">])*>/g,
      ) ?? []
    ).map((b) => /class="[^"]*\blt-sm\b/.test(b))
    assert.deepEqual(botones, [false, true])
  })
})

describe('Paginación en pantallas táctiles (214)', () => {
  it('gana al `min-height: 0` en línea de Quasar', () => {
    const css = leer('css/app.scss')
    const regla = css.match(/\n {2}\.q-pagination \.q-btn \{([^}]*)\}/)?.[1] ?? ''
    assert.match(regla, /min-height: 44px !important/)
    assert.match(regla, /min-width: min\(44px, .*!important/)
  })
})
