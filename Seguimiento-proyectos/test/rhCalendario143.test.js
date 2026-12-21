import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import { crearRhService } from '../src/services/rhService.js'
import {
  MAXIMO_POR_DIA,
  agruparPorDia,
  diasConAusencias,
  etiquetaDelDia,
  etiquetaDelMes,
  etiquetaTipoAusencia,
  mesDe,
  mesDesplazado,
  personasAusentesEn,
  resumenDeHoy,
  semanasDelMes,
  textoAusencia,
  textoHorario,
  visiblesYRestantes,
} from '../src/modulos/rh/logica/calendario.js'

/** Rebanada 143: calendario de ausencias (lógica pura, servicio y estructura de la pantalla). */
const ruta = (r) => fileURLToPath(new URL(r, import.meta.url))
const leer = (r) => readFileSync(ruta(r), 'utf8')

const ausencia = (cambio = {}) => ({
  persona: { id: 1, nombre: 'Ana Pérez' },
  tipo: 'vacaciones',
  fecha_inicio: '2031-05-12',
  fecha_fin: '2031-05-16',
  hora_inicio: null,
  hora_fin: null,
  ...cambio,
})

describe('143: meses', () => {
  it('mesDe y mesDesplazado cruzan años', () => {
    assert.equal(mesDe(new Date(2026, 11, 21)), '2026-12')
    assert.equal(mesDe(new Date(2031, 0, 3)), '2031-01')
    assert.equal(mesDesplazado('2026-12', 1), '2027-01')
    assert.equal(mesDesplazado('2027-01', -1), '2026-12')
    assert.equal(mesDesplazado('2026-05', 0), '2026-05')
    assert.equal(mesDesplazado('2026-05', -17), '2024-12')
  })

  it('etiquetaDelMes en español con mayúscula inicial', () => {
    assert.equal(etiquetaDelMes('2031-05'), 'Mayo de 2031')
    assert.equal(etiquetaDelMes('2026-12'), 'Diciembre de 2026')
  })
})

describe('143: cuadrícula del mes (lunes primero)', () => {
  it('mayo de 2031 empieza en jueves: 5 semanas de 28 de abril a 1 de junio', () => {
    const semanas = semanasDelMes('2031-05')
    assert.equal(semanas.length, 5)
    assert.ok(semanas.every((s) => s.length === 7))
    assert.deepEqual(semanas[0][0], { fecha: '2031-04-28', dia: 28, delMes: false })
    assert.deepEqual(semanas[0][3], { fecha: '2031-05-01', dia: 1, delMes: true })
    assert.deepEqual(semanas[4][6], { fecha: '2031-06-01', dia: 1, delMes: false })
    assert.equal(semanas.flat().filter((c) => c.delMes).length, 31)
  })

  it('un mes que empieza en lunes y tiene 28 días ocupa 4 semanas (febrero de 2027)', () => {
    const semanas = semanasDelMes('2027-02')
    assert.equal(semanas.length, 4)
    assert.equal(semanas[0][0].fecha, '2027-02-01')
    assert.equal(semanas[3][6].fecha, '2027-02-28')
  })

  it('diciembre de 2026 empieza el 30 de noviembre y cruza el año', () => {
    const semanas = semanasDelMes('2026-12')
    assert.equal(semanas[0][0].fecha, '2026-11-30')
    assert.equal(semanas.at(-1).at(-1).fecha, '2027-01-03')
  })
})

