import { test, describe } from 'node:test'
import assert from 'node:assert/strict'

import {
  claveDelFormulario,
  datosDeBorrador,
  aplicarBorrador,
  buscarBorrador,
  etiquetaDeBorrador,
} from './borradorRecepcion.js'

const formLleno = () => ({
  empresaDca: 'Grupo Delgrow',
  cliente: 7,
  asunto: 'Entrega mensual',
  departamento: 'Contabilidad',
  tiposDocumento: ['Facturas'],
  periodo: '2026-11',
  prioridad: 'ALTA',
  fechaLimiteSla: '2026-11-20',
  contadorAsignado: 13,
  viaEntrega: 'Físico',
  numCarpetas: 2,
  grupoId: null,
  modoGrupo: 'EMPRESAS',
  clientesGrupo: [],
  notificarCorreo: true,
  recibidoPor: 'Recepción Delgrow',
  archivos: ['doc.pdf'],
  observaciones: 'Falta una factura',
})

const CATALOGOS = {
  empresas: [{ nombre: 'Grupo Delgrow' }],
  departamentos: [{ nombre: 'Contabilidad' }],
  tiposDocumento: [{ nombre: 'Facturas' }, { nombre: 'Estados de cuenta' }],
  contadores: [{ id: 13 }],
  clientes: [
    { id: 7, grupoId: 3, clave: '0007', razonSocial: 'Comercial Siete' },
    { id: 8, grupoId: 3, clave: '0008', razonSocial: 'Comercial Ocho' },
  ],
  grupos: [{ id: 3, nombre: 'Grupo Siete' }],
}

describe('claveDelFormulario', () => {
  test('un cliente, un grupo o nada', () => {
    assert.equal(claveDelFormulario({ cliente: 7, grupoId: null }), 'c7')
    assert.equal(claveDelFormulario({ cliente: 7, grupoId: 3 }), 'g3')
    assert.equal(claveDelFormulario({ cliente: null, grupoId: null }), null)
  })
})

describe('datosDeBorrador', () => {
  test('toma los campos de la recepción y deja fuera archivos, firmas y plazo', () => {
    const datos = datosDeBorrador({ ...formLleno(), firmaCliente: 'data:x' })
    assert.deepEqual(datos, {
      empresaDca: 'Grupo Delgrow',
      cliente: 7,
      asunto: 'Entrega mensual',
      departamento: 'Contabilidad',
      tiposDocumento: ['Facturas'],
      periodo: '2026-11',
      prioridad: 'ALTA',
      contadorAsignado: 13,
      viaEntrega: 'Físico',
      numCarpetas: 2,
      notificarCorreo: true,
      observaciones: 'Falta una factura',
      modoGrupo: 'EMPRESAS',
      clientesGrupo: [],
    })
    assert.ok(!('archivos' in datos) && !('firmaCliente' in datos))
  })

  test('no comparte el arreglo de tipos con el formulario', () => {
    const form = formLleno()
    const datos = datosDeBorrador(form)
    datos.tiposDocumento.push('X')
    assert.deepEqual(form.tiposDocumento, ['Facturas'])
  })
})

describe('aplicarBorrador', () => {
  const vacio = () => ({
    ...formLleno(),
    empresaDca: null,
    asunto: '',
    departamento: null,
    tiposDocumento: [],
    periodo: '2026-12',
    prioridad: 'MEDIA',
    contadorAsignado: null,
    viaEntrega: 'Digital',
    numCarpetas: null,
    notificarCorreo: false,
    observaciones: '',
    archivos: null,
  })

  test('vuelca el borrador sobre el formulario sin tocar archivos', () => {
    const form = vacio()
    const datos = datosDeBorrador(formLleno())
    assert.equal(aplicarBorrador(datos, form, CATALOGOS), true)
    assert.equal(form.asunto, 'Entrega mensual')
    assert.equal(form.periodo, '2026-11')
    assert.equal(form.observaciones, 'Falta una factura')
    assert.equal(form.numCarpetas, 2)
    assert.equal(form.notificarCorreo, true)
    assert.equal(form.contadorAsignado, 13)
    assert.deepEqual(form.tiposDocumento, ['Facturas'])
    assert.equal(form.archivos, null)
  })

  test('lo que ya no está en los catálogos se deja como estaba', () => {
    const form = vacio()
    aplicarBorrador(
      {
        empresaDca: 'Empresa borrada',
        departamento: 'Otro',
        tiposDocumento: ['Borrado'],
        contadorAsignado: 99,
        viaEntrega: 'Paloma',
        prioridad: 'ENORME',
        periodo: 'diciembre',
      },
      form,
      CATALOGOS,
    )
    assert.equal(form.empresaDca, null)
    assert.equal(form.departamento, null)
    assert.deepEqual(form.tiposDocumento, [])
    assert.equal(form.contadorAsignado, null)
    assert.equal(form.viaEntrega, 'Digital')
    assert.equal(form.prioridad, 'MEDIA')
    assert.equal(form.periodo, '2026-12')
  })

  test('un borrador de grupo conserva sus empresas que siguen en el grupo', () => {
    const form = vacio()
    form.grupoId = 3
    aplicarBorrador({ modoGrupo: 'GRUPO', clientesGrupo: [7, 8, 99], cliente: 7 }, form, CATALOGOS)
    assert.equal(form.modoGrupo, 'GRUPO')
    assert.deepEqual(form.clientesGrupo, [7, 8])
    assert.equal(form.cliente, 7)
  })

  test('sin borrador no hace nada', () => {
    assert.equal(aplicarBorrador(null, vacio(), CATALOGOS), false)
  })
})

describe('buscarBorrador y etiquetaDeBorrador', () => {
  const borradores = [
    { id: 1, clave: 'c7', clienteId: 7, grupoId: null, datos: {}, actualizadoEn: 'x' },
    { id: 2, clave: 'g3', clienteId: null, grupoId: 3, datos: {}, actualizadoEn: 'y' },
  ]

  test('encuentra el borrador de lo que se eligió en el formulario', () => {
    assert.equal(buscarBorrador(borradores, { cliente: 7, grupoId: null }).id, 1)
    assert.equal(buscarBorrador(borradores, { cliente: 7, grupoId: 3 }).id, 2)
    assert.equal(buscarBorrador(borradores, { cliente: 8, grupoId: null }), null)
    assert.equal(buscarBorrador(borradores, { cliente: null, grupoId: null }), null)
  })

  test('la etiqueta dice el cliente o el grupo', () => {
    assert.equal(etiquetaDeBorrador(borradores[0], CATALOGOS), '0007 · Comercial Siete')
    assert.equal(etiquetaDeBorrador(borradores[1], CATALOGOS), 'Grupo Siete (grupo)')
    assert.equal(
      etiquetaDeBorrador({ clienteId: 55, grupoId: null }, CATALOGOS),
      'Cliente que ya no existe',
    )
  })
})
