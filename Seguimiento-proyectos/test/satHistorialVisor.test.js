import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { primerIntentoDelDia } from '../src/modulos/sat/logica/historialVisor.js'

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

test('el visor usa el primer intento del día', () => {
  const visor = readFileSync(
    new URL('../src/modulos/sat/pages/VisorSatPage.vue', import.meta.url),
    'utf8',
  )
  assert.match(visor, /primerIntentoDelDia\(historial\.value, claveTiene\)/)
})
