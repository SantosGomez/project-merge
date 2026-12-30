import test from 'node:test'
import assert from 'node:assert/strict'
import { crearSatService } from '../src/services/satService.js'
import {
  esErrorDelClienteElegido,
  esPendiente,
  esRfcSinCliente,
  etiquetaSolicitud,
  fechaSolicitud,
  resumenSolicitudes,
  MENSAJE_ERROR_CIFRADO,
  puedeRegistrarEfirma,
  textoAvisoRegistro,
  textoRfcSinCliente,
} from '../src/modulos/sat/logica/solicitudesEfirma.js'

// Rebanada 133d: etiquetas de la lista «Mis solicitudes de e.firma» y servicio del buzón.

test('etiquetaSolicitud: texto y color por estado', () => {
  assert.deepEqual(etiquetaSolicitud({ estado: 'pendiente' }), {
    texto: 'Pendiente de registrar',
    color: 'aviso',
    icono: 'schedule',
  })
  assert.deepEqual(etiquetaSolicitud({ estado: 'registrado' }), {
    texto: 'Registrada',
    color: 'exito',
    icono: 'check_circle',
  })
  assert.deepEqual(etiquetaSolicitud({ estado: 'vencida' }), {
    texto: 'Vencida, vuelve a subirla',
    color: 'error',
    icono: 'event_busy',
  })
})

test('etiquetaSolicitud: una pendiente que ya falló en el equipo dice que se reintenta sola', () => {
  assert.deepEqual(etiquetaSolicitud({ estado: 'pendiente', mensaje: 'Falla del equipo' }), {
    texto:
      'Falla de la computadora del despacho. Se intenta de nuevo cada hora; no vuelvas a subir la e.firma.',
    color: 'aviso',
    icono: 'sync_problem',
  })
})

test('resumenSolicitudes: separa lo que espera de lo que falló en el equipo', () => {
  assert.deepEqual(
    resumenSolicitudes([
      { id: 2, rfc: 'B', estado: 'pendiente', mensaje: 'Falla del equipo' },
      { id: 1, rfc: 'A', estado: 'pendiente', mensaje: null },
    ]),
    {
      texto: '1 con falla de la computadora del despacho: avisa a sistemas · 1 en espera',
      conError: true,
    },
  )
})

test('etiquetaSolicitud: el error lleva el mensaje del motor y tiene respaldo', () => {
  const con = etiquetaSolicitud({ estado: 'error', mensaje: 'La contraseña no corresponde.' })
  assert.equal(con.texto, 'Error: La contraseña no corresponde.')
  assert.equal(con.color, 'error')
  assert.equal(
    etiquetaSolicitud({ estado: 'error', mensaje: '  ' }).texto,
    'Error: no se pudo registrar. Vuelve a subirla.',
  )
})

test('etiquetaSolicitud: un estado desconocido no se inventa', () => {
  assert.equal(etiquetaSolicitud({ estado: 'otro' }).texto, 'Estado desconocido')
})

test('esPendiente: solo una pendiente se puede cancelar', () => {
  assert.equal(esPendiente({ estado: 'pendiente' }), true)
  for (const estado of ['registrado', 'error', 'vencida']) {
    assert.equal(esPendiente({ estado }), false)
  }
})

test('fechaSolicitud: DD-MM-AAAA HH:mm sin pasar por Date (sin corrimiento)', () => {
  assert.equal(fechaSolicitud('2026-12-18 09:05:33'), '18-12-2026 09:05')
  assert.equal(fechaSolicitud(null), '')
  assert.equal(fechaSolicitud('basura'), 'basura')
})

test('textoAvisoRegistro dice RFC y cliente que leyó el servidor', () => {
  assert.equal(
    textoAvisoRegistro({ rfc: 'ZZT010101AAA', nombre_cliente: 'Hotel Prueba SA' }),
    'Se registrará la e.firma de ZZT010101AAA · Hotel Prueba SA en unos minutos.',
  )
  assert.equal(
    textoAvisoRegistro({ rfc: 'ZZT010101AAA', nombre_cliente: '' }),
    'Se registrará la e.firma de ZZT010101AAA en unos minutos.',
  )
})

