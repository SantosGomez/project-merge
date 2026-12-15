// Rebanada 91: filtros de Honorarios en píldora. Pruebas de la función de iniciales y de texto sobre estilos y vista.

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'fs'
import { fileURLToPath } from 'url'

import { inicialesDeNombre } from '../src/utils/honorarios.js'

const leer = (ruta) =>
  readFileSync(fileURLToPath(new URL(ruta, import.meta.url)), 'utf8').replace(/\r\n/g, '\n')

const scss = leer('../src/css/app.scss')
const pagina = leer('../src/pages/HonorariosPage.vue')

const selectDe = (modelo) => {
  const inicio = pagina.search(new RegExp(`<q-select\\r?\\n\\s+:model-value="${modelo}"`))
  return inicio < 0 ? '' : pagina.slice(inicio, pagina.indexOf('</q-select>', inicio))
}

describe('inicialesDeNombre (91)', () => {
  it('toma dos iniciales en mayúsculas', () => {
    assert.equal(inicialesDeNombre('ana lópez ruiz'), 'AL')
    assert.equal(inicialesDeNombre('  Luis   Pérez '), 'LP')
  })

  it('conserva los acentos', () => {
    assert.equal(inicialesDeNombre('álvaro óscar'), 'ÁÓ')
  })

  it('una sola palabra da una inicial, también «Tú»', () => {
    assert.equal(inicialesDeNombre('Tú'), 'T')
    assert.equal(inicialesDeNombre('Marcela'), 'M')
  })

  it('vacío, nulo o solo espacios da «?»', () => {
    assert.equal(inicialesDeNombre(''), '?')
    assert.equal(inicialesDeNombre('   '), '?')
    assert.equal(inicialesDeNombre(null), '?')
    assert.equal(inicialesDeNombre(undefined), '?')
  })
})

