// Rebanada 164: confirmar que se repusieron las horas de un permiso. Lógica, servicio y estructura (sin navegador).

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { confirmacionDeReposicion } from '../src/modulos/rh/logica/solicitudes.js'
import { crearRhService } from '../src/services/rhService.js'

const leer = (relativa) =>
  readFileSync(new URL(relativa, import.meta.url), 'utf8').replace(/\r\n/g, '\n')

const HOY = new Date(2026, 11, 23)
const permiso = (extra) => ({
  tipo: 'permiso',
  estado: 'aprobada',
  reposicion_fecha: '2026-12-23',
  reposicion_hora_inicio: '17:00',
  reposicion_hora_fin: '19:00',
  reposicion_confirmada_en: null,
  nombre_reposicion_confirmada_por: null,
  ...extra,
})

describe('164: en qué va la reposición', () => {
  it('solo hay algo que confirmar en un permiso aprobado con reposición', () => {
    assert.equal(confirmacionDeReposicion(permiso({ reposicion_fecha: null }), HOY), null)
    for (const estado of ['pendiente', 'rechazada', 'cancelada']) {
      assert.equal(confirmacionDeReposicion(permiso({ estado }), HOY), null)
    }
  })

  it('antes del día dice desde cuándo se puede; ese día y después, que falta', () => {
    assert.deepEqual(confirmacionDeReposicion(permiso({ reposicion_fecha: '2026-12-24' }), HOY), {
      cumplida: false,
      disponible: false,
      texto: 'Se podrá confirmar desde el 24-12-2026.',
    })
    for (const dia of ['2026-12-23', '2026-11-30']) {
      assert.deepEqual(confirmacionDeReposicion(permiso({ reposicion_fecha: dia }), HOY), {
        cumplida: false,
        disponible: true,
        texto: 'Falta confirmar que se repusieron las horas.',
      })
    }
  })

  it('confirmada dice quién y cuándo, y si la cuenta ya no existe no inventa un nombre', () => {
    const hecha = permiso({
      reposicion_confirmada_en: '2026-12-23 19:05:00',
      nombre_reposicion_confirmada_por: 'Lucía',
    })
    assert.deepEqual(confirmacionDeReposicion(hecha, HOY), {
      cumplida: true,
      disponible: true,
      texto: 'Horas repuestas. Lo confirmó Lucía el 23-12-2026.',
    })
    assert.equal(
      confirmacionDeReposicion({ ...hecha, nombre_reposicion_confirmada_por: null }, HOY).texto,
      'Horas repuestas. Se confirmó el 23-12-2026.',
    )
  })
})

describe('164: servicio', () => {
  it('manda el valor de la casilla y devuelve la solicitud', async () => {
    const llamadas = []
    const servicio = crearRhService({
      api: {
        patch: async (...args) => {
          llamadas.push(args)
          return { data: { solicitud: { id: 7 } } }
        },
      },
    })
    assert.deepEqual(await servicio.confirmarReposicion(7, false), { id: 7 })
    assert.deepEqual(llamadas, [['/rh/solicitudes/7/reposicion', { cumplida: false }]])
  })
})

describe('164: pantallas', () => {
  it('la casilla sale en los dos historiales, solo con permiso de edición y nunca en la propia', () => {
    const equipo = leer('../src/modulos/rh/components/PorAutorizar.vue')
    const rh = leer('../src/modulos/rh/pages/AprobacionesPage.vue')
    const mias = leer('../src/modulos/rh/pages/MisSolicitudesPage.vue')
    assert.match(equipo, /:confirma-reposicion="puedeEditar"/)
    assert.match(
      rh,
      /:confirma-reposicion="puedeEditar && !esSolicitudPropia\(solicitud, session\.id\)"/,
    )
    assert.doesNotMatch(mias, /confirma-reposicion/)
  })

  it('la casilla es de Quasar, con etiqueta visible y bandera contra el doble clic', () => {
    const casilla = leer('../src/modulos/rh/components/CasillaReposicion.vue')
    assert.match(casilla, /<q-checkbox/)
    assert.match(casilla, /label="Sí repuso las horas"/)
    assert.match(casilla, /if \(guardando\.value\) return/)
  })

  it('«Pedir permiso» avisa que alguien confirmará la reposición', () => {
    const dialogo = leer('../src/modulos/rh/components/SolicitudPermisoDialog.vue')
    assert.ok(
      dialogo
        .replace(/\s+/g, ' ')
        .includes('Tu encargado o Recursos Humanos confirmará que repusiste las horas.'),
    )
  })
})