test('textoAvisoRegistro agrega que se guardó el RFC en el cliente solo cuando se completó (rebanada 135)', () => {
  assert.equal(
    textoAvisoRegistro({
      rfc: 'ZZT010101AAA',
      nombre_cliente: 'Hotel Prueba SA',
      rfc_completado: true,
    }),
    'Se registrará la e.firma de ZZT010101AAA · Hotel Prueba SA en unos minutos. También guardamos el RFC en el cliente.',
  )
  assert.ok(!textoAvisoRegistro({ rfc: 'ZZT010101AAA', rfc_completado: false }).includes('También'))
})

test('esRfcSinCliente: solo el 422 con el código propio pide elegir cliente', () => {
  assert.equal(esRfcSinCliente({ codigoHttp: 422, datos: { codigo: 'RFC_SIN_CLIENTE' } }), true)
  assert.equal(esRfcSinCliente({ codigoHttp: 422, datos: { codigo: 'OTRO' } }), false)
  assert.equal(esRfcSinCliente({ codigoHttp: 400, datos: { codigo: 'RFC_SIN_CLIENTE' } }), false)
  assert.equal(esRfcSinCliente({ codigoHttp: 422, datos: null }), false)
  assert.equal(esRfcSinCliente(null), false)
})

test('textoRfcSinCliente dice el RFC y el titular, y sin titular no deja paréntesis vacíos', () => {
  assert.equal(
    textoRfcSinCliente({ rfc: 'ZZT010101AAA', titular: 'HOTEL PRUEBA SA' }),
    'No encontramos un cliente con el RFC ZZT010101AAA (HOTEL PRUEBA SA). Elige a qué cliente de tu cartera pertenece; guardaremos ese RFC en el cliente.',
  )
  assert.equal(
    textoRfcSinCliente({ rfc: 'ZZT010101AAA', titular: '' }),
    'No encontramos un cliente con el RFC ZZT010101AAA. Elige a qué cliente de tu cartera pertenece; guardaremos ese RFC en el cliente.',
  )
})

test('esErrorDelClienteElegido: el 403 y los 409 por RFC son del cliente; la pendiente duplicada no', () => {
  assert.equal(esErrorDelClienteElegido({ codigoHttp: 403, datos: {} }), true)
  assert.equal(
    esErrorDelClienteElegido({ codigoHttp: 409, datos: { codigo: 'CLIENTE_CON_OTRO_RFC' } }),
    true,
  )
  assert.equal(
    esErrorDelClienteElegido({ codigoHttp: 409, datos: { codigo: 'RFC_DE_OTRO_CLIENTE' } }),
    true,
  )
  assert.equal(esErrorDelClienteElegido({ codigoHttp: 409, datos: {} }), false)
  assert.equal(esErrorDelClienteElegido({ codigoHttp: 400, datos: {} }), false)
  assert.equal(esErrorDelClienteElegido(null), false)
})

test('el servicio pide la llave, crea, lista y cancela con las rutas del buzón', async () => {
  const llamadas = []
  const api = {
    get: async (ruta) => {
      llamadas.push(['GET', ruta])
      if (ruta === '/sat/efirma/llave-publica') return { data: { llave_publica: 'PEM' } }
      return { data: [{ id: 1 }] }
    },
    post: async (ruta, cuerpo) => {
      llamadas.push(['POST', ruta, cuerpo])
      return { data: { id: 7, rfc: 'ZZT010101AAA', nombre_cliente: 'X', estado: 'pendiente' } }
    },
    delete: async (ruta) => {
      llamadas.push(['DELETE', ruta])
      return { data: { mensaje: 'Solicitud cancelada' } }
    },
  }
  const servicio = crearSatService({ api })
  assert.equal(await servicio.obtenerLlavePublicaEfirma(), 'PEM')
  const creada = await servicio.crearSolicitudEfirma({ cer_b64: 'AA==', iv: 'x' })
  assert.equal(creada.id, 7)
  assert.deepEqual(await servicio.listarSolicitudesEfirma(), [{ id: 1 }])
  await servicio.cancelarSolicitudEfirma(7)
  assert.deepEqual(llamadas, [
    ['GET', '/sat/efirma/llave-publica'],
    ['POST', '/sat/efirma/solicitudes', { cer_b64: 'AA==', iv: 'x' }],
    ['GET', '/sat/efirma/solicitudes'],
    ['DELETE', '/sat/efirma/solicitudes/7'],
  ])
})

