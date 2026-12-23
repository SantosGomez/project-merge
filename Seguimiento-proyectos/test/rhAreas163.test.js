// Rebanada 163: áreas, encargado automático, aprobación de un administrador y equipos. Lógica pura, servicio con api
// falsa y estructura de las pantallas (sin navegador).

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import {
  agruparEquipos,
  filtrarEquipos,
  puedeResolverEnRh,
  textoDeAutomatico,
  textoDeEncargado,
  textoDeEnvio,
  textoDeEspera,
  textoDeMiEncargado,
  validarArea,
} from '../src/modulos/rh/logica/encargado.js'
import { crearRhService } from '../src/services/rhService.js'

const leer = (relativa) =>
  readFileSync(fileURLToPath(new URL(relativa, import.meta.url)), 'utf8').replace(/\r\n/g, '\n')

const enc = (id, nombre, origen = 'area', conAcceso = true) => ({
  id,
  nombre,
  origen,
  con_acceso: conAcceso,
})

describe('163: de dónde sale el encargado', () => {
  it('lo dice con su origen', () => {
    assert.equal(textoDeEncargado(enc(1, 'Ana', 'contador')), 'Encargado: Ana · por su contador')
    assert.equal(textoDeEncargado(enc(1, 'Ana', 'area')), 'Encargado: Ana · por su área')
    assert.equal(textoDeEncargado(enc(1, 'Ana', 'manual')), 'Encargado: Ana · elegido por RH')
    assert.equal(textoDeEncargado(null), 'Sin encargado')
  })

  it('«Automático» dice quién resulta; con el área cambiada se sabrá al guardar', () => {
    const persona = { area: null, encargado_automatico: enc(1, 'Ana', 'contador') }
    assert.equal(textoDeAutomatico(persona, ''), 'Automático: Ana, por su contador.')
    // El contador gana al área; lo que sale del área sí cambia con ella.
    assert.equal(textoDeAutomatico(persona, 'Sistemas'), 'Automático: Ana, por su contador.')
    const porArea = { area: null, encargado_automatico: enc(1, 'Ana', 'area') }
    assert.match(textoDeAutomatico(porArea, 'Sistemas'), /al guardar/)
    assert.match(
      textoDeAutomatico({ area: 'Ventas', encargado_automatico: null }, 'Ventas'),
      /sin encargado; sus solicitudes van directo a Recursos Humanos/,
    )
    assert.match(
      textoDeAutomatico({ area: null, requiere_administrador: true }, ''),
      /administrador/,
    )
    assert.match(
      textoDeAutomatico({ area: null, encargado_automatico: enc(1, 'Ana', 'area', false) }, ''),
      /No tiene acceso/,
    )
  })
})

describe('163: la de una encargada de área la aprueba un administrador', () => {
  const solicitud = { estado: 'pendiente', paso: 'rh', requiere_administrador: true }

  it('solo un administrador la resuelve y los textos lo dicen', () => {
    assert.equal(puedeResolverEnRh(solicitud, 5, 'administrativo'), false)
    assert.equal(puedeResolverEnRh(solicitud, 5, 'administrador'), true)
    assert.equal(
      puedeResolverEnRh({ ...solicitud, paso: 'encargado', encargado_id: 5 }, 5, 'contador'),
      false,
    )
    assert.equal(textoDeEspera(solicitud), 'Espera a un administrador')
    assert.equal(textoDeEnvio(solicitud), 'Tu solicitud se envió a un administrador.')
  })

  it('Mis solicitudes dice quién autoriza', () => {
    assert.equal(textoDeMiEncargado({ encargado: { nombre: 'Ana' } }), 'Tu encargado: Ana')
    assert.equal(
      textoDeMiEncargado({ encargado: null, requiere_administrador: true }),
      'Tus solicitudes las aprueba un administrador.',
    )
    assert.equal(
      textoDeMiEncargado({ encargado: null, requiere_administrador: false }),
      'Tus solicitudes van directo a Recursos Humanos.',
    )
  })
})

describe('163: equipos', () => {
  const empleados = [
    {
      id: 1,
      nombre: 'Zoe',
      area_efectiva: 'Fiscal',
      encargado: enc(9, 'Berta'),
      requiere_administrador: false,
    },
    {
      id: 2,
      nombre: 'Ana',
      area_efectiva: 'Fiscal',
      encargado: enc(9, 'Berta'),
      requiere_administrador: false,
    },
    {
      id: 3,
      nombre: 'Luz',
      area_efectiva: null,
      encargado: enc(8, 'Aldo', 'manual', false),
      requiere_administrador: false,
    },
    {
      id: 4,
      nombre: 'Nico',
      area_efectiva: null,
      encargado: null,
      requiere_administrador: false,
    },
    {
      id: 9,
      nombre: 'Berta',
      area_efectiva: 'Fiscal',
      encargado: null,
      requiere_administrador: true,
    },
  ]
  const grupos = agruparEquipos(empleados)

  it('una tarjeta por encargado, los sin encargado y las encargadas de área', () => {
    assert.deepEqual(
      grupos.equipos.map((e) => [e.nombre, e.conAcceso, e.personas.map((p) => p.nombre)]),
      [
        ['Aldo', false, ['Luz']],
        ['Berta', true, ['Zoe', 'Ana']],
      ],
    )
    assert.deepEqual(grupos.sinEncargado, [{ id: 4, nombre: 'Nico', area: null }])
    assert.deepEqual(grupos.encargadasDeArea, [{ id: 9, nombre: 'Berta', area: 'Fiscal' }])
  })

  it('busca por persona o por encargado, sin acentos', () => {
    const porEncargado = filtrarEquipos(grupos, 'bértá')
    assert.equal(porEncargado.equipos.length, 1)
    assert.equal(porEncargado.equipos[0].personas.length, 2)
    const porPersona = filtrarEquipos(grupos, 'zoe')
    assert.deepEqual(
      porPersona.equipos.map((e) => e.personas.map((p) => p.nombre)),
      [['Zoe']],
    )
    assert.deepEqual(porPersona.sinEncargado, [])
    assert.equal(filtrarEquipos(grupos, '').equipos.length, 2)
  })
})

