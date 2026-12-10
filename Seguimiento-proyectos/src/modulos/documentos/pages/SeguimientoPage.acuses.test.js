// 103: bloque «Acuses» separado de los adjuntos en el detalle de cada folio de Seguimiento.
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

const FUENTE = fs.readFileSync(
  fileURLToPath(new URL('./SeguimientoPage.vue', import.meta.url)),
  'utf8',
)
const PLANTILLA = FUENTE.slice(0, FUENTE.indexOf('<script setup>'))
const CODIGO = FUENTE.slice(FUENTE.indexOf('<script setup>'), FUENTE.indexOf('</script>'))

describe('Seguimiento: acuses del folio', () => {
  test('usa separarAcuses y deja en `archivos` solo los adjuntos', () => {
    assert.match(
      CODIGO,
      /import \{ separarAcuses \} from '@\/modulos\/documentos\/composables\/acusesVista\.js'/,
    )
    assert.match(CODIGO, /separarAcuses\(exp\.archivos\)/)
  })

  test('hay un bloque «Acuses» antes de «Archivos adjuntos»', () => {
    const acuses = PLANTILLA.search(/>\s*Acuses\s*<\/div>/)
    const adjuntos = PLANTILLA.indexOf('Archivos adjuntos')
    assert.ok(acuses > -1, 'falta el título «Acuses»')
    assert.ok(acuses < adjuntos)
  })

  test('cada acuse muestra su etiqueta y un botón «Descargar» con etiqueta visible', () => {
    assert.match(PLANTILLA, /v-for="acuse in exp\.acuses"/)
    assert.match(PLANTILLA, /\{\{ acuse\.etiqueta \}\}/)
    const bloque = PLANTILLA.slice(
      PLANTILLA.indexOf('v-for="acuse in exp.acuses"'),
      PLANTILLA.indexOf('Archivos adjuntos'),
    )
    assert.match(bloque, /label="Descargar"/)
    assert.match(bloque, /urlDescargaArchivo\(exp\.id, acuse\.id\)/)
    assert.doesNotMatch(bloque, /q-tooltip/, 'el botón ya tiene etiqueta visible')
  })

  test('sin acuses dice «Este folio aún no tiene acuses.»', () => {
    assert.match(PLANTILLA, /Este folio aún no tiene acuses\./)
  })

  test('el encabezado del folio cuenta sus acuses', () => {
    const cabecera = PLANTILLA.slice(
      PLANTILLA.indexOf('<template #header>'),
      PLANTILLA.indexOf('<!-- Datos del documento -->'),
    )
    assert.match(cabecera, /exp\.acuses\.length/)
  })

  test('cada acuse trae «Ver» con etiqueta visible, que abre el visor dentro de la app', () => {
    const bloque = PLANTILLA.slice(
      PLANTILLA.indexOf('v-for="acuse in exp.acuses"'),
      PLANTILLA.indexOf('Archivos adjuntos'),
    )
    assert.match(bloque, /label="Ver"/)
    assert.match(bloque, /@click="abrirAcuse\(exp, acuse\)"/)
    assert.doesNotMatch(bloque, /label="Ver"[^>]*(href|target)/, 'no abre otra pestaña')
    assert.match(PLANTILLA, /<VisorAcuseDialog\b/)
    assert.match(CODIGO, /import VisorAcuseDialog from/)
  })
})
