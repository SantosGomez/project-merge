// Rebanada 167: importar el kardex de CONTPAQi. Datos inventados con el acomodo del reporte; nunca uno real.

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import {
  compararSaldos,
  hayAlgoNuevo,
  leerKardex,
  proponerPersona,
  renglonesDeCeldas,
  renglonesDeTextos,
  textoDeRegistros,
} from '../src/modulos/rh/logica/kardexContpaqi.js'
import { crearRhService } from '../src/services/rhService.js'

const leer = (relativa) =>
  readFileSync(new URL(relativa, import.meta.url), 'utf8').replace(/\r\n/g, '\n')

const CABECERA = [
  ['DESPACHO INVENTADO SC'],
  ['Kárdex de vacaciones del empleado al', '26/11/2026'],
  ['**Este reporte realiza cálculos tomando en cuenta si el empleado está finiquitado'],
]
const persona = (clave, nombre) => [
  [`${clave}.${nombre}`],
  ['Antigüedad: 6 Años,0 Meses,17 Dias'],
  ['Contrato tiempo Indeterminado'],
  ['Fecha de Inicio', '08/02/2021', 'Fecha de Termino', '00/00/0000'],
  ['Concepto', 'Fecha registro', 'Fecha inicial', 'Fecha', 'fi', 'nal', 'Tomadas'],
  ['Inicio relacion laboral', '09/11/2020', '0.00', '0.00'],
  ['Aniversario laboral 1° año', '09/11/2021', '6.00', '6.00'],
]
const tomadas = (inicio, fin, dias, saldo) => [
  'Vacaciones tomadas',
  inicio,
  inicio,
  fin,
  dias,
  saldo,
]
const TOTAL = ['Total de Aniversarios', '5.00', '6.00', '1.00']
const COMPLETO = [
  ...CABECERA,
  ...persona('012', 'PRUEBA INVENTADA ROSA'),
  tomadas('20/12/2021', '22/12/2021', '3.00', '3.00'),
  tomadas('07/03/2022', '08/03/2022', '2.00', '1.00'),
  TOTAL,
  ['Totales Gral de Vacaciones', '5.00', '7.08', '2.08'],
]

describe('167: leer el kardex', () => {
  it('saca persona, ingreso, vacaciones y saldo', () => {
    assert.deepEqual(leerKardex(COMPLETO), [
      {
        clave: '012',
        nombre: 'PRUEBA INVENTADA ROSA',
        al: '2026-11-26',
        fecha_ingreso: '2020-11-09',
        tomadas: 5,
        saldo: 1,
        registros: [
          { fecha_inicio: '2021-12-20', fecha_fin: '2021-12-22', dias: 3 },
          { fecha_inicio: '2022-03-07', fecha_fin: '2022-03-08', dias: 2 },
        ],
        problema: '',
      },
    ])
  })

  it('sigue a la misma persona en la hoja siguiente y separa a otra', () => {
    const corte = COMPLETO.length - 3
    const dosHojas = [
      ...COMPLETO.slice(0, corte),
      ...CABECERA,
      ['012.PRUEBA INVENTADA ROSA'],
      ...COMPLETO.slice(corte),
      ...CABECERA,
      ...persona('013', 'OTRA INVENTADA LUIS'),
      ['Total de Aniversarios', '0.00', '6.00', '6.00'],
    ]
    const leidos = leerKardex(dosHojas)
    assert.deepEqual(
      leidos.map((k) => [k.clave, k.registros.length, k.problema]),
      [
        ['012', 2, ''],
        ['013', 0, ''],
      ],
    )
  })

  it('si falta un renglón o una hoja, lo dice y no se puede importar', () => {
    const sinUno = COMPLETO.filter((r) => r[1] !== '07/03/2022')
    assert.match(leerKardex(sinUno)[0].problema, /suman 3 días y el kardex dice 5/)
    const sinTotal = COMPLETO.filter((r) => r !== TOTAL)
    assert.match(leerKardex(sinTotal)[0].problema, /puede faltar una hoja/)
    const ilegible = COMPLETO.map((r) => (r[1] === '07/03/2022' ? r.slice(0, 2) : r))
    assert.match(leerKardex(ilegible)[0].problema, /No se entendió 1 renglón/)
    const sinIngreso = COMPLETO.filter((r) => r[0] !== 'Inicio relacion laboral')
    assert.match(leerKardex(sinIngreso)[0].problema, /relación laboral/)
  })

  it('nunca suma los datos de una persona a la ficha de otra', () => {
    const primera = [
      ...CABECERA,
      ...persona('012', 'UNO INVENTADA ANA'),
      ['Total de Aniversarios', '0.00', '6.00', '6.00'],
    ]
    const segunda = (encabezado) => [
      ...CABECERA,
      [encabezado],
      ['Inicio relacion laboral', '01/02/2019', '0.00', '0.00'],
      tomadas('20/12/2021', '22/12/2021', '3.00', '3.00'),
      ['Total de Aniversarios', '3.00', '6.00', '3.00'],
    ]
    for (const raro of ['A13.DOS INVENTADA LUIS', '013.DOS INVENTADA LUIS Pagina 2']) {
      const leidos = leerKardex([...primera, ...segunda(raro)])
      assert.match(leidos[0].problema, /más de una persona/)
    }
    // La misma clave con otro nombre (una hoja por empresa) es otra persona.
    const repetida = leerKardex([...primera, ...segunda('012.DOS INVENTADA LUIS')])
    assert.deepEqual(
      repetida.map((k) => [k.nombre, k.fecha_ingreso, k.registros.length, k.problema]),
      [
        ['UNO INVENTADA ANA', '2020-11-09', 0, ''],
        ['DOS INVENTADA LUIS', '2019-02-01', 1, ''],
      ],
    )
  })

  it('un archivo que no es un kardex no da nada', () => {
    assert.deepEqual(leerKardex([['Factura'], ['1.Cliente']]), [])
    assert.deepEqual(leerKardex([]), [])
  })

  it('arma los renglones de un PDF aunque los textos lleguen en desorden', () => {
    const t = (str, x, y) => ({ str, transform: [1, 0, 0, 1, x, y] })
    assert.deepEqual(
      renglonesDeTextos([
        t('3.00', 364, 464),
        t('b', 52, 400),
        t('Vacaciones tomadas', 52, 465.2),
        t(' ', 10, 464),
        t('20/12/2021', 163, 464),
      ]),
      [['Vacaciones tomadas', '20/12/2021', '3.00'], ['b']],
    )
  })

  it('lee lo mismo de Excel, con fechas de texto o de Excel y celdas vacías', () => {
    const fecha = (texto) => {
      const [d, m, a] = texto.split('/').map(Number)
      return new Date(Date.UTC(a, m - 1, d))
    }
    const filas = COMPLETO.map((r) =>
      r.flatMap((c) => [
        null,
        /^\d\d\/\d\d\/[1-9]/.test(c) ? fecha(c) : /^\d+\.\d\d$/.test(c) ? Number(c) : c,
      ]),
    )
    assert.deepEqual(leerKardex(renglonesDeCeldas([[null, ''], ...filas])), leerKardex(COMPLETO))
  })
})

