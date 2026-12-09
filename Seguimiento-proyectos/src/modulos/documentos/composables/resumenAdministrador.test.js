import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import {
  textoDelMotivo,
  porcentajeDeBarra,
  textoDePromedio,
  etapaDeTiempo,
  nombreDeVia,
} from './resumenAdministrador.js'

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

describe('textoDePromedio', () => {
  test('sin datos nunca muestra 0 ni NaN', () => {
    assert.equal(textoDePromedio(null), 'Sin datos aún')
    assert.equal(textoDePromedio(undefined), 'Sin datos aún')
  })
  test('usa coma decimal y el singular solo para 1', () => {
    assert.equal(textoDePromedio(1.5), '1,5 días')
    assert.equal(textoDePromedio(1), '1 día')
    assert.equal(textoDePromedio(0), '0 días')
    assert.equal(textoDePromedio(12.3), '12,3 días')
  })
})

describe('nombres de etapas y vías', () => {
  test('cada etapa tiene un título que se entiende', () => {
    assert.equal(etapaDeTiempo('RECEPCION_A_CONTADOR').titulo, 'Recepción → contador')
    assert.equal(etapaDeTiempo('CONTADOR_A_COMPLETADO').titulo, 'Contador → completado')
    assert.equal(etapaDeTiempo('COMPLETADO_A_CLIENTE').titulo, 'Completado → cliente')
  })
  test('las vías se muestran en español', () => {
    assert.equal(nombreDeVia('PRESENCIAL'), 'Presencial')
    assert.equal(nombreDeVia('CORREO'), 'Correo')
    assert.equal(nombreDeVia('DIGITAL'), 'Digital')
    assert.equal(nombreDeVia('OTRO'), 'Otra')
  })
})
