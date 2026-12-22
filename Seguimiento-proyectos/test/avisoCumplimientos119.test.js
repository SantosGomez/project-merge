// Rebanada 119: el aviso de obligaciones vencidas cuenta también el mes anterior y lo ve el administrador
// (con las cifras de todo el despacho) en «Resumen del equipo».

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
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

describe('avisoDeCumplimientos con mes anterior', () => {
  it('sin vencidas del mes anterior todo queda igual y trae un solo enlace al mes actual', () => {
    const aviso = avisoDeCumplimientos(totales({ vencidos: 1 }), totales({ cumplidos: 5 }))
    assert.equal(aviso.texto, 'Tienes 1 obligación fiscal vencida este mes.')
    assert.deepEqual(aviso.enlaces, [
      { etiqueta: 'Ver cumplimientos', semaforo: 'vencido', desplazamiento: 0 },
    ])
  })

  it('con vencidas en los dos meses las suma y da un enlace por mes', () => {
    const aviso = avisoDeCumplimientos(totales({ vencidos: 2 }), totales({ vencidos: 1 }))
    assert.equal(aviso.tono, 'vencido')
    assert.equal(
      aviso.texto,
      'Tienes 2 obligaciones fiscales vencidas este mes y 1 del mes anterior.',
    )
    assert.deepEqual(aviso.enlaces, [
      { etiqueta: 'Ver este mes', semaforo: 'vencido', desplazamiento: 0 },
      { etiqueta: 'Ver mes anterior', semaforo: 'vencido', desplazamiento: -1 },
    ])
  })

  it('con vencidas solo del mes anterior lo dice y enlaza a ese mes', () => {
    const aviso = avisoDeCumplimientos(totales({ porVencer: 1 }), totales({ vencidos: 3 }))
    assert.equal(aviso.tono, 'vencido')
    assert.equal(aviso.semaforo, 'vencido')
    assert.equal(
      aviso.texto,
      'Tienes 3 obligaciones fiscales vencidas del mes anterior. Además, 1 vence hoy o en los próximos 3 días.',
    )
    assert.deepEqual(aviso.enlaces, [
      { etiqueta: 'Ver mes anterior', semaforo: 'vencido', desplazamiento: -1 },
    ])
  })

  it('solo por vencer este mes enlaza con el semáforo «vence-pronto»', () => {
    const aviso = avisoDeCumplimientos(totales({ porVencer: 2 }), totales())
    assert.equal(aviso.tono, 'vence-pronto')
    assert.deepEqual(aviso.enlaces, [
      { etiqueta: 'Ver cumplimientos', semaforo: 'vence-pronto', desplazamiento: 0 },
    ])
  })

  it('sin nada que avisar en ningún mes no hay aviso, aunque falle la lectura de uno', () => {
    assert.equal(avisoDeCumplimientos(totales(), totales()), null)
    assert.equal(avisoDeCumplimientos(null, null), null)
    assert.equal(
      avisoDeCumplimientos(totales({ vencidos: 1 }), null).texto,
      'Tienes 1 obligación fiscal vencida este mes.',
    )
  })

  it('para el despacho habla en impersonal', () => {
    assert.equal(
      avisoDeCumplimientos(totales({ vencidos: 1 }), totales({ vencidos: 1 }), { despacho: true })
        .texto,
      'Hay 1 obligación fiscal vencida este mes y 1 del mes anterior.',
    )
    assert.equal(
      avisoDeCumplimientos(totales({ porVencer: 2 }), null, { despacho: true }).texto,
      'Hay 2 obligaciones fiscales que vencen hoy o en los próximos 3 días.',
    )
  })
})

describe('AvisoCumplimientos.vue: dos meses y enlaces', () => {
  const fuente = leer('../src/components/AvisoCumplimientos.vue')

  it('lee el mes de trabajo y el anterior, y cada uno falla por separado', () => {
    assert.match(fuente, /totalesDe\(mesDeTrabajo\(\)\)/)
    assert.match(fuente, /totalesDe\(mesAnterior\(mesDeTrabajo\(\)\)\)/)
    assert.match(fuente, /obtenerTablero\(\{ periodo, limite: 1 \}\)/)
    assert.match(fuente, /catch/)
    assert.match(fuente, /despacho/)
  })

  it('pinta un botón por enlace con el periodo y el semáforo', () => {
    const plantilla = plantillaDe(fuente)
    assert.match(plantilla, /v-for="enlace in aviso\.enlaces"/)
    assert.match(plantilla, /enlace\.etiqueta/)
    assert.match(plantilla, /:to="destinoDe\(enlace\)"/)
    assert.match(fuente, /semaforo: enlace\.semaforo/)
    assert.match(fuente, /periodo: mesAnterior\(mesDeTrabajo\(\)\)/)
  })
})

describe('«Cumplimientos» acepta el periodo de la URL', () => {
  const fuente = leer('../src/pages/CumplimientosPage.vue')

  it('toma `periodo` de la URL solo si es AAAA-MM', () => {
    assert.match(fuente, /route\.query\.periodo/)
    assert.match(fuente, /\^\\d\{4\}-\(0\[1-9\]\|1\[0-2\]\)\$/)
  })
})

describe('Resumen del equipo (administrador)', () => {
  const fuente = leer('../src/pages/AdminDashboardPage.vue')

  it('muestra el aviso del despacho solo al administrador con acceso a Cumplimientos', () => {
    assert.match(fuente, /import AvisoCumplimientos from '..\/components\/AvisoCumplimientos\.vue'/)
    assert.match(plantillaDe(fuente), /<AvisoCumplimientos\s+v-if="veCumplimientos"\s+despacho/)
    assert.match(
      fuente,
      /const veCumplimientos = computed\(\s*\(\) =>\s*session\.esAdministrador &&\s*nivelEn\(session, 'seguimiento', 'cumplimientos'\) !== 'sin_acceso',?\s*\)/,
    )
  })
})

describe('«Mi resumen» (contador): el aviso sigue sin cambios de permiso', () => {
  it('se mantiene la condición de la rebanada 118', () => {
    const fuente = leer('../src/pages/ContadorDashboardPage.vue')
    assert.match(
      fuente,
      /session\.esContador &&\s*nivelEn\(session, 'seguimiento', 'cumplimientos'\) !== 'sin_acceso'/,
    )
  })
})
