import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  chipDeCobro,
  erroresDeCobro,
  erroresDeHonorario,
  estadoDeCobro,
  etiquetaCobro,
  fechasDeCobro,
  filtrarFilas,
  formularioDeHonorario,
  mesesConPorCobrar,
  porCobrarEnCentavos,
  campoDeHonorarioConError,
} from '../src/utils/honorarios.js'

/*
 * Rebanada 111: el cobro se divide en dos fechas. Cobrado = las dos; una sola = «1 de 2 cobros»; ninguna = «Por cobrar».
 */

const leer = (relativa) => readFileSync(fileURLToPath(new URL(relativa, import.meta.url)), 'utf8')
const HOY = new Date(2026, 11, 14)

const sinCobro = { fecha_cobro_1: null, fecha_cobro_2: null }
const parcial = { fecha_cobro_1: '2026-12-01', fecha_cobro_2: null }
const completo = { fecha_cobro_1: '2026-12-01', fecha_cobro_2: '2026-12-10' }

describe('estado del cobro', () => {
  it('cobrado solo con las dos fechas; con una es parcial; sin ninguna, por cobrar', () => {
    assert.equal(estadoDeCobro(sinCobro), 'por_cobrar')
    assert.equal(estadoDeCobro(parcial), 'parcial')
    assert.equal(estadoDeCobro(completo), 'cobrado')
    assert.equal(estadoDeCobro({}), 'por_cobrar')
  })

  it('el chip usa texto, icono y color distintos por estado', () => {
    assert.equal(chipDeCobro(sinCobro).etiqueta, 'Por cobrar')
    assert.equal(chipDeCobro(parcial).etiqueta, '1 de 2 cobros')
    assert.equal(chipDeCobro(completo).etiqueta, 'Cobrado')
    assert.equal(chipDeCobro(completo).icon, 'check_circle')
    assert.equal(chipDeCobro(completo).color, 'dg-exito-fondo')
    assert.notEqual(chipDeCobro(parcial).icon, chipDeCobro(completo).icon)
    assert.equal(chipDeCobro(parcial).etiqueta, etiquetaCobro(parcial))
  })

  it('las fechas de cobro salen en DD-MM-AAAA y solo las que existen', () => {
    assert.deepEqual(fechasDeCobro(sinCobro), [])
    assert.deepEqual(fechasDeCobro(parcial), [{ numero: 1, fecha: '01-12-2026' }])
    assert.deepEqual(fechasDeCobro(completo), [
      { numero: 1, fecha: '01-12-2026' },
      { numero: 2, fecha: '10-12-2026' },
    ])
  })
})

describe('filtros y «Por cobrar» con el cobro en dos partes', () => {
  const filas = [
    { id: 1, encargado_id: 5, honorarios_total: '100.00', ...sinCobro },
    { id: 2, encargado_id: 5, honorarios_total: '200.00', ...parcial },
    { id: 3, encargado_id: 5, honorarios_total: '400.00', ...completo },
  ]

  it('un cobro parcial sigue por cobrar; solo cobrado = las dos fechas', () => {
    const ids = (cobro) => filtrarFilas(filas, { encargado: 'todos', cobro }).map((f) => f.id)
    assert.deepEqual(ids('por_cobrar'), [1, 2])
    assert.deepEqual(ids('cobrados'), [3])
    assert.deepEqual(ids('todos'), [1, 2, 3])
  })

  it('«Por cobrar» suma el honorario completo de las filas sin las dos fechas', () => {
    assert.equal(porCobrarEnCentavos(filas), 30000)
  })

  it('un mes con un cobro parcial cuenta como mes con pendientes', () => {
    const meses = [
      { periodo: '2026-04', honorarios: [filas[2]] },
      { periodo: '2026-05', honorarios: [filas[1]] },
    ]
    assert.deepEqual(mesesConPorCobrar(meses, { encargado: 'todos', cobro: 'todos' }), ['2026-05'])
  })
})

