import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  admiteGestionarCobros,
  cambiosDeHonorario,
  campoDeCobroConError,
  campoDeHonorarioConError,
  cantidadDeCobros,
  chipDeCobro,
  cobradoDeFila,
  cobradoEnCentavos,
  datosDeAlta,
  datosDeCobro,
  erroresDeCobro,
  erroresDeHonorario,
  espaciosDeCobro,
  estadoDeCobro,
  etiquetaAccionDeCobro,
  etiquetaCobro,
  filtrarFilas,
  formularioDeHonorario,
  lineasDeCobro,
  mesesConPorCobrar,
  montoPrevistoDeCobro,
  partesDelDetalleDeMes,
  porCobrarEnCentavos,
  puedeRegistrarCobro,
  saldoDeFila,
  ultimoCobroDeFila,
} from '../src/utils/honorarios.js'

/*
 * Rebanada 114: el honorario se divide en N cobros (`cantidad_cobros`) y el monto de cada cobro es automático: el saldo
 * entre los cobros que faltan. El cobrado se suma; sin cobros = «Por cobrar»; suma menor al total = «Cobro parcial»;
 * suma igual al total = «Cobrado».
 */

const leer = (relativa) => readFileSync(fileURLToPath(new URL(relativa, import.meta.url)), 'utf8')
const HOY = new Date(2026, 11, 14)

const cobro = (id, fecha, monto) => ({ id, fecha, monto })
const fila = (total, cobros = [], extra = {}) => ({
  id: 1,
  encargado_id: 5,
  honorarios_total: total,
  cantidad_cobros: 2,
  cobros,
  ...extra,
})
const sinCobro = fila('20000.00')
const parcial = fila('20000.00', [cobro(1, '2026-12-01', '10000.00')])
const completo = fila('20000.00', [
  cobro(1, '2026-12-01', '10000.00'),
  cobro(2, '2026-12-10', '10000.00'),
])

describe('fórmula del monto de cada cobro (misma tabla que el backend)', () => {
  // [saldo en centavos, cobros pendientes, monto esperado en centavos]: igual a la prueba de honorarios.test.js.
  const casos = [
    [2000000, 2, 1000000],
    [2000000, 1, 2000000],
    [10000, 3, 3333],
    [6667, 2, 3333],
    [3334, 1, 3334],
    [3000000, 3, 1000000],
    [123456, 1, 123456],
    [1, 2, 0],
    [100, 12, 8],
    [99999999999, 7, 14285714285],
  ]
  for (const [saldo, pendientes, esperado] of casos) {
    it(`${saldo} centavos entre ${pendientes} pendientes = ${esperado}`, () => {
      assert.equal(montoPrevistoDeCobro(saldo, pendientes), esperado)
    })
  }

  it('100.00 en 3 cobros da 33.33, 33.33 y 33.34 (el último toma el sobrante)', () => {
    const f = fila('100.00', [], { cantidad_cobros: 3 })
    assert.deepEqual(
      espaciosDeCobro(f).map((e) => e.monto),
      ['33.33', '33.33', '33.34'],
    )
  })
})

