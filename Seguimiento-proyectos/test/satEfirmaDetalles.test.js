import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Rebanada 136: detalles de la e.firma (texto del diálogo, foco al error y tarjeta de solicitudes).

const leer = (ruta) => readFileSync(new URL(`../src/modulos/sat/${ruta}`, import.meta.url), 'utf8')

test('el diálogo de e.firma no dice que el RFC identifica al cliente mientras pide elegirlo', () => {
  const fuente = leer('components/SolicitudEfirmaDialog.vue')
  const frase = 'se identifica por el RFC'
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

test('el historial de solicitudes no parte el RFC y baja el botón en celular', () => {
  const fuente = leer('components/SolicitudesEfirmaDialog.vue')
  const bloque = fuente.match(/\.solicitudes-efirma__solicitud-cliente\s*\{([^}]*)\}/)
  assert.ok(bloque)
  assert.doesNotMatch(bloque[1], /anywhere/)
  assert.match(fuente, /solicitudes-efirma__solicitud-rfc/)
  assert.match(
    fuente,
    /@media \(max-width: 599px\)\s*\{\s*\.solicitudes-efirma__solicitud\s*\{[^}]*flex-direction:\s*column/,
  )
})

test('175: el historial de solicitudes vive en un diálogo, no en la pantalla', () => {
  const pagina = leer('pages/MonitoreoSatPage.vue')
  assert.doesNotMatch(pagina, /v-for="solicitud in solicitudes"/)
  assert.match(pagina, /<SolicitudesEfirmaDialog/)
  assert.match(pagina, /label="Ver solicitudes"/)
  assert.match(pagina, /resumenSolicitudes\(/)
  assert.match(leer('components/SolicitudesEfirmaDialog.vue'), /v-for="solicitud in solicitudes"/)
})
