// Fuerza de una contraseña nueva, solo como guía visual: el backend (`validarPasswordNueva`)
// es quien decide. Refleja sus reglas: mínimo 12, no toda igual, no solo dígitos y no común.

import { MIN_PASSWORD_LENGTH } from './constants.js'

/** Longitud desde la cual una contraseña es fuerte aunque no mezcle tipos de carácter. */
const LONGITUD_FUERTE = 16

/** Lista pequeña equivalente a PASSWORDS_COMUNES del backend. */
const PASSWORDS_COMUNES = new Set([
  'password',
  'contrasena',
  'contraseña',
  'qwerty',
  'qwertyuiop',
  'qwertyuiopasdf',
  'asdfghjkl',
  'zxcvbnm',
  'abcdefgh',
  'abcdefghijkl',
  'iloveyou',
  'letmein',
  'welcome',
  'admin',
  'administrador',
  'administrator',
  'contador',
  'auxiliar',
  'delgrow',
  'grupodelgrow',
  'seguimiento',
  'cambiame',
  'cambiar',
  'changeme',
  'bienvenido',
  'bienvenida',
  'monkey',
  'dragon',
  'football',
  'baseball',
  'mexico',
  'usuario',
  'prueba',
  'passw0rd',
  'p4ssword',
  'secreto',
  'secret',
  'clave',
  'claveclave',
  'temporal',
  'default',
  'test',
])

/** Cierto si la contraseña es trivial o común (minúsculas, sin dígitos ni símbolos finales). */
const esComun = (password) => {
  const minusculas = password.toLowerCase()
  const base = minusculas.replace(/[\d\s!@#$%&*._-]+$/u, '')
  return (
    /^(.)\1+$/u.test(minusculas) ||
    /^\d+$/u.test(minusculas) ||
    PASSWORDS_COMUNES.has(minusculas) ||
    PASSWORDS_COMUNES.has(base) ||
    base === ''
  )
}

/**
 * Evalúa la contraseña escrita.
 * @param {string} password - Contraseña tal como se escribe.
 * @returns {{ nivel: 'debil'|'moderada'|'fuerte', requisitos: Array<{ clave: string, texto: string, cumplido: boolean }> }}
 */
export function evaluarFuerzaContrasena(password) {
  // Como en las validaciones del formulario, los espacios de los extremos no cuentan.
  const texto = typeof password === 'string' ? password.trim() : ''
  const largo = texto.length >= MIN_PASSWORD_LENGTH
  const noComun = texto !== '' && !esComun(texto)
  const mezcla =
    /\p{Ll}/u.test(texto) &&
    /\p{Lu}/u.test(texto) &&
    /\d/u.test(texto) &&
    /[^\p{L}\p{N}]/u.test(texto)

  let nivel = 'debil'
  if (largo && noComun) nivel = texto.length >= LONGITUD_FUERTE || mezcla ? 'fuerte' : 'moderada'

  return {
    nivel,
    requisitos: [
      { clave: 'longitud', texto: `Al menos ${MIN_PASSWORD_LENGTH} caracteres`, cumplido: largo },
      { clave: 'no_comun', texto: 'No ser una contraseña común o predecible', cumplido: noComun },
      {
        clave: 'mezcla',
        texto: 'Mezcla mayúsculas, minúsculas, números y símbolos (opcional, suma fuerza)',
        cumplido: mezcla,
      },
    ],
  }
}
