import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

import { textoFaltantes } from './faltantesRecepcion.js'

const PAGINA = fs
  .readFileSync(fileURLToPath(new URL('../pages/IndexPage.vue', import.meta.url)), 'utf8')
  .replace(/\r\n/g, '\n')

describe('Nueva recepción: qué falta para registrar (190)', () => {
  test('sin errores no hay texto', () => {
    assert.equal(textoFaltantes([]), '')
  })

  test('nombra los campos en orden y sin el asterisco', () => {
    assert.equal(
      textoFaltantes(['Asunto del documento *']),
      'Revisa 1 dato antes de registrar: Asunto del documento.',
    )
    assert.equal(
      textoFaltantes(['Cliente o grupo *', 'Departamento *', 'Firma de quien entrega']),
      'Revisa 3 datos antes de registrar: Cliente o grupo, Departamento, Firma de quien entrega.',
    )
  })

  test('el formulario valida todos los campos a la vez y lleva al primero', () => {
    const formulario = PAGINA.match(/<q-form[\s\S]*?>/)[0]
    assert.match(formulario, /\sgreedy/)
    assert.match(formulario, /no-error-focus/)
    assert.match(formulario, /@validation-error="alFaltarDatos"/)
    const cuerpo = PAGINA.match(/const alFaltarDatos = [\s\S]*?\n\}\n/)[0]
    // Las firmas se marcan en la misma vuelta que los campos.
    assert.match(cuerpo, /submitted\.value = true/)
    assert.match(cuerpo, /scrollIntoView/)
    assert.match(cuerpo, /focus\(\{ preventScroll: true \}\)/)
  })

  test('el resumen se anuncia y va antes de los botones', () => {
    const resumen = PAGINA.indexOf('{{ resumenFaltantes }}')
    assert.ok(resumen > 0 && resumen < PAGINA.indexOf('label="Registrar y generar acuse"'))
    assert.match(PAGINA.slice(resumen - 300, resumen), /role="alert"/)
  })
})
