// Rebanada 144: ausencias de RH en «Mi Calendario» (lógica pura, servicio y estructura de las vistas).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import { crearJuntaService } from '../src/services/juntaService.js'
import {
  CLASE_DE_AUSENCIA_EN_CALENDARIO,
  MAXIMO_AUSENCIAS_POR_DIA,
  agruparAusenciasPorDia,
  ausenciasDelDia,
  etiquetaDeAusencia,
  limitarAusencias,
  textoDiaConAusencias,
} from '../src/utils/ausenciasEnCalendario.js'

const leer = (r) => readFileSync(fileURLToPath(new URL(r, import.meta.url)), 'utf8')

const ausencia = (cambio = {}) => ({
  persona: { id: 1, nombre: 'Ana Pérez' },
  propia: false,
  tipo: 'vacaciones',
  fecha_inicio: '2031-05-12',
  fecha_fin: '2031-05-16',
  hora_inicio: null,
  hora_fin: null,
  ...cambio,
})

describe('etiquetaDeAusencia', () => {
  it('dice el tipo y la persona, con el horario del permiso por horas', () => {
    assert.equal(etiquetaDeAusencia(ausencia({ tipo: 'ausente' })), 'Ausente: Ana Pérez')
    assert.equal(etiquetaDeAusencia(ausencia()), 'Vacaciones: Ana Pérez')
    assert.equal(
      etiquetaDeAusencia(ausencia({ tipo: 'permiso', hora_inicio: '09:00', hora_fin: '11:00' })),
      'Permiso 09:00 a 11:00: Ana Pérez',
    )
    assert.equal(etiquetaDeAusencia(ausencia({ tipo: 'permiso' })), 'Permiso: Ana Pérez')
    assert.equal(etiquetaDeAusencia(ausencia({ tipo: 'incapacidad' })), 'Incapacidad: Ana Pérez')
  })
})

describe('agruparAusenciasPorDia', () => {
  it('reparte por día dentro del rango y no cuenta fines de semana en vacaciones, permisos ni ausente', () => {
    const grupo = agruparAusenciasPorDia(
      [ausencia({ fecha_inicio: '2031-05-15', fecha_fin: '2031-05-20' })],
      '2031-05-01',
      '2031-05-31',
    )
    assert.deepEqual(Object.keys(grupo).sort(), [
      '2031-05-15',
      '2031-05-16',
      '2031-05-19',
      '2031-05-20',
    ])
    const ausente = agruparAusenciasPorDia(
      [ausencia({ tipo: 'ausente', fecha_inicio: '2031-05-17', fecha_fin: '2031-05-18' })],
      '2031-05-01',
      '2031-05-31',
    )
    assert.deepEqual(ausente, {})
  })

  it('la incapacidad cuenta días naturales', () => {
    const grupo = agruparAusenciasPorDia(
      [ausencia({ tipo: 'incapacidad', fecha_inicio: '2031-05-16', fecha_fin: '2031-05-18' })],
      '2031-05-01',
      '2031-05-31',
    )
    assert.deepEqual(Object.keys(grupo).sort(), ['2031-05-16', '2031-05-17', '2031-05-18'])
  })

  it('recorta al rango pedido y cruza meses y años', () => {
    const grupo = agruparAusenciasPorDia(
      [ausencia({ fecha_inicio: '2030-12-30', fecha_fin: '2031-01-03' })],
      '2031-01-01',
      '2031-01-02',
    )
    assert.deepEqual(Object.keys(grupo).sort(), ['2031-01-01', '2031-01-02'])
  })

  it('ordena por nombre y deja los días sin ausencias fuera', () => {
    const grupo = agruparAusenciasPorDia(
      [
        ausencia({ persona: { id: 2, nombre: 'Zoe' }, fecha_fin: '2031-05-12' }),
        ausencia({ persona: { id: 3, nombre: 'Ana' }, fecha_fin: '2031-05-12' }),
      ],
      '2031-05-01',
      '2031-05-31',
    )
    assert.deepEqual(
      grupo['2031-05-12'].map((a) => a.persona.nombre),
      ['Ana', 'Zoe'],
    )
    assert.deepEqual(ausenciasDelDia(grupo, '2031-05-13'), [])
  })
})

