import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

const RAIZ = fileURLToPath(new URL('.', import.meta.url))
const COMPONENTE = fs.readFileSync(`${RAIZ}AutollenadoDialogo.vue`, 'utf8')

const PLANTILLA = COMPONENTE.replace(/<!--[\s\S]*?-->/g, '')
const CODIGO = COMPONENTE.replace(/<!--[\s\S]*?-->/g, '')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/(^|[^:])\/\/.*$/gm, '$1')

const bloqueSelect = (marca) => {
  const inicio = PLANTILLA.indexOf(marca)
  assert.notEqual(inicio, -1, `no se encontró el q-select de ${marca}`)
  const fin = PLANTILLA.indexOf('</q-select>', inicio)
  return PLANTILLA.slice(inicio, fin)
}

describe('AutollenadoDialogo — repetir la última recepción de un cliente frecuente', () => {
  test('es un modal controlado por v-model', () => {
    assert.match(PLANTILLA, /<q-dialog/)
    assert.match(PLANTILLA, /:model-value="modelValue"/)
    assert.match(CODIGO, /update:modelValue/)
  })

  test('declara las props y los eventos que usa IndexPage', () => {
    assert.match(CODIGO, /clientes: \{ type: Array, default: \(\) => \[\] \}/)
    assert.match(CODIGO, /ultimas: \{ type: Object, default: \(\) => \(\{\}\) \}/)
    assert.match(CODIGO, /'confirmar'/)
  })

  test('el selector de cliente sigue el patrón moderno y se puede buscar', () => {
    const bloque = bloqueSelect('v-model="clienteElegido"')
    assert.match(bloque, /class="[^"]*selector-moderno/)
    assert.match(bloque, /options-dense/)
    assert.match(bloque, /dropdown-icon="expand_more"/)
    assert.match(bloque, /popup-content-class="menu-seleccion-custom"/)
    assert.match(bloque, /transition-show="jump-down"/)
    assert.match(bloque, /transition-hide="jump-up"/)
    assert.match(bloque, /#selected-item="scope"/)
    assert.match(bloque, /#option="\{ itemProps, opt, selected \}"/)
    assert.match(bloque, /opcion-seleccionada/)
    assert.match(bloque, /emit-value/)
    assert.match(bloque, /map-options/)
    assert.match(bloque, /use-input/)
    assert.match(bloque, /@filter="filtrar"/, 'con use-input debe filtrar de verdad')
  })

  test('ya no usa plantillas ni tipos de recepción', () => {
    assert.doesNotMatch(CODIGO, /tipoElegido|tipoRecepcion|tipos:/)
  })

  test('muestra el resumen de la última recepción antes de repetirla', () => {
    assert.match(PLANTILLA, /Su última recepción/)
    assert.match(PLANTILLA, /v-for="fila in filasResumen"/)
  })

  test('Repetir se deshabilita hasta elegir un cliente con recepción previa', () => {
    assert.match(CODIGO, /const puedeAplicar = computed\(\(\) => ultima\.value != null\)/)
    assert.match(PLANTILLA, /label="Repetir en el formulario"/)
    assert.match(PLANTILLA, /:disable="!puedeAplicar"/)
  })

  test('confirmar emite el cliente y su última recepción, y cierra el modal', () => {
    assert.match(
      CODIGO,
      /emit\('confirmar', \{ clienteId: clienteElegido\.value, ultima: ultima\.value \}\)/,
    )
    assert.match(CODIGO, /emit\('update:modelValue', false\)/)
  })

  test('al abrirse limpia la selección anterior', () => {
    assert.match(CODIGO, /watch\(\s*\(\) => props\.modelValue/)
  })
})
