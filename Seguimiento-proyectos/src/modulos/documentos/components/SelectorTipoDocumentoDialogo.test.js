import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const FUENTE = readFileSync(
  fileURLToPath(new URL('./SelectorTipoDocumentoDialogo.vue', import.meta.url)),
  'utf8',
).replace(/\r\n/g, '\n')
const PLANTILLA = FUENTE.split('<script')[0]

describe('SelectorTipoDocumentoDialogo (como el selector de cliente)', () => {
  test('es un q-dialog con la animación de la app y maximizado en celular', () => {
    assert.match(PLANTILLA, /<q-dialog/)
    assert.match(PLANTILLA, /:maximized="\$q\.screen\.lt\.sm"/)
    assert.match(PLANTILLA, /transition-show="dialogo-entra"/)
    assert.match(PLANTILLA, /transition-hide="dialogo-sale"/)
    assert.match(PLANTILLA, /:transition-duration="220"/)
    assert.match(PLANTILLA, /aria-label="Elegir tipo de documento"/)
  })

  test('tiene barra de búsqueda con etiqueta y tarjetas con nombre y descripción', () => {
    assert.match(PLANTILLA, /label="Buscar tipo de documento"/)
    assert.match(PLANTILLA, /v-for="tipo in filtrados"/)
    assert.match(PLANTILLA, /\{\{ tipo\.nombre \}\}/)
    assert.match(PLANTILLA, /\{\{ tipo\.descripcion \}\}/)
    assert.match(PLANTILLA, /:aria-pressed="estaElegido\(tipo\.nombre\)"/)
  })

  test('cerrar lleva aria-label y tooltip, y hay aviso cuando nada coincide', () => {
    assert.match(PLANTILLA, /aria-label="Cerrar sin elegir tipo de documento"/)
    assert.match(PLANTILLA, /<q-tooltip>Cerrar sin elegir tipo de documento<\/q-tooltip>/)
    assert.match(PLANTILLA, /Ningún tipo de documento coincide/)
  })

  test('permite elegir varios: emite alternar con el nombre y se cierra con «Listo»', () => {
    assert.match(PLANTILLA, /emit\('alternar', tipo\.nombre\)/)
    assert.match(PLANTILLA, /label="Listo"/)
    assert.match(PLANTILLA, /v-close-popup/)
    assert.doesNotMatch(FUENTE, /emit\('elegir'/)
  })

  test('los colores salen de la paleta, sin hexadecimales sueltos', () => {
    assert.doesNotMatch(FUENTE, /#[0-9a-fA-F]{3,6}\b/)
  })
})
