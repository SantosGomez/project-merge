/*
 * Pestañas con píldora deslizante: fondo gris redondeado, píldora detrás de la pestaña activa con una
 * barra arriba y otra abajo, que se desliza al cambiar y sigue al mouse en escritorio.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

import {
  destinoDePildora,
  posicionDePildora,
  posicionesDePestanas,
} from '../src/utils/pestanasDeslizantes.js'

const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), 'utf8')

describe('posicionDePildora', () => {
  it('cubre la pestaña completa, con su posición y su ancho', () => {
    assert.deepEqual(posicionDePildora({ offsetLeft: 112, offsetWidth: 140 }), {
      left: 112,
      width: 140,
    })
  })

  it('sin pestaña o con una pestaña sin ancho (oculta) no hay posición', () => {
    assert.equal(posicionDePildora(null), null)
    assert.equal(posicionDePildora({ offsetLeft: 0, offsetWidth: 0 }), null)
  })
})

describe('destinoDePildora', () => {
  const activa = { nombre: 'casos' }
  const otra = { nombre: 'auditorias' }

  it('con el mouse sobre otra pestaña, la píldora va a esa', () => {
    assert.equal(destinoDePildora({ activa, bajoElMouse: otra }), otra)
  })

  it('sin el mouse encima, la píldora vuelve a la activa', () => {
    assert.equal(destinoDePildora({ activa, bajoElMouse: null }), activa)
  })
})

describe('posicionesDePestanas', () => {
  const activa = { offsetLeft: 0, offsetWidth: 103 }
  const otra = { offsetLeft: 103, offsetWidth: 130 }

  it('con el mouse sobre otra pestaña, el fondo va a esa y las barras se quedan en la activa', () => {
    assert.deepEqual(posicionesDePestanas({ activa, bajoElMouse: otra }), {
      fondo: { left: 103, width: 130 },
      barras: { left: 0, width: 103 },
    })
  })

  it('sin el mouse encima, fondo y barras van a la activa', () => {
    assert.deepEqual(posicionesDePestanas({ activa, bajoElMouse: null }), {
      fondo: { left: 0, width: 103 },
      barras: { left: 0, width: 103 },
    })
  })
})

describe('las barras no desaparecen con el hover', () => {
  const app = leer('../src/css/app.scss')

  it('las barras son un elemento propio y la vista previa no las oculta', () => {
    assert.match(app, /\.pestanas-deslizantes__barras::before/)
    assert.match(app, /\.pestanas-deslizantes__barras::after/)
    assert.doesNotMatch(app, /vista-previa::before|vista-previa::after/)
  })
})

describe('las pestañas de la app usan la píldora deslizante', () => {
  const ARCHIVOS = [
    '../src/pages/AdminDashboardPage.vue',
    '../src/pages/ContadorDashboardPage.vue',
    '../src/pages/MyCasesPage.vue',
    '../src/components/TableroAuditorias.vue',
    '../src/components/VencimientosDelDia.vue',
  ]

  for (const ruta of ARCHIVOS) {
    it(`${ruta.split('/').at(-1)}: cada q-tabs lleva la directiva y la clase`, () => {
      const archivo = leer(ruta)
      assert.match(
        archivo,
        /import \{ vPestanasDeslizantes \} from '\.\.\/utils\/pestanasDeslizantes\.js'/,
      )
      const pestanas = archivo.match(/<q-tabs[\s\S]*?>/g) ?? []
      assert.ok(pestanas.length > 0)
      for (const etiqueta of pestanas) {
        assert.match(etiqueta, /v-pestanas-deslizantes/)
        assert.match(etiqueta, /class="[^"]*\bpestanas-deslizantes\b/)
      }
    })
  }

  it('el estilo global usa la paleta, oculta el indicador de Quasar y respeta «reducir movimiento»', () => {
    const app = leer('../src/css/app.scss')
    const inicio = app.indexOf('.pestanas-deslizantes')
    assert.ok(inicio >= 0, 'falta el estilo .pestanas-deslizantes en app.scss')
    const estilo = app.slice(inicio, app.indexOf('/* fin pestanas-deslizantes */'))
    assert.match(estilo, /var\(--dg-neutro-fondo\)/)
    assert.match(estilo, /var\(--dg-fondo-seleccion\)/)
    assert.match(estilo, /var\(--q-primary\)/)
    assert.match(estilo, /\.q-tab__indicator[\s\S]*?display:\s*none/)
    assert.match(estilo, /prefers-reduced-motion: reduce/)
    assert.doesNotMatch(estilo, /#[0-9a-fA-F]{3,8}\b|rgba?\(/)
  })
})
