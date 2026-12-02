// Barra de fuerza de la contraseña nueva: función pura y presencia del componente en los
// cuatro formularios donde se define una contraseña. Es solo guía: el backend decide.

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { evaluarFuerzaContrasena } from '../src/utils/fuerzaContrasena.js'

const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), 'utf8')
const nivel = (texto) => evaluarFuerzaContrasena(texto).nivel
const requisito = (texto, clave) =>
  evaluarFuerzaContrasena(texto).requisitos.find((r) => r.clave === clave)

describe('evaluarFuerzaContrasena: nivel', () => {
  it('vacía, corta, toda igual o solo dígitos es débil', () => {
    for (const texto of [
      '',
      'Abc1!',
      'Abcdef1!xyz',
      'aaaaaaaaaaaa',
      '123456789012',
      '            ',
    ]) {
      assert.equal(nivel(texto), 'debil', `«${texto}»`)
    }
  })

  it('una contraseña común es débil aunque mida 12 o más', () => {
    for (const texto of [
      'claveclave',
      'Administrador1',
      'contrasena2024!',
      'qwertyuiopasdf',
      'Grupodelgrow123',
    ]) {
      assert.equal(nivel(texto), 'debil', `«${texto}»`)
    }
  })

  it('12 o más caracteres no comunes es moderada', () => {
    assert.equal(nivel('rojo azul uno'), 'moderada')
    assert.equal(nivel('mesa-silla-pez'), 'moderada')
  })

  it('16 o más caracteres es fuerte aunque no mezcle tipos', () => {
    assert.equal(nivel('tres palabras sueltas'), 'fuerte')
  })

  it('12 o más que mezclan minúsculas, mayúsculas, número y símbolo es fuerte', () => {
    assert.equal(nivel('Mesa-silla-9x!'), 'fuerte')
  })

  it('sin símbolo no llega a fuerte con menos de 16 caracteres: el símbolo no es obligatorio', () => {
    assert.equal(nivel('MesaSilla9xyz'), 'moderada')
  })
})

describe('evaluarFuerzaContrasena: requisitos', () => {
  it('muestra «Al menos 12 caracteres» y «No ser una contraseña común o predecible»', () => {
    const { requisitos } = evaluarFuerzaContrasena('')
    assert.deepEqual(
      requisitos.map((r) => r.texto),
      [
        'Al menos 12 caracteres',
        'No ser una contraseña común o predecible',
        'Mezcla mayúsculas, minúsculas, números y símbolos (opcional, suma fuerza)',
      ],
    )
    assert.deepEqual(
      requisitos.map((r) => r.clave),
      ['longitud', 'no_comun', 'mezcla'],
    )
  })

  it('la longitud se cumple con 12', () => {
    assert.equal(requisito('a'.repeat(11), 'longitud').cumplido, false)
    assert.equal(requisito('abcdefghijkl', 'longitud').cumplido, true)
  })

  it('«no común» no se marca con la contraseña vacía ni con una común', () => {
    assert.equal(requisito('', 'no_comun').cumplido, false)
    assert.equal(requisito('Administrador1', 'no_comun').cumplido, false)
    assert.equal(requisito('rojo azul uno', 'no_comun').cumplido, true)
  })

  it('la mezcla solo se cumple con las cuatro clases', () => {
    assert.equal(requisito('Mesa-silla-9x!', 'mezcla').cumplido, true)
    assert.equal(requisito('mesa silla uno', 'mezcla').cumplido, false)
  })
})

describe('FuerzaContrasena.vue y su uso', () => {
  const componente = leer('../src/components/FuerzaContrasena.vue')

  it('usa Quasar, anuncia el nivel con aria-live y lo escribe en texto', () => {
    assert.match(componente, /<q-linear-progress/)
    assert.match(componente, /aria-live="polite"/)
    for (const texto of ['Débil', 'Moderada', 'Fuerte'])
      assert.ok(componente.includes(texto), texto)
  })

  it('pinta solo con colores de la paleta dg-*, sin hexadecimales sueltos', () => {
    assert.doesNotMatch(componente, /#[0-9a-fA-F]{3,6}\b/)
    assert.match(componente, /dg-/)
  })

  for (const archivo of [
    '../src/components/NewUserDialog.vue',
    '../src/components/ResetPasswordDialog.vue',
    '../src/components/CambiarContrasenaDialog.vue',
    '../src/pages/CambiarContrasenaPage.vue',
  ]) {
    it(`${archivo.split('/').pop()} muestra la barra de fuerza de la contraseña nueva`, () => {
      const fuente = leer(archivo)
      assert.match(
        fuente,
        /import FuerzaContrasena from '\.\.\/components\/FuerzaContrasena\.vue'|import FuerzaContrasena from '\.\/FuerzaContrasena\.vue'/,
      )
      assert.match(fuente, /<FuerzaContrasena\s[^>]*:password="/)
      assert.doesNotMatch(fuente, /8 caracteres/)
    })
  }
})
