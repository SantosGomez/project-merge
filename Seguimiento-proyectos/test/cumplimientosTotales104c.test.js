// Rebanada 104c: vista del administrador del tablero de cumplimientos (filtro por contador y totales del mes).
// Cubre el servicio con api inyectada, las tarjetas de cifras y la forma de la página y del componente.

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { crearCumplimientosService } from '../src/services/cumplimientosService.js'
import { tarjetasDeTotales } from '../src/utils/semaforoCumplimiento.js'

const ruta = (relativa) => fileURLToPath(new URL(relativa, import.meta.url))
const leer = (relativa) => readFileSync(ruta(relativa), 'utf8').replace(/\r\n/g, '\n')
const plantillaDe = (fuente) => fuente.split('<script')[0]

const crearApiFalsa = (responder) => {
  const llamadas = []
  return {
    llamadas,
    get: async (url, segundo) => {
      llamadas.push({ url, segundo })
      return responder(url, segundo)
    },
  }
}

describe('cumplimientosService: filtros del administrador', () => {
  it('obtenerTablero manda contadorId y semaforo solo cuando hay un valor', async () => {
    const api = crearApiFalsa(() => ({ data: { clientes: [] } }))
    const servicio = crearCumplimientosService({ api })
    await servicio.obtenerTablero({ periodo: '2026-05', contadorId: 7, semaforo: 'vencido' })
    await servicio.obtenerTablero({ periodo: '2026-05', contadorId: null, semaforo: null })
    assert.deepEqual(api.llamadas[0].segundo.params, {
      periodo: '2026-05',
      contadorId: 7,
      semaforo: 'vencido',
    })
    assert.deepEqual(api.llamadas[1].segundo.params, { periodo: '2026-05' })
  })

  it('obtenerContadores pide GET /cumplimientos/contadores y devuelve la lista', async () => {
    const lista = [{ id: 3, nombre: 'Ana' }]
    const api = crearApiFalsa(() => ({ data: { contadores: lista } }))
    assert.deepEqual(await crearCumplimientosService({ api }).obtenerContadores(), lista)
    assert.equal(api.llamadas[0].url, '/cumplimientos/contadores')
  })

  it('una respuesta de contadores sin la forma esperada es un error de respuesta inesperada', async () => {
    const api = crearApiFalsa(() => ({ data: {} }))
    await assert.rejects(
      crearCumplimientosService({ api }).obtenerContadores(),
      (e) => e.estado === 'respuesta_inesperada',
    )
  })
})

describe('tarjetasDeTotales', () => {
  const totales = { vencidos: 4, porVencer: 2, sinFecha: 5, pendientes: 11, cumplidos: 9 }

  it('da cinco tarjetas en el orden Vencidos, Vencen pronto, Sin fecha, Pendientes y Cumplidos', () => {
    const tarjetas = tarjetasDeTotales(totales)
    assert.deepEqual(
      tarjetas.map((t) => [t.clave, t.titulo, t.valor]),
      [
        ['vencido', 'Vencidos', 4],
        ['vence-pronto', 'Vencen pronto', 2],
        ['sin-fecha', 'Sin fecha', 5],
        ['pendiente', 'Pendientes', 11],
        ['cumplido', 'Cumplidos', 9],
      ],
    )
  })

  it('solo Vencidos y Vencen pronto filtran la lista', () => {
    const filtran = tarjetasDeTotales(totales)
      .filter((t) => t.filtra)
      .map((t) => t.clave)
    assert.deepEqual(filtran, ['vencido', 'vence-pronto'])
  })

  it('cada tarjeta explica en texto qué cuenta (el color no es el único indicador)', () => {
    for (const tarjeta of tarjetasDeTotales(totales)) assert.ok(tarjeta.detalle.length > 10)
  })

  it('sin totales no hay tarjetas', () => {
    assert.deepEqual(tarjetasDeTotales(null), [])
    assert.deepEqual(tarjetasDeTotales(undefined), [])
  })
})

describe('CumplimientosTotales.vue', () => {
  const archivo = '../src/components/CumplimientosTotales.vue'

  it('usa q-card, botones accesibles para las tarjetas que filtran y no usa hexadecimales', () => {
    assert.ok(existsSync(ruta(archivo)))
    const fuente = leer(archivo)
    const plantilla = plantillaDe(fuente)
    assert.match(plantilla, /<q-card/)
    assert.match(plantilla, /<q-avatar/)
    assert.match(plantilla, /:role="tarjeta\.filtra \? 'button'/)
    assert.match(plantilla, /aria-pressed/)
    assert.match(plantilla, /emit\('seleccionar'/)
    assert.match(fuente, /dg-vence-pronto/)
    assert.doesNotMatch(fuente, /#[0-9a-fA-F]{3,8}\b/)
    assert.doesNotMatch(plantilla, /<q-tooltip/)
  })

  it('tiene esqueleto mientras no llegan los totales', () => {
    assert.match(plantillaDe(leer(archivo)), /<q-skeleton/)
  })
})

describe('CumplimientosPage.vue: vista del administrador', () => {
  const archivo = '../src/pages/CumplimientosPage.vue'

  it('el filtro «Contador» solo sale con alcance total (administrador); las tarjetas salen para todos (117)', () => {
    const fuente = leer(archivo)
    const plantilla = plantillaDe(fuente)
    assert.match(fuente, /const veTodos = computed\(\(\) => session\.esAdministrador\)/)
    assert.match(plantilla, /v-if="veTodos"[\s\S]*?filtro-pildora/)
    // Las tarjetas ya no dependen de veTodos: cada quien ve los totales de su propio alcance.
    assert.match(plantilla, /<CumplimientosTotales\s+:totales/)
    assert.doesNotMatch(plantilla, /<CumplimientosTotales[^>]*v-if="veTodos"/)
    assert.match(plantilla, /for="cumplimientos-filtro-contador"/)
    assert.match(plantilla, /Todos/)
    assert.match(fuente, /obtenerContadores/)
  })

  it('el contador y el filtro viajan al servidor y cualquier cambio vuelve a la primera página', () => {
    const fuente = leer(archivo)
    assert.match(fuente, /contadorId: contadorIdActivo\.value/)
    assert.match(fuente, /semaforo: filtroSemaforo\.value,/)
    assert.match(fuente, /const alElegirContador/)
    assert.match(fuente, /const alSeleccionarTarjeta/)
    // Volver a pulsar la tarjeta activa quita el filtro.
    assert.match(fuente, /filtroSemaforo\.value === clave \? null : clave/)
  })

  it('con filtro de semáforo avisa en texto y permite quitarlo', () => {
    const fuente = leer(archivo)
    assert.match(fuente, /Quitar el filtro/)
    assert.match(fuente, /textoSinResultados/)
  })

  it('no usa hexadecimales sueltos', () => {
    assert.doesNotMatch(leer(archivo), /#[0-9a-fA-F]{3,8}\b/)
  })
})
