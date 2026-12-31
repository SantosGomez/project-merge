import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import {
  GRUPOS,
  NOVEDADES,
  VERSION_ACTUAL,
  compararVersiones,
  novedadesParaMostrar,
} from '../src/utils/novedades.js'

/*
 * Popup de novedades: cada persona ve solo lo de los módulos y secciones a los que tiene acceso, y solo
 * las versiones que aún no ha visto. Si ya vio la actual, o nada de lo nuevo le toca, no se le muestra nada.
 */

const LISTA = [
  {
    version: '2.2.0',
    fecha: '2026-12-20',
    titulo: 'Segunda',
    items: [
      { modulo: 'general', titulo: 'Para todos 2.2', descripcion: 'd' },
      { modulo: 'documentos', seccion: 'dashboard', titulo: 'Dashboard 2.2', descripcion: 'd' },
    ],
  },
  {
    version: '2.1.0',
    fecha: '2026-12-16',
    titulo: 'Primera',
    items: [
      { modulo: 'seguimiento', seccion: 'proyectos', titulo: 'Proyectos 2.1', descripcion: 'd' },
      { modulo: 'seguimiento', titulo: 'Seguimiento 2.1', descripcion: 'd' },
    ],
  },
]

const sesion = (modulos, permisos = {}) => ({
  modulos: modulos.map((modulo) => ({ modulo, rol: null })),
  permisos,
})

const titulos = (resultado) =>
  resultado.flatMap((v) => v.grupos.flatMap((g) => g.items.map((i) => i.titulo)))

describe('compararVersiones', () => {
  it('compara número por número, no como texto', () => {
    assert.ok(compararVersiones('2.10.0', '2.9.0') > 0)
    assert.ok(compararVersiones('2.1.0', '2.1.1') < 0)
    assert.equal(compararVersiones('2.1.0', '2.1.0'), 0)
    assert.ok(compararVersiones('3.0.0', '2.99.99') > 0)
  })
})

describe('catálogo real de novedades', () => {
  it('la versión actual es la más reciente de la lista y ninguna versión se repite', () => {
    assert.equal(VERSION_ACTUAL, NOVEDADES[0].version)
    const versiones = NOVEDADES.map((v) => v.version)
    assert.equal(new Set(versiones).size, versiones.length)
    for (let i = 1; i < versiones.length; i += 1) {
      assert.ok(
        compararVersiones(versiones[i - 1], versiones[i]) > 0,
        'de la más nueva a la más vieja',
      )
    }
  })

  it('cada novedad trae módulo conocido, título y descripción', () => {
    for (const version of NOVEDADES) {
      assert.match(version.version, /^\d+\.\d+\.\d+$/)
      assert.ok(version.items.length > 0)
      for (const item of version.items) {
        assert.ok(
          ['general', 'seguimiento', 'documentos', 'sat', 'rh'].includes(item.modulo),
          item.titulo,
        )
        assert.ok(item.titulo && item.descripcion)
      }
    }
  })
})