test('el servicio rechaza respuestas sin la forma esperada', async () => {
  const sinLlave = { get: async () => ({ data: {} }) }
  await assert.rejects(
    crearSatService({ api: sinLlave }).obtenerLlavePublicaEfirma(),
    (e) => e.estado === 'respuesta_inesperada',
  )
  const sinLista = { get: async () => ({ data: { otra: 1 } }) }
  await assert.rejects(
    crearSatService({ api: sinLista }).listarSolicitudesEfirma(),
    (e) => e.estado === 'respuesta_inesperada',
  )
})

test('puedeRegistrarEfirma: espera al estado del motor solo si la persona lo consulta', () => {
  const base = {
    permisoEfirma: true,
    consultaMotor: false,
    motorConsultado: false,
    motorDisponible: false,
  }
  assert.equal(puedeRegistrarEfirma(base), true)
  assert.equal(puedeRegistrarEfirma({ ...base, permisoEfirma: false }), false)
  // Quien consulta el motor no ve el botón hasta conocer el estado.
  assert.equal(puedeRegistrarEfirma({ ...base, consultaMotor: true }), false)
  assert.equal(puedeRegistrarEfirma({ ...base, consultaMotor: true, motorConsultado: true }), true)
  assert.equal(
    puedeRegistrarEfirma({
      ...base,
      consultaMotor: true,
      motorConsultado: true,
      motorDisponible: true,
    }),
    false,
  )
  assert.equal(puedeRegistrarEfirma({ ...base, motorDisponible: true }), false)
})

test('MENSAJE_ERROR_CIFRADO: en tú y en tres partes', () => {
  assert.match(MENSAJE_ERROR_CIFRADO, /^No se pudo cifrar la e\.firma en este navegador\./)
  assert.match(MENSAJE_ERROR_CIFRADO, /Recarga la página e inténtalo de nuevo/)
  assert.match(MENSAJE_ERROR_CIFRADO, /avisa a sistemas\.$/)
})

test('resumenSolicitudes: cuenta lo que falta y lo que falló, solo con la última de cada RFC', () => {
  assert.equal(resumenSolicitudes([]).texto, 'Todavía no hay solicitudes.')
  assert.deepEqual(resumenSolicitudes([{ id: 1, rfc: 'A', estado: 'registrado' }]), {
    texto: 'Todas las solicitudes están registradas.',
    conError: false,
  })
  // El error de A ya se corrigió con una solicitud posterior: no se vuelve a avisar, en cualquier orden.
  const corregida = [
    { id: 1, rfc: 'A', estado: 'error' },
    { id: 2, rfc: 'A', estado: 'registrado' },
  ]
  assert.equal(resumenSolicitudes(corregida).conError, false)
  assert.equal(resumenSolicitudes([...corregida].reverse()).conError, false)
  assert.deepEqual(
    resumenSolicitudes([
      { id: 5, rfc: 'C', estado: 'vencida' },
      { id: 4, rfc: 'B', estado: 'error' },
      { id: 3, rfc: 'A', estado: 'pendiente' },
    ]),
    { texto: '2 sin registrar: revisa el motivo · 1 en espera', conError: true },
  )
})
