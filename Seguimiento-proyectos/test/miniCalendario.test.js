// Mini calendario de «Mi resumen» (rebanada 181): marcas por urgencia, lista del día y verificación de la pantalla.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  elementosDelDia,
  fechaEnMes,
  marcasDelCalendario,
  rangoParaPedir,
} from '../src/utils/miniCalendario.js'

const leer = (relativa) => readFileSync(fileURLToPath(new URL(relativa, import.meta.url)), 'utf8')

const junta = (datos) => ({
  id: 1,
  titulo: 'zz_test_ Revisión',
  inicio: '2027-01-17 10:00:00',
  fin: '2027-01-17 11:00:00',
  estado: 'confirmada',
  soy_organizador: false,
  participantes: [{ id: 5, respuesta: 'aceptada' }],
  ...datos,
})
const caso = {
  clave: 'vence-1',
  tipo: 'caso',
  casoId: 1,
  cliente: 'zz_test_ Beta',
  prioridad: 'alta',
  importante: true,
  vence: '2027-01-17',
}
const auditoria = {
  clave: 'vence-auditoria-2',
  tipo: 'auditoria',
  auditoriaId: 2,
  cliente: 'zz_test_ Alfa',
  vence: '2027-01-17',
}

describe('qué se pide y a dónde se mueve', () => {
  it('pide el mes y una semana más por lado, para la tira de tres semanas del celular', () => {
    // Enero de 2027 se ve del 28 de diciembre al 31 de enero.
    assert.deepEqual(rangoParaPedir('2027-01-17'), { desde: '2026-12-21', hasta: '2027-02-07' })
  })

  it('al cambiar de mes conserva el día o usa el último; en el mismo mes no se mueve', () => {
    assert.equal(fechaEnMes('2027-01-31', 2027, 2), '2027-02-28')
    assert.equal(fechaEnMes('2027-01-17', 2026, 12), '2026-12-17')
    assert.equal(fechaEnMes('2027-01-17', 2027, 1), '2027-01-17')
  })
})

describe('lista del día', () => {
  it('primero las juntas por hora y después casos, auditorías y cumplimientos', () => {
    const cumplimiento = {
      clave: 'vence-cumplimiento',
      tipo: 'cumplimiento',
      obligacion: 'DIOT',
      clientes: [{ id: 9, nombre: 'zz_test_ Gama' }],
      vence: '2027-01-17',
    }
    const lista = elementosDelDia(
      [
        junta({
          id: 2,
          titulo: 'zz_test_ Tarde',
          inicio: '2027-01-17 16:00:00',
          fin: '2027-01-17 17:00:00',
        }),
        junta(),
      ],
      [cumplimiento, auditoria, caso],
      '2027-01-17',
      5,
    )
    assert.deepEqual(
      lista.map(({ tipo, texto }) => [tipo, texto]),
      [
        ['junta', 'zz_test_ Revisión'],
        ['junta', 'zz_test_ Tarde'],
        ['caso', 'Caso: zz_test_ Beta'],
        ['auditoria', 'Auditoría: zz_test_ Alfa'],
        ['cumplimiento', 'DIOT'],
      ],
    )
    assert.equal(lista[0].detalle, '10:00')
    assert.equal(lista[2].detalle, 'Alta · Importante')
    assert.equal(lista[3].detalle, '')
  })

  it('una junta cancelada o sin responder lo dice con texto', () => {
    const [cancelada] = elementosDelDia([junta({ estado: 'cancelada' })], [], '2027-01-17', 5)
    assert.equal(cancelada.detalle, '10:00 · Cancelada')
    const [pendiente] = elementosDelDia(
      [junta({ participantes: [{ id: 5, respuesta: 'pendiente' }] })],
      [],
      '2027-01-17',
      5,
    )
    assert.equal(pendiente.detalle, '10:00 · Responder')
  })

  it('una junta que cruza la medianoche sale en los dos días y nada más', () => {
    const larga = [junta({ inicio: '2027-01-17 22:00:00', fin: '2027-01-18 01:00:00' })]
    assert.equal(elementosDelDia(larga, [], '2027-01-18', 5)[0].detalle, 'Hasta 01:00')
    assert.deepEqual(elementosDelDia(larga, [], '2027-01-19', 5), [])
  })

  it('lo de otro día no sale', () => {
    assert.deepEqual(elementosDelDia([junta()], [caso], '2027-01-16', 5), [])
  })
})

