// 103: visor de acuses dentro de la app (PDF incrustado en un diálogo, sin abrir otra pestaña).
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const FUENTE = readFileSync(
  fileURLToPath(new URL('./VisorAcuseDialog.vue', import.meta.url)),
  'utf8',
)
const PLANTILLA = FUENTE.slice(0, FUENTE.indexOf('<script setup>'))
const CODIGO = FUENTE.slice(FUENTE.indexOf('<script setup>'), FUENTE.indexOf('</script>'))

describe('VisorAcuseDialog', () => {
  test('es un q-dialog persistente en pantalla completa en celular, con animación de la app', () => {
    assert.match(PLANTILLA, /<q-dialog\b/)
    assert.match(PLANTILLA, /:maximized="\$q\.screen\.lt\.sm"/)
    assert.match(PLANTILLA, /transition-show="dialogo-entra"/)
    assert.match(PLANTILLA, /transition-hide="dialogo-sale"/)
    assert.match(PLANTILLA, /:transition-duration="220"/)
  })

  test('muestra el PDF en un iframe con el Blob y título accesible', () => {
    assert.match(PLANTILLA, /<iframe\b[^>]*:src="urlPdf"/)
    assert.match(PLANTILLA, /<iframe\b[^>]*:title="/)
  })

  test('carga el archivo con descargarArchivo y suelta la URL al cerrar', () => {
    assert.match(CODIGO, /descargarArchivo\(/)
    assert.match(CODIGO, /URL\.createObjectURL\(/)
    assert.match(CODIGO, /URL\.revokeObjectURL\(/)
  })

  test('tiene estados de carga y de error con «Reintentar», sin textos técnicos', () => {
    assert.match(PLANTILLA, /q-spinner|q-inner-loading/)
    assert.match(PLANTILLA, /No se pudo abrir el acuse/)
    assert.match(PLANTILLA, /label="Reintentar"/)
  })

  test('ofrece «Descargar» (con etiqueta) y cerrar con aria-label', () => {
    assert.match(PLANTILLA, /label="Descargar"/)
    assert.match(PLANTILLA, /aria-label="Cerrar el acuse"/)
    assert.doesNotMatch(PLANTILLA, /q-tooltip/)
  })

  test('reentrada: una carga a la vez', () => {
    assert.match(CODIGO, /if \(cargando\.value\) return/)
  })

  test('colores de la paleta, sin hexadecimales sueltos', () => {
    assert.deepEqual(FUENTE.match(/#[0-9a-fA-F]{3,8}\b/g) || [], [])
  })
})
