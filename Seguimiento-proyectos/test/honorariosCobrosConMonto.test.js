import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  admiteGestionarCobros,
  campoDeCobroConError,
  chipDeCobro,
  cobradoDeFila,
  cobradoEnCentavos,
  datosDeCobro,
  erroresDeCobroNuevo,
  estadoDeCobro,
  etiquetaAccionDeCobro,
  etiquetaCobro,
  filtrarFilas,
  formularioDeHonorario,
  lineasDeCobro,
  mesesConPorCobrar,
  partesDelDetalleDeMes,
  porCobrarEnCentavos,
  saldoDeFila,
} from '../src/utils/honorarios.js'

/*
 * Rebanada 113: los cobros llevan fecha y monto, en cantidad libre. El cobrado se suma; sin cobros = «Por cobrar»;
 * suma menor al total = «Cobro parcial»; suma igual al total = «Cobrado».
 */

const leer = (relativa) => readFileSync(fileURLToPath(new URL(relativa, import.meta.url)), 'utf8')
const HOY = new Date(2026, 11, 14)

const cobro = (id, fecha, monto) => ({ id, fecha, monto })
const fila = (total, cobros = [], extra = {}) => ({
  id: 1,
  encargado_id: 5,
  honorarios_total: total,
  cobros,
  ...extra,
})
const sinCobro = fila('20000.00')
const parcial = fila('20000.00', [cobro(1, '2026-12-01', '10000.00')])
const completo = fila('20000.00', [
  cobro(1, '2026-12-01', '10000.00'),
  cobro(2, '2026-12-10', '10000.00'),
])

describe('cobrado, saldo y estado', () => {
  it('el cobrado es la suma de los cobros en centavos exactos y el saldo es lo que falta', () => {
    assert.equal(cobradoDeFila(sinCobro), 0)
    assert.equal(cobradoDeFila(parcial), 1000000)
    assert.equal(saldoDeFila(parcial), 1000000)
    assert.equal(saldoDeFila(completo), 0)
    const centavos = fila('100.10', [
      cobro(1, '2026-12-01', '33.37'),
      cobro(2, '2026-12-02', '33.37'),
      cobro(3, '2026-12-03', '33.36'),
    ])
    assert.equal(cobradoDeFila(centavos), 10010)
    assert.equal(saldoDeFila(centavos), 0)
    assert.equal(cobradoDeFila({ honorarios_total: '10.00' }), 0, 'sin cobros en la fila')
  })

  it('sin cobros es por cobrar; con suma menor al total, parcial; con suma igual al total, cobrado', () => {
    assert.equal(estadoDeCobro(sinCobro), 'por_cobrar')
    assert.equal(estadoDeCobro(parcial), 'parcial')
    assert.equal(estadoDeCobro(completo), 'cobrado')
    assert.equal(estadoDeCobro({}), 'por_cobrar')
    assert.equal(estadoDeCobro(fila('0.00')), 'por_cobrar')
  })

  it('un centavo menos que el total sigue siendo parcial', () => {
    const casi = fila('100.00', [cobro(1, '2026-12-01', '99.99')])
    assert.equal(estadoDeCobro(casi), 'parcial')
    assert.equal(saldoDeFila(casi), 1)
  })

  it('el chip usa texto, icono y color distintos por estado', () => {
    assert.equal(chipDeCobro(sinCobro).etiqueta, 'Por cobrar')
    assert.equal(chipDeCobro(parcial).etiqueta, 'Cobro parcial')
    assert.equal(chipDeCobro(completo).etiqueta, 'Cobrado')
    assert.equal(chipDeCobro(completo).icon, 'check_circle')
    assert.equal(chipDeCobro(completo).color, 'dg-exito-fondo')
    assert.notEqual(chipDeCobro(parcial).icon, chipDeCobro(completo).icon)
    assert.equal(chipDeCobro(parcial).etiqueta, etiquetaCobro(parcial))
  })

  it('las líneas bajo el chip dicen cuánto se cobró y cuánto falta, o cuántos cobros fueron', () => {
    assert.deepEqual(lineasDeCobro(sinCobro), [])
    assert.deepEqual(lineasDeCobro(parcial), ['Cobrado $10,000.00', 'Falta $10,000.00'])
    assert.deepEqual(lineasDeCobro(completo), ['2 cobros'])
    assert.deepEqual(lineasDeCobro(fila('50.00', [cobro(1, '2026-12-01', '50.00')])), ['1 cobro'])
  })

  it('la acción de la fila es «Registrar cobro» y, ya cobrado del todo, «Ver cobros»', () => {
    assert.equal(etiquetaAccionDeCobro(sinCobro), 'Registrar cobro')
    assert.equal(etiquetaAccionDeCobro(parcial), 'Registrar cobro')
    assert.equal(etiquetaAccionDeCobro(completo), 'Ver cobros')
  })

  it('con nivel edicion siempre se pueden gestionar los cobros (también para corregir uno cobrado)', () => {
    const sesion = (nivel) => ({ permisos: { seguimiento: { honorarios: nivel } } })
    assert.equal(admiteGestionarCobros(sesion('edicion'), completo), true)
    assert.equal(admiteGestionarCobros(sesion('edicion'), sinCobro), true)
    assert.equal(admiteGestionarCobros(sesion('lectura'), sinCobro), false)
    assert.equal(admiteGestionarCobros(sesion('sin_acceso'), sinCobro), false)
  })
})