describe('143: agrupar por día', () => {
  it('reparte una ausencia en cada día hábil de su rango (vacaciones y permisos no cuentan fines de semana)', () => {
    const grupo = agruparPorDia(
      [ausencia({ fecha_inicio: '2031-05-09', fecha_fin: '2031-05-13' })],
      '2031-05',
    )
    assert.deepEqual(Object.keys(grupo).sort(), ['2031-05-09', '2031-05-12', '2031-05-13'])
  })

  it('la incapacidad cuenta días naturales, con fines de semana', () => {
    const grupo = agruparPorDia(
      [ausencia({ tipo: 'incapacidad', fecha_inicio: '2031-05-09', fecha_fin: '2031-05-12' })],
      '2031-05',
    )
    assert.deepEqual(Object.keys(grupo).sort(), [
      '2031-05-09',
      '2031-05-10',
      '2031-05-11',
      '2031-05-12',
    ])
  })

  it('recorta lo que cae fuera del mes mostrado', () => {
    const grupo = agruparPorDia(
      [
        ausencia({ tipo: 'incapacidad', fecha_inicio: '2031-04-29', fecha_fin: '2031-05-02' }),
        ausencia({ tipo: 'incapacidad', fecha_inicio: '2031-05-30', fecha_fin: '2031-06-03' }),
      ],
      '2031-05',
    )
    assert.deepEqual(Object.keys(grupo).sort(), [
      '2031-05-01',
      '2031-05-02',
      '2031-05-30',
      '2031-05-31',
    ])
  })

  it('ordena a las personas de cada día por nombre', () => {
    const grupo = agruparPorDia(
      [
        ausencia({
          persona: { id: 2, nombre: 'Zoe' },
          fecha_inicio: '2031-05-12',
          fecha_fin: '2031-05-12',
        }),
        ausencia({
          persona: { id: 1, nombre: 'Ana' },
          fecha_inicio: '2031-05-12',
          fecha_fin: '2031-05-12',
        }),
      ],
      '2031-05',
    )
    assert.deepEqual(
      grupo['2031-05-12'].map((a) => a.persona.nombre),
      ['Ana', 'Zoe'],
    )
  })

  it('diasConAusencias lista solo los días con gente, en orden', () => {
    const grupo = agruparPorDia(
      [
        ausencia({ fecha_inicio: '2031-05-20', fecha_fin: '2031-05-20' }),
        ausencia({ fecha_inicio: '2031-05-12', fecha_fin: '2031-05-13' }),
      ],
      '2031-05',
    )
    assert.deepEqual(
      diasConAusencias(grupo).map((d) => d.fecha),
      ['2031-05-12', '2031-05-13', '2031-05-20'],
    )
  })

  it('personasAusentesEn cuenta personas distintas', () => {
    const grupo = agruparPorDia(
      [
        ausencia({ fecha_inicio: '2031-05-12', fecha_fin: '2031-05-12' }),
        ausencia({
          tipo: 'permiso',
          fecha_inicio: '2031-05-12',
          fecha_fin: '2031-05-12',
          hora_inicio: '09:00',
          hora_fin: '10:00',
        }),
        ausencia({
          persona: { id: 2, nombre: 'Beto' },
          fecha_inicio: '2031-05-12',
          fecha_fin: '2031-05-12',
        }),
      ],
      '2031-05',
    )
    assert.equal(personasAusentesEn(grupo, '2031-05-12'), 2)
    assert.equal(personasAusentesEn(grupo, '2031-05-13'), 0)
  })
})