describe('marcas del mes', () => {
  it('cada día lleva lo más urgente que vence, como en el dashboard del administrador', () => {
    const marcas = marcasDelCalendario(
      [],
      [
        { ...caso, vence: '2027-01-10' },
        { ...caso, vence: '2027-01-18' },
        { ...auditoria, vence: '2027-01-28' },
      ],
      '2027-01-17',
    )
    assert.deepEqual(marcas, {
      '2027-01-10': 'vencido',
      '2027-01-18': 'pronto',
      '2027-01-28': 'a-tiempo',
    })
  })

  it('un día que solo tiene juntas lleva su propia marca; si además vence algo, gana lo que vence', () => {
    const otra = junta({ id: 2, inicio: '2027-01-20 09:00:00', fin: '2027-01-20 10:00:00' })
    assert.deepEqual(marcasDelCalendario([junta(), otra], [caso], '2027-01-17'), {
      '2027-01-17': 'pronto',
      '2027-01-20': 'junta',
    })
  })

  it('una junta que cruza la medianoche marca los dos días', () => {
    const larga = junta({ inicio: '2027-01-17 22:00:00', fin: '2027-01-18 01:00:00' })
    assert.deepEqual(Object.keys(marcasDelCalendario([larga], [], '2027-01-17')), [
      '2027-01-17',
      '2027-01-18',
    ])
  })
})

describe('pantalla', () => {
  const pagina = leer('../src/pages/ContadorDashboardPage.vue')
  const componente = leer('../src/components/MiniCalendario.vue')

  it('va en la pestaña «Casos» y solo con permiso de «Mi Calendario»', () => {
    const casos = pagina.slice(
      pagina.indexOf('<q-tab-panel name="casos"'),
      pagina.indexOf('<q-tab-panel v-if="tieneEquipo"'),
    )
    assert.match(casos, /<MiniCalendario\s+v-if="veCalendario && !cases\.cargando"/)
    assert.match(pagina, /nivelEn\(session, 'seguimiento', 'calendario'\) !== 'sin_acceso'/)
  })

  it('usa el mismo calendario que el dashboard del administrador, sin su filtro por contador', () => {
    assert.match(componente, /<CalendarioAdministrador[\s\S]*?:con-filtro="false"/)
    assert.match(componente, /:compacto="compacto"/)
    assert.match(componente, /\$q\.screen\.width < 1280/)
    const comun = leer('../src/components/CalendarioAdministrador.vue')
    assert.match(comun, /<q-select\s+v-if="conFiltro"/)
    assert.match(comun, /conFiltro: \{ type: Boolean, default: true \}/)
    assert.match(comun, /'Calendario de vencimientos'/)
    // El administrador no pasa estas opciones: conserva su título, su filtro y sus tres colores.
    const admin = leer('../src/pages/AdminDashboardPage.vue').match(
      /<CalendarioAdministrador[\s\S]*?\/>/,
    )[0]
    assert.doesNotMatch(admin, /con-filtro|titulo|leyenda/)
  })

  it('ISR, IVA y retenciones salen siempre juntos, como en «Mi Calendario» (184)', () => {
    assert.doesNotMatch(componente, /juntarDeclaracion|juntar:/i)
    assert.match(
      componente,
      /vencimientosDeCumplimientos\(cumplimientos\.value, \{\s*hoy: props\.hoy/,
    )
  })

  it('respeta «Mostrar vencimientos» y pide cada dato solo a quien puede verlo', () => {
    assert.match(componente, /leerMostrarVencimientos\(session\.id\)/)
    assert.match(componente, /v-if="vencimientosApagados"[\s\S]{0,120}Solo ves tus juntas/)
    assert.match(componente, /nivelEn\(session, 'seguimiento', 'cumplimientos'\)/)
    assert.match(componente, /nivelEn\(session, 'seguimiento', 'auditorias'\)/)
  })

  it('si fallan los casos también avisa, y «Reintentar» los vuelve a pedir', () => {
    assert.match(pagina, /:casos-con-error="Boolean\(cases\.error\)"/)
    assert.match(pagina, /@reintentar-casos="cases\.cargarCasos\(\)"/)
    assert.match(componente, /falloCarga\.value \|\| \(conVencimientos && props\.casosConError\)/)
  })

  it('abre ese día en «Mi Calendario», avisa si algo no cargó y se relee al volver a la ventana', () => {
    assert.match(componente, /name: 'juntas', query: \{ vista: 'dia', fecha: elegido \}/)
    assert.match(componente, /label="Reintentar"/)
    assert.match(componente, /addEventListener\('visibilitychange'/)
    assert.match(componente, /removeEventListener\('visibilitychange'/)
  })
})
