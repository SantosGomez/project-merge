// 67b: acuse de entrega al cliente (mismo diseño y método generarPdf() que AcuseImprimir.vue).
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const FUENTE = readFileSync(
  fileURLToPath(new URL('./AcuseEntregaCliente.vue', import.meta.url)),
  'utf8',
)
const PLANTILLA = FUENTE.slice(0, FUENTE.indexOf('<script setup>'))
const CODIGO = FUENTE.slice(FUENTE.indexOf('<script setup>'), FUENTE.indexOf('</script>'))

describe('AcuseEntregaCliente', () => {
  test('usa html2pdf.js con import estático y expone generarPdf', () => {
    assert.match(CODIGO, /import\s+html2pdf\s+from\s+['"]html2pdf\.js['"]/)
    assert.doesNotMatch(CODIGO, /await\s+import\s*\(/)
    assert.match(CODIGO, /defineExpose\(\{ generarPdf \}\)/)
    assert.match(CODIGO, /outputPdf\('blob'\)/)
    assert.match(CODIGO, /filename: `acuse-entrega-\$\{props\.acuseData\.folio \|\| 'dca'\}\.pdf`/)
  })

  test('captura la hoja interior, no la zona fuera de pantalla', () => {
    assert.match(PLANTILLA, /<div ref="paginaAcuse" class="pagina-acuse">/)
    assert.match(PLANTILLA, /<Teleport to="body">/)
  })

  test('lleva el título, los datos y la nota del acuse', () => {
    assert.match(PLANTILLA, /Acuse de entrega al cliente/)
    for (const campo of [
      'folio',
      'fechaEntrega',
      'cliente',
      'asunto',
      'periodo',
      'contador',
      'fechaRecepcion',
      'entregadoPor',
    ]) {
      assert.ok(PLANTILLA.includes(`acuseData.${campo}`), `falta acuseData.${campo}`)
    }
    assert.match(PLANTILLA, /Este acuse confirma que el cliente recibió el trabajo terminado/)
  })

  test('las firmas salen de acuseData, con «recibe» bajo la del cliente y quien entregó bajo la de recepción', () => {
    assert.match(PLANTILLA, /acuseData\.firmaClienteUrl/)
    assert.match(PLANTILLA, /acuseData\.firmaRecepcionUrl/)
    assert.match(PLANTILLA, /\{\{ acuseData\.recibe/)
    const pieRecepcion = PLANTILLA.slice(PLANTILLA.indexOf('firmaRecepcionUrl'))
    assert.match(pieRecepcion, /acuseData\.entregadoPor/)
  })

  test('no pinta desde el formulario ni lleva colores sueltos', () => {
    assert.doesNotMatch(CODIGO, /form\./)
    const sinBlancos = FUENTE.replace(/#ffffff/gi, '')
    assert.doesNotMatch(sinBlancos, /#[0-9a-fA-F]{3,8}\b/)
  })
})
