// Rebanada 210: los clientes con «No» en «¿Descargar constancia y opinión 32-D?» no cuentan como faltantes.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import {
  claseOpinion,
  etiquetaOpinion,
  faltaConstancia,
  faltaOpinion,
  opinionMostrada,
  ordenarPorUrgencia,
  resumenDescargas,
  sinRevisionReciente,
  tieneAlerta,
} from '../src/modulos/sat/logica/urgenciaSat.js'
import { FILTROS_SAT_INICIALES, filtrarClientesSat } from '../src/modulos/sat/logica/filtrosSat.js'

const HOY = new Date(2026, 11, 31, 12)
const fila = (nombre, extra = {}) => ({
  rfc: 'ZZT000000AA0',
  nombre,
  constancia: 'hoy',
  opinion: 'positivo',
  opinionResultado: 'positivo',
  efirmaDias: 200,
  estatus: 'ACTIVO',
  regimenes: [],
  fechaRevision: '2026-12-31 08:00:00',
  sinDescarga: false,
  ...extra,
})
const vieja = {
  constancia: 'pendiente',
  opinion: 'pendiente',
  opinionResultado: null,
  fechaRevision: '2026-12-01 08:00:00',
}
const filas = [
  fila('Al día'),
  fila('Falta', vieja),
  fila('Sin descarga', { ...vieja, sinDescarga: true }),
]
const nombres = (filtros) =>
  filtrarClientesSat(filas, { ...FILTROS_SAT_INICIALES, ...filtros }, '', HOY).map((f) => f.nombre)

test('no le falta nada ni sale «Sin revisión reciente», y a los demás sí', () => {
  const [, falta, sin] = filas
  assert.deepEqual([faltaConstancia(falta), faltaOpinion(falta)], [true, true])
  assert.deepEqual([faltaConstancia(sin), faltaOpinion(sin)], [false, false])
  assert.equal(sinRevisionReciente(falta, HOY), true)
  assert.equal(sinRevisionReciente(sin, HOY), false)
})

test('los filtros de lo que falta no lo incluyen', () => {
  for (const falta of ['constancia', 'opinion', 'cualquiera'])
    assert.deepEqual(nombres({ falta }), ['Falta'], falta)
  assert.deepEqual(nombres({ opinion: 'pendiente' }), ['Falta'])
  assert.deepEqual(nombres({ sinRevision: true }), ['Falta'])
})

test('los conteos solo toman a los clientes que se descargan', () => {
  assert.deepEqual(resumenDescargas(filas), {
    esperados: 2,
    sinDescarga: 1,
    sinConstancia: 1,
    sinOpinion: 1,
    completos: 1,
  })
  // Uno que se descargó hoy y después se puso en «No» tampoco infla los completos.
  assert.equal(resumenDescargas([fila('Hoy', { sinDescarga: true })]).completos, 0)
})

test('sin resultado anterior dice «Sin descarga»; con uno, lo conserva', () => {
  assert.equal(opinionMostrada(filas[2]), 'sin_descarga')
  assert.equal(etiquetaOpinion('sin_descarga'), 'Sin descarga')
  assert.match(claseOpinion('sin_descarga'), /neutro/)
  const negativo = fila('N', { ...vieja, sinDescarga: true, opinionResultado: 'negativo' })
  assert.equal(opinionMostrada(negativo), 'negativo')
  assert.equal(tieneAlerta(negativo), true)
})

test('se ordena con los que están al día y su e.firma sigue avisando', () => {
  assert.deepEqual(
    ordenarPorUrgencia(filas).map((f) => f.nombre),
    ['Falta', 'Al día', 'Sin descarga'],
  )
  assert.equal(tieneAlerta({ ...filas[2], efirmaDias: 5 }), true)
})

test('la pantalla usa esas reglas y explica el motivo', () => {
  const pagina = readFileSync(
    new URL('../src/modulos/sat/pages/MonitoreoSatPage.vue', import.meta.url),
    'utf8',
  )
  assert.match(pagina, /resumenDescargas\(/)
  assert.doesNotMatch(pagina, /f\.constancia !== 'hoy'|f\.opinion === 'pendiente'/)
  assert.match(pagina, /pestaña «Portales»/)
})
