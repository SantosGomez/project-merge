import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const FUENTE_DASHBOARD = fs.readFileSync(new URL('./DashboardPage.vue', import.meta.url), 'utf8')
const FUENTE_API = fs.readFileSync(new URL('../servicios/api.js', import.meta.url), 'utf8')

describe('Dashboard — rebanada D.3: filtro «Mis documentos» para rol Contador', () => {
  test('api.js: obtenerDocumentos acepta opciones con misDocumentos', () => {
    assert.match(
      FUENTE_API,
      /obtenerDocumentos\s*\(\s*periodo\s*,\s*opciones\s*=\s*\{\}\s*\)/,
      'obtenerDocumentos debe aceptar opciones',
    )
    assert.match(
      FUENTE_API,
      /misDocumentos/,
      'obtenerDocumentos debe incluir parámetro misDocumentos',
    )
  })

  test('DashboardPage.vue: el contador ve solo lo suyo, sin interruptor', () => {
    assert.doesNotMatch(
      FUENTE_DASHBOARD,
      /<q-toggle\b[^>]*soloMisDocumentos/,
      'No debe haber interruptor para ver los documentos de todos',
    )
    assert.match(
      FUENTE_DASHBOARD,
      /soloMisDocumentos\s*=\s*computed\(\(\)\s*=>\s*esContador\.value\)/,
      'soloMisDocumentos debe ser siempre verdadero para el contador',
    )
    assert.match(
      FUENTE_DASHBOARD,
      /esContador\s*=\s*computed\(\(\)\s*=>\s*sesionApp\.rolDocumentos\s*===\s*'Contador'\)/,
      '65e: el filtro es de quien tiene rol Contador en Documentos, sin depender de los permisos de Recepción',
    )
  })

  test('DashboardPage.vue: recarga al cambiar soloMisDocumentos y envía la opción a la API', () => {
    assert.match(
      FUENTE_DASHBOARD,
      /watch\(\s*\[\s*periodo\s*,\s*soloMisDocumentos\s*\]\s*,\s*cargarDocumentos\s*\)/,
      'watch debe observar periodo y soloMisDocumentos',
    )
    assert.match(
      FUENTE_DASHBOARD,
      /obtenerDocumentos\(\s*periodo\.value\s*,\s*\{\s*misDocumentos:\s*soloMisDocumentos\.value,?\s*\}\s*\)/,
      'cargarDocumentos debe pasar misDocumentos a obtenerDocumentos',
    )
  })
})
