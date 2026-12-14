// Rebanada 90: botones y campos modernos de Honorarios. Pruebas de texto sobre los estilos globales y las vistas.

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'fs'
import { fileURLToPath } from 'url'

const leer = (ruta) =>
  readFileSync(fileURLToPath(new URL(ruta, import.meta.url)), 'utf8').replace(/\r\n/g, '\n')

const scss = leer('../src/css/app.scss')
const pagina = leer('../src/pages/HonorariosPage.vue')
const mes = leer('../src/components/HonorariosMes.vue')
const formulario = leer('../src/components/HonorarioFormDialog.vue')
const cobro = leer('../src/components/HonorarioCobroDialog.vue')
const vistas = { pagina, mes, formulario, cobro }

const CLASES = [
  'boton-moderno',
  'boton-tonal',
  'accion-tonal',
  'accion-tonal--info',
  'accion-tonal--exito',
  'accion-tonal--error',
  'selector-pildora',
]

const bloqueMovimientoReducido = () => {
  const inicio = scss.indexOf('/* Con movimiento reducido no hay escalas')
  return scss.slice(inicio, scss.indexOf('\n}\n', inicio))
}

describe('clases globales de botones modernos (90)', () => {
  it('cada clase está definida en app.scss', () => {
    for (const clase of CLASES) {
      assert.match(scss, new RegExp(`\\.${clase}\\b`), clase)
    }
  })

  it('las clases con transición conservan transform y están en movimiento reducido', () => {
    const reducido = bloqueMovimientoReducido()
    for (const clase of ['boton-moderno', 'boton-tonal', 'accion-tonal', 'selector-pildora']) {
      assert.match(reducido, new RegExp(`\\.${clase}\\b`), `${clase} en movimiento reducido`)
    }
    const definicion = scss.match(/\.q-btn\.boton-moderno\s*\{[^}]*\}/)?.[0] ?? ''
    assert.match(definicion, /transform 120ms/)
    assert.match(definicion, /border-radius: 10px/)
  })

  it('los colores salen de la paleta: sin hexadecimales en las clases nuevas', () => {
    const inicio = scss.indexOf('.boton-moderno')
    const fin = scss.indexOf('Diálogos: entran en 220 ms')
    const nuevas = scss.slice(inicio, fin)
    assert.doesNotMatch(nuevas, /#[0-9a-fA-F]{3,8}\b/)
    assert.match(nuevas, /var\(--dg-/)
  })
})

describe('Honorarios usa las clases nuevas (90)', () => {
  it('la página usa píldora de año, botón moderno y tonal', () => {
    assert.match(pagina, /class="selector-pildora"/)
    assert.match(pagina, /role="group" aria-label="Elegir el año"/)
    assert.match(pagina, /aria-live="polite"/)
    assert.match(pagina, /boton-moderno/)
    assert.match(pagina, /boton-tonal/)
    assert.doesNotMatch(pagina, /\boutline\b/)
  })

  it('las acciones de fila son tonales por color', () => {
    assert.match(mes, /accion-tonal--info/)
    assert.match(mes, /accion-tonal--exito/)
    assert.match(mes, /accion-tonal--error/)
  })

  it('los diálogos usan botón moderno y tonal en el pie', () => {
    for (const [nombre, texto] of [
      ['formulario', formulario],
      ['cobro', cobro],
    ]) {
      assert.match(texto, /boton-moderno/, nombre)
      assert.match(texto, /boton-tonal/, nombre)
    }
  })

  it('ningún componente de Honorarios agrega hexadecimales sueltos', () => {
    for (const [nombre, texto] of Object.entries(vistas)) {
      const estilos = texto.slice(texto.indexOf('<style'))
      assert.doesNotMatch(estilos, /#[0-9a-fA-F]{3,8}\b/, nombre)
    }
  })
})

describe('campos del formulario de honorarios (90)', () => {
  it('el total lleva prefijo $, las participaciones sufijo % (109) y todos llevan icono', () => {
    assert.equal((formulario.match(/prefix="\$"/g) || []).length, 1)
    assert.equal((formulario.match(/suffix="%"/g) || []).length, 4)
    for (const id of [
      'anio',
      'concepto',
      'total',
      'part-encargado',
      'part-equipo',
      'part-alex',
      'part-otros',
    ]) {
      const campo = formulario.match(
        new RegExp(
          `for="honorario-${id}"[\\s\\S]*?</q-input\\s*>|for="honorario-${id}"[\\s\\S]*?/>`,
        ),
      )?.[0]
      assert.match(campo ?? '', /#prepend><q-icon name="/, id)
    }
    for (const id of ['horas', 'minutos', 'fecha-cobro-1', 'fecha-cobro-2']) {
      const campo = formulario.match(new RegExp(`for="honorario-${id}"[\\s\\S]*?</q-input\\s*>`))
      assert.match(campo?.[0] ?? '', /#prepend><q-icon name="/, id)
    }
  })

  it('todos los campos reservan el mismo espacio inferior (el selector de mes también)', () => {
    const campo = formulario.match(/for="honorario-mes"[\s\S]*?<\/q-select>/)?.[0] ?? ''
    assert.match(campo, /:error="false"/)
  })
})
