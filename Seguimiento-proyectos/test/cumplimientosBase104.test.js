// Rebanada 104a: base del tablero de cumplimientos. Cubre el catálogo y el diálogo «Permisos», el servicio con api
// inyectada y el diálogo «Obligaciones del cliente» (aún sin enlazar a ninguna vista: lo conecta la 104b).

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { crearCumplimientosService } from '../src/services/cumplimientosService.js'
import { nivelPorOmision, puedeRecibirSeccion } from '../src/utils/permisosCatalogo.js'
import { ayudaDeSeccion, nombreDeSeccion } from '../src/utils/permisosUsuario.js'

const ruta = (relativa) => fileURLToPath(new URL(relativa, import.meta.url))
const leer = (relativa) => readFileSync(ruta(relativa), 'utf8').replace(/\r\n/g, '\n')
const plantillaDe = (fuente) => fuente.split('<script')[0]

const crearApiFalsa = (responder) => {
  const llamadas = []
  const registrar = (metodo) => async (url, cuerpo) => {
    llamadas.push({ metodo, url, cuerpo })
    return responder(metodo, url, cuerpo)
  }
  return { llamadas, get: registrar('get'), put: registrar('put') }
}

describe('catálogo: la sección «cumplimientos»', () => {
  it('administrador y contador la editan por su rol; el auxiliar y los demás, no', () => {
    for (const rol of ['administrador', 'contador']) {
      assert.equal(nivelPorOmision('seguimiento', rol, 'cumplimientos'), 'edicion', rol)
    }
    for (const rol of ['auxiliar', 'recepcionista', 'administrativo', 'usuarios_de_sistema']) {
      assert.equal(nivelPorOmision('seguimiento', rol, 'cumplimientos'), 'sin_acceso', rol)
    }
  })

  it('administrador, contador y auxiliar pueden recibirla; los demás no', () => {
    for (const rol of ['administrador', 'contador', 'auxiliar']) {
      assert.equal(puedeRecibirSeccion('seguimiento', rol, 'cumplimientos'), true, rol)
    }
    for (const rol of ['recepcionista', 'administrativo', 'usuarios_de_sistema']) {
      assert.equal(puedeRecibirSeccion('seguimiento', rol, 'cumplimientos'), false, rol)
    }
  })

  it('el diálogo «Permisos» la nombra y la explica', () => {
    assert.equal(nombreDeSeccion('seguimiento', 'cumplimientos'), 'Cumplimientos')
    assert.match(ayudaDeSeccion('seguimiento', 'cumplimientos'), /obligaciones fiscales/)
  })
})

describe('cumplimientosService', () => {
  it('obtenerObligaciones pide GET /cumplimientos/obligaciones y devuelve el catálogo', async () => {
    const obligaciones = [{ id: 1, nombre: 'IVA mensual' }]
    const api = crearApiFalsa(() => ({ data: { obligaciones } }))
    const resultado = await crearCumplimientosService({ api }).obtenerObligaciones()
    assert.deepEqual(resultado, obligaciones)
    assert.deepEqual(api.llamadas, [
      { metodo: 'get', url: '/cumplimientos/obligaciones', cuerpo: undefined },
    ])
  })

  it('obtenerObligacionesDeCliente pide GET con el id del cliente y devuelve los ids', async () => {
    const api = crearApiFalsa(() => ({ data: { obligaciones: [2, 5] } }))
    const resultado = await crearCumplimientosService({ api }).obtenerObligacionesDeCliente(9)
    assert.deepEqual(resultado, [2, 5])
    assert.equal(api.llamadas[0].url, '/cumplimientos/clientes/9/obligaciones')
  })

  it('guardarObligacionesDeCliente envía PUT con { obligaciones } y devuelve lo guardado', async () => {
    const api = crearApiFalsa(() => ({ data: { obligaciones: [1, 3] } }))
    const resultado = await crearCumplimientosService({ api }).guardarObligacionesDeCliente(
      4,
      [3, 1],
    )
    assert.deepEqual(resultado, [1, 3])
    assert.deepEqual(api.llamadas, [
      {
        metodo: 'put',
        url: '/cumplimientos/clientes/4/obligaciones',
        cuerpo: { obligaciones: [3, 1] },
      },
    ])
  })

  it('una respuesta sin lista es un error de respuesta inesperada', async () => {
    const api = crearApiFalsa(() => ({ data: {} }))
    const servicio = crearCumplimientosService({ api })
    for (const llamar of [
      () => servicio.obtenerObligaciones(),
      () => servicio.obtenerObligacionesDeCliente(1),
      () => servicio.guardarObligacionesDeCliente(1, []),
    ]) {
      await assert.rejects(llamar(), (error) => error.estado === 'respuesta_inesperada')
    }
  })
})

describe('ObligacionesClienteDialog.vue', () => {
  const archivo = '../src/components/ObligacionesClienteDialog.vue'

  it('existe, usa Quasar y sigue las convenciones de los formularios en diálogo', () => {
    assert.ok(existsSync(ruta(archivo)))
    const fuente = leer(archivo)
    const plantilla = plantillaDe(fuente)
    assert.match(plantilla, /Obligaciones del cliente/)
    assert.match(plantilla, /<q-checkbox/)
    assert.match(fuente, /hayDatosSinGuardar/)
    assert.match(plantilla, /:persistent="guardando \|\| hayDatosSinGuardar"/)
    assert.match(plantilla, /@shake="pedirDescartar"/)
    assert.match(fuente, /¿Descartar los cambios\?/)
    assert.match(plantilla, /transition-show="dialogo-entra"/)
    assert.match(plantilla, /transition-hide="dialogo-sale"/)
    assert.match(plantilla, /label="Cancelar"/)
    assert.match(plantilla, /label="Guardar"/)
  })

  it('carga el catálogo y las obligaciones del cliente, y guarda con el servicio', () => {
    const fuente = leer(archivo)
    assert.match(fuente, /obtenerObligaciones/)
    assert.match(fuente, /obtenerObligacionesDeCliente/)
    assert.match(fuente, /guardarObligacionesDeCliente/)
    assert.match(fuente, /emit\('guardado'/)
  })

  it('no usa hexadecimales sueltos ni tooltips en botones con etiqueta', () => {
    const fuente = leer(archivo)
    assert.doesNotMatch(fuente, /#[0-9a-fA-F]{3,8}\b/)
    assert.doesNotMatch(plantillaDe(fuente), /<q-tooltip/)
  })

  it('no está enlazado en ContadorAuxiliaresPage ni en routes.js (lo usa solo CumplimientosPage)', () => {
    for (const pagina of ['../src/pages/ContadorAuxiliaresPage.vue', '../src/router/routes.js']) {
      if (existsSync(ruta(pagina))) assert.doesNotMatch(leer(pagina), /ObligacionesClienteDialog/)
    }
  })
})
