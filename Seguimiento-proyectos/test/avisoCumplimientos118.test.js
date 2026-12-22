// Rebanada 118: aviso de obligaciones vencidas en «Mi resumen» del contador, con enlace a «Cumplimientos».
// Cubre el texto del aviso (función pura) y la forma del componente y de las dos páginas.

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { avisoDeCumplimientos } from '../src/utils/semaforoCumplimiento.js'

const ruta = (relativa) => fileURLToPath(new URL(relativa, import.meta.url))
const leer = (relativa) => readFileSync(ruta(relativa), 'utf8').replace(/\r\n/g, '\n')
const plantillaDe = (fuente) => fuente.split('<script')[0]

const totales = (cambios) => ({
  vencidos: 0,
  porVencer: 0,
  sinFecha: 0,
  pendientes: 0,
  cumplidos: 0,
  ...cambios,
})

describe('avisoDeCumplimientos', () => {
  it('sin totales, o sin vencidos ni por vencer, no hay aviso', () => {
    assert.equal(avisoDeCumplimientos(null), null)
    assert.equal(avisoDeCumplimientos(undefined), null)
    assert.equal(avisoDeCumplimientos(totales({ sinFecha: 4, pendientes: 4, cumplidos: 9 })), null)
  })

  it('con vencidos avisa en singular y plural y filtra por «vencido»', () => {
    const uno = avisoDeCumplimientos(totales({ vencidos: 1 }))
    assert.equal(uno.tono, 'vencido')
    assert.equal(uno.semaforo, 'vencido')
    assert.equal(uno.texto, 'Tienes 1 obligación fiscal vencida este mes.')
    const varias = avisoDeCumplimientos(totales({ vencidos: 3 }))
    assert.equal(varias.texto, 'Tienes 3 obligaciones fiscales vencidas este mes.')
  })

  it('con vencidos y por vencer añade cuántas vencen pronto', () => {
    assert.equal(
      avisoDeCumplimientos(totales({ vencidos: 2, porVencer: 1 })).texto,
      'Tienes 2 obligaciones fiscales vencidas este mes. Además, 1 vence hoy o en los próximos 3 días.',
    )
    assert.equal(
      avisoDeCumplimientos(totales({ vencidos: 1, porVencer: 4 })).texto,
      'Tienes 1 obligación fiscal vencida este mes. Además, 4 vencen hoy o en los próximos 3 días.',
    )
  })

  it('solo por vencer avisa en tono «vence-pronto» y filtra por ese semáforo', () => {
    const uno = avisoDeCumplimientos(totales({ porVencer: 1 }))
    assert.equal(uno.tono, 'vence-pronto')
    assert.equal(uno.semaforo, 'vence-pronto')
    assert.equal(uno.texto, 'Tienes 1 obligación fiscal que vence hoy o en los próximos 3 días.')
    assert.equal(
      avisoDeCumplimientos(totales({ porVencer: 2 })).texto,
      'Tienes 2 obligaciones fiscales que vencen hoy o en los próximos 3 días.',
    )
  })
})

describe('AvisoCumplimientos.vue', () => {
  const archivo = '../src/components/AvisoCumplimientos.vue'

  it('es un q-banner de estado con enlace a Cumplimientos con el filtro, sin hexadecimales ni tooltip', () => {
    assert.ok(existsSync(ruta(archivo)))
    const fuente = leer(archivo)
    const plantilla = plantillaDe(fuente)
    assert.match(plantilla, /<q-banner/)
    assert.match(plantilla, /role="status"/)
    // Desde la 119 los enlaces vienen del aviso (uno por mes) y el destino se arma en el script.
    assert.match(plantilla, /v-for="enlace in aviso\.enlaces"/)
    assert.match(fuente, /name: 'cumplimientos'/)
    assert.match(fuente, /semaforo: enlace\.semaforo/)
    assert.match(fuente, /bg-dg-error-fondo/)
    assert.match(fuente, /bg-dg-aviso-fondo/)
    assert.doesNotMatch(fuente, /#[0-9a-fA-F]{3,8}\b/)
    assert.doesNotMatch(plantilla, /<q-tooltip/)
  })

  it('lee el tablero del mes de trabajo (146) y un fallo no estorba a «Mi resumen»', () => {
    const fuente = leer(archivo)
    assert.match(fuente, /totalesDe\(mesDeTrabajo\(\)\)/)
    assert.match(fuente, /catch/)
    assert.match(fuente, /visibilitychange/)
    assert.doesNotMatch(fuente, /\$q\.notify/)
  })
})

describe('ContadorDashboardPage.vue: aviso de cumplimientos', () => {
  const fuente = leer('../src/pages/ContadorDashboardPage.vue')

  it('muestra el aviso en la pestaña «Casos», solo al contador con acceso a Cumplimientos', () => {
    assert.match(fuente, /import AvisoCumplimientos from '..\/components\/AvisoCumplimientos\.vue'/)
    assert.match(plantillaDe(fuente), /<AvisoCumplimientos\s+v-if="veCumplimientos"/)
    assert.match(
      fuente,
      /const veCumplimientos = computed\(\s*\(\) =>\s*session\.esContador &&\s*nivelEn\(session, 'seguimiento', 'cumplimientos'\) !== 'sin_acceso',?\s*\)/,
    )
  })
})

describe('CumplimientosPage.vue: filtro inicial desde el aviso', () => {
  const fuente = leer('../src/pages/CumplimientosPage.vue')

  it('toma `semaforo` de la URL solo si es «vencido» o «vence-pronto»', () => {
    assert.match(fuente, /useRoute/)
    assert.match(fuente, /route\.query\.semaforo/)
    assert.match(fuente, /\['vencido', 'vence-pronto'\]\.includes/)
  })
})
