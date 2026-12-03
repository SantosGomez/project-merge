// 67b: el Dashboard reconoce «Entregado al cliente» y explica qué es «Completado».
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const FUENTE = fs.readFileSync(new URL('./DashboardPage.vue', import.meta.url), 'utf8')
const SCRIPT = FUENTE.slice(FUENTE.indexOf('<script setup>'), FUENTE.indexOf('</script>'))

describe('Dashboard: «Entregado al cliente»', () => {
  test('el filtro de estados lo ofrece, con su etiqueta de estiloDeEstadoDocumento', () => {
    const lista = SCRIPT.slice(
      SCRIPT.indexOf('const opcionesEstado'),
      SCRIPT.indexOf('const opcionesTipo'),
    )
    assert.match(lista, /'ENTREGADO_CLIENTE'/)
    assert.match(lista, /estiloDeEstadoDocumento\(estado\)\.etiqueta/)
  })

  test('«Completado» explica que está en recepción, por entregar al cliente', () => {
    assert.match(SCRIPT, /ayuda: `Mostrar solo los documentos en estado «\$\{titulo\}»`/)
    assert.match(SCRIPT, /Terminado: está en recepción, por entregar al cliente/)
  })

  test('no hay tarjeta nueva: las cuatro siguen siendo las mismas', () => {
    const tarjetas = SCRIPT.slice(SCRIPT.indexOf('const tarjetas = computed'))
    assert.equal((tarjetas.match(/estado: '/g) ?? []).length, 4)
    assert.doesNotMatch(tarjetas, /estado: 'ENTREGADO_CLIENTE'/)
  })
})
