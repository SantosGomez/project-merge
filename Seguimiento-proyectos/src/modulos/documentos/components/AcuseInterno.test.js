// 103: hoja del acuse interno de la entrega al contador (mismo método generarPdf() que los otros acuses).
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const FUENTE = readFileSync(fileURLToPath(new URL('./AcuseInterno.vue', import.meta.url)), 'utf8')
const PLANTILLA = FUENTE.slice(0, FUENTE.indexOf('<script setup>'))
const CODIGO = FUENTE.slice(FUENTE.indexOf('<script setup>'), FUENTE.indexOf('</script>'))

describe('AcuseInterno', () => {
  test('usa html2pdf.js con import estático y expone generarPdf', () => {
    assert.match(CODIGO, /import\s+html2pdf\s+from\s+['"]html2pdf\.js['"]/)
    assert.doesNotMatch(CODIGO, /await\s+import\s*\(/)
    assert.match(CODIGO, /defineExpose\(\{ generarPdf \}\)/)
    assert.match(CODIGO, /outputPdf\('blob'\)/)
    assert.match(CODIGO, /filename: `acuse-interno-\$\{props\.acuseData\.folio \|\| 'dca'\}\.pdf`/)
  })

  test('captura la hoja interior y va en el body', () => {
    assert.match(PLANTILLA, /<div ref="paginaAcuse" class="pagina-acuse">/)
    assert.match(PLANTILLA, /<Teleport to="body">/)
  })

  test('lleva folio, cliente, contador, fecha y las dos firmas, y no la observación', () => {
    assert.match(PLANTILLA, /Acuse interno de entrega al contador/)
    for (const campo of [
      'folio',
      'cliente',
      'asunto',
      'periodo',
      'contador',
      'entregadoPor',
      'fechaEntrega',
      'firmaContadorUrl',
      'firmaEntregaUrl',
    ]) {
      assert.ok(PLANTILLA.includes(`acuseData.${campo}`), `falta acuseData.${campo}`)
    }
    assert.doesNotMatch(PLANTILLA, /observaciones/i)
  })

  test('las firmas llevan texto alternativo y la nota explica para qué sirve', () => {
    assert.match(PLANTILLA, /alt="Firma del contador que recibe"/)
    assert.match(PLANTILLA, /alt="Firma de quien entrega"/)
    assert.match(PLANTILLA, /Este acuse interno confirma que el contador recibió/)
  })

  test('los colores salen de la paleta, sin hexadecimales sueltos salvo el blanco de la hoja', () => {
    const sueltos = (FUENTE.match(/#[0-9a-fA-F]{3,8}\b/g) || []).filter(
      (c) => c.toLowerCase() !== '#ffffff',
    )
    assert.deepEqual(sueltos, [])
  })
})
