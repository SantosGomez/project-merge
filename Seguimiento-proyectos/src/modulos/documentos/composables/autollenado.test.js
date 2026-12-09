import { test, describe } from 'node:test'
import assert from 'node:assert/strict'

import {
  CAMPOS_AUTOLLENADO,
  aplicarUltimaRecepcion,
  contadorPropuesto,
  resumenUltimaRecepcion,
} from './autollenado.js'

const formVacio = () => ({
  empresaDca: null,
  cliente: null,
  asunto: '',
  departamento: null,
  tiposDocumento: [],
  periodo: '2026-11',
  prioridad: 'MEDIA',
  fechaLimiteSla: '2026-11-20',
  contadorAsignado: null,
  viaEntrega: 'Digital',
  notificarCorreo: false,
  archivos: ['doc.pdf'],
  observaciones: '',
})

const CATALOGOS = {
  empresas: [{ nombre: 'Grupo Delgrow' }],
  departamentos: [{ nombre: 'Contabilidad' }],
  tiposDocumento: [{ nombre: 'Facturas' }, { nombre: 'Estados de cuenta' }],
  contadores: [{ id: 13 }],
}
const ULTIMA = {
  asunto: 'Entrega mensual',
  empresa: 'Grupo Delgrow',
  departamento: 'Contabilidad',
  tiposDocumento: ['Estados de cuenta', 'Facturas'],
  prioridad: 'ALTA',
  contadorId: 13,
  viaEntrega: 'PRESENCIAL',
  notificarCorreo: true,
  numCarpetas: 2,
}

describe('autollenado — campos que se llenan', () => {
  test('nunca incluye periodo, firmas, archivos ni observaciones', () => {
    for (const excluido of [
      'periodo',
      'archivos',
      'firmaCliente',
      'firmaRecepcion',
      'observaciones',
    ]) {
      assert.equal(
        CAMPOS_AUTOLLENADO.includes(excluido),
        false,
        `${excluido} no puede estar en el autollenado`,
      )
    }
  })
})

describe('aplicarUltimaRecepcion', () => {
  test('repite la última recepción sin tocar periodo, archivos, observaciones ni firmas', () => {
    const form = { ...formVacio(), observaciones: 'nota de hoy', numCarpetas: null }
    const aplicado = aplicarUltimaRecepcion(ULTIMA, form, CATALOGOS)

    assert.equal(aplicado, true)
    assert.equal(form.empresaDca, 'Grupo Delgrow')
    assert.equal(form.asunto, 'Entrega mensual')
    assert.equal(form.departamento, 'Contabilidad')
    assert.deepEqual(form.tiposDocumento, ['Estados de cuenta', 'Facturas'])
    assert.notEqual(form.tiposDocumento, ULTIMA.tiposDocumento, 'la lista es una copia')
    assert.equal(form.prioridad, 'ALTA')
    assert.equal(form.contadorAsignado, 13)
    assert.equal(form.viaEntrega, 'Físico', 'la vía guardada se traduce a la opción del formulario')
    assert.equal(form.numCarpetas, 2)
    assert.equal(form.notificarCorreo, true)

    assert.equal(form.periodo, '2026-11')
    assert.deepEqual(form.archivos, ['doc.pdf'])
    assert.equal(form.observaciones, 'nota de hoy')
  })

  test('lo que ya no está en los catálogos se deja como estaba', () => {
    const form = formVacio()
    aplicarUltimaRecepcion(
      {
        ...ULTIMA,
        empresa: 'DCA Viejo',
        departamento: 'Legal',
        tiposDocumento: ['Otro'],
        contadorId: 99,
      },
      form,
      CATALOGOS,
    )
    assert.equal(form.empresaDca, null)
    assert.equal(form.departamento, null)
    assert.deepEqual(form.tiposDocumento, [])
    assert.equal(form.contadorAsignado, null)
  })

  test('sin última recepción no toca el formulario y devuelve false', () => {
    const form = formVacio()
    const copia = JSON.parse(JSON.stringify(form))
    assert.equal(aplicarUltimaRecepcion(null, form, CATALOGOS), false)
    assert.deepEqual(form, copia)
  })
})

describe('contadorPropuesto: el contador habitual del cliente', () => {
  const contadores = [
    { id: 13, nombre: 'C.P. Ana Martínez' },
    { id: 14, nombre: 'C.P. Luis Pérez' },
  ]

  test('propone el contador habitual del cliente si está en el catálogo de contadores', () => {
    assert.equal(contadorPropuesto({ id: 1, contadorId: 14 }, contadores), 14)
  })

  test('sin contador habitual, o con uno que ya no es contador de documentos, queda vacío', () => {
    assert.equal(contadorPropuesto({ id: 1, contadorId: null }, contadores), null)
    assert.equal(contadorPropuesto({ id: 1 }, contadores), null)
    assert.equal(contadorPropuesto({ id: 1, contadorId: 99 }, contadores), null)
  })

  test('sin cliente elegido queda vacío', () => {
    assert.equal(contadorPropuesto(undefined, contadores), null)
  })
})

describe('resumenUltimaRecepcion', () => {
  test('arma una línea con asunto, tipos, prioridad y vía de entrega', () => {
    assert.equal(
      resumenUltimaRecepcion({
        asunto: 'Entrega mensual',
        tiposDocumento: ['Facturas', 'Estados de cuenta'],
        prioridad: 'BAJA',
        viaEntrega: 'PRESENCIAL',
      }),
      'Entrega mensual · Facturas, Estados de cuenta · Baja · Físico',
    )
  })

  test('omite lo que falta y sin recepción devuelve texto vacío', () => {
    assert.equal(resumenUltimaRecepcion({ asunto: 'Solo asunto' }), 'Solo asunto')
    assert.equal(resumenUltimaRecepcion(null), '')
  })
})
