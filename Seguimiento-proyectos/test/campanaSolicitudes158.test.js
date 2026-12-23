// Rebanada 158: tocar en la campana un aviso de una solicitud abre su pantalla de «Solicitud de Permisos».

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { crearNotificacionService } from '../src/services/notificacionService.js'
import { destinoDeAviso, textoDelEnlace } from '../src/utils/avisos.js'

const leer = (relativa) =>
  readFileSync(fileURLToPath(new URL(relativa, import.meta.url)), 'utf8').replace(/\r\n/g, '\n')

describe('158: destino de un aviso de una solicitud', () => {
  it('abre la pantalla guardada, con su pestaña y el id del aviso, en cualquier rol', () => {
    for (const rol of ['administrador', 'contador', 'auxiliar', 'administrativo']) {
      assert.deepEqual(
        destinoDeAviso({ id: 7, casoId: null, ruta: '/rh/mis-solicitudes?tab=autorizar' }, rol),
        { path: '/rh/mis-solicitudes', query: { tab: 'autorizar', aviso: '7' } },
      )
    }
    assert.deepEqual(destinoDeAviso({ id: 8, ruta: '/rh/aprobaciones' }, 'administrativo'), {
      path: '/rh/aprobaciones',
      query: { aviso: '8' },
    })
  })

  it('no enlaza rutas de otros módulos ni externas, ni los avisos viejos sin ruta', () => {
    for (const ruta of [
      null,
      undefined,
      '',
      '/auditorias/3?chat=1',
      '/proyectos',
      '/rhotro',
      '//rh/x',
      'https://ejemplo.com/rh/x',
    ]) {
      assert.equal(destinoDeAviso({ id: 1, casoId: null, ruta }, 'contador'), null, String(ruta))
    }
  })

  it('la junta y el caso conservan su destino', () => {
    assert.equal(
      destinoDeAviso({ casoId: 4, ruta: '/rh/aprobaciones' }, 'contador').name,
      'contador-casos',
    )
    assert.equal(
      destinoDeAviso({ juntaId: 4, ruta: '/rh/aprobaciones' }, 'contador').name,
      'juntas',
    )
  })

  it('el texto del enlace dice qué se abre', () => {
    assert.equal(textoDelEnlace({ juntaId: 1 }), 'Toca para ver la junta')
    assert.equal(textoDelEnlace({ casoId: 1 }), 'Toca para ver el caso')
    assert.equal(
      textoDelEnlace({ casoId: null, ruta: '/rh/aprobaciones' }),
      'Toca para ver las solicitudes',
    )
  })
})

describe('158: la ruta llega del servicio y las pantallas la atienden', () => {
  it('getNotificaciones conserva la ruta solo si viene', async () => {
    const base = { caso_id: null, mensaje: 'm', leida: true, creado_en: '2026-12-22 10:00:00' }
    const api = {
      get: async () => ({
        data: {
          notificaciones: [
            { ...base, id: 1, ruta: '/rh/aprobaciones' },
            { ...base, id: 2, ruta: null },
          ],
        },
      }),
    }
    const { avisos } = await crearNotificacionService({ api }).getNotificaciones()
    assert.equal(avisos[0].ruta, '/rh/aprobaciones')
    assert.equal('ruta' in avisos[1], false)
  })

  it('las dos pantallas releen al tocar un aviso estando ya en ellas', () => {
    for (const pagina of ['MisSolicitudesPage', 'AprobacionesPage']) {
      assert.match(leer(`../src/modulos/rh/pages/${pagina}.vue`), /usarAvisoDeCampana\(/)
    }
  })
})