describe('límite por día y textos', () => {
  it('muestra 3 y cuenta el resto', () => {
    const lista = [1, 2, 3, 4, 5].map((id) => ausencia({ persona: { id, nombre: `P${id}` } }))
    const { visibles, restantes } = limitarAusencias(lista)
    assert.equal(MAXIMO_AUSENCIAS_POR_DIA, 3)
    assert.equal(visibles.length, 3)
    assert.equal(restantes, 2)
    assert.equal(limitarAusencias(lista.slice(0, 2)).restantes, 0)
  })

  it('texto del día para el nombre accesible', () => {
    assert.equal(textoDiaConAusencias(0), '')
    assert.equal(textoDiaConAusencias(1), '1 persona ausente')
    assert.equal(textoDiaConAusencias(3), '3 personas ausentes')
  })

  it('cada tipo tiene su clase, incluido «ausente»', () => {
    for (const tipo of ['vacaciones', 'permiso', 'incapacidad', 'ausente']) {
      assert.ok(CLASE_DE_AUSENCIA_EN_CALENDARIO[tipo], tipo)
    }
  })
})

describe('servicio listarAusencias', () => {
  const crearApiFalsa = (data) => {
    const llamadas = []
    return {
      llamadas,
      get: async (url, config) => {
        llamadas.push({ url, config })
        return { data }
      },
    }
  }

  it('pide GET /juntas/ausencias con el rango y devuelve la lista', async () => {
    const api = crearApiFalsa({ ausencias: [ausencia()] })
    const lista = await crearJuntaService({ api }).listarAusencias('2031-05-01', '2031-05-31')
    assert.equal(lista.length, 1)
    assert.deepEqual(api.llamadas, [
      {
        url: '/juntas/ausencias',
        config: { params: { desde: '2031-05-01', hasta: '2031-05-31' } },
      },
    ])
  })

  it('con usuarioId pide solo las ausencias de esa persona (su agenda)', async () => {
    const api = crearApiFalsa({ ausencias: [] })
    await crearJuntaService({ api }).listarAusencias('2031-05-01', '2031-05-31', '7')
    assert.deepEqual(api.llamadas[0].config.params, {
      desde: '2031-05-01',
      hasta: '2031-05-31',
      usuario_id: '7',
    })
  })

  it('rechaza una respuesta sin la lista', async () => {
    await assert.rejects(
      crearJuntaService({ api: crearApiFalsa({}) }).listarAusencias('a', 'b'),
      (error) => Boolean(error.mensaje),
    )
  })
})

describe('estructura de las vistas', () => {
  const calendario = leer('../src/components/CalendarioJuntas.vue')
  const anio = leer('../src/components/AnioJuntas.vue')
  const pagina = leer('../src/pages/JuntasPage.vue')
  const franja = leer('../src/components/AusenciaFranja.vue')

  it('la página pide las ausencias del rango, recarga en silencio y un fallo no toca las juntas', () => {
    assert.match(pagina, /listarAusencias/)
    assert.match(pagina, /cargarAusencias\(\)\s*\n\s*if \(vencimientosActivos/)
    assert.match(pagina, /:ausencias="ausenciasPorDia"/)
  })

  it('en la agenda de otra persona se piden y se muestran las ausencias de esa persona', () => {
    assert.match(
      pagina,
      /listarAusencias\(rango\.value\.desde, rango\.value\.hasta, agendaId\.value\)/,
    )
    assert.doesNotMatch(pagina, /agendaId\.value\s*\?\s*\{\}\s*:\s*agruparAusenciasPorDia/)
  })

  it('mes, semana/día y año reciben las ausencias', () => {
    assert.match(calendario, /ausencias:\s*\{ type: Object/)
    assert.match(calendario, /AusenciaFranja/)
    assert.match(anio, /ausencias:\s*\{ type: Object/)
  })

  it('la franja tiene texto visible y aria-label, sin tooltip ni hexadecimales', () => {
    assert.match(franja, /aria-label/)
    assert.doesNotMatch(franja, /q-tooltip/)
    assert.doesNotMatch(franja, /#[0-9a-fA-F]{3,8}\b/)
    assert.doesNotMatch(
      calendario.replace(/\/\*[\s\S]*?\*\//g, ''),
      /ausencia[\s\S]{0,200}q-tooltip/,
    )
  })
})
