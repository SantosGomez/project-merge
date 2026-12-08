import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { textoDelMotivo, porcentajeDeBarra } from './resumenAdministrador.js'

describe('textoDelMotivo', () => {
  test('vencido dice cuántos días lleva vencido', () => {
    assert.equal(textoDelMotivo({ motivo: 'VENCIDO', dias: 1 }), 'Venció hace 1 día')
    assert.equal(textoDelMotivo({ motivo: 'VENCIDO', dias: 6 }), 'Venció hace 6 días')
  })
  test('atorado dice cuántos días hábiles lleva en Recepcionado', () => {
    assert.equal(
      textoDelMotivo({ motivo: 'ATORADO', dias: 5 }),
      'Lleva 5 días hábiles en Recepcionado sin entregarse al contador',
    )
  })
  test('completado sin entregar al cliente', () => {
    assert.equal(
      textoDelMotivo({ motivo: 'SIN_ENTREGAR_CLIENTE', dias: 0 }),
      'Completado, pero aún no se entrega al cliente',
    )
  })
})

describe('porcentajeDeBarra', () => {
  test('es proporcional al máximo y nunca pasa de 100', () => {
    assert.equal(porcentajeDeBarra(5, 10), 50)
    assert.equal(porcentajeDeBarra(10, 10), 100)
    assert.equal(porcentajeDeBarra(12, 10), 100)
  })
  test('con cero o sin máximo devuelve 0 (sin dividir entre cero)', () => {
    assert.equal(porcentajeDeBarra(0, 10), 0)
    assert.equal(porcentajeDeBarra(3, 0), 0)
  })
})
