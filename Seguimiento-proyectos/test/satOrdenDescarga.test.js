import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { crearSatService } from '../src/services/satService.js'
import {
  MENSAJE_CONFIRMAR_ORDEN,
  ordenActiva,
  puedeOrdenarDescarga,
  textoOrden,
} from '../src/modulos/sat/logica/ordenDescarga.js'

// Rebanada 174: ordenar la descarga del SAT donde el servidor no tiene motor.

const base = { puedeEditar: true, motorConocido: true, motorDisponible: false }

test('el botón sale solo con edición, estado del motor conocido y sin motor en el servidor', () => {
  assert.equal(puedeOrdenarDescarga(base), true)
  assert.equal(puedeOrdenarDescarga({ ...base, puedeEditar: false }), false)
  assert.equal(puedeOrdenarDescarga({ ...base, motorConocido: false }), false)
  assert.equal(puedeOrdenarDescarga({ ...base, motorDisponible: true }), false)
})

test('solo una orden en espera o en curso deshabilita el botón y sigue consultando', () => {
  assert.equal(ordenActiva({ estado: 'pendiente' }), true)
  assert.equal(ordenActiva({ estado: 'en_curso' }), true)
  for (const estado of ['terminada', 'error', 'sin_respuesta'])
    assert.equal(ordenActiva({ estado }), false, estado)
  assert.equal(ordenActiva(null), false)
})

test('cada estado dice en qué va la descarga', () => {
  assert.equal(textoOrden(null), '')
  assert.match(textoOrden({ estado: 'pendiente', origen: 'manual' }), /^En espera/)
  assert.match(textoOrden({ estado: 'pendiente', origen: 'efirma' }), /e\.firma/)
  assert.match(textoOrden({ estado: 'en_curso' }), /^Descargando del SAT/)
  const terminada = new Date(2026, 11, 24, 9, 5).toISOString()
  assert.equal(
    textoOrden({ estado: 'terminada', terminada_en: terminada }),
    'La descarga del SAT terminó el 24-12-2026 a las 09:05.',
  )
  assert.match(
    textoOrden({ estado: 'error', mensaje: 'No se pudo iniciar.', terminada_en: terminada }),
    /^No se pudo iniciar\. \(24-12-2026 a las 09:05\)$/,
  )
  assert.match(textoOrden({ estado: 'sin_respuesta' }), /no respondió/i)
})

test('en horario la orden en espera dice unos 5 minutos; fuera, el día y la hora en que se recogerá', () => {
  const manual = { estado: 'pendiente', origen: 'manual' }
  const efirma = { estado: 'pendiente', origen: 'efirma' }
  // Diciembre de 2026: lunes 28, viernes 25, sábado 26, domingo 27.
  for (const enHorario of [
    new Date(2026, 11, 28, 7, 0),
    new Date(2026, 11, 28, 12, 30),
    new Date(2026, 11, 28, 19, 0),
  ])
    for (const orden of [manual, efirma])
      assert.match(textoOrden(orden, enHorario), /en unos 5 minutos\.$/, String(enHorario))

  const casos = [
    [new Date(2026, 11, 28, 6, 59), 'hoy a las 7:00'],
    [new Date(2026, 11, 28, 19, 1), 'el martes 29 de diciembre a las 7:00'],
    [new Date(2026, 11, 25, 19, 30), 'el lunes 28 de diciembre a las 7:00'],
    [new Date(2026, 11, 26, 10, 0), 'el lunes 28 de diciembre a las 7:00'],
    [new Date(2026, 11, 27, 23, 0), 'el lunes 28 de diciembre a las 7:00'],
    [new Date(2026, 11, 31, 20, 0), 'el viernes 1 de enero a las 7:00'],
  ]
  for (const [ahora, cuando] of casos) {
    for (const orden of [manual, efirma]) {
      const texto = textoOrden(orden, ahora)
      assert.ok(texto.startsWith('En espera: '), texto)
      assert.ok(texto.includes(cuando), `${ahora}: ${texto}`)
      assert.doesNotMatch(texto, /5 minutos/)
    }
  }
  assert.match(textoOrden(efirma, new Date(2026, 11, 28, 20, 0)), /se registró una e\.firma/)
})

test('la confirmación dice qué se descarga, cuánto tarda y qué necesita la PC', () => {
  for (const parte of [
    /lo que falta de hoy/,
    /e\.firma registrada y activa/,
    /5 minutos/,
    /lunes a viernes de 7:00 a 19:00/,
    /encendida y con la sesión iniciada/,
  ])
    assert.match(MENSAJE_CONFIRMAR_ORDEN, parte)
})

test('el servicio consulta y pide la orden, y valida la respuesta', async () => {
  const llamadas = []
  const orden = { estado: 'pendiente' }
  const api = {
    get: async (ruta) => (llamadas.push(['GET', ruta]), { data: { orden: null } }),
    post: async (ruta) => (llamadas.push(['POST', ruta]), { data: { orden } }),
  }
  const servicio = crearSatService({ api })
  assert.equal(await servicio.obtenerOrdenDescarga(), null)
  assert.deepEqual(await servicio.ordenarDescarga(), orden)
  assert.deepEqual(llamadas, [
    ['GET', '/sat/descarga/orden'],
    ['POST', '/sat/descarga/orden'],
  ])
  const mala = crearSatService({ api: { get: async () => ({ data: '<html>' }) } })
  await assert.rejects(mala.obtenerOrdenDescarga(), (e) => e.estado === 'respuesta_inesperada')
})

test('la pantalla ofrece el botón, consulta cada 15 s, limpia al salir y explica la e.firma', () => {
  const pagina = readFileSync(
    new URL('../src/modulos/sat/pages/MonitoreoSatPage.vue', import.meta.url),
    'utf8',
  )
  assert.match(pagina, /label="Descargar del SAT ahora"/)
  assert.match(pagina, /confirmarOrden/)
  // Si la consulta del motor falla no se sabe si hay uno: el botón no sale.
  assert.match(pagina, /motorEstado\.value = estado\s+motorConocido\.value = true/)
  assert.match(pagina, /setInterval\(consultarOrden, 15000\)/)
  assert.match(pagina, /onBeforeUnmount\(\(\) => \{[^}]*detenerPollingOrden\(\)/)
  const historial = readFileSync(
    new URL('../src/modulos/sat/components/SolicitudesEfirmaDialog.vue', import.meta.url),
    'utf8',
  )
  assert.match(historial, /al\s+registrarse,\s+se\s+descarga\s+sola/)
})
