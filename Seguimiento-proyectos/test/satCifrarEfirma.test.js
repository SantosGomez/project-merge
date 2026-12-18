import test from 'node:test'
import assert from 'node:assert/strict'
import { webcrypto } from 'node:crypto'
import { cifrarEfirma, hayCifradoDisponible } from '../src/modulos/sat/logica/cifrarEfirma.js'

// Rebanada 133d: el .key y la contraseña se cifran en el navegador con la llave pública del motor.
// La prueba descifra con la privada para comprobar el formato exacto que espera `recoger_buzon.py`.

const { subtle } = webcrypto
const alAzar = (n) => webcrypto.getRandomValues(new Uint8Array(n))

const aBytes = (base64) => new Uint8Array(Buffer.from(base64, 'base64'))

const pemDe = async (llavePublica) => {
  const der = Buffer.from(await subtle.exportKey('spki', llavePublica)).toString('base64')
  return `-----BEGIN PUBLIC KEY-----\n${der.match(/.{1,64}/g).join('\n')}\n-----END PUBLIC KEY-----\n`
}

// Un par RSA-3072 como el de la PC del motor (se genera una sola vez para todas las pruebas).
const par = await subtle.generateKey(
  {
    name: 'RSA-OAEP',
    modulusLength: 3072,
    publicExponent: new Uint8Array([1, 0, 1]),
    hash: 'SHA-256',
  },
  true,
  ['encrypt', 'decrypt'],
)
const llavePublicaPem = await pemDe(par.publicKey)

const keyBytes = new Uint8Array([0, 1, 2, 3, 250, 251, 252, 253, 254, 255, ...alAzar(1200)])
const contrasena = 'Contraseña-ñ-ZZT 123'

const abrir = async (resultado) => {
  const crudo = await subtle.decrypt(
    { name: 'RSA-OAEP' },
    par.privateKey,
    aBytes(resultado.llave_cifrada),
  )
  const aes = await subtle.importKey('raw', crudo, { name: 'AES-GCM' }, false, ['decrypt'])
  return { crudo, aes }
}

test('devuelve llave_cifrada de 384 bytes, iv de 12 bytes y paquete en base64 estándar', async () => {
  const r = await cifrarEfirma({ llavePublicaPem, keyBytes, contrasena, subtle })
  assert.deepEqual(Object.keys(r).sort(), ['iv', 'llave_cifrada', 'paquete_cifrado'])
  for (const valor of Object.values(r)) assert.match(valor, /^[A-Za-z0-9+/]+={0,2}$/)
  assert.equal(aBytes(r.llave_cifrada).length, 384)
  assert.equal(aBytes(r.iv).length, 12)
})

test('el paquete es AES-256-GCM sin AAD con la etiqueta al final y trae { key_b64, contrasena }', async () => {
  const r = await cifrarEfirma({ llavePublicaPem, keyBytes, contrasena, subtle })
  const { crudo, aes } = await abrir(r)
  assert.equal(crudo.byteLength, 32, 'la llave AES es de 256 bits cruda')
  const claro = await subtle.decrypt(
    { name: 'AES-GCM', iv: aBytes(r.iv) },
    aes,
    aBytes(r.paquete_cifrado),
  )
  const json = JSON.parse(new TextDecoder().decode(claro))
  assert.deepEqual(Object.keys(json).sort(), ['contrasena', 'key_b64'])
  assert.equal(json.contrasena, contrasena)
  assert.deepEqual(new Uint8Array(Buffer.from(json.key_b64, 'base64')), keyBytes)
  // Etiqueta de 16 bytes al final: el texto cifrado mide lo mismo que el claro + 16.
  assert.equal(aBytes(r.paquete_cifrado).length, claro.byteLength + 16)
})

test('alterar el último byte (la etiqueta) hace fallar el descifrado', async () => {
  const r = await cifrarEfirma({ llavePublicaPem, keyBytes, contrasena, subtle })
  const { aes } = await abrir(r)
  const paquete = aBytes(r.paquete_cifrado)
  paquete[paquete.length - 1] ^= 1
  await assert.rejects(subtle.decrypt({ name: 'AES-GCM', iv: aBytes(r.iv) }, aes, paquete))
})

test('cada envío usa llave AES e iv distintos y nada queda en claro', async () => {
  const a = await cifrarEfirma({ llavePublicaPem, keyBytes, contrasena, subtle })
  const b = await cifrarEfirma({ llavePublicaPem, keyBytes, contrasena, subtle })
  assert.notEqual(a.iv, b.iv)
  assert.notEqual(a.llave_cifrada, b.llave_cifrada)
  assert.notEqual(a.paquete_cifrado, b.paquete_cifrado)
  const todo = Buffer.concat(Object.values(a).map((v) => Buffer.from(v, 'base64')))
  assert.ok(!todo.includes(Buffer.from(contrasena)))
  assert.ok(!todo.includes(Buffer.from(Buffer.from(keyBytes).toString('base64'))))
})

test('una llave pública que no es PEM da un error comprensible', async () => {
  await assert.rejects(
    cifrarEfirma({ llavePublicaPem: 'no es una llave', keyBytes, contrasena, subtle }),
    /llave pública/i,
  )
})

test('sin WebCrypto no cifra y hayCifradoDisponible lo dice', async () => {
  await assert.rejects(
    cifrarEfirma({ llavePublicaPem, keyBytes, contrasena, subtle: null }),
    /https/i,
  )
  assert.equal(hayCifradoDisponible({ crypto: { subtle } }), true)
  assert.equal(hayCifradoDisponible({ crypto: {} }), false)
  assert.equal(hayCifradoDisponible({}), false)
})

test('nunca guarda nada en storage ni lo escribe en consola', async () => {
  const guardado = []
  const original = {
    localStorage: globalThis.localStorage,
    sessionStorage: globalThis.sessionStorage,
  }
  const espia = { setItem: (...a) => guardado.push(a) }
  Object.defineProperty(globalThis, 'localStorage', { value: espia, configurable: true })
  Object.defineProperty(globalThis, 'sessionStorage', { value: espia, configurable: true })
  const log = console.log
  const escrito = []
  console.log = (...a) => escrito.push(a)
  try {
    await cifrarEfirma({ llavePublicaPem, keyBytes, contrasena, subtle })
  } finally {
    console.log = log
    for (const [clave, valor] of Object.entries(original)) {
      if (valor === undefined) delete globalThis[clave]
      else Object.defineProperty(globalThis, clave, { value: valor, configurable: true })
    }
  }
  assert.equal(guardado.length, 0)
  assert.equal(escrito.length, 0)
})
