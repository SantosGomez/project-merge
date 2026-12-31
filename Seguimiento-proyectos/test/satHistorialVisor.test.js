import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  agruparPorMes,
  historialConCambios,
  primerIntentoDelDia,
} from '../src/modulos/sat/logica/historialVisor.js'

// Rebanada 176: el visor de PDFs muestra un registro por día, el del primer intento que obtuvo el documento.

const rev = (id, fechaRevision, tieneConstancia = true, tieneOpinion = true) => ({
  id,
  fechaRevision,
  tieneConstancia,
  tieneOpinion,
})
const ids = (lista) => lista.map((r) => r.id)

test('si salió a las 7:00, los reintentos de ese día no aparecen', () => {
  const historial = [
    rev(5, '2026-12-24 13:30:00'),
    rev(4, '2026-12-24 10:30:00'),
    rev(3, '2026-12-24 07:00:00'),
    rev(2, '2026-12-23 10:30:00'),
    rev(1, '2026-12-23 07:00:00'),
  ]
  assert.deepEqual(ids(primerIntentoDelDia(historial, 'tieneConstancia')), [3, 1])
})

test('si el de las 7:00 falló, queda el primero que sí lo obtuvo, por cada documento', () => {
  const historial = [
    rev(3, '2026-12-22 13:30:00'),
    rev(2, '2026-12-22 10:30:00', true, false),
    rev(1, '2026-12-22 07:00:00', false, false),
  ]
  assert.deepEqual(ids(primerIntentoDelDia(historial, 'tieneConstancia')), [2])
  assert.deepEqual(ids(primerIntentoDelDia(historial, 'tieneOpinion')), [3])
})

test('el orden de llegada no importa, el día es el local y una fecha ilegible no se oculta', () => {
  const temprano = new Date(2026, 11, 24, 7, 0).toISOString()
  const noche = new Date(2026, 11, 24, 20, 0).toISOString() // en UTC ya es el día 25
  assert.deepEqual(
    ids(primerIntentoDelDia([rev(1, temprano), rev(2, noche)], 'tieneConstancia')),
    [1],
  )
  assert.deepEqual(
    ids(primerIntentoDelDia([rev(1, null), rev(2, 'x'), rev(3, 'x')], 'tieneConstancia')),
    [1, 2, 3],
  )
  assert.deepEqual(primerIntentoDelDia([], 'tieneConstancia'), [])
})

test('el visor usa la lista con cambios, sin menú desplegable de fechas', () => {
  const visor = readFileSync(
    new URL('../src/modulos/sat/pages/VisorSatPage.vue', import.meta.url),
    'utf8',
  )
  assert.match(
    visor,
    /historialConCambios\(\s*esImss\.value \? historialImss\.value : historial\.value/,
  )
  assert.match(visor, /<HistorialSat/)
  assert.doesNotMatch(visor, /visor-sat__fecha-select/)
})

// Rebanada 177: lista por mes con los cambios marcados.

const dato = (id, fechaRevision, extra = {}) => ({
  ...rev(id, fechaRevision),
  opinionResultado: 'positivo',
  estatus: 'ACTIVO',
  regimenes: ['General'],
  codigoPostal: '88630',
  ...extra,
})

test('historialConCambios: dice qué cambió frente al día anterior', () => {
  const filas = historialConCambios(
    [
      dato(4, '2026-12-24 07:00:00', { opinionResultado: 'negativo', regimenes: ['RESICO'] }),
      dato(3, '2026-12-23 07:00:00', { estatus: 'SUSPENDIDO', codigoPostal: '88000' }),
      dato(2, '2026-12-22 07:00:00', { estatus: 'Activo' }),
      dato(1, '2026-12-21 07:00:00'),
    ],
    'tieneConstancia',
  )
  assert.deepEqual(ids(filas), [4, 3, 2, 1])
  assert.deepEqual(filas[3].cambios, [], 'el primero no tiene con qué compararse')
  assert.deepEqual(filas[2].cambios, [], 'mayúsculas distintas no son un cambio')
  assert.deepEqual(filas[1].cambios, [
    'Estatus: de activo a suspendido',
    'Código postal: de 88630 a 88000',
  ])
  assert.deepEqual(filas[0].cambios, [
    'Opinión 32-D: de positivo a negativo',
    'Estatus: de suspendido a activo',
    'Cambió el régimen fiscal',
    'Código postal: de 88000 a 88630',
  ])
})

test('historialConCambios: un dato que falta no es un cambio y se compara con el último conocido', () => {
  const vacio = { opinionResultado: null, estatus: '—', regimenes: [], codigoPostal: null }
  const filas = historialConCambios(
    [
      dato(4, '2026-12-24 07:00:00', { estatus: 'SUSPENDIDO' }),
      dato(3, '2026-12-23 07:00:00', vacio),
      dato(2, '2026-12-22 07:00:00', { regimenes: ['B', 'A'] }),
      dato(1, '2026-12-21 07:00:00', { regimenes: ['A', 'B'] }),
    ],
    'tieneConstancia',
  )
  assert.deepEqual(filas[1].cambios, [])
  assert.deepEqual(filas[2].cambios, [], 'el orden de los regímenes no importa')
  assert.ok(filas[0].cambios.includes('Estatus: de activo a suspendido'))
})

test('agruparPorMes: un grupo por mes, en el orden recibido', () => {
  const grupos = agruparPorMes([
    rev(4, '2026-12-24 07:00:00'),
    rev(3, '2026-12-01 07:00:00'),
    rev(2, '2025-12-31 07:00:00'),
    rev(1, null),
  ])
  assert.deepEqual(
    grupos.map((g) => [g.titulo, ids(g.filas)]),
    [
      ['Diciembre 2026', [4, 3]],
      ['Diciembre 2025', [2]],
      ['Sin fecha', [1]],
    ],
  )
})