describe('filtros, «Por cobrar» y «Cobrado» con cobros parciales', () => {
  const filas = [
    fila('100.00', [], { id: 1 }),
    fila('200.00', [cobro(1, '2026-12-01', '50.00')], { id: 2 }),
    fila('400.00', [cobro(2, '2026-12-01', '400.00')], { id: 3 }),
  ]

  it('«Por cobrar» incluye los parciales y «Cobrados» solo los completos', () => {
    const ids = (c) => filtrarFilas(filas, { encargado: 'todos', cobro: c }).map((f) => f.id)
    assert.deepEqual(ids('por_cobrar'), [1, 2])
    assert.deepEqual(ids('cobrados'), [3])
    assert.deepEqual(ids('todos'), [1, 2, 3])
  })

  it('«Por cobrar» suma el saldo real y «Cobrado» lo ya cobrado', () => {
    assert.equal(porCobrarEnCentavos(filas), 10000 + 15000)
    assert.equal(cobradoEnCentavos(filas), 5000 + 40000)
  })

  it('el encabezado del mes muestra el saldo, no el monto completo del parcial', () => {
    const partes = partesDelDetalleDeMes([filas[1]], false)
    assert.equal(partes.porCobrar, 'Por cobrar $150.00')
    assert.equal(partesDelDetalleDeMes([filas[2]], false).porCobrar, null)
  })

  it('un mes con un cobro parcial cuenta como mes con pendientes', () => {
    const meses = [
      { periodo: '2026-04', honorarios: [filas[2]] },
      { periodo: '2026-05', honorarios: [filas[1]] },
    ]
    assert.deepEqual(mesesConPorCobrar(meses, { encargado: 'todos', cobro: 'todos' }), ['2026-05'])
  })
})

describe('erroresDeCobroNuevo', () => {
  const saldo = 1000000
  it('sin errores con fecha de hoy o anterior y monto dentro del saldo', () => {
    assert.deepEqual(
      erroresDeCobroNuevo({ fecha: '14-12-2026', monto: '10,000.00' }, saldo, HOY),
      {},
    )
    assert.deepEqual(erroresDeCobroNuevo({ fecha: '01-12-2026', monto: '0.01' }, saldo, HOY), {})
  })

  it('la fecha es obligatoria, real y no posterior a hoy', () => {
    assert.match(erroresDeCobroNuevo({ fecha: '', monto: '1' }, saldo, HOY).fecha, /fecha/)
    assert.match(erroresDeCobroNuevo({ fecha: '31-02-2026', monto: '1' }, saldo, HOY).fecha, /real/)
    assert.match(
      erroresDeCobroNuevo({ fecha: '15-12-2026', monto: '1' }, saldo, HOY).fecha,
      /posterior a hoy/,
    )
  })

  it('el monto es obligatorio, mayor a cero y con máximo 2 decimales', () => {
    const error = (monto) => erroresDeCobroNuevo({ fecha: '14-12-2026', monto }, saldo, HOY).monto
    assert.match(error(''), /monto/)
    assert.match(error('0'), /mayor a cero/)
    assert.match(error('0.00'), /mayor a cero/)
    assert.match(error('abc'), /máximo 2 decimales/)
    assert.match(error('1.234'), /máximo 2 decimales/)
    assert.match(error('-5'), /máximo 2 decimales/)
  })

  it('un monto que pasa del saldo dice cuánto falta (en vivo, antes de enviar)', () => {
    const error = erroresDeCobroNuevo({ fecha: '14-12-2026', monto: '10,000.01' }, saldo, HOY).monto
    assert.match(error, /pasa/)
    assert.match(error, /\$10,000\.00/)
    assert.equal(
      erroresDeCobroNuevo({ fecha: '14-12-2026', monto: '10,000.00' }, saldo, HOY).monto,
      undefined,
    )
    assert.match(
      erroresDeCobroNuevo({ fecha: '14-12-2026', monto: '1' }, 0, HOY).monto,
      /ya está cobrado/,
    )
  })
})