describe('143: textos', () => {
  it('etiquetas de tipo', () => {
    assert.equal(etiquetaTipoAusencia('vacaciones'), 'Vacaciones')
    assert.equal(etiquetaTipoAusencia('permiso'), 'Permiso')
    assert.equal(etiquetaTipoAusencia('incapacidad'), 'Incapacidad')
  })

  it('horario solo en el permiso por horas', () => {
    assert.equal(
      textoHorario(ausencia({ tipo: 'permiso', hora_inicio: '09:00', hora_fin: '11:30' })),
      'de 09:00 a 11:30',
    )
    assert.equal(textoHorario(ausencia({ tipo: 'permiso' })), '')
    assert.equal(textoHorario(ausencia()), '')
  })

  it('textoAusencia une nombre, tipo y horario', () => {
    assert.equal(textoAusencia(ausencia()), 'Ana Pérez, Vacaciones')
    assert.equal(
      textoAusencia(ausencia({ tipo: 'permiso', hora_inicio: '09:00', hora_fin: '11:30' })),
      'Ana Pérez, Permiso, de 09:00 a 11:30',
    )
  })

  it('etiquetaDelDia en español', () => {
    assert.equal(etiquetaDelDia('2031-05-20'), 'martes 20 de mayo')
    assert.equal(etiquetaDelDia('2026-12-21'), 'lunes 21 de diciembre')
  })

  it('resumenDeHoy concuerda en singular y plural', () => {
    assert.equal(resumenDeHoy(0), 'Hoy no falta nadie')
    assert.equal(resumenDeHoy(1), 'Hoy falta 1 persona')
    assert.equal(resumenDeHoy(4), 'Hoy faltan 4 personas')
  })

  it('visiblesYRestantes deja 3 y cuenta el resto', () => {
    assert.equal(MAXIMO_POR_DIA, 3)
    const lista = [1, 2, 3, 4, 5]
    assert.deepEqual(visiblesYRestantes(lista), { visibles: [1, 2, 3], restantes: 2 })
    assert.deepEqual(visiblesYRestantes([1, 2, 3]), { visibles: [1, 2, 3], restantes: 0 })
  })
})

describe('143: servicio', () => {
  it('pide /rh/calendario con el mes y devuelve la lista', async () => {
    let llamada
    const servicio = crearRhService({
      api: {
        get: async (url, config) => {
          llamada = { url, config }
          return { data: { ausencias: [ausencia()] } }
        },
      },
    })
    const lista = await servicio.listarAusencias('2031-05')
    assert.equal(llamada.url, '/rh/calendario')
    assert.deepEqual(llamada.config, { params: { mes: '2031-05' } })
    assert.equal(lista.length, 1)
  })

  it('una respuesta sin lista es un error inesperado', async () => {
    const servicio = crearRhService({ api: { get: async () => ({ data: {} }) } })
    await assert.rejects(() => servicio.listarAusencias('2031-05'))
  })
})

describe('143: pantalla', () => {
  const pagina = leer('../src/modulos/rh/pages/CalendarioAusenciasPage.vue')

  it('ya no queda ninguna página de RH «pronto» ni el componente sin uso', () => {
    assert.doesNotMatch(pagina, /SeccionPronto/)
    assert.equal(existsSync(ruta('../src/modulos/rh/components/SeccionPronto.vue')), false)
  })

  it('tiene navegación, «Hoy», estado vacío, resumen móvil, detalle del día y recarga en silencio', () => {
    assert.match(pagina, /aria-label="Mes anterior"/)
    assert.match(pagina, /aria-label="Mes siguiente"/)
    assert.match(pagina, /label="Hoy"/)
    assert.match(pagina, /Nadie falta en este mes/)
    assert.match(pagina, /resumenDeHoy/)
    assert.match(pagina, /más/)
    assert.match(pagina, /visibilitychange/)
    assert.match(pagina, /<q-btn/)
    assert.match(pagina, /<q-card/)
    assert.doesNotMatch(pagina, /<q-tooltip/)
    assert.doesNotMatch(pagina, /#[0-9a-fA-F]{3,8}\b/, 'colores solo desde la paleta')
    assert.match(pagina, /@media \(max-width: 599px\)/)
  })

  it('el detalle del día existe y no lleva tooltips ni colores sueltos', () => {
    const archivo = '../src/modulos/rh/components/DiaAusenciasDialog.vue'
    assert.ok(existsSync(ruta(archivo)))
    const dialogo = leer(archivo)
    assert.match(dialogo, /dialogo-entra/)
    assert.doesNotMatch(dialogo, /<q-tooltip/)
    assert.doesNotMatch(dialogo, /#[0-9a-fA-F]{3,8}\b/)
  })
})
