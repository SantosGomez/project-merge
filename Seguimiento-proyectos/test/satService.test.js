import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { crearSatService, TIPOS_PDF } from '../src/services/satService.js'

// Rebanada 105: servicio de Monitoreo SAT con una api falsa, sin red.

test('obtenerResumen pide /sat/resumen y devuelve revisiones y última revisión', async () => {
  const llamadas = []
  const api = {
    get: async (ruta) => {
      llamadas.push(ruta)
      return {
        data: { revisiones: [{ rfc: 'AAA010101AAA' }], ultimaRevision: '2026-12-11 09:00:00' },
      }
    },
  }
  const resumen = await crearSatService({ api }).obtenerResumen()
  assert.deepEqual(llamadas, ['/sat/resumen'])
  assert.equal(resumen.revisiones.length, 1)
  assert.equal(resumen.ultimaRevision, '2026-12-11 09:00:00')
})

test('obtenerResumen rechaza una respuesta sin lista de revisiones', async () => {
  const api = { get: async () => ({ data: { otra: 1 } }) }
  await assert.rejects(
    crearSatService({ api }).obtenerResumen(),
    (e) => e.estado === 'respuesta_inesperada',
  )
})

test('obtenerPdf pide el blob del tipo correcto y codifica el RFC', async () => {
  let pedido
  const api = {
    get: async (ruta, opciones) => {
      pedido = { ruta, opciones }
      return { data: new Blob(['%PDF-1.4']) }
    },
  }
  const blob = await crearSatService({ api }).obtenerPdf('A&A010101AAA', TIPOS_PDF.opinion)
  assert.ok(blob instanceof Blob)
  assert.equal(pedido.ruta, '/sat/clientes/A%26A010101AAA/pdf/32d')
  assert.equal(pedido.opciones.responseType, 'blob')
  assert.deepEqual(TIPOS_PDF, { constancia: 'csf', opinion: '32d' })
})

test('la pantalla ya no usa datos de ejemplo ni avisos de maqueta', () => {
  const pagina = readFileSync(
    new URL('../src/modulos/sat/pages/MonitoreoSatPage.vue', import.meta.url),
    'utf8',
  )
  assert.ok(!/datosEjemplo|Vista de ejemplo|avisarMaqueta/.test(pagina))
  assert.match(pagina, /obtenerResumen/)
})

test('importar usa las rutas de importación y valida la respuesta', async () => {
  const llamadas = []
  const api = {
    post: async (r, c) => (
      llamadas.push(['POST', r]),
      { data: { revisiones: c.revisiones.map((x, i) => ({ id: i + 1, rfc: x.rfc })) } }
    ),
    put: async (r, c, o) => (
      llamadas.push(['PUT', r, o.headers['Content-Type']]),
      { data: { ok: true } }
    ),
  }
  const s = crearSatService({ api })
  const ids = await s.importarRevisiones([{ rfc: 'AAA010101AAA' }])
  assert.deepEqual(ids, [{ id: 1, rfc: 'AAA010101AAA' }])
  await s.importarPdf(1, '32d', new Blob(['%PDF']))
  assert.deepEqual(llamadas, [
    ['POST', '/sat/importar/revisiones'],
    ['PUT', '/sat/importar/revisiones/1/pdf/32d', 'application/pdf'],
  ])
  const mala = { post: async () => ({ data: { revisiones: [] } }) }
  await assert.rejects(
    crearSatService({ api: mala }).importarRevisiones([{}]),
    (e) => e.estado === 'respuesta_inesperada',
  )
})

test('detenerMotor pide POST /sat/motor/detener y devuelve el estado', async () => {
  const llamadas = []
  const api = {
    post: async (ruta, cuerpo) => {
      llamadas.push([ruta, cuerpo])
      return { data: { enCurso: true, ultimoMensaje: 'Deteniendo la descarga…' } }
    },
  }
  const estado = await crearSatService({ api }).detenerMotor()
  assert.deepStrictEqual(llamadas, [['/sat/motor/detener', {}]])
  assert.strictEqual(estado.ultimoMensaje, 'Deteniendo la descarga…')
})

test('Monitoreo SAT ofrece «Detener» con confirmación mientras corre la descarga', () => {
  const pagina = readFileSync(
    new URL('../src/modulos/sat/pages/MonitoreoSatPage.vue', import.meta.url),
    'utf8',
  )
  assert.match(pagina, /label="Detener"/)
  assert.match(pagina, /confirmarDetener/)
  assert.match(pagina, /¿Detener la descarga\?/)
})