describe('163: áreas', () => {
  it('el nombre es obligatorio y de 80 letras como máximo', () => {
    assert.equal(validarArea({ nombre: '  ' }).valido, false)
    assert.equal(validarArea({ nombre: 'x'.repeat(81) }).valido, false)
    assert.deepEqual(validarArea({ nombre: ' Ventas ', encargado_id: null }), {
      valido: true,
      error: '',
      nombre: 'Ventas',
      encargado_id: null,
    })
  })

  it('el servicio usa las rutas de equipo y de áreas', async () => {
    const llamadas = []
    const responder =
      (metodo, data) =>
      async (url, ...resto) => {
        llamadas.push([metodo, url, ...resto])
        return { data }
      }
    const rh = crearRhService({
      api: {
        get: responder('get', { areas: [], personas: [], encargado: null }),
        post: responder('post', {}),
        patch: responder('patch', {}),
        delete: responder('delete', {}),
      },
    })
    await rh.listarAreas()
    await rh.obtenerEquipo()
    await rh.crearArea({ nombre: 'A', encargado_id: null })
    await rh.editarArea(3, { nombre: 'B', encargado_id: 2 })
    await rh.borrarArea(3)
    assert.deepEqual(llamadas, [
      ['get', '/rh/areas'],
      ['get', '/rh/equipo'],
      ['post', '/rh/areas', { nombre: 'A', encargado_id: null }],
      ['patch', '/rh/areas/3', { nombre: 'B', encargado_id: 2 }],
      ['delete', '/rh/areas/3'],
    ])
    const roto = crearRhService({ api: { get: responder('get', {}) } })
    await assert.rejects(roto.listarAreas(), (e) => e.estado === 'respuesta_inesperada')
    await assert.rejects(roto.obtenerEquipo(), (e) => e.estado === 'respuesta_inesperada')
  })
})

describe('163: pantallas', () => {
  it('Ajustes de vacaciones tiene las cuatro pestañas', () => {
    const ajustes = leer('../src/modulos/rh/pages/VacacionesAjustesPage.vue')
    for (const etiqueta of ['Personas', 'Equipos', 'Áreas', 'Días por antigüedad']) {
      assert.match(ajustes, new RegExp(`label="${etiqueta}"`), etiqueta)
    }
    assert.match(ajustes, /<EquiposRh/)
    assert.match(ajustes, /<AreasRh/)
    assert.match(ajustes, /textoDeEncargado/)
    assert.match(ajustes, /La aprueba un administrador/)
  })

  it('el diálogo elige área de una lista y encargado con «Automático»', () => {
    const persona = leer('../src/modulos/rh/components/FechaIngresoDialog.vue')
    assert.match(persona, /<q-select[^>]*\n?[\s\S]*?for="persona-area"/)
    assert.match(persona, /Automático/)
    assert.match(persona, /textoDeAutomatico/)
    assert.doesNotMatch(persona, /Usar a|sugerido/)
  })

  it('las áreas se borran con confirmación y sus formularios avisan al descartar', () => {
    const areas = leer('../src/modulos/rh/components/AreasRh.vue')
    const dialogo = leer('../src/modulos/rh/components/AreaDialog.vue')
    assert.match(areas, /¿Borrar el área/)
    assert.match(areas, /Sin encargado/)
    assert.match(areas, /no tiene acceso/)
    assert.match(dialogo, /:persistent="guardando \|\| hayCambios"/)
    assert.match(dialogo, /@shake=/)
    assert.match(dialogo, /¿Descartar los cambios\?/)
    assert.match(dialogo, /<label for="area-nombre"/)
    for (const texto of [areas, dialogo, leer('../src/modulos/rh/components/EquiposRh.vue')]) {
      assert.doesNotMatch(texto, /#[0-9a-fA-F]{3,8}\b/)
    }
  })

  it('Mis solicitudes muestra el encargado y «Mi equipo» solo de lectura', () => {
    const mis = leer('../src/modulos/rh/pages/MisSolicitudesPage.vue')
    assert.match(mis, /textoDeMiEncargado/)
    assert.match(mis, /label="Mi equipo"/)
    assert.match(mis, /name="equipo"/)
  })

  it('Aprobaciones pasa el rol y Por autorizar no promete aprobar lo de una encargada', () => {
    assert.match(
      leer('../src/modulos/rh/pages/AprobacionesPage.vue'),
      /puedeResolverEnRh\(solicitud, session\.id, session\.rol\)/,
    )
    assert.match(
      leer('../src/modulos/rh/components/PorAutorizar.vue'),
      /requiere_administrador[\s\S]*un administrador/,
    )
  })
})