describe('erroresDeCobro', () => {
  it('sin errores: solo la 1, o la 2 igual o posterior a la 1', () => {
    assert.deepEqual(erroresDeCobro('01-12-2026', '', HOY), {})
    assert.deepEqual(erroresDeCobro('01-12-2026', '01-12-2026', HOY), {})
    assert.deepEqual(erroresDeCobro('01-12-2026', '10-12-2026', HOY), {})
    assert.deepEqual(erroresDeCobro('', '', HOY), {})
  })

  it('cada fecha debe ser real y no posterior a hoy', () => {
    assert.match(erroresDeCobro('31-02-2026', '', HOY).fechaCobro1, /fecha real/)
    assert.match(erroresDeCobro('15-12-2026', '', HOY).fechaCobro1, /posterior a hoy/)
    assert.match(erroresDeCobro('01-12-2026', '31-02-2026', HOY).fechaCobro2, /fecha real/)
    assert.match(erroresDeCobro('01-12-2026', '15-12-2026', HOY).fechaCobro2, /posterior a hoy/)
  })

  it('el cobro 2 no existe sin el 1 ni va antes que él', () => {
    assert.match(erroresDeCobro('', '10-12-2026', HOY).fechaCobro2, /cobro 1/)
    assert.match(erroresDeCobro('10-12-2026', '01-12-2026', HOY).fechaCobro2, /anterior/)
  })

  it('con el cobro 1 obligatorio (diálogo) vacío es error', () => {
    assert.match(erroresDeCobro('', '', HOY, { cobro1Obligatorio: true }).fechaCobro1, /cobro 1/)
  })
})

describe('formulario con las dos fechas', () => {
  const fila = {
    periodo: '2026-06-01',
    encargado_id: 5,
    cliente_id: 9,
    caso_id: null,
    concepto: 'Trabajo',
    honorarios_total: '100.00',
    pct_encargado: '0.00',
    pct_equipo: '0.00',
    pct_alex: '0.00',
    pct_otros: '0.00',
    minutos_trabajo: null,
    ...completo,
  }

  it('lee las dos fechas de la fila en DD-MM-AAAA', () => {
    const f = formularioDeHonorario(fila, '2026-06')
    assert.equal(f.fechaCobro1, '01-12-2026')
    assert.equal(f.fechaCobro2, '10-12-2026')
  })

  it('el formulario marca el cobro 2 sin el 1 y el 2 anterior al 1', () => {
    const base = formularioDeHonorario(fila, '2026-06')
    const sinUno = erroresDeHonorario({ ...base, fechaCobro1: '', fechaCobro2: '10-12-2026' })
    assert.match(sinUno.fechaCobro2, /cobro 1/)
    const antes = erroresDeHonorario({
      ...base,
      fechaCobro1: '10-12-2026',
      fechaCobro2: '01-12-2026',
    })
    assert.match(antes.fechaCobro2, /anterior/)
    assert.equal(erroresDeHonorario(base).fechaCobro2, undefined)
  })

  it('un error del backend sobre fecha_cobro_2 se lleva al campo del cobro 2', () => {
    const msg =
      'El cobro 2 no puede existir sin el cobro 1 sobre el campo fecha_cobro_2: Escribe primero'
    assert.equal(campoDeHonorarioConError(msg), 'fechaCobro2')
  })
})

describe('vistas del cobro en dos partes: texto', () => {
  const mes = leer('../src/components/HonorariosMes.vue')
  const cobro = leer('../src/components/HonorarioCobroDialog.vue')
  const form = leer('../src/components/HonorarioFormDialog.vue')

  it('tabla y tarjetas usan el chip y las fechas de cobro de utils', () => {
    assert.match(mes, /chipDeCobro\(/)
    assert.match(mes, /fechasDeCobro\(/)
    assert.doesNotMatch(mes, /fila\.fecha_cobro\b(?!_)/)
    assert.doesNotMatch(mes, /row\.fecha_cobro\b(?!_)/)
  })

  it('el diálogo de cobro tiene dos fechas con su calendario y su etiqueta', () => {
    assert.match(cobro, /for="honorario-cobro-fecha-1"/)
    assert.match(cobro, /for="honorario-cobro-fecha-2"/)
    assert.equal((cobro.match(/<q-date/g) ?? []).length, 2)
    assert.match(cobro, /Registrar cobro/)
    assert.doesNotMatch(cobro, /fecha_cobro:/)
  })

  it('el formulario tiene las dos fechas de cobro', () => {
    assert.match(form, /v-model="form\.fechaCobro1"/)
    assert.match(form, /v-model="form\.fechaCobro2"/)
    assert.equal((form.match(/<q-date/g) ?? []).length, 4)
  })
})
