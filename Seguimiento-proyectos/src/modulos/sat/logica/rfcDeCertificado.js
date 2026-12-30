// RFC del titular de un .cer (DER) en el navegador (rebanada 201): va dentro de lo cifrado para el motor. El servidor
// vuelve a leerlo del mismo certificado; aquí no se valida nada más.

const OID_UNICO = [0x55, 0x04, 0x2d] // 2.5.4.45

/** Un elemento DER: etiqueta, contenido y dónde empieza el siguiente. */
const leerElemento = (bytes, pos) => {
  const etiqueta = bytes[pos]
  let largo = bytes[pos + 1]
  let inicio = pos + 2
  if (largo & 0x80) {
    const cuantos = largo & 0x7f
    largo = 0
    for (let i = 0; i < cuantos; i += 1) largo = largo * 256 + bytes[inicio + i]
    inicio += cuantos
  }
  const fin = inicio + largo
  if (etiqueta === undefined || !(fin <= bytes.length)) throw new Error('DER incompleto')
  return { etiqueta, contenido: bytes.subarray(inicio, fin), fin }
}

const hijos = (contenido) => {
  const lista = []
  for (let pos = 0; pos < contenido.length;) {
    const elemento = leerElemento(contenido, pos)
    lista.push(elemento)
    pos = elemento.fin
  }
  return lista
}

/** El SAT escribe la «Ñ» en UTF-8 o en latin-1, sin importar la etiqueta (rebanada 196). */
const aTexto = (bytes) => {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return String.fromCharCode(...bytes)
  }
}

/** @returns {string|null} El RFC del titular en mayúsculas, o null si no se puede leer. */
export const rfcDeCertificado = (bytes) => {
  try {
    const tbs = hijos(leerElemento(new Uint8Array(bytes), 0).contenido)[0]
    const campos = hijos(tbs.contenido)
    // [versión], serie, algoritmo, emisor, vigencia, titular.
    const titular = campos[campos[0].etiqueta === 0xa0 ? 5 : 4]
    for (const conjunto of hijos(titular.contenido)) {
      const [oid, valor] = hijos(hijos(conjunto.contenido)[0].contenido)
      if (oid.contenido.length !== 3 || !OID_UNICO.every((b, i) => oid.contenido[i] === b)) continue
      // El SAT escribe «RFC / CURP»: el RFC es la primera parte.
      return aTexto(valor.contenido).split('/')[0].trim().toUpperCase() || null
    }
    return null
  } catch {
    return null
  }
}