describe('espacios de cobro (lista «Cobro k de N»)', () => {
  it('sin cobros: N espacios pendientes con su monto previsto, que suman el total', () => {
    const espacios = espaciosDeCobro(sinCobro)
    assert.deepEqual(
      espacios.map((e) => [e.numero, e.registrado, e.monto]),
      [
        [1, false, '10000.00'],
        [2, false, '10000.00'],
      ],
    )
  })

  it('con un cobro registrado: ese espacio trae su id y fecha y el pendiente se calcula con el saldo', () => {
    const espacios = espaciosDeCobro(parcial)
    assert.deepEqual(espacios[0], {
      numero: 1,
      registrado: true,
      id: 1,
      fecha: '2026-12-01',
      monto: '10000.00',
    })
    assert.deepEqual(
      [espacios[1].numero, espacios[1].registrado, espacios[1].monto],
      [2, false, '10000.00'],
    )
  })

  it('los montos ya registrados no se reescriben: el pendiente reparte lo que falta (datos de la 113)', () => {
    const vieja = fila('1000.00', [cobro(1, '2026-12-01', '100.00')], { cantidad_cobros: 3 })
    assert.deepEqual(
      espaciosDeCobro(vieja).map((e) => e.monto),
      ['100.00', '450.00', '450.00'],
    )
  })

  it('un honorario cobrado del todo no tiene espacios pendientes', () => {
    assert.equal(espaciosDeCobro(completo).filter((e) => !e.registrado).length, 0)
    assert.equal(puedeRegistrarCobro(completo), false)
    assert.equal(puedeRegistrarCobro(parcial), true)
    assert.equal(puedeRegistrarCobro(sinCobro), true)
  })

  it('sin cantidad_cobros (fila vieja) se toma al menos la cantidad de cobros y 1', () => {
    assert.equal(cantidadDeCobros({ cobros: [] }), 1)
    assert.equal(cantidadDeCobros({ cobros: [cobro(1, '2026-12-01', '1.00')] }), 1)
    assert.equal(cantidadDeCobros({ cobros: [cobro(1, 'x', '1.00'), cobro(2, 'x', '1.00')] }), 2)
    assert.equal(cantidadDeCobros(sinCobro), 2)
  })

  it('el último cobro es el de fecha más reciente (la API los entrega por fecha e id)', () => {
    assert.equal(ultimoCobroDeFila(completo).id, 2)
    assert.equal(ultimoCobroDeFila(sinCobro), null)
  })
})

