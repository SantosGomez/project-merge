// Rebanada 209: «Portales» en renglones plegables. Lo que dice cada renglón cerrado y cuál se abre si algo falla.

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { usarPortalesCliente } from '../src/composables/portalesCliente.js'

const SESION = { permisos: { sat: { repse: 'edicion', efirma: 'edicion', monitoreo: 'edicion' } } }
const VIGENTE = { vence: '2030-05-01', vigente: true }

const crear = async (
  { repse, imss = null, sat = true, accesos = [], fallar = {} } = {},
  sesion,
) => {
  const responder = (nombre, valor) => async () => {
    if (fallar[nombre]) throw fallar[nombre]
    return valor
  }
  const portales = usarPortalesCliente(sesion ?? SESION, {
    hayCifrado: true,
    cifrar: async () => ({ llave_cifrada: 'l', iv: 'i', paquete_cifrado: 'p' }),
    servicio: {
      obtenerRepseDeCliente: responder('', { requiere: null, efirma_sat: null, ...repse }),
      obtenerDescargaImss: responder('', { requiere: imss }),
      obtenerDescargaSat: responder('', { descargar: sat }),
      listarAccesos: responder('', accesos),
      obtenerLlavePublicaEfirma: responder('', 'PEM'),
      fijarRequiereRepse: responder('repse', {}),
      fijarDescargaImss: responder('imss', {}),
      fijarDescargaSat: responder('sat', {}),
      capturarAcceso: responder('capturar', { id: 9 }),
      quitarAcceso: responder('quitar', {}),
    },
  })
  await portales.abrir(7)
  return portales
}
const acceso = (id, portal, extra) => ({
  id,
  portal,
  identificador: `A000000000${id}`,
  estado: 'guardado',
  ...extra,
})
const etiqueta = (portales, portal) => portales.resumenDe(portal).etiqueta

describe('Renglón cerrado', () => {
  it('Monitoreo SAT dice si se descarga y no promete una descarga sin e.firma vigente', async () => {
    const vigente = await crear({ repse: { efirma_sat: VIGENTE } })
    assert.deepEqual(vigente.resumenDe('sat'), {
      etiqueta: 'Se descarga',
      tono: 'exito',
      detalle: 'e.firma vigente hasta el 01-05-2030',
    })
    assert.equal(etiqueta(await crear(), 'sat'), 'Falta e.firma')
    const vencida = await crear({ repse: { efirma_sat: { vence: '2020-05-01', vigente: false } } })
    assert.equal(etiqueta(vencida, 'sat'), 'e.firma vencida')
    assert.equal(etiqueta(await crear({ sat: false }), 'sat'), 'No se descarga')
  })

  it('sin permiso para saber si hay e.firma no dice que falta', async () => {
    const portales = await crear({}, { permisos: { sat: { efirma: 'edicion' } } })
    assert.equal(etiqueta(portales, 'sat'), 'Se descarga')
    assert.doesNotMatch(portales.resumenDe('sat').detalle, /Falta|vigente/)
  })

  it('IMSS y REPSE siguen lo elegido, también antes de guardar', async () => {
    const portales = await crear({ repse: { efirma_sat: VIGENTE } })
    assert.equal(etiqueta(portales, 'imss'), 'Por definir')
    assert.equal(etiqueta(portales, 'repse'), 'Por definir')
    portales.estado.descargarImss = true
    portales.estado.requiere = true
    assert.equal(etiqueta(portales, 'imss'), 'Se descarga')
    assert.equal(etiqueta(portales, 'repse'), 'Requiere')
    portales.estado.descargarImss = false
    portales.estado.requiere = false
    assert.equal(etiqueta(portales, 'imss'), 'No se descarga')
    assert.equal(etiqueta(portales, 'repse'), 'No requiere')
  })

  it('IMSS o REPSE en «Sí» sin e.firma lo dicen', async () => {
    const portales = await crear({ imss: true, repse: { requiere: true } })
    assert.equal(etiqueta(portales, 'imss'), 'Falta e.firma')
    assert.equal(etiqueta(portales, 'repse'), 'Falta e.firma')
    const propia = await crear({ repse: { requiere: true }, accesos: [acceso(1, 'repse')] })
    assert.equal(etiqueta(propia, 'repse'), 'Requiere')
  })

  it('Infonavit e IDSE dicen cuántos accesos hay, sin contar los quitados, y si uno falló', async () => {
    const vacio = await crear()
    assert.equal(etiqueta(vacio, 'infonavit'), 'Sin capturar')
    assert.equal(etiqueta(vacio, 'idse'), 'Sin capturar')

    const portales = await crear({
      accesos: [acceso(1, 'infonavit'), acceso(2, 'infonavit'), acceso(3, 'idse')],
    })
    assert.equal(etiqueta(portales, 'infonavit'), 'Capturado')
    assert.equal(portales.resumenDe('infonavit').detalle, '2 registros patronales')
    assert.equal(etiqueta(portales, 'idse'), 'Capturado')
    portales.quitar(1)
    assert.equal(portales.resumenDe('infonavit').detalle, '1 registro patronal')

    const fallo = await crear({ accesos: [acceso(1, 'infonavit', { estado: 'error' })] })
    assert.deepEqual(fallo.resumenDe('infonavit').tono, 'error')
  })
})