describe('novedadesParaMostrar', () => {
  it('quien nunca vio nada recibe solo la versión más reciente', () => {
    const r = novedadesParaMostrar(
      sesion(['seguimiento', 'documentos'], { documentos: { dashboard: 'edicion' } }),
      null,
      LISTA,
    )
    assert.deepEqual(
      r.map((v) => v.version),
      ['2.2.0'],
    )
  })

  it('quien se saltó versiones recibe todas las posteriores a la que vio, de la más nueva a la más vieja', () => {
    const r = novedadesParaMostrar(sesion(['seguimiento']), '2.0.0', LISTA)
    assert.deepEqual(
      r.map((v) => v.version),
      ['2.2.0', '2.1.0'],
    )
  })

  it('quien ya vio la versión actual no recibe nada', () => {
    assert.deepEqual(novedadesParaMostrar(sesion(['seguimiento']), '2.2.0', LISTA), [])
    assert.deepEqual(novedadesParaMostrar(sesion(['seguimiento']), '9.9.9', LISTA), [])
  })

  it('filtra por módulo: sin el módulo no ve sus novedades', () => {
    const solo = sesion(['seguimiento'], { documentos: { dashboard: 'edicion' } })
    assert.deepEqual(titulos(novedadesParaMostrar(solo, '2.0.0', LISTA)), [
      'Para todos 2.2',
      'Seguimiento 2.1',
    ])
  })

  it('filtra por sección: con el módulo pero sin acceso a la sección no la ve', () => {
    const sinNivel = sesion(['seguimiento'], { seguimiento: { proyectos: 'sin_acceso' } })
    assert.ok(!titulos(novedadesParaMostrar(sinNivel, '2.0.0', LISTA)).includes('Proyectos 2.1'))
    const lectura = sesion(['seguimiento'], { seguimiento: { proyectos: 'lectura' } })
    assert.ok(titulos(novedadesParaMostrar(lectura, '2.0.0', LISTA)).includes('Proyectos 2.1'))
    const sinDato = sesion(['seguimiento'])
    assert.ok(!titulos(novedadesParaMostrar(sinDato, '2.0.0', LISTA)).includes('Proyectos 2.1'))
  })

  it('con varias secciones basta tener acceso a una, y no se repite', () => {
    const lista = [
      {
        ...LISTA[0],
        items: [
          {
            modulo: 'seguimiento',
            seccion: ['resumen_equipo', 'resumen_despacho'],
            titulo: 'Resumen',
            descripcion: 'd',
          },
        ],
      },
    ]
    const con = (seguimiento) =>
      titulos(novedadesParaMostrar(sesion(['seguimiento'], { seguimiento }), null, lista))
    assert.deepEqual(con({ resumen_equipo: 'edicion' }), ['Resumen'])
    assert.deepEqual(con({ resumen_despacho: 'lectura' }), ['Resumen'])
    assert.deepEqual(con({ resumen_equipo: 'edicion', resumen_despacho: 'edicion' }), ['Resumen'])
    assert.deepEqual(con({}), [])
  })

  it('2.4.0: «Solicitud de Permisos» sale solo a quien tiene el módulo, y lo de RH solo a RH', () => {
    const v240 = NOVEDADES.filter((v) => v.version === '2.4.0')
    const grupoRh = (s) =>
      novedadesParaMostrar(s, null, v240)
        .flatMap((v) => v.grupos)
        .find((g) => g.modulo === 'rh')
    const empleado = grupoRh(sesion(['rh'], { rh: { mis_solicitudes: 'edicion' } }))
    assert.equal(empleado.etiqueta, 'Solicitud de Permisos')
    assert.equal(empleado.items.length, 4)
    const rh = grupoRh(
      sesion(['rh'], { rh: { mis_solicitudes: 'edicion', aprobaciones: 'edicion' } }),
    )
    assert.equal(rh.items.length, 5)
    assert.equal(grupoRh(sesion(['seguimiento'])), undefined)
  })

  it('2.7.0: cada quien ve lo suyo según sus secciones', () => {
    const v270 = NOVEDADES.filter((v) => v.version === '2.7.0')
    assert.equal(v270.length, 1)
    const ver = (...datos) => titulos(novedadesParaMostrar(sesion(...datos), '2.6.2', v270))
    assert.deepEqual(ver(['sat'], { sat: { repse: 'lectura' } }), [
      'Nueva vista «Seguridad social»',
    ])
    assert.deepEqual(ver(['sat'], { sat: { monitoreo: 'lectura' } }), [
      'e.firma por vencer, en tres colores',
    ])
    assert.deepEqual(ver(['seguimiento'], { seguimiento: { mi_trabajo: 'edicion' } }), [
      'Busca en «Mis casos»',
    ])
    assert.deepEqual(ver(['seguimiento'], { seguimiento: { clientes_ajustes: 'edicion' } }), [
      'e.firma y accesos en la ficha del cliente',
      'Filtros en la lista de clientes',
    ])
    assert.deepEqual(ver(['documentos'], { documentos: { recepcion: 'edicion' } }), [
      'Ve todo lo que falta al registrar',
    ])
    assert.deepEqual(ver(['rh'], { rh: { mis_solicitudes: 'edicion' } }), [])
  })

  it('2.6.2: las retenciones salen con Cumplimientos y el equipo con Monitoreo SAT', () => {
    const v262 = NOVEDADES.filter((v) => v.version === '2.6.2')
    const ver = (...datos) => titulos(novedadesParaMostrar(sesion(...datos), '2.6.1', v262))
    const retenciones = 'Cada retención, en su columna'
    const equipo = 'El contador ve los clientes de su equipo'
    assert.deepEqual(ver(['seguimiento'], { seguimiento: { cumplimientos: 'edicion' } }), [
      retenciones,
    ])
    assert.deepEqual(ver(['sat'], { sat: { monitoreo: 'lectura' } }), [equipo])
    assert.deepEqual(ver(['seguimiento'], { seguimiento: { calendario: 'edicion' } }), [])
  })

  it('2.6.1: los filtros salen a todo el que usa el calendario; lo demás, según su sección', () => {
    const v261 = NOVEDADES.filter((v) => v.version === '2.6.1')
    const ver = (...datos) => titulos(novedadesParaMostrar(sesion(...datos), '2.6.0', v261))
    const calendario = 'edicion'
    const filtros = 'Filtros en «Mi Calendario»'
    assert.deepEqual(ver(['seguimiento'], { seguimiento: { calendario } }), [filtros])
    assert.deepEqual(
      ver(['seguimiento'], { seguimiento: { calendario, cumplimientos: 'edicion' } }),
      [filtros, 'ISR, IVA y retenciones, siempre juntos'],
    )
    assert.deepEqual(ver(['sat'], { sat: { monitoreo: 'lectura' } }), [
      'Encuentra más rápido a un cliente',
    ])
  })

  it('2.6.0: cada quien ve lo suyo según sus secciones', () => {
    const v260 = NOVEDADES.filter((v) => v.version === '2.6.0')
    const con = (permisos) =>
      titulos(
        novedadesParaMostrar(sesion(['seguimiento'], { seguimiento: permisos }), '2.5.1', v260),
      )
    const calendario = 'edicion'
    const deCumplimientos = ['De qué clientes es cada vencimiento', 'ISR, IVA y retenciones juntos']
    assert.deepEqual(con({ calendario, mi_resumen: 'edicion', cumplimientos: 'edicion' }), [
      'Tu calendario en «Mi resumen»',
      'Distingue lo que vence',
      ...deCumplimientos,
    ])
    // Auxiliar sin la excepción de Cumplimientos.
    assert.deepEqual(con({ calendario, mi_resumen: 'edicion' }), [
      'Tu calendario en «Mi resumen»',
      'Distingue lo que vence',
    ])
    // Administrador: no tiene «Mi resumen» y sí edita clientes.
    assert.deepEqual(
      con({
        calendario,
        resumen_equipo: 'edicion',
        cumplimientos: 'edicion',
        clientes_ajustes: 'edicion',
      }),
      ['Distingue lo que vence', ...deCumplimientos, 'Responsable del contacto'],
    )
    assert.deepEqual(con({ calendario, cartera_clientes: 'edicion' }), ['Responsable del contacto'])
    // Recepción usa el calendario, pero no ve vencimientos.
    assert.deepEqual(con({ calendario, directorio: 'lectura' }), [])
  })

  it('2.5.1: sale solo a quien puede ver «Cumplimientos»', () => {
    const v251 = NOVEDADES.filter((v) => v.version === '2.5.1')
    const con = (permisos) =>
      titulos(
        novedadesParaMostrar(sesion(['seguimiento'], { seguimiento: permisos }), '2.5.0', v251),
      )
    assert.deepEqual(con({ calendario: 'edicion', cumplimientos: 'lectura' }), [
      'Fechas límite en tu calendario',
    ])
    assert.deepEqual(con({ calendario: 'edicion', cumplimientos: 'sin_acceso' }), [])
  })

  it('2.4.1: sale solo a Recursos Humanos', () => {
    const v241 = NOVEDADES.filter((v) => v.version === '2.4.1')
    const rh = sesion(['rh'], { rh: { aprobaciones: 'edicion', vacaciones_ajustes: 'edicion' } })
    assert.deepEqual(titulos(novedadesParaMostrar(rh, '2.4.0', v241)), [
      'Importar kardex',
      'Confirmar horas repuestas',
    ])
    const empleado = sesion(['seguimiento', 'rh'], {
      rh: { mis_solicitudes: 'edicion', calendario_ausencias: 'lectura', reposiciones: 'edicion' },
    })
    assert.deepEqual(novedadesParaMostrar(empleado, '2.4.0', v241), [])
  })

  it('quien nunca vio nada recibe la más reciente que tenga algo para ella', () => {
    const soloRh = {
      version: '2.2.1',
      fecha: '2026-12-21',
      titulo: 'Solo RH',
      items: [{ modulo: 'rh', titulo: 'RH 2.2.1', descripcion: 'd' }],
    }
    const versiones = (s) => novedadesParaMostrar(s, null, [soloRh, ...LISTA]).map((v) => v.version)
    assert.deepEqual(versiones(sesion(['seguimiento'])), ['2.2.0'])
    assert.deepEqual(versiones(sesion(['rh'])), ['2.2.1'])
  })

  it('el popup tiene un icono para cada grupo', () => {
    const popup = readFileSync(
      new URL('../src/components/NovedadesDialog.vue', import.meta.url),
      'utf8',
    )
    const iconos = popup.match(/ICONO_DE_GRUPO = \{([^}]*)\}/)[1]
    for (const { modulo } of GRUPOS) assert.match(iconos, new RegExp(`\\b${modulo}:`))
  })

  it('una versión sin nada visible para la persona se omite', () => {
    const r = novedadesParaMostrar(sesion([]), '2.1.5', LISTA)
    assert.deepEqual(
      r.map((v) => v.version),
      ['2.2.0'],
    )
    assert.deepEqual(titulos(r), ['Para todos 2.2'])
  })

  it('agrupa por módulo con «general» primero y etiquetas en español', () => {
    const r = novedadesParaMostrar(
      sesion(['seguimiento', 'documentos'], { documentos: { dashboard: 'lectura' } }),
      '2.1.5',
      LISTA,
    )
    assert.deepEqual(
      r[0].grupos.map((g) => g.modulo),
      ['general', 'documentos'],
    )
    assert.deepEqual(
      r[0].grupos.map((g) => g.etiqueta),
      ['Para todos', 'Recepción de documentos'],
    )
  })

  it('sin sesión o sin lista no falla', () => {
    assert.deepEqual(
      novedadesParaMostrar(null, null, LISTA).flatMap((v) => v.grupos.map((g) => g.modulo)),
      ['general'],
    )
    assert.deepEqual(novedadesParaMostrar(sesion([]), null, []), [])
  })
})