describe('cobrado, saldo y estado', () => {
  it('el cobrado es la suma de los cobros en centavos exactos y el saldo es lo que falta', () => {
    assert.equal(cobradoDeFila(sinCobro), 0)
    assert.equal(cobradoDeFila(parcial), 1000000)
    assert.equal(saldoDeFila(parcial), 1000000)
    assert.equal(saldoDeFila(completo), 0)
    const centavos = fila('100.00', [
      cobro(1, '2026-12-01', '33.33'),
      cobro(2, '2026-12-02', '33.33'),
      cobro(3, '2026-12-03', '33.34'),
    ])
    assert.equal(cobradoDeFila(centavos), 10000)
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

  it('las líneas bajo el chip dicen el avance «Cobro 1 de 2», cuánto se cobró y cuánto falta', () => {
    assert.deepEqual(lineasDeCobro(sinCobro), ['En 2 cobros'])
    assert.deepEqual(lineasDeCobro(parcial), [
      'Cobro 1 de 2',
      'Cobrado $10,000.00',
      'Falta $10,000.00',
    ])
    assert.deepEqual(lineasDeCobro(completo), ['2 cobros'])
  })

  it('con un solo cobro no hay avance que mostrar: por cobrar queda sin líneas y cobrado dice «1 cobro»', () => {
    const uno = fila('50.00', [], { cantidad_cobros: 1 })
    assert.deepEqual(lineasDeCobro(uno), [])
    const pagado = fila('50.00', [cobro(1, '2026-12-01', '50.00')], { cantidad_cobros: 1 })
    assert.deepEqual(lineasDeCobro(pagado), ['1 cobro'])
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
    fila('400.00', [cobro(2, '2026-12-01', '200.00'), cobro(3, '2026-12-02', '200.00')], { id: 3 }),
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

describe('erroresDeCobro: solo la fecha', () => {
  it('sin errores con la fecha de hoy o anterior', () => {
    assert.deepEqual(erroresDeCobro({ fecha: '14-12-2026' }, HOY), {})
    assert.deepEqual(erroresDeCobro({ fecha: '01-12-2026' }, HOY), {})
  })

  it('la fecha es obligatoria, real y no posterior a hoy', () => {
    assert.match(erroresDeCobro({ fecha: '' }, HOY).fecha, /fecha/)
    assert.match(erroresDeCobro({ fecha: '31-02-2026' }, HOY).fecha, /real/)
    assert.match(erroresDeCobro({ fecha: '15-12-2026' }, HOY).fecha, /posterior a hoy/)
    assert.match(erroresDeCobro({ fecha: '15-12-2026' }, HOY).fecha, /hoy o antes/)
  })

  it('no valida ni pide monto: el monto lo calcula el sistema', () => {
    assert.deepEqual(Object.keys(erroresDeCobro({ fecha: '', monto: 'abc' }, HOY)), ['fecha'])
  })
})

describe('datosDeCobro y errores del backend', () => {
  it('manda solo la fecha como AAAA-MM-DD (sin monto)', () => {
    assert.deepEqual(datosDeCobro({ fecha: '05-12-2026' }), { fecha: '2026-12-05' })
  })

  it('un error del backend sobre la fecha se lleva a su campo; los demás, no', () => {
    const msg = (campo) => `El cobro no es válido sobre el campo ${campo}: Escribe otra cosa`
    assert.equal(campoDeCobroConError(msg('fecha')), 'fecha')
    assert.equal(campoDeCobroConError(msg('cantidad_cobros')), null)
    assert.equal(campoDeCobroConError(msg('monto')), null)
    assert.equal(campoDeCobroConError(undefined), null)
  })
})

describe('formulario: campo «Cobros» (cantidad_cobros)', () => {
  const base = () => ({
    ...formularioDeHonorario(null, '2026-06'),
    encargadoId: 5,
    clienteId: 9,
    concepto: 'Trabajo',
    total: '20,000.00',
    cantidadCobros: '2',
  })

  it('el formulario nuevo parte con 1 cobro y el de editar trae el de la fila', () => {
    assert.equal(formularioDeHonorario(null, '2026-06').cantidadCobros, '1')
    assert.equal(formularioDeHonorario(parcial, '2026-06').cantidadCobros, '2')
    assert.equal(formularioDeHonorario({ cobros: [] }, '2026-06').cantidadCobros, '1')
  })

  it('el alta manda cantidad_cobros como número y solo cambia lo que cambió al editar', () => {
    assert.equal(datosDeAlta(base()).cantidad_cobros, 2)
    const guardada = { ...parcial, periodo: '2026-06-01', concepto: 'Trabajo' }
    assert.deepEqual(
      cambiosDeHonorario(guardada, { ...formularioDeHonorario(guardada, ''), cantidadCobros: '3' }),
      { cantidad_cobros: 3 },
    )
    assert.deepEqual(cambiosDeHonorario(guardada, formularioDeHonorario(guardada, '')), {})
  })

  it('valida un entero de 1 a 12', () => {
    for (const bueno of ['1', '2', '12']) {
      assert.equal(
        erroresDeHonorario({ ...base(), cantidadCobros: bueno }).cantidadCobros,
        undefined,
      )
    }
    for (const malo of ['', '0', '13', '1.5', 'abc', '-1', ' ']) {
      assert.match(
        erroresDeHonorario({ ...base(), cantidadCobros: malo }).cantidadCobros,
        /entero de 1 a 12/,
        `«${malo}»`,
      )
    }
  })

  it('al editar no baja de los cobros ya registrados', () => {
    const f = { ...base(), cantidadCobros: '1' }
    const error = erroresDeHonorario(f, completo).cantidadCobros
    assert.match(error, /2 cobros registrados/)
    assert.match(error, /2 o más/)
  })

  it('al editar no deja un esquema imposible: sin cobro para el saldo, ni cobros pendientes sin saldo', () => {
    // Un cobro de dos registrado y 10,000 por cobrar: pasar a 1 deja el saldo sin cobro donde registrarlo.
    assert.match(
      erroresDeHonorario({ ...base(), cantidadCobros: '1' }, parcial).cantidadCobros,
      /ningún cobro/,
    )
    // Total igual a lo cobrado con cobros pendientes.
    assert.match(
      erroresDeHonorario({ ...base(), total: '10,000.00' }, parcial).total,
      /cobrado completo/,
    )
    // Total menor a lo cobrado.
    assert.match(erroresDeHonorario({ ...base(), total: '9,999.99' }, parcial).total, /ya cobrado/)
    // Cambiar los dos a la vez deja un esquema coherente.
    const junto = erroresDeHonorario(
      { ...base(), cantidadCobros: '1', total: '10,000.00' },
      parcial,
    )
    assert.equal(junto.cantidadCobros, undefined)
    assert.equal(junto.total, undefined)
    // Subir N con saldo por cobrar es válido.
    assert.equal(
      erroresDeHonorario({ ...base(), cantidadCobros: '4' }, parcial).cantidadCobros,
      undefined,
    )
    // Sin tocar total ni cantidad no se revisa (datos de la 113 no bloquean otros cambios).
    const intacto = { ...formularioDeHonorario(completo, ''), encargadoId: 5, clienteId: 9 }
    assert.equal(
      erroresDeHonorario({ ...intacto, concepto: 'Otro' }, completo).cantidadCobros,
      undefined,
    )
  })

  it('un error del backend sobre cantidad_cobros va al campo «Cobros»', () => {
    assert.equal(
      campoDeHonorarioConError('Algo sobre el campo cantidad_cobros: Haz otra cosa'),
      'cantidadCobros',
    )
  })
})

describe('vistas de los cobros en partes iguales: texto', () => {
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

  it('el diálogo se llama «Cobros del honorario» y muestra total, cobrado, saldo y los N cobros', () => {
    assert.match(dialogo, /Cobros del honorario/)
    assert.match(dialogo, /Honorario total \+ IVA/)
    assert.match(dialogo, /Cobrado/)
    assert.match(dialogo, /Falta por cobrar/)
    assert.match(dialogo, /espaciosDeCobro\(/)
    assert.match(dialogo, /Cobro \{\{ espacio\.numero \}\} de \{\{ cantidad \}\}/)
    assert.doesNotMatch(dialogo, /fecha_cobro/)
  })

  it('el diálogo ya no tiene campo de monto: solo la fecha', () => {
    assert.doesNotMatch(dialogo, /honorario-cobro-monto/)
    assert.doesNotMatch(dialogo, /Monto cobrado/)
    assert.doesNotMatch(dialogo, /v-model="monto"/)
    assert.match(dialogo, /for="honorario-cobro-fecha"/)
    assert.match(dialogo, /Registrar cobro/)
  })

  it('el diálogo agrega, edita la fecha y quita cada cobro con su servicio', () => {
    assert.match(dialogo, /agregarCobro\(/)
    assert.match(dialogo, /editarCobro\(/)
    assert.match(dialogo, /quitarCobro\(/)
    assert.match(servicio, /\/cobros/)
  })

  it('el diálogo conserva el patrón: persistent, shake, descartar y calendario sin días futuros', () => {
    assert.match(dialogo, /:persistent="[^"]*hayDatosSinGuardar/)
    assert.match(dialogo, /@shake=/)
    assert.match(dialogo, /¿Descartar los cambios\?/)
    assert.equal((dialogo.match(/<q-date/g) ?? []).length, 1)
    assert.match(dialogo, /:options="diaPermitidoParaCobro"/)
  })

  it('los botones de icono llevan aria-label y tooltip; solo el último cobro se puede quitar', () => {
    assert.match(dialogo, /aria-label="`?Cambiar la fecha del cobro/)
    assert.match(dialogo, /aria-label="`?Quitar el cobro/)
    assert.match(dialogo, /No se puede deshacer/)
    assert.match(dialogo, /espacio\.id === ultimoId/)
    assert.match(dialogo, /Solo se puede quitar el último cobro/)
  })

  it('quitar un cobro pide confirmación', () => {
    assert.match(dialogo, /¿Quitar este cobro\?/)
  })

  it('el formulario tiene el campo «Cobros» con su ayuda y sin campos de cobro por fecha', () => {
    assert.match(form, /for="honorario-cobros"/)
    assert.match(form, /v-model="form\.cantidadCobros"/)
    assert.match(
      form,
      /En cuántos cobros se divide este honorario\. Cada cobro vale una parte igual\./,
    )
    assert.match(form, /errorDeCampo\('cantidadCobros'\)/)
    assert.match(form, /erroresDeHonorario\(form, props\.honorario\)/)
    assert.doesNotMatch(form, /fechaCobro/)
    assert.doesNotMatch(form, /fecha_cobro/)
    assert.equal((form.match(/<q-date/g) ?? []).length, 2)
  })

  it('el resumen del año muestra el cobrado además del por cobrar', () => {
    assert.match(pagina, /cobradoEnCentavos\(/)
    assert.match(pagina, />Cobrado</)
  })
})
