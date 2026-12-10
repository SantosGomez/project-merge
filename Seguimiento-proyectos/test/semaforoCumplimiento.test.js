// Rebanada 104b: semáforo del tablero de cumplimientos y ayudas del periodo y del formulario de captura.
// El semáforo no se guarda: se calcula con la fecha local de hoy (nunca UTC).

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'

import {
  ESTADOS_CUMPLIMIENTO,
  datosDeCelda,
  desplazarPeriodo,
  erroresDeCelda,
  etiquetaEstadoCumplimiento,
  formularioDeCelda,
  semaforoDeCumplimiento,
} from '../src/utils/semaforoCumplimiento.js'

// Hoy de las pruebas: 10 de diciembre de 2026, a las 23:30 hora local (cerca de la medianoche a propósito).
const HOY = new Date(2026, 11, 10, 23, 30)

const semaforo = (estado, fechaLimite) =>
  semaforoDeCumplimiento({ estado, fecha_limite: fechaLimite }, HOY)

describe('etiquetas de estado', () => {
  it('los cinco estados tienen su etiqueta visible en español', () => {
    assert.deepEqual(
      ESTADOS_CUMPLIMIENTO.map((e) => [e.value, e.label]),
      [
        ['pendiente', 'Pendiente'],
        ['en_proceso', 'En proceso'],
        ['presentado', 'Presentado'],
        ['pagado', 'Pagado'],
        ['no_aplica', 'No aplica'],
      ],
    )
    assert.equal(etiquetaEstadoCumplimiento('en_proceso'), 'En proceso')
    assert.equal(etiquetaEstadoCumplimiento('otro'), 'Pendiente')
  })
})

describe('semaforoDeCumplimiento', () => {
  it('«Vencido» si la fecha límite ya pasó y no está cumplido', () => {
    for (const estado of ['pendiente', 'en_proceso']) {
      const s = semaforo(estado, '2026-12-09')
      assert.equal(s.clave, 'vencido', estado)
      assert.equal(s.etiqueta, 'Vencido')
      assert.equal(s.dias, -1)
    }
  })

  it('«Vence pronto» de 0 a 3 días restantes (hoy cuenta), con la fecha local aunque sea de noche', () => {
    for (const [fecha, dias] of [
      ['2026-12-10', 0],
      ['2026-12-11', 1],
      ['2026-12-13', 3],
    ]) {
      const s = semaforo('pendiente', fecha)
      assert.equal(s.clave, 'vence-pronto', fecha)
      assert.equal(s.etiqueta, 'Vence pronto')
      assert.equal(s.dias, dias)
    }
  })

  it('con más de 3 días queda «En tiempo»', () => {
    const s = semaforo('en_proceso', '2026-12-14')
    assert.equal(s.clave, 'en-tiempo')
    assert.equal(s.etiqueta, 'En tiempo')
    assert.equal(s.dias, 4)
  })

  it('cruza el fin de mes y de año sin errores de zona horaria', () => {
    const fin = new Date(2026, 11, 31, 8, 0)
    const s = semaforoDeCumplimiento({ estado: 'pendiente', fecha_limite: '2027-01-02' }, fin)
    assert.equal(s.dias, 2)
    assert.equal(s.clave, 'vence-pronto')
  })

  it('presentado o pagado es «Cumplido», aunque la fecha límite ya haya pasado o falte', () => {
    for (const estado of ['presentado', 'pagado']) {
      assert.equal(semaforo(estado, '2026-01-01').clave, 'cumplido', estado)
      assert.equal(semaforo(estado, null).clave, 'cumplido', estado)
    }
    assert.equal(semaforo('pagado', '2026-01-01').etiqueta, 'Cumplido')
  })

  it('«No aplica» es neutro y nunca vence', () => {
    const s = semaforo('no_aplica', '2020-01-01')
    assert.equal(s.clave, 'neutro')
    assert.equal(s.etiqueta, 'No aplica')
  })

  it('sin fecha límite es «Sin fecha» y no lleva semáforo', () => {
    for (const estado of ['pendiente', 'en_proceso']) {
      const s = semaforo(estado, null)
      assert.equal(s.clave, 'sin-fecha', estado)
      assert.equal(s.etiqueta, 'Sin fecha')
      assert.equal(s.dias, null)
    }
  })
})

describe('desplazarPeriodo', () => {
  it('avanza y retrocede de mes cruzando el año', () => {
    assert.equal(desplazarPeriodo('2026-12', 1), '2027-01')
    assert.equal(desplazarPeriodo('2026-01', -1), '2025-12')
    assert.equal(desplazarPeriodo('2026-05', 0), '2026-05')
    assert.equal(desplazarPeriodo('2026-05', -17), '2024-12')
  })
})

describe('formulario de captura', () => {
  const celda = {
    estado: 'presentado',
    fecha_limite: '2026-12-17',
    fecha_cumplimiento: '2026-12-09',
    observaciones: 'Listo',
  }

  it('formularioDeCelda muestra las fechas como DD-MM-AAAA y datosDeCelda las devuelve a AAAA-MM-DD', () => {
    const form = formularioDeCelda(celda)
    assert.deepEqual(form, {
      estado: 'presentado',
      fecha_limite: '17-12-2026',
      fecha_cumplimiento: '09-12-2026',
      observaciones: 'Listo',
    })
    assert.deepEqual(datosDeCelda(form), celda)
  })

  it('datosDeCelda manda null en lo vacío y no manda la fecha de cumplimiento con un estado sin cumplir', () => {
    const datos = datosDeCelda({
      estado: 'en_proceso',
      fecha_limite: '',
      fecha_cumplimiento: '09-12-2026',
      observaciones: '   ',
    })
    assert.deepEqual(datos, {
      estado: 'en_proceso',
      fecha_limite: null,
      fecha_cumplimiento: null,
      observaciones: null,
    })
  })

  it('erroresDeCelda valida fechas reales, que la de cumplimiento no sea futura y el largo de observaciones', () => {
    const base = {
      estado: 'pendiente',
      fecha_limite: '',
      fecha_cumplimiento: '',
      observaciones: '',
    }
    assert.deepEqual(erroresDeCelda(base, HOY), {})
    assert.match(
      erroresDeCelda({ ...base, fecha_limite: '31-02-2026' }, HOY).fecha_limite,
      /fecha/i,
    )
    assert.match(
      erroresDeCelda({ ...base, fecha_limite: '2026-13-01' }, HOY).fecha_limite,
      /DD-MM-AAAA/,
    )
    const futuro = { ...base, estado: 'pagado', fecha_cumplimiento: '11-12-2026' }
    assert.match(erroresDeCelda(futuro, HOY).fecha_cumplimiento, /posterior a hoy/)
    assert.deepEqual(erroresDeCelda({ ...futuro, fecha_cumplimiento: '10-12-2026' }, HOY), {})
    assert.match(
      erroresDeCelda({ ...base, observaciones: 'x'.repeat(1001) }, HOY).observaciones,
      /1000/,
    )
  })
})

describe('desplazarPeriodo: límites del año', () => {
  test('no deja el año fuera de 4 dígitos (el backend rechazaría el periodo)', () => {
    assert.equal(desplazarPeriodo('1000-01', -1), '1000-01')
    assert.equal(desplazarPeriodo('9999-12', 1), '9999-12')
    assert.equal(desplazarPeriodo('1000-02', -1), '1000-01')
  })
})
