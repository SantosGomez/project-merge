import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  agregarDelMotor,
  historialConCambios,
  textoFallaImss,
  unirClientes,
} from '../src/modulos/sat/logica/historialVisor.js'
import { claseOpinion, etiquetaOpinion } from '../src/modulos/sat/logica/urgenciaSat.js'
import { crearSatService } from '../src/services/satService.js'

// Rebanada 204b: la opinión de cumplimiento del IMSS en el visor de PDFs.

const fila = (id, fechaRevision, opinionResultado) => ({
  id,
  fechaRevision,
  opinionResultado,
  tieneImss: true,
})

test('el historial dice cuándo cambió la opinión del IMSS y no la confunde con la 32-D', () => {
  const filas = historialConCambios(
    [
      fila(3, '2026-12-30 09:12:00', 'positiva'),
      fila(2, '2026-12-29 09:10:00', null),
      fila(1, '2026-12-28 09:15:00', 'negativa'),
    ],
    'tieneImss',
  )
  assert.deepEqual(
    filas.map((f) => f.cambios),
    [['Opinión IMSS: de negativa a positiva'], [], []],
  )
})

test('cada resultado del IMSS tiene su texto y su color', () => {
  assert.deepEqual(['positiva', 'negativa', 'sin_opinion'].map(etiquetaOpinion), [
    'Positiva',
    'Negativa',
    'Sin opinión',
  ])
  for (const [valor, color] of [
    ['positiva', /exito/],
    ['negativa', /error/],
    ['sin_opinion', /info/],
  ])
    assert.match(claseOpinion(valor), color)
})

test('marca a los clientes con opinión del IMSS y agrega en orden a los que no están en el SAT', () => {
  const lista = unirClientes(
    [
      { rfc: 'ZZTA', nombre: 'Árbol', tieneOpinion: true },
      { rfc: 'ZZTC', nombre: 'Cerro' },
    ],
    [
      { rfc: 'ZZTB', nombre: 'Barco', conOpinion: true },
      { rfc: 'ZZTA', nombre: 'otro nombre', conOpinion: true },
      { rfc: 'ZZTD', nombre: 'Dado', conOpinion: false },
    ],
  )
  assert.deepEqual(
    lista.map((c) => [c.nombre, c.tieneImss]),
    [
      ['Árbol', true],
      ['Barco', true],
      ['Cerro', false],
      ['Dado', false],
    ],
  )
  assert.equal(lista[0].tieneOpinion, true)
})

test('el servicio pide las rutas del IMSS y rechaza una respuesta que no entiende', async () => {
  const pedidas = []
  const respuestas = {
    '/sat/imss': { clientes: [{ rfc: 'A&A010101AAA', nombre: '' }] },
    '/sat/imss/A%26A010101AAA': { opiniones: [{ id: 7 }] },
    '/sat/imss/opiniones/7/pdf': new Blob(['%PDF']),
  }
  const servicio = crearSatService({
    api: { get: async (ruta) => (pedidas.push(ruta), { data: respuestas[ruta] }) },
  })
  assert.equal((await servicio.listarClientesImss()).length, 1)
  assert.equal((await servicio.obtenerHistorialImss('A&A010101AAA')).opiniones[0].id, 7)
  assert.ok((await servicio.obtenerPdfImss(7)) instanceof Blob)
  assert.deepEqual(pedidas, Object.keys(respuestas))

  const vacio = crearSatService({ api: { get: async () => ({ data: {} }) } })
  await assert.rejects(vacio.listarClientesImss())
  await assert.rejects(vacio.obtenerHistorialImss('X'))
  await assert.rejects(vacio.obtenerPdfImss(1))
})

test('el servicio lee y cambia «¿Descargar opinión del IMSS?»', async () => {
  const llamadas = []
  const servicio = crearSatService({
    api: {
      get: async (ruta) => (llamadas.push(['GET', ruta]), { data: { requiere: null } }),
      patch: async (ruta, cuerpo) => (
        llamadas.push(['PATCH', ruta, cuerpo]),
        { data: { requiere: true } }
      ),
    },
  })
  assert.deepEqual(await servicio.obtenerDescargaImss(4), { requiere: null })
  await servicio.fijarDescargaImss(4, true)
  assert.deepEqual(llamadas, [
    ['GET', '/sat/imss/clientes/4'],
    ['PATCH', '/sat/imss/clientes/4', { requiere: true }],
  ])
  const vacio = crearSatService({ api: { get: async () => ({ data: {} }) } })
  await assert.rejects(vacio.obtenerDescargaImss(4))
})

test('la última falla se explica con su fecha y qué sigue', () => {
  const en = '2027-01-04 11:03:00'
  assert.equal(
    textoFallaImss({ motivo: 'sin_activar', en }),
    'Último intento, 04-01-2027 11:03: falta activar el Buzón IMSS o confirmar los medios de contacto, y eso lo hace el cliente. Se vuelve a probar los lunes.',
  )
  for (const motivo of ['rechazada', 'captcha', 'efirma', 'portal'])
    assert.match(textoFallaImss({ motivo, en }), /^Último intento, 04-01-2027 11:03: .{20,}\.$/)
  assert.match(textoFallaImss({ motivo: 'fuga', en }), /se detuvo por seguridad para todos/)
  assert.match(textoFallaImss({ motivo: 'zz_nuevo', en }), /no se pudo descargar la opinión\.$/)
})

test('el servicio pide la opinión al motor y consulta cómo va', async () => {
  const llamadas = []
  const responder = (...datos) => (llamadas.push(datos), { data: { enCurso: true } })
  const servicio = crearSatService({
    api: {
      get: async (ruta) => responder('GET', ruta),
      post: async (ruta, cuerpo) => responder('POST', ruta, cuerpo),
    },
  })
  assert.equal((await servicio.pedirOpinionImss('ZZT010101AA1')).enCurso, true)
  assert.equal((await servicio.obtenerPeticionImss()).enCurso, true)
  assert.deepEqual(llamadas, [
    ['POST', '/sat/motor/imss', { rfc: 'ZZT010101AA1' }],
    ['GET', '/sat/motor/imss'],
  ])
})

test('agrega a quien tiene e.firma en el motor aunque aún no tenga documentos', () => {
  const lista = agregarDelMotor(
    [
      { rfc: 'ZZTB', nombre: 'Barco', tieneImss: true },
      { rfc: 'ZZTC', nombre: 'Cerro' },
    ],
    [
      { rfc: 'ZZTB', nombre: 'BARCO SA', metodo: 'efirma' },
      { rfc: 'ZZTA', nombre: 'Árbol', metodo: 'efirma', activo: false },
      { rfc: 'ZZTD', nombre: 'Dado', metodo: 'ciec' },
    ],
  )
  assert.deepEqual(lista, [
    { rfc: 'ZZTA', nombre: 'Árbol', conEfirma: true },
    { rfc: 'ZZTB', nombre: 'Barco', tieneImss: true, conEfirma: true },
    { rfc: 'ZZTC', nombre: 'Cerro', conEfirma: false },
  ])
})

test('el visor ofrece la opinión del IMSS y su etiqueta', () => {
  const visor = readFileSync(
    new URL('../src/modulos/sat/pages/VisorSatPage.vue', import.meta.url),
    'utf8',
  )
  assert.match(visor, /opcion: 'Opinión IMSS'/)
  assert.match(visor, /v-if="cliente\.tieneImss"[^>]*label="IMSS"/)
})