describe('clase global filtro-pildora (91)', () => {
  const bloque = scss.match(/\.filtro-pildora[^{]*\{[^}]*\}/g)?.join('\n') ?? ''

  it('está definida con radio completo, altura de toque y colores de la paleta', () => {
    assert.match(scss, /\.filtro-pildora\b/)
    assert.match(scss, /\.filtro-pildora--activo\b/)
    assert.match(bloque, /border-radius: 999px/)
    assert.match(bloque, /min-height: 44px/)
    for (const variable of ['--dg-info-fondo', '--dg-info-borde', '--dg-info-texto']) {
      assert.ok(scss.includes(`var(${variable})`), variable)
    }
    assert.match(scss, /var\(--dg-texto-tenue\)/)
  })

  it('no usa hexadecimales sueltos', () => {
    assert.doesNotMatch(bloque, /#[0-9a-fA-F]{3,8}\b/)
  })

  it('hover solo con ratón y sin transición con movimiento reducido', () => {
    const hover =
      scss.match(/@media \(hover: hover\) and \(pointer: fine\) \{[\s\S]*?\n\}\n/g) ?? []
    assert.ok(
      hover.some((b) => b.includes('.filtro-pildora')),
      'hover',
    )
    const inicio = scss.indexOf('/* Con movimiento reducido no hay escalas')
    const reducido = scss.slice(inicio, scss.indexOf('\n}\n', inicio))
    assert.match(reducido, /\.filtro-pildora\b/)
  })

  it('conserva la regla exacta de .boton-presionable', () => {
    assert.match(
      scss,
      /\.boton-presionable \{\n {2}transition: transform 120ms \$curva-salida;\n\}/,
    )
  })
})

describe('los filtros de Honorarios son píldoras (91)', () => {
  for (const [modelo, etiqueta, id, quitar] of [
    [
      'filtroEncargado',
      'Encargado:',
      'honorarios-filtro-encargado',
      'Quitar el filtro de encargado',
    ],
    ['filtroCobro', 'Cobro:', 'honorarios-filtro-cobro', 'Quitar el filtro de cobro'],
  ]) {
    describe(modelo, () => {
      const select = selectDe(modelo)

      it('usa la clase, el prefijo y conserva el nombre accesible', () => {
        assert.ok(select, 'q-select encontrado')
        assert.match(select, /filtro-pildora/)
        assert.match(select, /filtro-pildora--activo/)
        assert.ok(select.includes(`prefix="${etiqueta}"`), 'prefix')
        assert.ok(select.includes(`for="${id}"`), 'for')
        assert.match(pagina, new RegExp(`<label for="${id}" class="sr-only"`))
      })

      it('la «×» solo aparece con un filtro puesto y regresa a «todos»', () => {
        assert.ok(select.includes(`:hide-dropdown-icon="${modelo} !== 'todos'"`), 'sin chevron')
        assert.ok(select.includes(`v-if="${modelo} !== 'todos'"`), 'condición de la ×')
        assert.ok(select.includes(`aria-label="${quitar}"`), 'aria-label')
        assert.ok(select.includes(`${modelo} = 'todos'`), 'vuelve a todos')
        assert.match(
          select,
          /@update:model-value="\(valor\) => \([a-zA-Z]+ = valor \?\? 'todos'\)"/,
        )
      })

      it('la «×» es un q-btn con aria-label que no abre el menú, sin role manual', () => {
        const boton = select.match(/<q-btn[\s\S]*?<\/q-btn>/)?.[0] ?? ''
        assert.ok(boton, 'q-btn de la ×')
        assert.match(boton, /flat\s+round\s+dense/)
        assert.match(boton, /icon="close"/)
        assert.match(boton, /filtro-pildora__quitar control-touch boton-presionable/)
        assert.match(boton, /@click\.stop\.prevent/)
        assert.match(boton, /@mousedown\.stop/)
        assert.match(boton, /@touchstart\.stop/)
        assert.match(boton, /aria-label="Quitar el filtro de [^"]+"/)
        assert.doesNotMatch(select, /<q-icon[^>]*role="button"/)
        assert.doesNotMatch(boton, /@keyup|tabindex|role=/)
      })

      it('el tooltip del filtro se oculta con el menú abierto', () => {
        assert.match(select, /@popup-show="[^"]*= true"/)
        assert.match(select, /@popup-hide="[^"]*= false"/)
        // `:disable` no basta (el tooltip ya programado aparece encima del menú): se desmonta con v-if.
        assert.match(select, /<q-tooltip[^>]*v-if="!menu[a-zA-Z]+Abierto"/)
        assert.doesNotMatch(select, /\bclearable\b/)
      })
    })
  }

  it('el menú de Encargado tiene avatar de iniciales, grupo para «Todos» y palomita', () => {
    const select = selectDe('filtroEncargado')
    assert.match(select, /<template #option="scope">/)
    assert.match(select, /scope\.itemProps/)
    assert.match(select, /item-opcion-custom/)
    assert.match(select, /opcion-seleccionada/)
    assert.match(select, /<q-avatar/)
    assert.match(select, /inicialesDeNombre\(scope\.opt\.label\)/)
    assert.match(select, /name="groups"/)
    assert.match(select, /name="check"/)
    assert.match(select, /<template #no-option>[\s\S]*Sin coincidencias/)
  })

  it('el menú de Cobro tiene punto de color por opción y palomita', () => {
    const select = selectDe('filtroCobro')
    assert.match(select, /<template #option="scope">/)
    assert.match(select, /punto-estado-sm/)
    assert.match(select, /--dot-color/)
    assert.match(select, /name="check"/)
    assert.match(pagina, /por_cobrar: 'var\(--dg-aviso-borde\)'/)
    assert.match(pagina, /cobrados: 'var\(--dg-exito\)'/)
  })

  it('los filtros se envuelven en fila y no desbordan en pantalla angosta', () => {
    assert.match(pagina, /\.honorarios-page__filtros \{[^}]*flex-wrap: wrap/)
    assert.match(pagina, /\.honorarios-page__filtro \{[^}]*max-width: 100%/)
  })

  it('la fila de filtros puede encogerse dentro de .controles: sin min-width: 0 desborda 9 px a 320 px', () => {
    assert.match(pagina, /\.honorarios-page__filtros \{[^}]*min-width: 0/)
  })
})