describe('datosDeCobro y errores del backend', () => {
  it('manda la fecha como AAAA-MM-DD y el monto sin comas y con dos decimales', () => {
    assert.deepEqual(datosDeCobro({ fecha: '05-12-2026', monto: '10,000' }), {
      fecha: '2026-12-05',
      monto: '10000.00',
    })
  })

  it('un error del backend sobre fecha o monto se lleva a su campo', () => {
    const msg = (campo) => `El cobro pasa del total sobre el campo ${campo}: Escribe menos`
    assert.equal(campoDeCobroConError(msg('monto')), 'monto')
    assert.equal(campoDeCobroConError(msg('fecha')), 'fecha')
    assert.equal(campoDeCobroConError(msg('periodo')), null)
    assert.equal(campoDeCobroConError(undefined), null)
  })
})

describe('el formulario de editar ya no tiene fechas de cobro', () => {
  it('formularioDeHonorario no trae fechaCobro1 ni fechaCobro2', () => {
    const f = formularioDeHonorario(null, '2026-06')
    assert.equal('fechaCobro1' in f, false)
    assert.equal('fechaCobro2' in f, false)
  })
})

describe('vistas de los cobros con monto: texto', () => {
  const mes = leer('../src/components/HonorariosMes.vue')
  const dialogo = leer('../src/components/HonorarioCobroDialog.vue')
  const form = leer('../src/components/HonorarioFormDialog.vue')
  const pagina = leer('../src/pages/HonorariosPage.vue')
  const servicio = leer('../src/services/honorarioService.js')

  it('tabla y tarjetas usan el chip y las líneas de cobro de utils, sin columna nueva', () => {
    assert.match(mes, /chipDeCobro\(/)
    assert.match(mes, /lineasDeCobro\(/)
    assert.doesNotMatch(mes, /fecha_cobro/)
    assert.equal((mes.match(/name: '/g) ?? []).length, 12, 'la tabla conserva sus 12 columnas')
  })

  it('el diálogo se llama «Cobros del honorario» y muestra total, cobrado y saldo', () => {
    assert.match(dialogo, /Cobros del honorario/)
    assert.match(dialogo, /Honorario total \+ IVA/)
    assert.match(dialogo, /Cobrado/)
    assert.match(dialogo, /Falta por cobrar/)
    assert.doesNotMatch(dialogo, /fecha_cobro/)
  })

  it('el diálogo agrega, edita y quita cada cobro con su servicio', () => {
    assert.match(dialogo, /agregarCobro\(/)
    assert.match(dialogo, /editarCobro\(/)
    assert.match(dialogo, /quitarCobro\(/)
    assert.match(servicio, /\/cobros/)
  })

  it('el diálogo conserva el patrón: persistent, shake, descartar, label for y calendario', () => {
    assert.match(dialogo, /:persistent="[^"]*hayDatosSinGuardar/)
    assert.match(dialogo, /@shake=/)
    assert.match(dialogo, /¿Descartar los cambios\?/)
    assert.match(dialogo, /for="honorario-cobro-fecha"/)
    assert.match(dialogo, /for="honorario-cobro-monto"/)
    assert.equal((dialogo.match(/<q-date/g) ?? []).length, 1)
    assert.match(dialogo, /formatearMontoEnCampo/)
  })

  it('los botones de icono del diálogo (editar y quitar) llevan aria-label y tooltip', () => {
    assert.match(dialogo, /aria-label="`?Editar el cobro/)
    assert.match(dialogo, /aria-label="`?Quitar el cobro/)
    assert.match(dialogo, /No se puede deshacer/)
  })

  it('quitar un cobro pide confirmación', () => {
    assert.match(dialogo, /¿Quitar este cobro\?/)
  })

  it('el formulario de editar ya no tiene campos de cobro', () => {
    assert.doesNotMatch(form, /fechaCobro/)
    assert.doesNotMatch(form, /fecha_cobro/)
    assert.equal((form.match(/<q-date/g) ?? []).length, 2)
  })

  it('el resumen del año muestra el cobrado además del por cobrar', () => {
    assert.match(pagina, /cobradoEnCentavos\(/)
    assert.match(pagina, />Cobrado</)
  })
})
