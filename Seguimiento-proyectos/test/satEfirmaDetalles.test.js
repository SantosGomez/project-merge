import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Rebanada 136: detalles de la e.firma (texto del diálogo, foco al error y tarjeta de solicitudes).

const leer = (ruta) => readFileSync(new URL(`../src/modulos/sat/${ruta}`, import.meta.url), 'utf8')

test('el diálogo de e.firma no dice que el RFC identifica al cliente mientras pide elegirlo', () => {
  const fuente = leer('components/SolicitudEfirmaDialog.vue')
  const frase = 'El cliente se identifica'
  const indice = fuente.indexOf(frase)
  assert.ok(indice > 0, 'la frase sigue existiendo fuera del caso de elegir cliente')
  const antes = fuente.slice(Math.max(0, indice - 400), indice)
  assert.match(antes, /<span v-if="!rfcSinCliente">/)
  assert.equal(fuente.split(frase).length - 1, 1)
})

test('MotorSatDialog enfoca el componente (focus()), no su elemento raíz', () => {
  const fuente = leer('components/MotorSatDialog.vue')
  assert.doesNotMatch(fuente, /\$el\?\.focus/)
  assert.match(fuente, /campoCer\.value\?\.focus\?\.\(\)/)
  assert.match(fuente, /campoKey\.value\?\.focus\?\.\(\)/)
})

test('la tarjeta de solicitudes no parte el RFC y baja el botón en celular', () => {
  const fuente = leer('pages/MonitoreoSatPage.vue')
  const bloque = fuente.match(/\.monitoreo-sat__solicitud-cliente\s*\{([^}]*)\}/)
  assert.ok(bloque)
  assert.doesNotMatch(bloque[1], /anywhere/)
  assert.match(fuente, /monitoreo-sat__solicitud-rfc/)
  assert.match(
    fuente,
    /@media \(max-width: 599px\)\s*\{\s*\.monitoreo-sat__solicitud\s*\{[^}]*flex-direction:\s*column/,
  )
})
