import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {
  sanitizarNombreArchivo,
  carpetaDeMes,
  nombreCarpetaCliente,
  buscarCarpetaCliente,
  segmentosCarpeta,
  nombreConFolio,
  rutaRelativaArchivo,
  escribirArchivo,
  decodificarFirmaPng,
  escribirFirmas,
  borrarFirmas,
} from './almacenamiento.mjs'

const carpetaTemporal = () => fs.mkdtemp(path.join(os.tmpdir(), 'dca-'))

describe('sanitizarNombreArchivo', () => {
  test('deja un nombre limpio igual, con acentos y guion largo', () => {
    assert.equal(sanitizarNombreArchivo('Factura–octubre año.pdf'), 'Factura–octubre año.pdf')
  })
  test('sustituye separadores de ruta', () => {
    assert.equal(sanitizarNombreArchivo('a/b\\c.pdf'), 'a_b_c.pdf')
  })
  test('no devuelve vacío', () => {
    assert.equal(sanitizarNombreArchivo(''), 'archivo')
    assert.equal(sanitizarNombreArchivo(null), 'archivo')
  })
  test('⚠️ «..» y «.» no pueden apuntar a la carpeta de arriba', () => {
    assert.equal(sanitizarNombreArchivo('..'), 'archivo')
    assert.equal(sanitizarNombreArchivo('.'), 'archivo')
  })
  test('quita puntos y espacios al final, que Windows descarta en silencio', () => {
    assert.equal(sanitizarNombreArchivo('factura.pdf. '), 'factura.pdf')
  })
})

describe('carpetaDeMes', () => {
  test('el periodo AAAA-MM da la carpeta del mes como en las carpetas de clientes', () => {
    assert.equal(carpetaDeMes('2026-01'), '01 ENERO')
    assert.equal(carpetaDeMes('2026-09'), '09 SEPTIEMBRE')
    assert.equal(carpetaDeMes('2026-11'), '11 NOVIEMBRE')
  })
  test('un periodo inválido no inventa una carpeta', () => {
    assert.throws(() => carpetaDeMes('2026-13'))
    assert.throws(() => carpetaDeMes('noviembre'))
  })
})

describe('nombreCarpetaCliente', () => {
  test('clave y razón social, como las carpetas existentes', () => {
    assert.equal(
      nombreCarpetaCliente('0001', 'ACME TRANSLOGISTICS SA DE CV'),
      '0001 ACME TRANSLOGISTICS SA DE CV',
    )
  })
  test('sin clave va a sin-clave', () => {
    assert.equal(nombreCarpetaCliente(null, 'Cliente Test'), 'sin-clave')
  })
  test('una razón social con caracteres prohibidos o punto final no rompe la ruta', () => {
    assert.equal(nombreCarpetaCliente('0007', 'ALL PARTS S. DE R.L. DE C.V.'), '0007 ALL PARTS S. DE R.L. DE C.V')
    assert.equal(nombreCarpetaCliente('0099', 'A/B: C'), '0099 A_B_ C')
  })
})

describe('buscarCarpetaCliente', () => {
  test('usa la carpeta que ya existe con esa clave, aunque el nombre sea otro', async () => {
    const base = await carpetaTemporal()
    await fs.mkdir(path.join(base, '0001 ACME NOMBRE ANTERIOR SA'))
    await fs.mkdir(path.join(base, '00010 OTRO CLIENTE'))
    assert.equal(
      await buscarCarpetaCliente(base, '0001', 'ACME TRANSLOGISTICS SA DE CV'),
      '0001 ACME NOMBRE ANTERIOR SA',
    )
  })
  test('no confunde la clave 0001 con la 00010', async () => {
    const base = await carpetaTemporal()
    await fs.mkdir(path.join(base, '00010 OTRO CLIENTE'))
    assert.equal(
      await buscarCarpetaCliente(base, '0001', 'ACME TRANSLOGISTICS SA DE CV'),
      '0001 ACME TRANSLOGISTICS SA DE CV',
    )
  })
  test('si la carpeta base aún no existe, propone el nombre nuevo', async () => {
    const base = path.join(await carpetaTemporal(), 'no-existe')
    assert.equal(await buscarCarpetaCliente(base, '0002', 'BETA SC'), '0002 BETA SC')
  })
  test('sin clave va a sin-clave', async () => {
    const base = await carpetaTemporal()
    assert.equal(await buscarCarpetaCliente(base, null, 'Cliente Test'), 'sin-clave')
  })
})

describe('segmentosCarpeta y rutaRelativaArchivo', () => {
  test('cliente / mes, igual que las carpetas de ##RECEPCION DE PAPELERIA_CLIENTES', () => {
    assert.deepEqual(
      segmentosCarpeta({ carpetaCliente: '0001 ACME SA', periodo: '2026-11', folio: 'DCA-2026-10016' }),
      ['0001 ACME SA', '11 NOVIEMBRE'],
    )
  })
  test('el nombre del archivo lleva el folio al inicio, salvo que ya lo traiga', () => {
    assert.equal(nombreConFolio('DCA-2026-0001', 'factura.pdf'), 'DCA-2026-0001 factura.pdf')
    assert.equal(nombreConFolio('DCA-2026-0001', 'acuse-DCA-2026-0001.pdf'), 'acuse-DCA-2026-0001.pdf')
    assert.equal(nombreConFolio('DCA-2026-0001', 'a/b.pdf'), 'DCA-2026-0001 a_b.pdf')
  })
  test('la ruta del archivo termina en el nombre saneado con el folio', () => {
    assert.equal(
      rutaRelativaArchivo({
        carpetaCliente: '0001 ACME SA',
        periodo: '2026-11',
        folio: 'F',
        nombreOriginal: 'a/b.pdf',
      }),
      path.join('0001 ACME SA', '11 NOVIEMBRE', 'F a_b.pdf'),
    )
  })
})

