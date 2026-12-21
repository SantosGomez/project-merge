import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  repartoDeSolicitud,
  resumenEnVivo,
  textoDePeriodo,
  textoDiasCaducados,
  validarFormularioVacaciones,
} from '../src/modulos/rh/logica/vacaciones.js'

/** Rebanada 145: vacaciones por periodo anual (caducidad a 18 meses, descuento del periodo más antiguo). */
const leer = (r) => readFileSync(fileURLToPath(new URL(r, import.meta.url)), 'utf8')
const HOY = new Date(2026, 11, 21)

const periodo = (numero, dias, desde, caduca, usados = 0, vigente = true) => ({
  numero,
  dias,
  desde,
  caduca,
  tomados: usados,
  pendientes: 0,
  disponibles: vigente ? dias - usados : 0,
  vigente,
})
// Periodo 1 (12 días) caduca el 01-07-2027; periodo 2 (14 días) caduca el 01-07-2028.
const periodos = (usadosEn1 = 0) => [
  periodo(1, 12, '2025-12-31', '2027-07-01', usadosEn1),
  periodo(2, 14, '2026-12-01', '2028-07-01'),
]
const form = (inicio, fin) => ({ fecha_inicio: inicio, fecha_fin: fin, motivo: '' })

describe('145: reparto de una solicitud nueva entre periodos', () => {
  it('toma del periodo más antiguo con saldo', () => {
    assert.deepEqual(repartoDeSolicitud(periodos(), '2026-12-28', 5), {
      partes: [{ numero: 1, dias: 5 }],
      sin_cubrir: 0,
    })
  })
  it('cruza al siguiente periodo cuando el primero no alcanza', () => {
    assert.deepEqual(repartoDeSolicitud(periodos(10), '2026-12-28', 5), {
      partes: [
        { numero: 1, dias: 2 },
        { numero: 2, dias: 3 },
      ],
      sin_cubrir: 0,
    })
  })
  it('un periodo que caduca antes del inicio no se usa (la fecha de caducidad ya no vale)', () => {
    assert.equal(repartoDeSolicitud(periodos(), '2027-06-30', 3).partes[0].numero, 1)
    assert.equal(repartoDeSolicitud(periodos(), '2027-07-01', 3).partes[0].numero, 2)
  })
  it('lo que no cabe queda sin cubrir', () => {
    assert.equal(repartoDeSolicitud(periodos(), '2027-07-05', 20).sin_cubrir, 6)
  })
})

describe('145: texto en vivo con periodos', () => {
  it('dice de qué periodos se descuenta cuando son dos', () => {
    const r = resumenEnVivo(form('28-12-2026', '01-01-2027'), 26, periodos(10))
    assert.equal(r.excede, false)
    assert.match(r.texto, /Son 5 días hábiles\. Te quedarían 21 disponibles\./)
    assert.match(r.texto, /2 días del periodo 1 y 3 días del periodo 2/)
  })
  it('con un solo periodo no repite el periodo', () => {
    const r = resumenEnVivo(form('28-12-2026', '01-01-2027'), 26, periodos())
    assert.doesNotMatch(r.texto, /periodo/)
  })
  it('si empieza cuando caducó el periodo viejo, solo cuenta lo del siguiente', () => {
    const r = resumenEnVivo(form('05-07-2027', '30-07-2027'), 26, periodos())
    assert.equal(r.excede, true)
    assert.match(r.texto, /solo tienes 14 disponibles en esas fechas/)
  })
  it('sin periodos usa el total disponible, como antes', () => {
    assert.equal(resumenEnVivo(form('28-12-2026', '01-01-2027'), 3).excede, true)
  })
})

describe('145: validación con periodos', () => {
  it('rechaza lo que no cabe en los periodos vigentes ese día', () => {
    const r = validarFormularioVacaciones(
      form('05-07-2027', '30-07-2027'),
      26,
      new Date(2027, 6, 1),
      periodos(),
    )
    assert.match(r.errores.fecha_fin, /solo tienes 14 disponibles en esas fechas/)
  })
  it('acepta lo que cabe cruzando periodos', () => {
    const r = validarFormularioVacaciones(form('28-12-2026', '08-01-2027'), 26, HOY, periodos(8))
    assert.equal(r.valido, true)
  })
})

describe('145: textos del desglose por periodo', () => {
  it('periodo vigente: días, lo que queda y la caducidad', () => {
    assert.equal(
      textoDePeriodo(periodo(3, 16, '2025-09-01', '2027-03-01', 6)),
      'Periodo 3 · 16 días · te quedan 10 · caduca el 01-03-2027',
    )
    assert.equal(
      textoDePeriodo(periodo(1, 12, '2025-09-01', '2027-03-01', 11)),
      'Periodo 1 · 12 días · te queda 1 · caduca el 01-03-2027',
    )
  })
  it('periodo caducado: lo que perdiste', () => {
    assert.equal(
      textoDePeriodo(periodo(1, 12, '2024-01-01', '2025-07-01', 5, false)),
      'Periodo 1 · 12 días · caducó el 01-07-2025 · perdiste 7 días',
    )
    assert.equal(
      textoDePeriodo(periodo(2, 14, '2024-01-01', '2025-07-01', 14, false)),
      'Periodo 2 · 14 días · caducó el 01-07-2025 · lo tomaste completo',
    )
  })
  it('total de días perdidos', () => {
    assert.equal(textoDiasCaducados(0), '')
    assert.equal(textoDiasCaducados(1), 'Perdiste 1 día por periodos caducados.')
    assert.equal(textoDiasCaducados(7), 'Perdiste 7 días por periodos caducados.')
  })
})

describe('145: pantallas', () => {
  const tarjeta = leer('../src/modulos/rh/components/SaldoVacacionesCard.vue')
  const dialogo = leer('../src/modulos/rh/components/SolicitudVacacionesDialog.vue')
  const pagina = leer('../src/modulos/rh/pages/MisSolicitudesPage.vue')
  it('la tarjeta lista los periodos', () => {
    assert.match(tarjeta, /textoDePeriodo/)
    assert.match(tarjeta, /saldo\.periodos/)
    assert.match(tarjeta, /textoDiasCaducados/)
    assert.doesNotMatch(tarjeta, /#[0-9a-fA-F]{3,8}\b/)
  })
  it('el diálogo calcula con los periodos', () => {
    assert.match(dialogo, /periodos/)
    assert.match(pagina, /:periodos=/)
  })
})