describe('Cambios sin guardar', () => {
  it('se marcan en su renglón y en ningún otro', async () => {
    const portales = await crear({ accesos: [acceso(3, 'idse')] })
    const marcados = () =>
      ['sat', 'imss', 'repse', 'infonavit', 'idse'].filter((p) => portales.sinGuardar(p))
    assert.deepEqual(marcados(), [])
    portales.estado.descargarSat = false
    assert.deepEqual(marcados(), ['sat'])
    portales.estado.descargarSat = true
    portales.estado.efirmas.sat.contrasena = 'x'
    assert.deepEqual(marcados(), ['sat'])
    portales.descartarEfirma('sat')
    portales.estado.descargarImss = true
    portales.quitar(3)
    portales.agregarRegistro()
    assert.deepEqual(marcados(), ['imss', 'idse'])
    portales.estado.registros[0].correo = 'a@ejemplo.com'
    assert.deepEqual(marcados(), ['imss', 'infonavit', 'idse'])
  })
})

describe('Renglón que falló', () => {
  it('es el primero con un campo por corregir', async () => {
    const portales = await crear()
    assert.equal(portales.portalConFallo.value, null)
    portales.estado.efirmas.idse.contrasena = 'x'
    portales.validar()
    assert.equal(portales.portalConFallo.value, 'idse')
    portales.agregarRegistro()
    portales.estado.registros[0].correo = 'mal'
    portales.validar()
    assert.equal(portales.portalConFallo.value, 'infonavit')
  })

  it('es el que rechazó el servidor, hasta que se vuelve a guardar', async () => {
    const fallar = { imss: { mensaje: 'sin red' } }
    const portales = await crear({ repse: { efirma_sat: VIGENTE }, fallar })
    portales.estado.requiere = true
    portales.estado.descargarImss = true
    await assert.rejects(portales.guardar(7), { mensaje: 'sin red' })
    assert.equal(portales.portalConFallo.value, 'imss')
    delete fallar.imss
    await portales.guardar(7)
    assert.equal(portales.portalConFallo.value, null)
  })

  it('al quitar un acceso, es el portal de ese acceso', async () => {
    const portales = await crear({
      accesos: [acceso(3, 'idse')],
      fallar: { quitar: { mensaje: 'x', codigoHttp: 500 } },
    })
    portales.quitar(3)
    await assert.rejects(portales.guardar(7))
    assert.equal(portales.portalConFallo.value, 'idse')
  })
})

describe('Vista', () => {
  const vista = readFileSync(
    new URL('../src/components/ClientePortales.vue', import.meta.url),
    'utf8',
  )

  it('cada portal es un renglón plegable, uno abierto a la vez, con su estado para el lector de pantalla', () => {
    assert.match(vista, /<q-expansion-item/)
    assert.match(vista, /:model-value="abierto === bloque\.portal"/)
    assert.match(vista, /:toggle-aria-label="/)
    assert.doesNotMatch(vista, /<q-dialog/)
  })

  it('abre el renglón que falló', () => {
    assert.match(vista, /portalConFallo\.value/)
  })
})
