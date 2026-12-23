// Rebanada 159: la campana también abre los avisos del chat de auditoría y de los proyectos.

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { destinoDeAviso, iconoDeAviso, textoDelEnlace } from '../src/utils/avisos.js'

const leer = (relativa) =>
  readFileSync(fileURLToPath(new URL(relativa, import.meta.url)), 'utf8').replace(/\r\n/g, '\n')

const CHAT = { id: 1, casoId: null, ruta: '/auditorias/3?chat=1' }
const PROPUESTA_NUEVA = { id: 2, casoId: null, ruta: '/proyectos' }
const PROPUESTA_RESUELTA = { id: 3, casoId: null, ruta: '/contador/casos?tab=actividades' }

describe('159: destino de los avisos de auditoría y proyectos', () => {
  it('el chat abre la ficha con `?chat=1`; el id del aviso no estorba en la dirección', () => {
    assert.deepEqual(destinoDeAviso(CHAT, 'contador'), {
      path: '/auditorias/3',
      query: { chat: '1' },
    })
  })

  it('una propuesta nueva abre «Proyectos especiales»', () => {
    for (const rol of ['administrador', 'administrativo', 'contador']) {
      assert.deepEqual(destinoDeAviso(PROPUESTA_NUEVA, rol), {
        path: '/proyectos',
        query: { aviso: '2' },
      })
    }
  })

  it('una propuesta resuelta abre «Mis actividades», donde está «Mis propuestas»', () => {
    for (const rol of ['contador', 'auxiliar']) {
      assert.deepEqual(destinoDeAviso(PROPUESTA_RESUELTA, rol), {
        path: '/contador/casos',
        query: { tab: 'actividades', aviso: '3' },
      })
    }
  })

  it('no enlaza rutas parecidas, desconocidas ni externas', () => {
    for (const ruta of [
      '/auditorias',
      '/auditorias/',
      '/auditorias/x?chat=1',
      '/auditorias/3/otra',
      '/proyectosotro',
      '/contador/casosotro',
      '//ejemplo.com/proyectos',
      'https://ejemplo.com/proyectos',
      '/ajustes',
    ]) {
      assert.equal(destinoDeAviso({ id: 1, casoId: null, ruta }, 'contador'), null, ruta)
    }
  })

  it('cada aviso dice qué abre y lleva su icono', () => {
    assert.equal(textoDelEnlace(CHAT), 'Toca para ver los mensajes')
    assert.equal(textoDelEnlace(PROPUESTA_NUEVA), 'Toca para ver los proyectos')
    assert.equal(textoDelEnlace(PROPUESTA_RESUELTA), 'Toca para ver tus propuestas')
    assert.equal(iconoDeAviso(CHAT), 'forum')
    assert.equal(iconoDeAviso(PROPUESTA_NUEVA), 'folder_special')
    assert.equal(iconoDeAviso(PROPUESTA_RESUELTA), 'folder_special')
    assert.equal(iconoDeAviso({ id: 4, casoId: null }), 'flag')
  })
})

describe('159: el chat se queda abierto', () => {
  it('la ficha quita `?chat=1` antes de abrir el chat: Quasar cierra un diálogo si cambia la dirección', () => {
    const ficha = leer('../src/pages/AuditoriaFichaPage.vue')
    const atiende = ficha.slice(ficha.indexOf('() => route.query.chat'))
    const quita = atiende.indexOf('await router.replace(')
    assert.ok(quita > 0)
    assert.ok(quita < atiende.indexOf('chatAbierto.value = true'))
  })
})

describe('159: las pantallas releen al tocar un aviso estando ya en ellas', () => {
  it('«Proyectos especiales» y «Mis propuestas» usan `usarAvisoDeCampana`', () => {
    for (const archivo of ['pages/ProyectosPage', 'components/ProyectosTiempo']) {
      assert.match(leer(`../src/${archivo}.vue`), /\nusarAvisoDeCampana\(/)
    }
  })
})
