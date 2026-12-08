import { test, describe } from 'node:test'
import assert from 'node:assert/strict'

import {
  TIPOS_RECEPCION,
  CAMPOS_AUTOLLENADO,
  PLANTILLAS,
  aplicarPlantilla,
  contadorPropuesto,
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

describe('autollenado — tipos de recepción', () => {
  test('son los cinco acordados para el MVP', () => {
    assert.deepEqual(TIPOS_RECEPCION, ['Mensual', 'Trimestral', 'Anual', 'Eventual', 'Otro'])
  })

  test('cada tipo tiene una plantilla', () => {
    for (const tipo of TIPOS_RECEPCION) {
      assert.ok(PLANTILLAS[tipo], `falta la plantilla de ${tipo}`)
    }
  })
})

describe('autollenado — campos que se llenan', () => {
  test('nunca incluye periodo, firmas ni archivos', () => {
    for (const excluido of ['periodo', 'archivos', 'firmaCliente', 'firmaRecepcion']) {
      assert.equal(
        CAMPOS_AUTOLLENADO.includes(excluido),
        false,
        `${excluido} no puede estar en el autollenado`,
      )
    }
  })

  test('incluye la empresa, el asunto y los demás datos de clasificación', () => {
    for (const campo of [
      'empresaDca',
      'asunto',
      'departamento',
      'tiposDocumento',
      'prioridad',
      'contadorAsignado',
      'viaEntrega',
      'notificarCorreo',
      'observaciones',
    ]) {
      assert.equal(CAMPOS_AUTOLLENADO.includes(campo), true, `falta ${campo}`)
    }
  })
})

describe('aplicarPlantilla', () => {
  test('llena el formulario sin tocar periodo, archivos ni firmas', () => {
    const form = formVacio()
    const periodoAntes = form.periodo
    const archivosAntes = form.archivos

    const aplicado = aplicarPlantilla('Mensual', form)

    assert.equal(aplicado, true)
    assert.equal(form.empresaDca, PLANTILLAS.Mensual.empresaDca)
    assert.equal(form.asunto, PLANTILLAS.Mensual.asunto)
    assert.equal(form.departamento, PLANTILLAS.Mensual.departamento)
    assert.deepEqual(form.tiposDocumento, PLANTILLAS.Mensual.tiposDocumento)
    assert.notEqual(
      form.tiposDocumento,
      PLANTILLAS.Mensual.tiposDocumento,
      'la lista del formulario es una copia, no la de la plantilla',
    )
    assert.equal(form.prioridad, PLANTILLAS.Mensual.prioridad)
    assert.equal(form.viaEntrega, PLANTILLAS.Mensual.viaEntrega)
    assert.equal(form.notificarCorreo, PLANTILLAS.Mensual.notificarCorreo)
    assert.equal(form.observaciones, PLANTILLAS.Mensual.observaciones)

    assert.equal(form.periodo, periodoAntes, 'el periodo no se autollena')
    assert.equal(form.archivos, archivosAntes, 'los archivos no se autollenan')
    assert.equal('firmaCliente' in form, false)
    assert.equal('firmaRecepcion' in form, false)
  })

  test('un tipo desconocido no toca el formulario y devuelve false', () => {
    const form = formVacio()
    const copia = JSON.parse(JSON.stringify(form))

    const aplicado = aplicarPlantilla('Inexistente', form)

    assert.equal(aplicado, false)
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
