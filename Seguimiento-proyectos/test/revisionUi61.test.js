/**
 * Rebanada 61: los dos componentes que quedaron fuera de la 58 ya cumplen los criterios de la
 * revisión de UI. Son pruebas de fuente, como el resto de oráculos de componentes.
 */

import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const leer = (ruta) => readFileSync(fileURLToPath(new URL(ruta, import.meta.url)), 'utf8')

const CAMPANA = leer('../src/components/CampanaAvisos.vue')
const CASO = leer('../src/components/CasoItem.vue')

describe('CampanaAvisos cumple los criterios de la revisión', () => {
  test('el botón de la campana es táctil y presionable, y el menú sigue a 180 ms', () => {
    const boton = CAMPANA.match(/<q-btn[\s\S]*?>/)?.[0] ?? ''
    assert.match(boton, /control-touch/)
    assert.match(boton, /boton-presionable/)
    assert.match(CAMPANA, /transition-show="jump-down"/)
    assert.match(CAMPANA, /:transition-duration="180"/)
  })

  test('no tiene hexadecimales sueltos ni transiciones comodín', () => {
    assert.doesNotMatch(CAMPANA, /#[0-9a-fA-F]{3,8}\b/)
    assert.doesNotMatch(CAMPANA, /transition:\s*all/)
    assert.doesNotMatch(CAMPANA, /rgba\(\s*\d/)
  })
})

describe('CasoItem cumple los criterios de la revisión', () => {
  test('la estrella es táctil y presionable', () => {
    const estrella = CASO.match(/<q-btn[\s\S]*?caso-item__estrella-boton[\s\S]*?>/)?.[0] ?? ''
    assert.match(estrella, /control-touch/)
    assert.match(estrella, /boton-presionable/)
  })

  test('no tiene hexadecimales sueltos ni transiciones comodín', () => {
    assert.doesNotMatch(CASO, /#[0-9a-fA-F]{3,8}\b/)
    assert.doesNotMatch(CASO, /transition:\s*all/)
    assert.doesNotMatch(CASO, /rgba\(\s*\d/)
  })
})
