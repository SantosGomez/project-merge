import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

const FUENTE = fs.readFileSync(
  fileURLToPath(new URL('./SelectorClienteDialogo.vue', import.meta.url)),
  'utf8',
)
const PLANTILLA = FUENTE.replace(/<!--[\s\S]*?-->/g, '')
const CODIGO = PLANTILLA.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')

describe('Selector de cliente o grupo', () => {
  test('tiene pestañas Clientes y Grupos, y la de grupos solo si hay grupos', () => {
    assert.match(PLANTILLA, /<q-tabs[\s\S]*?v-if="grupos\.length"/)
    assert.match(PLANTILLA, /name="clientes"[\s\S]*?label="Clientes"/)
    assert.match(PLANTILLA, /name="grupos"[\s\S]*?label="Grupos"/)
    assert.match(CODIGO, /grupos: \{ type: Array, default: \(\) => \[\] \}/)
  })

  test('al elegir un grupo pide el modo y las empresas en un segundo paso', () => {
    assert.match(PLANTILLA, /Un folio por empresa/)
    assert.match(PLANTILLA, /Un solo folio para todo el grupo/)
    assert.match(PLANTILLA, /Empresas que reciben folio/)
    assert.match(PLANTILLA, /Empresa principal/)
    assert.match(PLANTILLA, /label="Usar este grupo"/)
    assert.match(PLANTILLA, /:disable="!grupoCompleto"/)
  })

  test('confirma el grupo con todo lo necesario para el formulario', () => {
    assert.match(CODIGO, /defineEmits\(\['update:modelValue', 'elegir', 'elegir-grupo'\]\)/)
    assert.match(
      CODIGO,
      /emit\('elegir-grupo', \{[\s\S]*?grupoId[\s\S]*?modoGrupo[\s\S]*?clientesGrupo[\s\S]*?cliente[\s\S]*?\}\)/,
    )
  })

  test('al reabrirse con un grupo ya elegido vuelve a su paso con lo marcado', () => {
    assert.match(CODIGO, /grupoActual: \{ type: Object, default: null \}/)
    assert.match(CODIGO, /if \(props\.grupoActual\)/)
  })
})