describe('167: a quién pertenece', () => {
  const opciones = [
    { value: 1, label: 'Rosa Inventada' },
    { value: 2, label: 'Luis Ñandú de la Peña' },
    { value: 3, label: 'Rosa' },
  ]
  it('compara las palabras sin importar orden ni acentos', () => {
    assert.equal(proponerPersona('PRUEBA INVENTADA ROSA', opciones), 1)
    assert.equal(proponerPersona('ÑANDU DE LA PEÑA LUIS', opciones), 2)
  })
  it('no adivina: sin coincidencia, con una sola palabra o con dos cuentas posibles', () => {
    assert.equal(proponerPersona('OTRA PERSONA', opciones), null)
    assert.equal(proponerPersona('ROSA PEREZ', opciones), null)
    const repetida = [...opciones, { value: 4, label: 'Inventada Rosa' }]
    assert.equal(proponerPersona('PRUEBA INVENTADA ROSA', repetida), null)
  })
})

describe('167: revisar antes de guardar', () => {
  const r = (...que) => que.map((resultado) => ({ resultado }))
  it('resume lo que va a pasar', () => {
    assert.equal(textoDeRegistros(r('nuevo')), '1 vacación nueva')
    assert.equal(
      textoDeRegistros(r('nuevo', 'nuevo', 'ya_estaba', 'rechazado')),
      '2 vacaciones nuevas, 1 que ya estaba y 1 que no se puede registrar',
    )
    const igual = { anterior: '2020-11-09', final: '2020-11-09' }
    assert.equal(hayAlgoNuevo({ ingreso: igual, registros: r('ya_estaba') }), false)
    assert.equal(hayAlgoNuevo({ ingreso: igual, registros: r('nuevo') }), true)
    assert.equal(
      hayAlgoNuevo({ ingreso: { anterior: null, final: '2020-11-09' }, registros: [] }),
      true,
    )
  })

  it('explica la diferencia por días vencidos y pide revisar cualquier otra', () => {
    assert.equal(compararSaldos(44, { saldo: 44, vencidos: 0 }).explicada, true)
    const vencidos = compararSaldos(44, { saldo: 39, vencidos: 5 })
    assert.equal(vencidos.explicada, true)
    assert.match(vencidos.texto, /5 días es por días vencidos/)
    const rara = compararSaldos(44, { saldo: 40, vencidos: 1 })
    assert.equal(rara.explicada, false)
    assert.match(rara.texto, /diferencia de 4 días \(1 día por vencidos\)/)
    assert.equal(compararSaldos(null, { saldo: 1, vencidos: 0 }).explicada, false)
  })

  it('el servicio manda el kardex a la persona elegida', async () => {
    const llamadas = []
    const servicio = crearRhService({
      api: {
        post: async (...a) => {
          llamadas.push(a)
          return { data: { ingreso: {}, registros: [], totales: {} } }
        },
      },
    })
    await servicio.importarKardex(9, { ensayo: true })
    assert.deepEqual(llamadas, [['/rh/vacaciones/empleados/9/kardex', { ensayo: true }]])
  })
})

describe('167: archivos y pantalla', () => {
  it('los lectores cumplen la política de seguridad de producción', () => {
    const archivos = leer('../src/modulos/rh/logica/archivoKardex.js')
    // nginx no conoce «.mjs»: el proceso de pdf.js se empaqueta como .js propio.
    assert.match(archivos, /pdf\.worker\.min\.mjs\?worker'/)
    // El lector de Excel sin procesos aparte: los que crea al vuelo los bloquea `worker-src 'self'`.
    assert.match(archivos, /read-excel-file\/universal-single-thread'/)
  })

  it('el botón solo sale con edición y nadie se elige a sí mismo', () => {
    const pagina = leer('../src/modulos/rh/pages/VacacionesAjustesPage.vue')
    assert.match(pagina, /v-if="puedeEditar"[\s\S]{0,200}label="Importar kardex"/)
    assert.match(
      leer('../src/modulos/rh/components/ImportarKardexDialog.vue'),
      /p\.id !== Number\(session\.id\)/,
    )
  })
})