describe('escribirArchivo', () => {
  test('crea carpetas, escribe y devuelve la ruta relativa usada', async () => {
    const base = await carpetaTemporal()
    const rel = path.join('0042 X', '2026', '11 NOVIEMBRE', 'F', 'x.txt')
    const { rutaRelativa } = await escribirArchivo(base, rel, Buffer.from('hola'))
    assert.equal(rutaRelativa, rel)
    assert.equal(await fs.readFile(path.join(base, rel), 'utf8'), 'hola')
  })

  test('⚠️ un archivo con el mismo nombre no pisa al anterior: se guarda como «(2)»', async () => {
    const base = await carpetaTemporal()
    const rel = path.join('0042 X', 'F', 'factura.pdf')
    await escribirArchivo(base, rel, Buffer.from('primero'))
    const segundo = await escribirArchivo(base, rel, Buffer.from('segundo'))
    const tercero = await escribirArchivo(base, rel, Buffer.from('tercero'))

    assert.equal(segundo.rutaRelativa, path.join('0042 X', 'F', 'factura (2).pdf'))
    assert.equal(tercero.rutaRelativa, path.join('0042 X', 'F', 'factura (3).pdf'))
    assert.equal(await fs.readFile(path.join(base, rel), 'utf8'), 'primero')
    assert.equal(await fs.readFile(path.join(base, segundo.rutaRelativa), 'utf8'), 'segundo')
  })
})

const PNG_BYTES = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('datos')])
const dataUrlPng = (bytes = PNG_BYTES) => `data:image/png;base64,${bytes.toString('base64')}`

describe('decodificarFirmaPng', () => {
  test('una data URL PNG devuelve sus bytes', () => {
    assert.deepEqual(decodificarFirmaPng(dataUrlPng()), PNG_BYTES)
  })
  test('⚠️ rechaza lo que no es una data URL PNG de verdad', () => {
    const jpeg = `data:image/jpeg;base64,${PNG_BYTES.toString('base64')}`
    const sinFirmaPng = `data:image/png;base64,${Buffer.from('no soy png').toString('base64')}`
    const basura = 'data:image/png;base64,@@@@'
    for (const valor of [null, undefined, 42, '', 'AAAA', jpeg, sinFirmaPng, basura]) {
      assert.equal(decodificarFirmaPng(valor), null, String(valor))
    }
  })
  test('⚠️ respeta el tope de tamaño de la firma', () => {
    const grande = dataUrlPng(Buffer.concat([PNG_BYTES, Buffer.alloc(600_000)]))
    assert.equal(decodificarFirmaPng(grande), null)
  })
})

describe('escribirFirmas y borrarFirmas', () => {
  const datos = { carpetaCliente: '0042 ACME SA', periodo: '2026-11', folio: 'DCA-2026-0001' }

  test('guarda cada PNG en la carpeta del documento y devuelve rutas relativas', async () => {
    const base = await carpetaTemporal()
    const { rutas } = await escribirFirmas(base, datos, { 'firma-cliente.png': PNG_BYTES })
    const esperada = path.join('0042 ACME SA', '11 NOVIEMBRE', 'DCA-2026-0001 firma-cliente.png')
    assert.equal(rutas['firma-cliente.png'], esperada)
    assert.deepEqual(await fs.readFile(path.join(base, esperada)), PNG_BYTES)
  })

  test('⚠️ no pisa un archivo que ya tenga ese nombre: usa otro y lo reporta', async () => {
    const base = await carpetaTemporal()
    const rel = path.join('0042 ACME SA', '11 NOVIEMBRE', 'DCA-2026-0001 firma-cliente.png')
    await escribirArchivo(base, rel, Buffer.from('adjunto del usuario'))
    const { rutas } = await escribirFirmas(base, datos, { 'firma-cliente.png': PNG_BYTES })
    assert.notEqual(rutas['firma-cliente.png'], rel)
    assert.equal(await fs.readFile(path.join(base, rel), 'utf8'), 'adjunto del usuario')
    assert.deepEqual(await fs.readFile(path.join(base, rutas['firma-cliente.png'])), PNG_BYTES)
  })

  test('borrarFirmas quita lo escrito pero deja la carpeta del mes, que es compartida', async () => {
    const base = await carpetaTemporal()
    const escritas = await escribirFirmas(base, datos, { 'firma-cliente.png': PNG_BYTES, 'firma-recepcion.png': PNG_BYTES })
    await borrarFirmas(base, escritas)
    assert.deepEqual(await fs.readdir(path.join(base, '0042 ACME SA', '11 NOVIEMBRE')), [])
  })

  test('borrarFirmas no toca otros archivos de la carpeta', async () => {
    const base = await carpetaTemporal()
    const rel = path.join('0042 ACME SA', '11 NOVIEMBRE', 'DCA-2026-0001 factura.pdf')
    await escribirArchivo(base, rel, Buffer.from('x'))
    const escritas = await escribirFirmas(base, datos, { 'firma-cliente.png': PNG_BYTES })
    await borrarFirmas(base, escritas)
    assert.equal(await fs.readFile(path.join(base, rel), 'utf8'), 'x')
  })
})
