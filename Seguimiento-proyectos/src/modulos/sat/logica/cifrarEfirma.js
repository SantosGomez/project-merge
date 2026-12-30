// Cifrado en el navegador de la e.firma (rebanada 133d): el .key y la contraseña salen cifrados con la
// llave pública de la PC del motor, así que ni el servidor ni la base pueden abrirlos.
// Formato (todo base64 estándar; lo abre `herramientas/sat/recoger_buzon.py`):
//   - llave AES-256 aleatoria e iv aleatorio de 12 bytes;
//   - paquete_cifrado = AES-256-GCM (sin AAD, etiqueta de 16 bytes al final) de UTF-8 de { key_b64, contrasena };
//   - llave_cifrada   = RSA-OAEP (SHA-256) de la llave AES cruda (384 bytes con RSA-3072).
// Nunca guarda nada en el almacenamiento del navegador ni escribe en consola.

const BYTES_IV = 12

/** ¿Este contexto trae WebCrypto? (falta en `http://` que no sea localhost). */
export const hayCifradoDisponible = (global = globalThis) => Boolean(global.crypto?.subtle)

/** Base64 estándar de unos bytes (por tramos, para archivos grandes). */
export const aBase64 = (buffer) => {
  const bytes = new Uint8Array(buffer)
  let texto = ''
  for (let i = 0; i < bytes.length; i += 0x8000) {
    texto += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return btoa(texto)
}

/** DER de una llave pública PEM «BEGIN PUBLIC KEY». */
const derDePem = (pem) => {
  const cuerpo = /-----BEGIN PUBLIC KEY-----([A-Za-z0-9+/=\s]+)-----END PUBLIC KEY-----/.exec(
    String(pem ?? ''),
  )
  if (!cuerpo) throw new Error('La llave pública del equipo del motor no tiene un formato válido.')
  return Uint8Array.from(atob(cuerpo[1].replace(/\s+/g, '')), (c) => c.charCodeAt(0))
}

/**
 * Cifrado híbrido común (e.firma y accesos a portales, rebanada 201): AES-256-GCM para el texto y RSA-OAEP con la
 * llave pública del motor para la llave AES.
 * @param {Object} datos
 * @param {string} datos.llavePublicaPem - llave pública SPKI en PEM (GET /sat/efirma/llave-publica).
 * @param {string} datos.texto - lo que solo el motor podrá leer.
 * @param {SubtleCrypto|null} [datos.subtle] - inyectable para pruebas.
 * @returns {Promise<{ llave_cifrada: string, iv: string, paquete_cifrado: string }>}
 */
export const cifrarPaquete = async ({
  llavePublicaPem,
  texto,
  subtle = globalThis.crypto?.subtle,
}) => {
  if (!subtle) throw new Error('Para cifrar abre Delgrow Flow con https.')
  const publica = await subtle
    .importKey('spki', derDePem(llavePublicaPem), { name: 'RSA-OAEP', hash: 'SHA-256' }, false, [
      'encrypt',
    ])
    .catch(() => {
      throw new Error('La llave pública del equipo del motor no es válida.')
    })
  const aes = await subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt'])
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(BYTES_IV))
  const claro = new TextEncoder().encode(texto)
  const paquete = await subtle.encrypt({ name: 'AES-GCM', iv }, aes, claro)
  const llave = await subtle.encrypt(
    { name: 'RSA-OAEP' },
    publica,
    await subtle.exportKey('raw', aes),
  )
  return { llave_cifrada: aBase64(llave), iv: aBase64(iv), paquete_cifrado: aBase64(paquete) }
}

/**
 * @param {Object} datos
 * @param {string} datos.llavePublicaPem - llave pública SPKI en PEM (GET /sat/efirma/llave-publica).
 * @param {Uint8Array} datos.keyBytes - bytes del archivo .key.
 * @param {string} datos.contrasena - contraseña de la clave privada, tal cual.
 * @param {SubtleCrypto|null} [datos.subtle] - inyectable para pruebas.
 * @returns {Promise<{ llave_cifrada: string, iv: string, paquete_cifrado: string }>}
 */
export const cifrarEfirma = async ({
  llavePublicaPem,
  keyBytes,
  contrasena,
  subtle = globalThis.crypto?.subtle,
}) => {
  if (!subtle) throw new Error('Para registrar una e.firma abre Delgrow Flow con https.')
  const texto = JSON.stringify({ key_b64: aBase64(keyBytes), contrasena })
  return cifrarPaquete({ llavePublicaPem, texto, subtle })
}
